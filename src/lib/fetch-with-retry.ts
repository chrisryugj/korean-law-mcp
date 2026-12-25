/**
 * Fetch with retry and timeout
 * - Exponential backoff for 429, 503, 504
 * - AbortController for timeout
 */

import { AgencyInputError, checkAgencyUrl } from "./agency-input.js"
import { followLawAntibot } from "./law-antibot.js"
import { ExecutionLimitError } from "./execution-limits.js"
import { classifyOkBody, MISS_CONFIRM_DELAY_MS, UpstreamRecordMissingError, UpstreamUnavailableError } from "./upstream-miss.js"
import { clearAccessRestriction, noteAccessRestriction, assertUpstreamReachable, noteUpstreamFailure, noteUpstreamResponse } from "./upstream-circuit.js"
import { noteReused, waitForUpstreamSlot } from "./upstream-pace.js"
import { joinResponseFill, keepResponse, reuseResponse } from "./response-cache.js"
import { BODY_IDLE_TIMEOUT_MS, UpstreamBodyStallError } from "./response-body.js"
import { combineAbortSignals, getRequestSignal, requestCancelledError, requestContext, runWithRequestContext, throwIfRequestCancelled } from "./session-state.js"
import { bindResponseContext } from "./response-body-context.js"

/**
 * URL에서 민감 정보(API 키) 마스킹 — 에러 메시지/로그 노출 방지.
 * 법제처 API는 ?OC=KEY 쿼리 파라미터로 키를 받으므로 해당 값만 *** 처리.
 * 추가 방어로 일반적인 키 파라미터 이름들도 마스킹.
 */
export function maskSensitiveUrl(url: string): string {
  if (!url) return url
  return url.replace(/([?&](?:oc|apikey|api_key|authkey|auth_key|key)=)[^&]+/gi, "$1***")
}

