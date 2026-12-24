/**
 * 법제처로 나가는 요청의 속도 제한 (프로세스 전체 합계).
 *
 * 2026-12-24 법제처가 서버 부하를 이유로 운영 서버 IP 를 막았다. 폴백 게이트(fallback-gate.ts)는 서버 키를 쓴
 * 도구 호출만 제한해서, 자체 키 호출과 도구 하나가 내는 여러 요청·재시도는 상한이 없었다. 여기서는 키와 도구를
 * 가리지 않고 실제로 나가는 HTTP 요청마다 자리를 하나씩 준다.
 *
 * 어느 60초를 잘라도 rpm 건을 넘지 않는다: 한꺼번에 보낼 수 있는 수(burst)를 뺀 나머지를 1분에 고르게 나눈다.
 * 자리가 없으면 차례를 기다리고, MAX_WAIT_MS 안에 차례가 오지 않으면 보내지 않고 실패로 답한다.
 */

import { requestCancelledError } from "./session-state.js"
import { UpstreamUnavailableError } from "./upstream-miss.js"

/** 상한을 계속 넘는 동안에는 길게 기다려도 보낼 수 있는 양이 같다. 10초로 두었을 때 조회마다 10초씩 늦어졌다(2026-12-24) */
export const MAX_WAIT_MS = 5_000

export class UpstreamQueueFullError extends UpstreamUnavailableError {}

interface UpstreamPacer {
  acquire(maxWaitMs: number, signal?: AbortSignal): Promise<boolean | undefined>
}

export function createUpstreamPacer(rpm: number, burst = Math.max(1, Math.floor(rpm / 50))) {
  const interval = 60_000 / Math.max(1, rpm - burst)
  const slack = (burst - 1) * interval
  let next = 0
  const delay = (now: number, ahead = 0) => Math.max(0, next + ahead * interval - slack - now)
  function reserve(maxWaitMs: number, now = Date.now()) {
    const wait = delay(now)
    if (wait > maxWaitMs) return undefined
    next = Math.max(next, now) + interval
    return wait
  }

  // Charge at dispatch. One timer owns the next refill, so cancellation
  // removes only the waiter and delayed timers cannot release a backlog.
  const queue = new Set<{ deadline: number; finish: (sent: boolean) => void }>()
  let timer: ReturnType<typeof setTimeout> | undefined
  function drain() {
    timer = undefined
    for (const entry of queue) {
      const now = Date.now()
      const wait = Math.ceil(delay(now))
      if (now + wait > entry.deadline) entry.finish(false)
      else if (wait > 0) {
        timer = setTimeout(drain, wait)
        break
      } else {
        reserve(0, now)
        entry.finish(true)
      }
    }
  }

  async function acquire(maxWaitMs: number, signal?: AbortSignal): Promise<boolean | undefined> {
    if (signal?.aborted) throw requestCancelledError(signal.reason)
    const now = Date.now()
    if (Math.ceil(delay(now, queue.size)) > maxWaitMs) return undefined
    if (!queue.size && reserve(0, now) === 0) return false
    return new Promise((resolve, reject) => {
      const onAbort = () => {
        queue.delete(entry)
        if (!queue.size) {
          clearTimeout(timer)
          timer = undefined
        }
        reject(requestCancelledError(signal?.reason))
      }
      const entry = {
        deadline: now + maxWaitMs,
        finish(sent: boolean) {
          queue.delete(entry)
          signal?.removeEventListener("abort", onAbort)
          resolve(sent ? true : undefined)
        },
      }
      queue.add(entry)
      signal?.addEventListener("abort", onAbort, { once: true })
      if (!timer) drain()
    })
  }
  return { reserve, acquire }
}

/** 0 이나 빈 값이면 제한하지 않는다 */
const RPM = Number(process.env.LAW_UPSTREAM_RPM) || 0
let pacer: UpstreamPacer | undefined = RPM > 0 ? createUpstreamPacer(RPM) : undefined

/** 테스트 전용 */
export function setUpstreamPacer(next: UpstreamPacer | undefined): void {
  pacer = next
}

function isAgencyHost(url: string): boolean {
  try {
    return /(^|\.)(easy)?law\.go\.kr$/i.test(new URL(url).hostname)
  } catch {
    return false
  }
}

// 1분마다 실제로 보낸 양을 한 줄 남긴다. 법제처와 허용량을 맞출 때 근거로 쓴다
let minute = 0
let sent = 0
let waited = 0
let refused = 0
let reused = 0
function record(kind: "sent" | "waited" | "refused" | "reused", now = Date.now()): void {
  const current = Math.floor(now / 60_000)
  if (current !== minute) {
    if (sent + refused + reused > 0) console.error(`[upstream] 법제처 요청 1분 합계: 전송 ${sent}건(대기 ${waited}건) · 한도 초과로 보내지 않음 ${refused}건 · 받아 둔 응답 사용 ${reused}건`)
    minute = current
    sent = waited = refused = reused = 0
  }
  if (kind === "refused") refused++
  else if (kind === "reused") reused++
  else {
    sent++
    if (kind === "waited") waited++
  }
}

export function noteReused(): void {
  record("reused")
}

/** 법제처로 요청을 보내기 직전에 부른다. 기다렸으면 true. 다른 호스트와 제한이 꺼진 경우는 바로 돌아온다 */
export async function waitForUpstreamSlot(url: string, signal?: AbortSignal, maxWaitMs = MAX_WAIT_MS): Promise<boolean> {
  if (!pacer || !isAgencyHost(url)) return false
  const waited = await pacer.acquire(Math.min(MAX_WAIT_MS, maxWaitMs), signal)
  if (waited === undefined) {
    record("refused")
    throw new UpstreamQueueFullError("법제처로 보내는 요청이 많아 이 서버의 분당 한도에 이르렀습니다. 이번 조회는 보내지 않았고 자료가 있는지 확인하지 못했습니다. 1분쯤 뒤 다시 조회하세요.")
  }
  record(waited ? "waited" : "sent")
  return waited
}
