import { describe, expect, it } from "vitest"
import { createFallbackGate, fallbackDeniedMessage, takeWithGrace } from "./fallback-gate.js"

const T0 = 1_700_000_000_000
const gate = (o: Partial<Parameters<typeof createFallbackGate>[0]> = {}) =>
  createFallbackGate({ rpm: 10, burst: 10, dailyCap: 0, perClientRpm: 4, perClientBurst: 4, ...o })

describe("createFallbackGate", () => {
  // 2026-11-17 13:33 KST: IP 하나가 공유 몫을 다 써서 다른 무키 사용자까지 429
  it("한 클라이언트가 몰아 보내도 다른 클라이언트 몫이 남는다", () => {
    const g = gate()
    for (let i = 0; i < 4; i++) expect(g.take("heavy", 1, T0).ok).toBe(true)
    for (let i = 0; i < 100; i++) expect(g.take("heavy", 1, T0)).toMatchObject({ ok: false, scope: "client" })
    // 공유 10 중 heavy 는 4만 썼다: 다른 클라이언트 둘이 3씩, 합 6까지 통과하고 그다음은 공유 한도
    for (let i = 0; i < 6; i++) expect(g.take(`user${i % 2}`, 1, T0).ok).toBe(true)
    expect(g.take("user2", 1, T0)).toMatchObject({ ok: false, scope: "minute" })
  })

  it("클라이언트 몫에서 거부된 요청은 공유 토큰을 쓰지 않는다", () => {
    const g = gate({ rpm: 5, burst: 5 })
    for (let i = 0; i < 50; i++) g.take("heavy", 1, T0) // 4 통과, 46 거부 → 공유는 1 남음
    expect(g.take("a", 1, T0).ok).toBe(true)
    expect(g.take("b", 1, T0)).toMatchObject({ ok: false, scope: "minute" })
  })

  it("공유 버킷이 거부하면 클라이언트 몫을 돌려준다", () => {
    const g = gate({ rpm: 2, burst: 2 })
    expect(g.take("a", 1, T0).ok).toBe(true)
    expect(g.take("b", 1, T0).ok).toBe(true)
    for (let i = 0; i < 10; i++) expect(g.take("c", 1, T0)).toMatchObject({ ok: false, scope: "minute" })
    // c 는 공유 거부만 받았으니 자기 몫 4가 그대로다: 공유가 다시 차면 바로 통과
    expect(g.take("c", 4, T0 + 120_000).ok).toBe(false) // 공유 용량 2 < 4
    expect(g.take("c", 2, T0 + 120_000).ok).toBe(true)
  })

  it("perClientRpm 0 이면 종전 동작(공유 버킷만)", () => {
    const g = gate({ perClientRpm: 0, perClientBurst: 1 })
    for (let i = 0; i < 10; i++) expect(g.take("heavy", 1, T0).ok).toBe(true)
    expect(g.take("other", 1, T0)).toMatchObject({ ok: false, scope: "minute" })
  })

  it("일일 총량은 분당 게이트를 통과한 요청만 센다", () => {
    const g = gate({ dailyCap: 3 })
    for (let i = 0; i < 3; i++) expect(g.take(`u${i}`, 1, T0).ok).toBe(true)
    expect(g.take("u9", 1, T0)).toMatchObject({ ok: false, scope: "daily" })
  })
})