/** 서버 로그용: 주소는 호스트만 남긴다. 검색어가 주소(query=…)에 실려 있어, 그대로 적으면 처리방침과 달리 로그에 남는다 */
function hostOnly(message: string): string {
  return message.replace(/https?:\/\/([^\s/?#]+)\S*/gi, "$1")
}

/**
 * 도구 출력 전체에서 API 키를 가린다(tool-registry 최종 게이트 전용).
 * 법제처 검색 응답의 상세링크(판례상세링크 등)에는 그 요청에 쓴 OC 가 그대로 실려 오고,
 * 여러 렌더러가 그 링크를 출력했다. 무키 요청이면 서버 LAW_OC 가 노출돼 폴백 한도를
 * 우회할 수 있었다(2026-09-23 리뷰 C5, 실측 `링크: /DRF/lawService.do?OC=…`).
 * 링크가 `&amp;` 로 인코딩된 모양은 maskSensitiveUrl 의 [?&] 앞자리 조건을 비껴가므로,
 * 영숫자가 아닌 문자 뒤의 키 파라미터를 모두 잡는다. 알려진 키 값(8자 이상)은 형태와
 * 무관하게 한 번 더 지운다.
 */
export function maskKeysInText(text: string, knownKeys: Array<string | undefined> = []): string {
  // 값은 키에 쓰이는 문자만 잡는다. [^&\s]+ 로 두면 "OC=abc)입니다" 의 ")입니다" 까지 삼켰다(독립 리뷰)
  let out = text.replace(/(^|[^A-Za-z0-9_])(oc|apikey|api_key|authkey|auth_key)=([A-Za-z0-9._@%+-]+)/gi, "$1$2=***")
  for (const key of knownKeys) {
    if (key && key.length >= 8) out = out.split(key).join("***")
  }
  return out
}

export interface FetchWithRetryOptions extends RequestInit {
  /** Request timeout in ms (default: 30000) */
  timeout?: number
  /**
   * 재시도를 포함한 전체 시간 한도 ms (기본 45000). 시도마다 timeout 을 새로 주면 업스트림이
   * 매달릴 때 4회×30초+백오프로 약 122초가 걸려, 60초에 포기하는 MCP 클라이언트가 오류
   * 문구 없이 끊겼다(2026-09-23 리뷰 A6). 뒤 시도는 남은 시간만 받고, 모자라면 재시도하지 않는다.
   */
  deadline?: number
  /** Max retry attempts (default: 3) */
  retries?: number
  /** Base delay for exponential backoff in ms (default: 300 — DEFAULT_RETRY_DELAY 참조) */
  retryDelay?: number
  /** HTTP status codes to retry on (default: [429, 503, 504]) */
  retryOn?: number[]
  /**
   * 정상 응답이 HTML인 요청(예: DRF type=HTML — lsHistory 연혁 목록)에 true.
   * 기본(false)은 "200인데 HTML = 점검 페이지"로 보고 재시도하는데, HTML이
   * 정상인 엔드포인트에선 매 호출이 재시도 소진 + 지연(요청 4배 증폭)이 된다.
   * true여도 빈 본문은 여전히 일시 장애로 재시도한다.
   */
  allowHtmlBody?: boolean
  /**
   * DRF `lawService.do` 단건 조회처럼 **미스가 빈 본문/안내 페이지로 오는** 경로에 true.
   * 이런 곳에서 사다리를 끝까지 태워봐야 같은 답이 돌아온다(실측: prec/JSON 미스는
   * 0바이트 5/5 상시). 확인 재시도 1회 후에도 같으면 `UpstreamRecordMissingError`로
   * 표면화한다. 미스가 정상 봉투로 오는 검색(`lawSearch.do`) 계열에는 켜지 말 것 —
   * 거기서의 빈 본문은 진짜 일시 장애이므로 기존 사다리가 방어 역할을 한다.
   */
  singleRecordLookup?: boolean
}

const DEFAULT_TIMEOUT = 30000
const DEFAULT_DEADLINE = 45000
/** 이보다 짧게 남으면 새 시도를 시작하지 않는다 (왕복 p50 0.4~1.1초) */
const MIN_ATTEMPT_MS = 1500
const DEFAULT_RETRIES = 3
/**
 * 지수 백오프 base. 업스트림 왕복은 검색 ~0.45초 / 단건 조회 ~0.9초인데(04_qa_verification.md
 * §2.1·§3.2), 기존 1,000ms base는 1·2·4초 대기로 왕복의 6~8배를 태웠다. 300ms면 마지막
 * 시도까지의 벽시계가 ~4.6초로 레포가 기록한 버스트 404의 "수초 내 자연 회복"(api-client.ts)
 * 구간을 여전히 덮으면서, 대기가 왕복을 압도하지 않는다. 재시도 횟수·retryOn은 그대로다.
 */
const DEFAULT_RETRY_DELAY = 300
const DEFAULT_RETRY_ON = [429, 503, 504]

// 법제처 OPEN API가 Node 기본 UA(undici)를 봇으로 분류해 거부하므로
// 일반 브라우저 UA로 호출. LAW_USER_AGENT 환경변수로 override 가능.
const DEFAULT_USER_AGENT =
  process.env.LAW_USER_AGENT ||
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"

// 법제처 OPEN API는 Referer 헤더가 없으면 OC 키가 유효해도
// "사용자 정보 검증에 실패하였습니다 (정확한 서버장비의 IP주소 및 도메인주소를 등록해 주세요)"
// XML을 반환한다. 메시지는 IP/도메인 등록 문제로 오인되기 쉬우나 실제 원인은 Referer 누락이다.
// (브라우저 UA만으로는 통과하지 못하고 Referer가 결정적). LAW_REFERER 환경변수로 override 가능.
const DEFAULT_REFERER = process.env.LAW_REFERER || "https://www.law.go.kr/"

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ""
  }
}

// Referer를 붙일 법제처 계열 호스트 판별 (그 외 호스트엔 주입하지 않음).
function isLawGoKrHost(targetUrl: string): boolean {
  try {
    return /(^|\.)law\.go\.kr$/i.test(new URL(targetUrl).hostname)
  } catch {
    return false
  }
}

/**
 * undici 의 `fetch failed` 는 원인(cause)을 감춘 채 온다 — DNS 실패·TCP 리셋·연결 타임아웃·
 * TLS 검증 실패가 전부 같은 다섯 글자다. #78·#161 처럼 사용자에게 "fetch failed" 만 남으면
 * 리전 egress 드롭인지 법제처 점검인지 사후에 가를 수 없다(머신이 갈리면 서버 로그도 같이
 * 사라진다). cause 의 code·메시지와 대상 호스트를 붙여 표면화한다. 원본 메시지도 URL 을
 * 품을 수 있으므로 마스킹은 그대로 거친다.
 */
export function describeFetchError(error: Error, url: string): string {
  const cause = (error as { cause?: unknown }).cause
  if (error.message !== "fetch failed" || !(cause instanceof Error)) return maskSensitiveUrl(error.message)
  const code = (cause as { code?: unknown }).code
  const detail = [typeof code === "string" ? code : "", cause.message && cause.message !== code ? cause.message : ""]
    .filter(Boolean)
    .join(": ")
  const host = hostOf(url)
  return `fetch failed (${maskSensitiveUrl(detail || cause.name)})${host ? ` - ${host}` : ""}`
}

/**
 * Fetch with automatic retry and timeout
 */
export async function fetchWithRetry(
  url: string,
  options: FetchWithRetryOptions = {}
): Promise<Response> {
  checkAgencyUrl(url)
  const deadlineAt = Date.now() + (options.deadline ?? DEFAULT_DEADLINE)
  const reusable = !options.allowHtmlBody && (options.method ?? "GET") === "GET"
  if (!reusable) return fetchNetwork(url, options, deadlineAt)

  throwIfRequestCancelled()
  const signal = combineAbortSignals(options.signal ?? undefined, getRequestSignal())
  if (signal?.aborted) throw requestCancelledError(signal.reason)
  let kept = await reuseResponse(url)
  const fill = kept ? undefined : joinResponseFill(url, signal, deadlineAt - Date.now() - MIN_ATTEMPT_MS)
  if (fill?.ready) {
    await fill.ready
    kept = await reuseResponse(url)
  }
  if (kept) {
    noteReused()
    requestContext.getStore()?.budget?.noteCacheHit()
    return bindResponseContext(kept, signal, deadlineAt)
  }

  try {
    const response = await fetchNetwork(url, options, deadlineAt)
    if (response.status !== 200) {
      fill?.release?.()
      return response
    }
    return bindResponseContext(response, signal, deadlineAt, body => {
      if (body) void keepResponse(url, body).finally(fill?.release)
      else fill?.release?.()
    })
  } catch (error) {
    fill?.release?.()
    throw error
  }
}

async function fetchNetwork(url: string, options: FetchWithRetryOptions, deadlineAt: number): Promise<Response> {
  const {
    timeout = DEFAULT_TIMEOUT,
    deadline: _deadline,
    retries = DEFAULT_RETRIES,
    retryDelay = DEFAULT_RETRY_DELAY,
    retryOn = DEFAULT_RETRY_ON,
    allowHtmlBody = false,
    singleRecordLookup = false,
    signal: callerSignal,
    ...fetchOptions
  } = options
  const externalSignal = callerSignal ?? undefined

  let lastError: Error | null = null
  // 단건 조회의 미스 확정용: 빈 본문/HTML 관측 이력 (시도 순번과 무관)
  let sawBadBody = false
  const host = hostOf(url)
  /** 대기 뒤에도 한 번 더 시도할 시간이 남는가 */
  const hasTimeFor = (delayMs: number) => Date.now() + delayMs + MIN_ATTEMPT_MS <= deadlineAt
  let attempts = 0

  for (let attempt = 0; attempt <= retries; attempt++) {
    throwIfRequestCancelled()
    if (externalSignal?.aborted) throw requestCancelledError(externalSignal.reason)
    let probeUntil = assertUpstreamReachable(host)
    // 차례를 기다리는 사이 접속이 막혔을 수 있어 보내기 전에 다시 본다
    const queued = await waitForUpstreamSlot(url, combineAbortSignals(externalSignal, getRequestSignal()), deadlineAt - Date.now() - MIN_ATTEMPT_MS)
    if (queued && probeUntil === undefined) probeUntil = assertUpstreamReachable(host)
    attempts = attempt + 1
    const attemptTimeout = Math.max(1, Math.min(timeout, deadlineAt - Date.now()))
    const controller = new AbortController()
    let timedOut = false
    const timeoutId = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, attemptTimeout)
    const signal = combineAbortSignals(controller.signal, externalSignal, getRequestSignal())

    const headers = new Headers(fetchOptions.headers)
    if (!headers.has("user-agent")) headers.set("user-agent", DEFAULT_USER_AGENT)
    if (isLawGoKrHost(url)) {
      if (!headers.has("referer")) headers.set("referer", DEFAULT_REFERER)
      const agency = new URL(url)
      if (agency.pathname.startsWith("/DRF/")) {
        // Set after pacing on each attempt. This is independent of legal effective dates.
        headers.set("date", new Date().toUTCString())
        if (!headers.has("accept")) {
          switch (agency.searchParams.get("type")) {
            case "XML": headers.set("accept", "application/xml, text/xml;q=0.9, */*;q=0.1"); break
            case "JSON": headers.set("accept", "application/json, */*;q=0.1"); break
            case "HTML": headers.set("accept", "text/html, */*;q=0.1"); break
          }
        }
      }
    }

    try {
      // This is intentionally charged per *attempt*: retry and anti-bot work
      // must not turn one tool call into unbounded upstream activity.
      requestContext.getStore()?.budget?.consumeUpstreamRequest()
      let response = await fetch(url, {
        ...fetchOptions,
        headers,
        signal,
      })
      noteUpstreamResponse(host)

      // law.go.kr JS 안티봇 페이지(클라우드 IP에서 location.assign 리다이렉트) 우회.
      // 로컬/등록 IP에서는 no-op. Fly 등 클라우드 배포에서 UA/Referer로 안 뚫릴 때의 방어층.
      // 아래 재시도 판정보다 먼저 한다: 원본(200 챌린지 페이지)으로 판정하면 우회 홉이 받은 503·404 를
      // 재시도 없이 그대로 돌려준다.
      if (response.ok && isLawGoKrHost(url)) {
        try {
          const bypassed = await runWithRequestContext({ signal }, () => followLawAntibot(response, url, headers, attemptTimeout))
          if (bypassed) response = bypassed
        } catch (error) {
          // Cancellation and budget exhaustion must stop the request rather
          // than silently falling through to more work.
          // 본문 정지도 원본으로 진행하지 않는다: 같은 본문이라 판정 프로브에서 다시 20초를 멈춘다
          // 분당 한도로 보내지 못한 것도 마찬가지다. 원본은 자료가 아니라 챌린지 페이지다
          if (error instanceof AgencyInputError || error instanceof ExecutionLimitError || error instanceof UpstreamBodyStallError || error instanceof UpstreamUnavailableError || signal?.aborted) {
            void response.body?.cancel().catch(() => {})
            throw error
          }
          // 우회 실패 시 원본 응답으로 진행
        }
      }

      // Success or non-retryable error
      if (response.ok || !retryOn.includes(response.status)) {
        // 200인데 빈 본문/HTML이면 그대로 흘려보내지 않는다 — 파서가 "missing root element"로
        // 터지기 때문이다. 검색 계열에선 점검·과부하로 보고 재시도하고, 단건 조회에선
        // 아래 `singleRecordLookup` 분기가 확인 1회 뒤 미스로 확정한다.
        if (response.ok && (isLawGoKrHost(url) || attempt < retries || (singleRecordLookup && sawBadBody))) {
          const bad = await runWithRequestContext({ signal }, () => classifyOkBody(response, externalSignal, allowHtmlBody))
          if (probeUntil !== undefined && !bad) clearAccessRestriction(host, probeUntil)
          if ((attempt < retries || (singleRecordLookup && sawBadBody)) &&
            (bad === "empty" || (bad === "html" && !allowHtmlBody))) {
            // 단건 조회에서 이 본문은 대개 "그 레코드 없음"이다. 본문만으로는 미스와
            // 일시 장애를 가를 수 없으므로 짧게 한 번 더 확인하고, 같은 답이면 사다리를
            // 마저 태우지 않고 미스로 표면화한다(빈 결과를 성공으로 반환하지 않는다).
            // 판정 기준은 시도 순번이 아니라 "비정상 본문을 이미 봤는가"다 — 503·네트워크
            // 오류 뒤의 첫 빈 본문(관측 1회)이 미스로 확정되면 안 된다.
            if (singleRecordLookup && sawBadBody) {
              void response.body?.cancel().catch(() => {})
              throw new UpstreamRecordMissingError(maskSensitiveUrl(url), bad)
            }
            sawBadBody = true
            lastError = new Error(
              `법제처 API 비정상 응답(${bad === "empty" ? "빈 본문" : "HTML 페이지"}) - ${maskSensitiveUrl(url)}`
            )
            const delay = singleRecordLookup ? MISS_CONFIRM_DELAY_MS : getRetryDelay(response, retryDelay, attempt)
            // 다시 물을 시간이 없으면 이 응답으로 끝낸다. 호출부의 빈 본문/HTML 가드가 표면화한다.
            // classifyOkBody 는 복제본만 읽으므로 원본 본문은 그대로 남아 있다.
            if (!hasTimeFor(delay)) return bindResponseContext(response, externalSignal, deadlineAt)
            void response.body?.cancel().catch(() => {})
            await sleep(delay, combineAbortSignals(externalSignal, getRequestSignal()))
            continue
          }
        }
        return bindResponseContext(response, externalSignal, deadlineAt)
      }

      // Retryable error - check if we have retries left
      if (attempt < retries) {
        const delay = getRetryDelay(response, retryDelay, attempt)
        if (!hasTimeFor(delay)) return bindResponseContext(response, externalSignal, deadlineAt)
        // This response will never be returned to a caller. Dispose its body
        // before backoff so the connection can be reused, and let either MCP
        // item cancellation or HTTP disconnect interrupt the wait.
        void response.body?.cancel().catch(() => {})
        await sleep(delay, combineAbortSignals(externalSignal, getRequestSignal()))
        continue
      }

      // No retries left
      return bindResponseContext(response, externalSignal, deadlineAt)
    } catch (error) {
      clearTimeout(timeoutId)

      if (getRequestSignal()?.aborted || externalSignal?.aborted) {
        // 업스트림이 매달려 클라이언트가 먼저 떠난 경우에도 원인은 남긴다(#161 로그가 이 경로에선 안 찍혔다)
        if (lastError) console.error(`[upstream] 취소 전 ${attempts}회 시도 실패: ${hostOnly(lastError.message)}`)
        throw requestCancelledError(getRequestSignal()?.reason ?? externalSignal?.reason)
      }
      if (error instanceof AgencyInputError || error instanceof ExecutionLimitError) throw error
      // 확인 재시도까지 마친 미스 판정 — 네트워크 오류로 오인해 사다리를 다시 열면 안 된다.
      if (error instanceof UpstreamRecordMissingError) throw error
      if (error instanceof UpstreamUnavailableError) {
        if (isLawGoKrHost(url) && /접근\s*제한된\s*IP|IP\s*접근\s*제한/i.test(error.message)) {
          noteAccessRestriction(host)
        }
        console.error(`[upstream] ${hostOnly(error.message)} - ${host}`)
        throw error
      }
      noteUpstreamFailure(host, error)

      // Timeout or network error — URL에서 API 키 제거 후 에러 생성
      if (error instanceof Error) {
        if (error.name === "AbortError" && timedOut) {
          lastError = new Error(`Request timeout after ${attemptTimeout}ms for ${maskSensitiveUrl(url)}`)
        } else {
          // fetch 네이티브 에러 메시지에도 URL이 포함될 수 있음. `fetch failed` 는 cause 를 풀어 쓴다
          const described = describeFetchError(error, url)
          lastError = described !== error.message ? Object.assign(new Error(described), { cause: error }) : error
        }
      }

      // Retry on network errors
      if (attempt < retries) {
        const delay = getRetryDelay(null, retryDelay, attempt)
        if (!hasTimeFor(delay)) break
        // 본문이 멈췄던 시도 뒤에는 정지 창(20초)이 한 번 더 들어갈 시간이 있을 때만 다시 묻는다.
        // 아니면 다음 시도가 또 멈춰 전체 한도를 넘긴다(독립 리뷰 재현: 45초 한도에 61~80초).
        if (error instanceof UpstreamBodyStallError && !hasTimeFor(delay + BODY_IDLE_TIMEOUT_MS)) break
        try {
          await sleep(delay, combineAbortSignals(externalSignal, getRequestSignal()))
        } catch (cancelled) {
          if (lastError) console.error(`[upstream] 취소 전 ${attempts}회 시도 실패: ${hostOnly(lastError.message)}`)
          throw cancelled
        }
        continue
      }
    } finally {
      clearTimeout(timeoutId)
    }
  }

  // 재시도를 다 태우고도 못 붙은 건 서버 로그에 남긴다 — 사용자 보고(#161)만으로는 시각과
  // "fetch failed" 뿐이라, 같은 시각 서버가 본 원인 코드가 있어야 리전·업스트림을 가른다.
  if (lastError) console.error(`[upstream] ${attempts}회 시도 실패: ${hostOnly(lastError.message)}`)
  throw lastError || new Error("Request failed after retries")
}

