/**
 * 접속이 막힌 업스트림을 잠깐 쉬게 하는 차단기.
 *
 * 2026-12-23 법제처가 운영 서버의 연결을 받지 않는 동안 도구 호출마다 10초씩 네 번 다시 두드려
 * 답까지 40초가 넘게 걸렸고, 분당 천 번이 넘는 접속 시도가 막힌 주소로 계속 나갔다(#248).
 * 연결 자체가 잇따라 실패한 호스트는 OPEN_MS 동안 바로 실패로 답하고, 그 뒤 한 요청만 보내 살아났는지 본다.
 *
 * 응답이 느린 것(시간 초과)은 치지 않는다. 무거운 조회 하나가 다른 조회까지 막으면 안 된다.
 */

import { UpstreamUnavailableError } from "./upstream-miss.js"

const CONNECT_CODES = new Set(["UND_ERR_CONNECT_TIMEOUT", "ETIMEDOUT", "ECONNREFUSED", "EHOSTUNREACH", "ENETUNREACH"])
/** 도구 호출 하나(최대 4회 시도)만으로는 열리지 않게 5 */
const OPEN_AFTER = 5
export const OPEN_MS = 15_000

const restrictedUntil = new Map<string, number>()
const ACCESS_PAUSE_MS = 60_000

/** The agency can return an explicit IP denial as HTTP 200. Only a successful
 * recovery probe may clear it, never a response already in flight. */
export function noteAccessRestriction(host: string, now = Date.now()): void {
  restrictedUntil.set(host, now + ACCESS_PAUSE_MS)
}

export function clearAccessRestriction(host: string, probeUntil: number): void {
  if (restrictedUntil.get(host) === probeUntil) restrictedUntil.delete(host)
}

const hosts = new Map<string, { failures: number; openUntil: number }>()

/** 차단 중이면 던진다. 쉬는 시간이 끝났으면 이 요청 하나만 통과시키고 나머지는 결과가 나올 때까지 계속 막는다 */
export function assertUpstreamReachable(host: string, now = Date.now()): number | undefined {
  const until = restrictedUntil.get(host)
  if (until !== undefined) {
    if (now < until) {
      throw new UpstreamUnavailableError("법제처에서 접근을 제한해 조회를 잠시 중단했습니다. 자료의 유무를 확인하지 못했습니다.")
    }
    const probeUntil = now + ACCESS_PAUSE_MS
    restrictedUntil.set(host, probeUntil)
    return probeUntil
  }
  const state = hosts.get(host)
  if (!state || state.failures < OPEN_AFTER) return
  if (now < state.openUntil) {
    throw new UpstreamUnavailableError(`${host} 에 접속되지 않습니다(연결 ${state.failures}회 연속 실패). 자료가 있는지 확인하지 못했습니다.`)
  }
  state.openUntil = now + OPEN_MS
}

export function noteUpstreamResponse(host: string): void {
  if ((hosts.get(host)?.failures ?? 0) >= OPEN_AFTER) console.error(`[upstream] ${host} 다시 연결됨`)
  hosts.delete(host)
}

/** fetch 오류가 연결 실패면 기록한다. undici 는 원인을 cause 에, 주소가 여럿이면 그 안의 errors 에 둔다 */
export function noteUpstreamFailure(host: string, error: unknown, now = Date.now()): void {
  const cause = (error as { cause?: { code?: unknown; errors?: Array<{ code?: unknown }> } } | null)?.cause
  const code = cause?.code ?? cause?.errors?.[0]?.code
  if (typeof code !== "string" || !CONNECT_CODES.has(code)) return
  const failures = (hosts.get(host)?.failures ?? 0) + 1
  hosts.set(host, { failures, openUntil: now + OPEN_MS })
  // 차단 중에는 호출마다 실패 줄이 남지 않으므로 시작과 끝(noteUpstreamResponse)을 한 줄씩 남긴다
  if (failures === OPEN_AFTER) console.error(`[upstream] ${host} 연결 ${failures}회 연속 실패(${code}): ${OPEN_MS / 1000}초마다 한 번씩만 확인`)
}

/** 테스트 전용 */
export function resetUpstreamCircuit(): void {
  hosts.clear()
  restrictedUntil.clear()
}
