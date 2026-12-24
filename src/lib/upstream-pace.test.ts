import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LawApiClient } from "./api-client.js"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { runWithRequestContext } from "./session-state.js"
import { noteAccessRestriction, resetUpstreamCircuit } from "./upstream-circuit.js"
import { UpstreamUnavailableError } from "./upstream-miss.js"
import { createUpstreamPacer, MAX_WAIT_MS, setUpstreamPacer } from "./upstream-pace.js"
import { searchDecisions } from "../tools/unified-decisions.js"

const LAW = "https://www.law.go.kr/DRF/lawSearch.do?target=law"
const ok = () => new Response("<LawSearch><totalCnt>1</totalCnt></LawSearch>", { status: 200 })

beforeEach(() => {
  vi.useFakeTimers({ now: 1_800_000_000_000 })
  vi.spyOn(console, "error").mockImplementation(() => {})
  resetUpstreamCircuit()
})
afterEach(() => {
  setUpstreamPacer(undefined)
  resetUpstreamCircuit()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("createUpstreamPacer", () => {
  /** 도착 시각 목록을 넣고 실제로 보낸 시각과 거절 수를 돌려준다 */
  const run = (arrivals: number[], rpm = 1000) => {
    const pacer = createUpstreamPacer(rpm)
    const sent: number[] = []
    let refused = 0
    for (const at of arrivals) {
      const wait = pacer.reserve(MAX_WAIT_MS, at)
      if (wait === undefined) refused++
      else {
        expect(wait).toBeLessThanOrEqual(MAX_WAIT_MS)
        sent.push(at + wait)
      }
    }
    let most = 0
    for (let from = 0, to = 0; to < sent.length; to++) {
      while (sent[to] - sent[from] >= 60_000) from++
      most = Math.max(most, to - from + 1)
    }
    return { sent, refused, most }
  }

  it("caps combined directory and cloud traffic at 1200 in every rolling minute", () => {
    const { most, refused } = run(Array.from({ length: 25_000 }, (_, i) => 1e12 + i * 12), 1200)
    expect(most).toBeLessThanOrEqual(1200)
    expect(refused).toBeGreaterThan(0)
  })

  it("분당 5,000건이 5분 동안 와도 어느 60초에도 1,000건을 넘기지 않는다", () => {
    const { sent, refused, most } = run(Array.from({ length: 25_000 }, (_, i) => 1e12 + i * 12))
    expect(most).toBeLessThanOrEqual(1000)
    expect(sent.length).toBeGreaterThan(4900)
    expect(refused).toBe(25_000 - sent.length)
  })

  it("쉬었다가 몰려도 넘기지 않고, 한도 아래면 하나도 거절하지 않는다", () => {
    const bursts = [0, 45_000, 60_000, 200_000].flatMap(t => Array.from({ length: 3000 }, () => 1e12 + t))
    expect(run(bursts).most).toBeLessThanOrEqual(1000)
    const steady = run(Array.from({ length: 4500 }, (_, i) => 1e12 + i * (60_000 / 900)))
    expect(steady.refused).toBe(0)
    expect(steady.sent.every((at, i) => at === 1e12 + i * (60_000 / 900))).toBe(true)
  })
})

describe("법제처로 나가는 요청", () => {
  it("자리가 날 때까지 기다렸다가 보낸다. 재시도도 자리를 쓴다", async () => {
    setUpstreamPacer(createUpstreamPacer(61, 1)) // 1초에 하나
    const at: number[] = []
    vi.stubGlobal("fetch", vi.fn(async () => {
      at.push(Date.now() - 1_800_000_000_000)
      return at.length === 1 ? new Response("", { status: 503 }) : ok()
    }))
    const all = Promise.all([fetchWithRetry(LAW, { retryDelay: 1 }), fetchWithRetry(LAW), fetchWithRetry(LAW)])
    await vi.advanceTimersByTimeAsync(5000)
    await all
    expect(at).toEqual([0, 1000, 2000, 3000])
  })

  it("차례가 너무 멀면 보내지 않고, 없다고 답하지 않는다", async () => {
    setUpstreamPacer({ reserve: () => undefined })
    const seen = vi.fn(async () => ok())
    vi.stubGlobal("fetch", seen)
    await expect(fetchWithRetry(LAW)).rejects.toBeInstanceOf(UpstreamUnavailableError)
    const res = await searchDecisions(new LawApiClient({ apiKey: "test" }), { domain: "precedent", query: "손해배상" } as never)
    expect(res.isError).toBe(true)
    expect(res.content[0].text).toContain("[UPSTREAM_NO_DATA]")
    expect(res.content[0].text).toContain("분당 한도")
    expect(res.content[0].text).not.toContain("NOT_FOUND")
    expect(seen).not.toHaveBeenCalled()
  })

  it("안티봇 우회 요청도 자리를 쓰고, 자리가 없으면 챌린지 페이지를 자료로 넘기지 않는다", async () => {
    const reserve = vi.fn().mockReturnValueOnce(0).mockReturnValue(undefined)
    setUpstreamPacer({ reserve })
    const seen = vi.fn(async () => new Response(`<script>var x={t:'/DRF/a',h:'b'},o:'c';location.assign(x)</script>`, { status: 200 }))
    vi.stubGlobal("fetch", seen)
    await expect(fetchWithRetry(LAW, { singleRecordLookup: true })).rejects.toThrow("분당 한도")
    expect(reserve).toHaveBeenCalledTimes(2)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it("기다리는 사이 접속이 막히면 보내지 않는다", async () => {
    setUpstreamPacer({ reserve: () => 2000 })
    const seen = vi.fn(async () => ok())
    vi.stubGlobal("fetch", seen)
    const result = expect(fetchWithRetry(LAW)).rejects.toThrow("접근을 제한")
    noteAccessRestriction("www.law.go.kr")
    await vi.advanceTimersByTimeAsync(2000)
    await result
    expect(seen).not.toHaveBeenCalled()
  })

  it("사용자가 끊으면 기다림을 끝내고 보내지 않는다", async () => {
    setUpstreamPacer({ reserve: () => 5000 })
    const seen = vi.fn(async () => ok())
    vi.stubGlobal("fetch", seen)
    const controller = new AbortController()
    const result = expect(runWithRequestContext({ signal: controller.signal }, () => fetchWithRetry(LAW))).rejects.toThrow()
    controller.abort()
    await result
    expect(vi.getTimerCount()).toBe(0)
    expect(seen).not.toHaveBeenCalled()
  })

  it("생활법령은 함께 제한하고 법제처가 아닌 곳은 제한하지 않는다", async () => {
    const reserve = vi.fn(() => 0)
    setUpstreamPacer({ reserve })
    vi.stubGlobal("fetch", vi.fn(async () => ok()))
    await fetchWithRetry("https://open.easylaw.go.kr/api/x")
    expect(reserve).toHaveBeenCalledTimes(1)
    await fetchWithRetry("https://taxlaw.nts.go.kr/action.do")
    await fetchWithRetry("https://notlaw.go.kr/")
    expect(reserve).toHaveBeenCalledTimes(1)
  })

  it("1분마다 보낸 양을 한 줄 남긴다", async () => {
    setUpstreamPacer({ reserve: () => 0 })
    vi.stubGlobal("fetch", vi.fn(async () => ok()))
    vi.setSystemTime(Date.now() + 60_000) // 앞 시험의 합계를 비운다
    for (let i = 0; i < 3; i++) await fetchWithRetry(LAW)
    const log = vi.mocked(console.error)
    log.mockClear()
    vi.setSystemTime(Date.now() + 60_000)
    await fetchWithRetry(LAW)
    expect(log).toHaveBeenCalledTimes(1)
    expect(log.mock.calls[0][0]).toContain("전송 3건")
  })
})