describe("클라이언트별 24시간 몫", () => {
  // 2026-11-30: 일일 총량 43,200 이 17시간 만에 차서 키 없는 호출이 전부 429
  it("한 클라이언트가 하루 몫을 다 쓰면 그 클라이언트만 막고 다음 날 풀린다", () => {
    const g = gate({ perClientRpm: 0, rpm: 1000, burst: 1000, perClientDaily: 3 })
    for (let i = 0; i < 3; i++) expect(g.take("heavy", 1, T0).ok).toBe(true)
    expect(g.take("heavy", 1, T0 + 1000)).toMatchObject({ ok: false, scope: "client-daily" })
    expect(g.take("other", 1, T0 + 1000).ok).toBe(true)
    expect(g.take("heavy", 1, T0 + 86_400_000).ok).toBe(true)
  })

  it("공용 출구 IP 는 막지 않고 세기만 한다", () => {
    const g = gate({ perClientRpm: 0, rpm: 1000, burst: 1000, perClientDaily: 2, isShared: c => c === "egress" })
    for (let i = 0; i < 5; i++) expect(g.take("egress", 1, T0).ok).toBe(true)
    expect(g.top(5, T0)).toEqual([{ client: "egress", count: 5, shared: true }])
  })

  it("거부된 호출은 하루 몫을 쓰지 않는다", () => {
    const g = gate({ perClientRpm: 0, rpm: 2, burst: 2, perClientDaily: 3 })
    for (let i = 0; i < 10; i++) g.take("a", 1, T0) // 공유 2 만 통과
    expect(g.top(1, T0)[0].count).toBe(2)
    expect(g.take("a", 1, T0 + 60_000).ok).toBe(true)
    expect(g.take("a", 1, T0 + 120_000)).toMatchObject({ ok: false, scope: "client-daily" })
  })

  it("rejects a fresh or post-reset batch exceeding perClientDaily without draining shared quotas", () => {
    const g = gate({ perClientRpm: 0, rpm: 100, burst: 100, dailyCap: 100, perClientDaily: 5 })
    // 하루 몫보다 큰 배치는 기다려도 통과하지 못한다: 재시도 시각 대신 나눠 보내라는 사유로 거부
    expect(g.take("burst-client", 10, T0)).toEqual({ ok: false, scope: "batch", calls: 10, maxBatch: 5 })
    expect(g.top(5, T0)).toEqual([])
    expect(g.take("burst-client", 5, T0).ok).toBe(true)
    // After the 24h window expires, another oversized batch must still be rejected.
    expect(g.take("burst-client", 6, T0 + 86_400_000)).toEqual({ ok: false, scope: "batch", calls: 6, maxBatch: 5 })
  })

  it("첫 배치가 하루 몫을 넘어 거부돼도 공유 분당 토큰은 그대로다", () => {
    const g = gate({ perClientRpm: 0, rpm: 5, burst: 5, perClientDaily: 3 })
    expect(g.take("big", 5, T0)).toMatchObject({ ok: false, scope: "batch" })
    for (let i = 0; i < 5; i++) expect(g.take(`u${i}`, 1, T0).ok).toBe(true)
    expect(g.take("u9", 1, T0)).toMatchObject({ ok: false, scope: "minute" })
  })

  it("공용 출구는 첫 배치가 하루 몫보다 커도 막지 않고 센다", () => {
    const g = gate({ perClientRpm: 0, rpm: 100, burst: 100, perClientDaily: 3, isShared: c => c === "egress" })
    expect(g.take("egress", 10, T0).ok).toBe(true)
    expect(g.take("egress", 10, T0 + 86_400_000).ok).toBe(true)
    expect(g.top(5, T0 + 86_400_000)).toEqual([{ client: "egress", count: 10, shared: true }])
  })
})

