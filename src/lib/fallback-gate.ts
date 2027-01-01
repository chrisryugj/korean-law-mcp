/**
 * 서버 LAW_OC 폴백 게이트 — 자체 키 없는 요청이 서버 키를 얼마나 쓸 수 있는지 판정한다.
 *
 * 세 단계를 차례로 본다:
 *   1. 클라이언트(접속 IP)별 몫 — FALLBACK_PER_IP_RPM. 0 이면 끈다
 *   2. 전원 공유 분당 토큰버킷 — FALLBACK_RATE_LIMIT_RPM
 *   3. 롤링 24시간 총량 — FALLBACK_DAILY_CAP
 *
 * 1 이 없던 때는 한 클라이언트가 공유 버킷을 혼자 비울 수 있었다. 2026-11-17 13:33 KST 실측:
 * IP 하나(omp/18.22.0)가 1분에 POST 1,146건을 보내 공유 몫(분당 240)을 다 쓰고, 같은 분의 다른 무키
 * 사용자도 429 를 받았다. 같은 날 claude.ai·OpenAI 의 egress IP 는 IP 하나당 분당 최대 36·56건이었다.
 *
 * 1 이 거부하면 공유 토큰을 건드리지 않고, 2·3 이 거부하면 1 에서 뺀 몫을 돌려준다.
 *
 * 1 앞에 클라이언트별 24시간 몫(FALLBACK_PER_IP_DAILY)도 본다. 분당 몫만으로는 한 IP 가 분당 60건을
 * 하루 내내 보내면 일일 총량을 혼자 다 쓴다. 2026-11-30 실측: 일일 총량 43,200 이 17시간 만에 차서
 * 키 없는 호출이 전부 429. 사용자 여럿이 같은 IP 로 오는 공용 출구(claude.ai 커넥터)는 isShared 로 빼고
 * 세기만 한다. 통과한 호출만 센다.
 */

import { createDailyCap, createKeyedTokenBuckets, createTokenBucket } from "./rate-limit.js"

export interface FallbackGateOptions {
  rpm: number
  burst: number
  dailyCap: number
  perClientRpm: number
  perClientBurst: number
  /** 클라이언트별 24시간 허용량. 0 이면 끔 */
  perClientDaily?: number
  /** 공용 출구 IP 판정. 참이면 클라이언트별 24시간 몫을 적용하지 않는다(세기는 한다) */
  isShared?: (client: string) => boolean
  /** 세는 클라이언트 수 상한 */
  maxClients?: number
}

export type FallbackScope = "client" | "client-daily" | "minute" | "daily"

export type FallbackVerdict =
  | { ok: true }
  | { ok: false; scope: FallbackScope; retryAfterSec: number }
  /** 켜진 한도의 용량(maxBatch)보다 큰 배치. 기다려도 통과하지 못하므로 재시도 초가 없다 */
  | { ok: false; scope: "batch"; calls: number; maxBatch: number }

interface Ticket { count: number }

export interface FallbackGate {
  refundCachedCall(): void
  enqueue(count: number): { ticket: Ticket; delay: () => number; leave: () => void } | undefined
  /** n = 이 요청이 소모하는 tools/call 개수 (배치는 개수만큼 서버 키를 쓴다) */
  take(client: string, n: number, now?: number, redeem?: boolean | Ticket): FallbackVerdict
  holdRefill(n: number, now: number): { ms: number; release: () => void } | undefined
  used(now?: number): number
  sweep(now?: number): void
  /** 24시간 창 안에서 서버 키를 많이 쓴 클라이언트 (많은 순) */
  top(n: number, now?: number): Array<{ client: string; count: number; shared: boolean }>
}

