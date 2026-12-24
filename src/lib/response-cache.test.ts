import { randomBytes } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { readBodyPrefix, readResponseText } from "./response-body.js"
import { createResponseCache, hasReusableData, setResponseCache } from "./response-cache.js"
import { noteAccessRestriction, resetUpstreamCircuit } from "./upstream-circuit.js"

const search = (oc: string, query = "민법") => `https://www.law.go.kr/DRF/lawSearch.do?OC=${oc}&target=law&type=XML&query=${encodeURIComponent(query)}`
const service = (oc: string) => `https://www.law.go.kr/DRF/lawService.do?OC=${oc}&target=law&MST=1&type=XML`
const found = (oc: string) => `<?xml version="1.0"?><LawSearch><totalCnt>3</totalCnt><law><법령상세링크>/DRF/lawService.do?OC=${oc}&amp;MST=1</법령상세링크></law></LawSearch>`

let upstream: ReturnType<typeof vi.fn>
const reply = (body: (url: string) => string, status = 200) => {
  upstream = vi.fn(async (url: string) => new Response(body(url), { status }))
  vi.stubGlobal("fetch", upstream)
}
/** 받은 응답을 두는 일은 압축이 끝나야 마무리된다. 다음 조회 전에 기다린다 */
let storing: Promise<void>[] = []
const get = async (url: string, options = {}) => {
  const text = await readResponseText(await fetchWithRetry(url, { retryDelay: 1, ...options }))
  await Promise.all(storing)
  return text
}