describe("기다려도 통과할 수 없는 배치", () => {
  it("클라이언트 분당 몫의 용량보다 크면 batch 로 거부하고 몫을 쓰지 않는다", () => {
    const g = gate()
    expect(g.take("a", 5, T0)).toEqual({ ok: false, scope: "batch", calls: 5, maxBatch: 4 })
    expect(g.take("a", 4, T0).ok).toBe(true)
    // 용량 안의 요청이 몫을 다 써서 막히면 종전대로 재시도 초를 준다 (분당 4 = 15초에 1개)
    expect(g.take("a", 1, T0)).toEqual({ ok: false, scope: "client", retryAfterSec: 15 })
  })

  it("공유 분당 용량보다 크면 batch, 용량 안이면 종전 minute 거부", () => {
    const g = gate({ perClientRpm: 0, rpm: 10, burst: 10 })
    expect(g.take("a", 11, T0)).toEqual({ ok: false, scope: "batch", calls: 11, maxBatch: 10 })
    expect(g.take("a", 10, T0).ok).toBe(true)
    expect(g.take("b", 1, T0)).toEqual({ ok: false, scope: "minute", retryAfterSec: 6 })
  })

  it("일일 총량보다 크면 batch, 켜진 한도 중 가장 작은 용량을 알린다", () => {
    const g = gate({ dailyCap: 3 })
    expect(g.take("a", 4, T0)).toEqual({ ok: false, scope: "batch", calls: 4, maxBatch: 3 })
    for (let i = 0; i < 3; i++) expect(g.take(`u${i}`, 1, T0).ok).toBe(true)
    expect(g.take("u9", 1, T0)).toEqual({ ok: false, scope: "daily", retryAfterSec: 86_400 })
  })

  it("하루 몫 안의 배치가 남은 몫을 넘으면 종전 client-daily 와 재시도 초", () => {
    const g = gate({ perClientRpm: 0, rpm: 1000, burst: 1000, perClientDaily: 3 })
    expect(g.take("a", 2, T0).ok).toBe(true)
    expect(g.take("a", 2, T0 + 1000)).toEqual({ ok: false, scope: "client-daily", retryAfterSec: 86_399 })
  })

  it("공용 출구는 하루 몫과 무관하지만 분당 용량보다 크면 batch", () => {
    const g = gate({ perClientRpm: 0, rpm: 10, burst: 10, perClientDaily: 3, isShared: c => c === "egress" })
    expect(g.take("egress", 11, T0)).toEqual({ ok: false, scope: "batch", calls: 11, maxBatch: 10 })
    expect(g.take("egress", 10, T0).ok).toBe(true)
  })

  it("폴백이 꺼진 공유 버킷(rpm 0)은 종전대로 minute 60초", () => {
    const g = gate({ rpm: 0, perClientRpm: 0 })
    expect(g.take("a", 5, T0)).toEqual({ ok: false, scope: "minute", retryAfterSec: 60 })
  })
})

describe("fallbackDeniedMessage", () => {
  it("나눠 보낼 배치는 재시도 초 없이 최대 개수와 할 일을 적는다", () => {
    const m = fallbackDeniedMessage({ ok: false, scope: "batch", calls: 25, maxBatch: 20 }, 60)
    expect(m).toMatch(/25 tool calls.*at most 20.*[Ss]plit.*No API key is required/)
    expect(m).not.toMatch(/retry in/i)
  })

  it("거부 원인과 할 일을 적는다", () => {
    expect(fallbackDeniedMessage({ ok: false, scope: "client", retryAfterSec: 15 }, 60))
      .toMatch(/60 tool calls\/min per client.*retry in 15s\. No API key is required.*optionally/)
    expect(fallbackDeniedMessage({ ok: false, scope: "minute", retryAfterSec: 3 }, 60)).toMatch(/^Shared API quota exceeded/)
    expect(fallbackDeniedMessage({ ok: false, scope: "daily", retryAfterSec: 3 }, 60)).toMatch(/^Shared API daily cap reached\. Retry in 3s\./)
    expect(fallbackDeniedMessage({ ok: false, scope: "client-daily", retryAfterSec: 9 }, 60, 3000))
      .toMatch(/3000 tool calls per 24h per client.*Retry in 9s\. No API key is required/)
  })
})