export function createFallbackGate(opts: FallbackGateOptions): FallbackGate {
  const perClient = createKeyedTokenBuckets(opts.perClientRpm, opts.perClientBurst)
  const minute = createTokenBucket(opts.rpm, opts.burst)
  // A directory call cannot bring its own key. Protect its next refill only
  // while waiting. Limit priority to 20% of sustained refills under contention.
  const maxHeld = Math.min(10, opts.burst, Math.floor(opts.rpm / 30))
  const priority = createTokenBucket(opts.rpm / 5, maxHeld)
  let held = 0
  const queue = new Set<Ticket>()
  function aheadOf(ticket?: Ticket): number {
    let ahead = held
    for (const entry of queue) {
      if (entry === ticket) break
      ahead += entry.count
    }
    return ahead
  }
  const day = createDailyCap(opts.dailyCap)
  const perDay = opts.perClientDaily ?? 0
  const isShared = opts.isShared ?? (() => false)
  const maxClients = opts.maxClients ?? 50_000
  const used = new Map<string, { count: number; resetAt: number }>()
  const usage = (client: string, now: number) => {
    const u = used.get(client)
    return u && now < u.resetAt ? u : undefined
  }
  // 켜진 버킷·총량의 용량. 이보다 큰 배치는 몫이 다 차 있어도 통과하지 못한다 (rpm 0 은 폴백 꺼짐이라 뺀다)
  const capacity = Math.min(
    opts.perClientRpm > 0 ? opts.perClientBurst : Infinity,
    opts.rpm > 0 ? opts.burst : Infinity,
    opts.dailyCap > 0 ? opts.dailyCap : Infinity,
  )

  return {
    refundCachedCall: minute.refund,
    enqueue(count) {
      if (queue.size >= 16 || opts.rpm <= 0) return
      const ticket = { count }
      queue.add(ticket)
      return {
        ticket,
        delay: () => minute.waitMs(aheadOf(ticket) + count),
        leave: () => queue.delete(ticket),
      }
    },
    holdRefill(n, now) {
      if (held + n > maxHeld || !priority.take(n, now).ok) return
      held += n
      return { ms: Math.min(2000, Math.ceil(held * 60_000 / opts.rpm) + 2), release: () => { held -= n } }
    },
    take(client, n, now = Date.now(), redeem = false) {
      const maxBatch = Math.min(capacity, perDay > 0 && !isShared(client) ? perDay : Infinity)
      if (n > maxBatch) return { ok: false, scope: "batch", calls: n, maxBatch }
      const today = usage(client, now)
      if (perDay > 0 && (today?.count ?? 0) + n > perDay && !isShared(client)) {
        const resetAt = today?.resetAt ?? now + 86_400_000
        return { ok: false, scope: "client-daily", retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)) }
      }
      const mine = perClient.take(client, n, now)
      if (!mine.ok) return { ok: false, scope: "client", retryAfterSec: mine.retryAfterSec }
      const shared = minute.take(n, now, redeem === true ? 0 : aheadOf(redeem || undefined))
      if (!shared.ok) {
        perClient.refund(client, n)
        return { ok: false, scope: "minute", retryAfterSec: shared.retryAfterSec }
      }
      // 분당 게이트를 통과한 요청만 일일 총량을 소모한다 (거부분 낭비 방지)
      const daily = day.take(n, now)
      if (!daily.ok) {
        perClient.refund(client, n)
        return { ok: false, scope: "daily", retryAfterSec: daily.retryAfterSec }
      }
      if (today) today.count += n
      else {
        if (used.size >= maxClients) used.delete(used.keys().next().value as string)
        used.delete(client)
        used.set(client, { count: n, resetAt: now + 86_400_000 })
      }
      return { ok: true }
    },
    used: day.used,
    sweep(now = Date.now()) {
      perClient.sweep(now)
      for (const [client, u] of used) if (now >= u.resetAt) used.delete(client)
    },
    top(n, now = Date.now()) {
      return [...used].filter(([, u]) => now < u.resetAt).sort((a, b) => b[1].count - a[1].count).slice(0, n)
        .map(([client, u]) => ({ client, count: u.count, shared: isShared(client) }))
    },
  }
}

/** Wait only for shared refills. No SDK work has started yet. */
export async function takeWithGrace(
  gate: FallbackGate, client: string | { ip: string; directory: boolean }, count: number, disconnected: () => boolean,
  wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
  now = Date.now,
): Promise<FallbackVerdict> {
  const ip = typeof client === "string" ? client : client.ip
  const first = gate.take(ip, count, now())
  if (first.ok || first.scope !== "minute") return first
  // The ordinary retry pool may already be full. Reservations have their own
  // bound (at most 10 calls and 2 seconds), and never grant a token by themselves.
  if (typeof client !== "string" && client.directory) {
    const hold = gate.holdRefill(count, now())
    if (hold) {
      try {
        await wait(hold.ms)
        return disconnected() ? first : gate.take(ip, count, now(), true)
      } finally {
        hold.release()
      }
    }
  }
  // Reserve only the refills ahead of this caller. A ticket is not a grant:
  // check all quotas again after a wake, including any new directory holds.
  if (first.retryAfterSec > 3) return first
  const slot = gate.enqueue(count)
  if (!slot) return first
  const deadline = now() + 3000
  try {
    let verdict: FallbackVerdict = first
    while (!verdict.ok && verdict.scope === "minute") {
      const delay = Math.max(10, slot.delay())
      if (now() + delay > deadline) break
      await wait(delay)
      if (disconnected()) break
      verdict = gate.take(ip, count, now(), slot.ticket)
    }
    return verdict
  } finally {
    slot.leave()
  }
}

/** 키는 없어도 된다(커넥터·디렉터리 안내와 같은 말). 기다리면 풀리는 경우에는 기다리라는 말을 앞에 두고 키는 선택으로만 적는다 */
const OWN_KEY = "No API key is required. Heavy users may optionally send their own free key (https://open.law.go.kr) in the 'apiKey' header."

/** 429 본문 메시지. 에이전트가 읽고 사용자에게 옮길 수 있게 원인과 할 일을 같이 적는다 */
export function fallbackDeniedMessage(verdict: Extract<FallbackVerdict, { ok: false }>, perClientRpm: number, perClientDaily = 0): string {
  if (verdict.scope === "batch") {
    return `This request has ${verdict.calls} tool calls, more than the shared API key accepts in one request (at most ${verdict.maxBatch}). Waiting will not help: split the batch into requests of at most ${verdict.maxBatch} calls. ${OWN_KEY}`
  }
  if (verdict.scope === "client-daily") {
    return `This client used its daily share of the shared API key (${perClientDaily} tool calls per 24h per client). Retry in ${verdict.retryAfterSec}s. ${OWN_KEY}`
  }
  if (verdict.scope === "daily") return `Shared API daily cap reached. Retry in ${verdict.retryAfterSec}s. ${OWN_KEY}`
  if (verdict.scope === "client") {
    return `This client exceeded its share of the shared API key (${perClientRpm} tool calls/min per client). Slow down and retry in ${verdict.retryAfterSec}s. ${OWN_KEY}`
  }
  return `Shared API quota exceeded. Retry in ${verdict.retryAfterSec}s. ${OWN_KEY}`
}