beforeEach(() => {
  const cache = createResponseCache(1024 * 1024)
  storing = []
  setResponseCache({ ...cache, set: (...args) => { const done = cache.set(...args); storing.push(done); return done } })
  resetUpstreamCircuit()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  setResponseCache(undefined)
  resetUpstreamCircuit()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("법제처 응답 재사용", () => {
  it("인증키만 다른 같은 조회는 한 번만 보내고, 앞 사람의 키를 넘기지 않는다", async () => {
    reply(url => found(new URL(url).searchParams.get("OC") as string))
    expect(await get(search("first-key"))).toContain("OC=first-key")
    const second = await get(search("second-key"))
    expect(upstream).toHaveBeenCalledTimes(1)
    expect(second).toBe(found("***"))
  })

  it("검색어나 조건이 다르면 따로 보낸다", async () => {
    reply(() => found("k"))
    await get(search("k", "민법"))
    await get(search("k", "상법"))
    await get(search("k", "민법") + "&page=2")
    expect(upstream).toHaveBeenCalledTimes(3)
  })

  it.each([
    ["0건", search("k"), "<LawSearch><totalCnt>0</totalCnt></LawSearch>"],
    ["0건(JSON)", search("k"), `{"LawSearch":{"totalCnt":"0"}}`],
    ["인증 실패", search("k"), `{ "result" : "사용자 정보 검증에 실패하였습니다.", "msg" : "totalCnt: 1" }`],
    ["없는 법령", service("k"), "<Law>일치하는 법령이 없습니다.  법령명을 확인하여 주십시오.</Law>" + " ".repeat(700)],
    ["짧은 봉투", service("k"), `{"법령":{}}`],
  ])("%s 응답은 두지 않는다", async (_name, url, body) => {
    reply(() => body)
    await get(url)
    await get(url)
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it("오류 상태, HTML 조회, 끝까지 읽지 않은 응답은 두지 않는다", async () => {
    reply(() => found("k"), 404)
    await get(search("k"))
    await get(search("k"))
    expect(upstream).toHaveBeenCalledTimes(2)
    reply(() => found("k"))
    await get(search("k"), { allowHtmlBody: true })
    await get(search("k"), { allowHtmlBody: true })
    expect(upstream).toHaveBeenCalledTimes(2)
    reply(() => found("k"))
    await readBodyPrefix(await fetchWithRetry(search("k")), 10)
    await get(search("k"))
    expect(upstream).toHaveBeenCalledTimes(2)
  })

  it("법제처가 막힌 동안에도 받아 둔 자료는 답한다", async () => {
    reply(() => found("k"))
    await get(search("k"))
    noteAccessRestriction("www.law.go.kr")
    expect(await get(search("k"))).toContain("totalCnt")
    await expect(get(search("k", "상법"))).rejects.toThrow("접근을 제한")
  })

  it("DRF 조회가 아닌 주소는 두지 않는다", async () => {
    reply(() => found("k"))
    for (const url of ["https://www.law.go.kr/LSW/flDownload.do?flSeq=1", "https://open.easylaw.go.kr/DRF/lawSearch.do"]) {
      await get(url)
      await get(url)
    }
    expect(upstream).toHaveBeenCalledTimes(4)
  })

  it("꺼져 있으면 매번 보낸다", async () => {
    setResponseCache(undefined)
    reply(() => found("k"))
    await get(search("k"))
    await get(search("k"))
    expect(upstream).toHaveBeenCalledTimes(2)
  })
})

describe("createResponseCache", () => {
  it("바이트 상한을 지키고 오래 안 쓴 것부터 지운다", async () => {
    const cache = createResponseCache(100_000)
    const body = () => new Uint8Array(randomBytes(10_000)) // 압축되지 않는 본문
    for (let i = 0; i < 9; i++) await cache.set(`k${i}`, body())
    await cache.get("k0")
    await cache.set("k9", body())
    await cache.set("k10", body())
    expect(cache.bytes()).toBeLessThanOrEqual(100_000)
    expect(await cache.get("k0")).toBeDefined()
    expect(await cache.get("k1")).toBeUndefined()
    await cache.set("big", new Uint8Array(randomBytes(50_000)))
    expect(await cache.get("big")).toBeUndefined()
  })

  it("같은 열쇠로 다시 넣어도 크기를 두 번 더하지 않고, 1시간이 지나면 지운다", async () => {
    const cache = createResponseCache(100_000)
    const body = new Uint8Array(randomBytes(5000))
    await cache.set("k", body, 0)
    const once = cache.bytes()
    await Promise.all([cache.set("k", body, 0), cache.set("k", body, 0)])
    expect(cache.bytes()).toBe(once)
    expect(new Uint8Array((await cache.get("k", 3_599_999))!)).toEqual(body)
    expect(await cache.get("k", 3_600_000)).toBeUndefined()
    expect(cache.bytes()).toBe(0)
  })
})

it("JSON 검색은 totalCnt 위치와 따옴표에 상관없이 1건 이상을 알아본다", () => {
  expect(hasReusableData(search("k"), `{"LawSearch": {"law": {"법령명한글": "주차장법"}, "totalCnt": "1"}}`)).toBe(true)
  expect(hasReusableData(search("k"), `{"PrecSearch":{"totalCnt":12}}`)).toBe(true)
})

it("shares one complete public response across concurrent misses, without copying the first key", async () => {
  reply(url => found(new URL(url).searchParams.get("OC")!))
  const values = await Promise.all(Array.from({ length: 12 }, (_, i) => get(search("test-key-" + i))))
  expect(upstream).toHaveBeenCalledTimes(1)
  expect(values.slice(1)).toEqual(Array(11).fill(found("***")))
})

it("never shares a failed response, a miss, or data from another host", async () => {
  reply(url => url.includes("OC=bad") ? "<LawSearch><totalCnt>0</totalCnt></LawSearch>" : found("okay"))
  const results = await Promise.all([get(search("bad")), get(search("okay"))])
  expect(results[1]).toContain("totalCnt>3")
  await get(search("okay").replace("www.", "other."))
  expect(upstream).toHaveBeenCalledTimes(3)
})

it("lets a waiting reader leave without cancelling the original request", async () => {
  const ac = new AbortController()
  let send!: (r: Response) => void
  const fetch = vi.fn(() => new Promise<Response>(resolve => { send = resolve }))
  vi.stubGlobal("fetch", fetch)
  const first = get(search("a"))
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
  const other = get(search("b"), { signal: ac.signal })
  await new Promise(resolve => setTimeout(resolve, 5))
  ac.abort()
  await expect(other).rejects.toThrow()
  send(new Response(found("a")))
  expect(await first).toContain("totalCnt>3")
  expect(fetch).toHaveBeenCalledOnce()
})