it("waits briefly for a shared token without bypassing the daily or client limit", async () => {
  const g = gate({ rpm: 120, burst: 1, dailyCap: 2 })
  let now = T0
  let waits = 0
  const wait = async (ms: number) => { now += ms; waits++ }
  const take = () => takeWithGrace(g, "user", 1, () => false, wait, () => now)
  expect((await take()).ok).toBe(true)
  expect((await take()).ok).toBe(true)
  expect(waits).toBe(1)
  expect(await take()).toMatchObject({ ok: false, scope: "daily" })
  expect(g.used(now)).toBe(2)
  const slow = gate({ rpm: 5, burst: 1 })
  slow.take("user", 1, now)
  expect(await takeWithGrace(slow, "user", 1, () => false, wait, () => now)).toMatchObject({ scope: "minute" })
  expect(waits).toBe(2)
})

describe("directory calls sharing the public minute limit", () => {
  const busy = () => gate({ rpm: 300, burst: 20, dailyCap: 216_000, perClientRpm: 60, perClientBurst: 60 })
  it("keeps the next refill for a waiting directory call under continuous traffic", async () => {
    const g = busy()
    let now = T0
    expect(g.take("cloud", 20, now).ok).toBe(true)
    const wait = async (ms: number) => {
      for (let t = 200; t <= ms; t += 200) g.take("cloud", 1, now + t)
      now += ms
    }
    const result = await takeWithGrace(g, { ip: "gpt", directory: true }, 1, () => false, wait, () => now)
    expect(result.ok).toBe(true)
    expect(now - T0).toBeLessThanOrEqual(1000)
    expect(g.used(now)).toBe(20 + Math.floor((now - T0) / 200))
    expect(g.take("cloud", 1, now)).toMatchObject({ scope: "minute" })
  })

  it("shares batch, IP and daily limits and releases cancelled reservations", async () => {
    const g = gate({ rpm: 300, burst: 5, dailyCap: 6, perClientRpm: 2, perClientBurst: 2 })
    let now = T0
    const wait = async (ms: number) => { now += ms }
    const take = (ip: string, count: number, cancel = false) =>
      takeWithGrace(g, { ip, directory: true }, count, () => cancel, wait, () => now)
    for (const ip of ["a", "b"]) expect(g.take(ip, 2, now).ok).toBe(true)
    g.take("c", 1, now)
    expect(await take("a", 1)).toMatchObject({ scope: "client" })
    expect(await take("gpt", 3)).toMatchObject({ scope: "batch" })
    expect(now).toBe(T0)
    expect(await take("gpt", 1, true)).toMatchObject({ scope: "minute" })
    expect(g.used(now)).toBe(5)
    expect(g.take("cloud", 1, now).ok).toBe(true)
    expect(await take("gpt", 1)).toMatchObject({ scope: "daily" })
    expect(g.used(now)).toBe(6)
  })
})

it("serves a directory burst in refill order, without increasing 300 RPM or starving the cloud", async () => {
  const g = createFallbackGate({ rpm: 300, burst: 20, dailyCap: 216_000, perClientRpm: 60, perClientBurst: 60 })
  let now = T0
  expect(g.take("cloud", 20, now).ok).toBe(true)
  const queue: { ms: number; done: () => void }[] = []
  const wait = (ms: number) => new Promise<void>(done => queue.push({ ms, done }))
  const request = () => takeWithGrace(g, { ip: "gpt", directory: true }, 1, () => false, wait, () => now)
  const calls = Array.from({ length: 10 }, request)
  expect(queue).toHaveLength(10)
  for (const [i, item] of queue.entries()) {
    expect(item.ms).toBeLessThanOrEqual(2000)
    now = T0 + item.ms
    expect(g.take("cloud", 1, now).ok).toBe(false)
    item.done()
    expect((await calls[i]).ok).toBe(true)
    expect(g.used(now)).toBe(21 + i)
  }
  expect(g.take("cloud", 1, T0 + 2200).ok).toBe(true)
  expect(g.used(T0 + 2200)).toBe(31)
})

