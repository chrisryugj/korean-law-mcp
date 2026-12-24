/**
 * 법제처 응답 원문의 재사용 (서버 전체).
 *
 * 2026-12-24 분당 1,000건 상한을 켜자 필요한 요청(분당 1,070~1,220건)이 상한을 넘어 조회마다 10초씩 기다리고
 * 일부는 실패했다. 도구 결과 캐시(cache.ts)는 500개라 분당 2,000건이 들어오는 서버에서는 금방 밀려난다.
 * 여기서는 나가는 요청의 응답을 압축해 바이트 상한 안에서 두고, 인증키만 다른 같은 조회에 다시 쓴다.
 *
 * 자료가 확실히 든 응답만 둔다. 0건·없음·인증 실패는 일시 장애나 그 키만의 사정일 수 있어 두지 않는다.
 */

import { gunzip, gzip } from "node:zlib"
import { promisify } from "node:util"
import { requestCancelledError } from "./session-state.js"

const TTL_MS = 60 * 60 * 1000
const zip = promisify(gzip)
const unzip = promisify(gunzip)

export interface ResponseCache {
  get(key: string, now?: number): Promise<Uint8Array | undefined>
  set(key: string, body: Uint8Array, now?: number): Promise<void>
  bytes(): number
}

export function createResponseCache(maxBytes: number): ResponseCache {
  const entries = new Map<string, { body: Buffer; expiresAt: number }>()
  let bytes = 0
  const drop = (key: string) => {
    bytes -= entries.get(key)?.body.byteLength ?? 0
    entries.delete(key)
  }
  return {
    async get(key, now = Date.now()) {
      const entry = entries.get(key)
      if (!entry) return undefined
      if (now >= entry.expiresAt) {
        drop(key)
        return undefined
      }
      // 최근에 쓴 것을 뒤로 보낸다. 자리가 모자라면 앞에서부터 지운다
      entries.delete(key)
      entries.set(key, entry)
      return unzip(entry.body)
    },
    async set(key, body, now = Date.now()) {
      const packed = await zip(body, { level: 1 })
      if (packed.byteLength > maxBytes / 8) return
      drop(key)
      entries.set(key, { body: packed, expiresAt: now + TTL_MS })
      bytes += packed.byteLength
      while (bytes > maxBytes) drop(entries.keys().next().value as string)
    },
    bytes: () => bytes,
  }
}

/** 0 이나 빈 값이면 쓰지 않는다 */
const MAX_MB = Number(process.env.LAW_RESPONSE_CACHE_MB) || 0
let cache = MAX_MB > 0 ? createResponseCache(MAX_MB * 1024 * 1024) : undefined

/** 테스트 전용 */
export function setResponseCache(next: ResponseCache | undefined): void {
  cache = next
}

/** 인증키를 뺀 주소. 재사용 대상(DRF 조회)이 아니거나 꺼져 있으면 undefined */
function keyOf(url: string): string | undefined {
  if (!cache) return undefined
  try {
    const parsed = new URL(url)
    if (!/(^|\.)law\.go\.kr$/i.test(parsed.hostname) || !parsed.pathname.startsWith("/DRF/")) return undefined
    if (parsed.searchParams.getAll("OC").length > 1) return undefined
    parsed.searchParams.delete("OC")
    parsed.searchParams.sort()
    return parsed.origin + parsed.pathname + parsed.search
  } catch {
    return undefined
  }
}

/** 자료가 확실히 든 응답인가. 검색은 1건 이상, 본문 조회는 안내 문구만 있는 짧은 봉투가 아니어야 한다 */
export function hasReusableData(url: string, text: string): boolean {
  const head = text.slice(0, 600)
  if (!/^\s*[{[<]/.test(head) || /^\s*<(?:!doctype|html|script)/i.test(head)) return false
  if (/사용자 정보 검증|일치하는.{0,60}없습니다/.test(head)) return false
  if (url.includes("/lawSearch.do")) return /totalCnt(?:"\s*:\s*"?|>)\s*[1-9]/.test(text)
  return text.length >= 600
}

export async function reuseResponse(url: string): Promise<Response | undefined> {
  const key = keyOf(url)
  const body = key && (await cache?.get(key))
  return body ? new Response(new Uint8Array(body), { status: 200 }) : undefined
}

/** 응답을 끝까지 읽은 뒤에 부른다. 응답 안 링크에 든 요청자의 인증키는 가리고 둔다 */
export async function keepResponse(url: string, body: Uint8Array): Promise<void> {
  const key = keyOf(url)
  if (!key) return
  const text = new TextDecoder().decode(body)
  if (!hasReusableData(url, text)) return
  const safe = text.replace(/(^|[^A-Za-z0-9_])OC=[^&\s"'<>]+/gi, "$1OC=***")
  await cache?.set(key, new TextEncoder().encode(safe)).catch(() => {})
}

// Followers only re-read the ordinary cache. Never share a live stream,
// a rejection, an empty result or the leading caller's unredacted bytes.
const fills = new Map<string, Promise<void>>()

export function joinResponseFill(url: string, signal: AbortSignal | undefined, remaining: number) {
  const key = keyOf(url)
  if (!key || remaining <= 0) return
  const active = fills.get(key)
  if (active) {
    const ready = new Promise<void>((resolve, reject) => {
      const finish = () => {
        clearTimeout(timer)
        signal?.removeEventListener("abort", finish)
        if (signal?.aborted) reject(requestCancelledError(signal.reason))
        else resolve()
      }
      const timer = setTimeout(finish, Math.min(remaining, 6000))
      if (signal?.aborted) finish()
      else signal?.addEventListener("abort", finish, { once: true })
      active.then(finish)
    })
    return { ready }
  }
  if (fills.size >= 256) return
  let done!: () => void
  const promise = new Promise<void>(resolve => { done = resolve })
  fills.set(key, promise)
  const release = () => {
    clearTimeout(expiry)
    if (fills.get(key) === promise) fills.delete(key)
    done()
  }
  // Also bound the lifetime of a response abandoned without reading its body.
  const expiry = setTimeout(release, Math.min(remaining, 6000))
  expiry.unref()
  return { release }
}