/**
 * Retry-After 방어 상한. 값을 그대로 믿으면 업스트림 헤더 하나가 대기를 임의로
 * 늘린다(3600 → 1시간 sleep). 업스트림 왕복(≤1.1초)보다 충분히 크고, 도구
 * 타임아웃(DEFAULT_TIMEOUT 30초)과 같은 자리에서 자른다.
 */
const MAX_RETRY_AFTER_MS = 30_000

/** Retry-After 헤더 우선(상한 클램프), 없으면 exponential backoff + jitter */
function getRetryDelay(response: Response | null, retryDelay: number, attempt: number): number {
  if (response) {
    const retryAfter = response.headers.get("Retry-After")
    if (retryAfter) {
      const seconds = Number(retryAfter)
      if (!isNaN(seconds) && seconds > 0) {
        return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS)
      }
      // RFC 9110 §10.2.3: Retry-After 는 초 대신 HTTP-date 로도 온다
      // ("Wed, 21 Oct 2015 07:28:00 GMT"). 무시하면 300ms 백오프로 곧바로 다시 두드린다.
      if (isNaN(seconds)) {
        const untilMs = Date.parse(retryAfter) - Date.now()
        if (Number.isFinite(untilMs) && untilMs > 0) {
          return Math.min(untilMs, MAX_RETRY_AFTER_MS)
        }
      }
    }
  }
  const baseDelay = retryDelay * Math.pow(2, attempt)
  return baseDelay + Math.random() * baseDelay * 0.5
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return new Promise((resolve) => setTimeout(resolve, ms))
  if (signal.aborted) return Promise.reject(requestCancelledError(signal.reason))

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      signal.removeEventListener("abort", onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(timeoutId)
      signal.removeEventListener("abort", onAbort)
      reject(requestCancelledError(signal.reason))
    }
    signal.addEventListener("abort", onAbort, { once: true })
  })
}