it("lets an ordinary caller wait through a directory burst without dispatching twice", async () => {
  const g = gate({ rpm: 300, burst: 20, dailyCap: 216_000, perClientRpm: 60, perClientBurst: 60 })
  let now = T0
  g.take("cloud", 20, now)
  let resume!: () => void
  const directory = takeWithGrace(g, { ip: "gpt", directory: true }, 8, () => false,
    () => new Promise<void>(done => { resume = done }), () => now)
  const ordinary = await takeWithGrace(g, "cloud", 1, () => false, async ms => {
    now += ms
    if (now - T0 >= 1602) { resume(); await directory }
  }, () => now)
  expect(ordinary.ok).toBe(true)
  expect((await directory).ok).toBe(true)
  expect(now - T0).toBeLessThanOrEqual(3000)
  expect(g.used(now)).toBe(29)
})

it("releases the ordinary reservation on disconnect without charging or starving the next caller", async () => {
  const g = gate({ rpm: 60, burst: 1, perClientRpm: 0, dailyCap: 10 })
  let now = T0
  g.take("cloud", 1, now)
  const result = await takeWithGrace(g, "user", 1, () => true, async ms => {
    now += ms
    expect(g.take("fresh", 1, now).ok).toBe(false)
  }, () => now)
  expect(result).toMatchObject({ scope: "minute" })
  expect(now - T0).toBe(1000)
  expect(g.used(now)).toBe(1)
  expect(g.take("fresh", 1, now).ok).toBe(true)
})

it("does not hold an ordinary caller past three seconds", async () => {
  const g = gate({ rpm: 60, burst: 4, perClientRpm: 0 })
  g.take("cloud", 4, T0)
  const wait = async () => { throw new Error("must not wait for four refills") }
  const result = await takeWithGrace(g, "user", 4, () => false, wait, () => T0)
  expect(result).toMatchObject({ scope: "minute", retryAfterSec: 4 })
})

it("protects ordinary refills in arrival order at 300 RPM, even with traffic between wakes", async () => {
  const g = gate({ rpm: 300, burst: 20, perClientRpm: 0 })
  let now = T0
  g.take("first", 20, now)
  const waiting: { ms: number; wake: () => void }[] = []
  const wait = (ms: number) => new Promise<void>(wake => waiting.push({ ms, wake }))
  const calls = Array.from({ length: 5 }, (_, i) => takeWithGrace(g, String(i), 1, () => false, wait, () => now))
  for (const [i, item] of waiting.entries()) {
    expect(item.ms).toBeLessThanOrEqual((i + 1) * 200 + 2)
    now = T0 + item.ms
    expect(g.take("fresh", 1, now).ok).toBe(false)
    item.wake()
    expect((await calls[i]).ok).toBe(true)
  }
  expect(g.used(now)).toBe(0) // Disabled daily cap.
  expect(g.take("fresh", 1, T0 + 1201).ok).toBe(true)
})

it("returns only the shared minute token on a local hit and retains client and daily accounting", () => {
  const g = gate({ rpm: 300, burst: 1, perClientRpm: 1, perClientBurst: 1, dailyCap: 2 })
  expect(g.take("a", 1, T0).ok).toBe(true)
  g.refundCachedCall()
  expect(g.take("a", 1, T0)).toMatchObject({ scope: "client" })
  expect(g.take("b", 1, T0).ok).toBe(true)
  g.refundCachedCall()
  expect(g.take("c", 1, T0)).toMatchObject({ scope: "daily" })
  expect(g.used(T0)).toBe(2)
})

it("rechecks client quota after waiting and never spends the same refill twice", async () => {
  const g = gate({ rpm: 300, burst: 1, perClientRpm: 1, perClientBurst: 1, dailyCap: 5 })
  g.take("fill", 1, T0)
  let now = T0
  const verdict = await takeWithGrace(g, "user", 1, () => false, async ms => {
    now += ms
    expect(g.take("user", 1, now, true).ok).toBe(true)
  }, () => now)
  expect(verdict).toMatchObject({ scope: "client" })
  expect(g.used(now)).toBe(2)
  expect(g.take("next", 1, now)).toMatchObject({ scope: "minute" })
})
