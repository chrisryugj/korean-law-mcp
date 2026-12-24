import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LawApiClient } from "./api-client.js"
import { formatToolError } from "./errors.js"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { assertUpstreamReachable, noteUpstreamFailure, noteUpstreamResponse, OPEN_MS, resetUpstreamCircuit } from "./upstream-circuit.js"
import { UpstreamUnavailableError } from "./upstream-miss.js"
import { searchDecisions } from "../tools/unified-decisions.js"

const LAW = "https://www.law.go.kr/DRF/lawSearch.do?target=prec"
const NOTICE = `<script>alert('비정상적인 접근입니다.\\n<b>잠시 후</b> 다시 시도하세요');history.back();</script>`

const connectError = (code = "UND_ERR_CONNECT_TIMEOUT") =>
  Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("Connect Timeout Error"), { code }) })

beforeEach(() => {
  resetUpstreamCircuit()
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resetUpstreamCircuit()
})

// #248: 법제처가 접속을 제한하며 200 + <script>al… 를 주자 판례·해석례 검색이 "없음"으로 답했다
describe("자료 대신 온 안내 스크립트", () => {
  it.each(["precedent", "interpretation", "constitutional", "tax_tribunal"])("search_decisions(%s)는 NOT_FOUND 로 답하지 않는다", async (domain) => {
    const seen = vi.fn(async () => new Response(NOTICE, { status: 200 }))
    vi.stubGlobal("fetch", seen)
    const res = await searchDecisions(new LawApiClient({ apiKey: "test" }), { domain, query: "손해배상" } as never)
    const text = res.content[0].text
    expect(res.isError).toBe(true)
    expect(text).toContain("[UPSTREAM_NO_DATA]")
    expect(text).toContain("비정상적인 접근입니다. b 잠시 후 /b 다시 시도하세요")
    expect(text).not.toContain("NOT_FOUND")
    expect(text).not.toContain("<script")
  })

  it("같은 답이 올 요청을 다시 보내지 않는다", async () => {
    const seen = vi.fn(async () => new Response(NOTICE, { status: 200 }))
    vi.stubGlobal("fetch", seen)
    await expect(fetchWithRetry(LAW, { retryDelay: 1 })).rejects.toBeInstanceOf(UpstreamUnavailableError)
    expect(seen).toHaveBeenCalledTimes(1)
  })

  it("503 을 거쳐 마지막 시도에 와도 0건으로 읽지 않는다", async () => {
    let calls = 0
    vi.stubGlobal("fetch", vi.fn(async () => (++calls < 4 ? new Response("", { status: 503 }) : new Response(NOTICE, { status: 200 }))))
    await expect(new LawApiClient({ apiKey: "test" }).searchLaw("민법")).rejects.toBeInstanceOf(UpstreamUnavailableError)
    expect(calls).toBe(4)
  })

  it("type=HTML 조회는 alert 로 시작하는 것만 안내로 본다", async () => {
    const page = `<script src="/js/common.js"></script><table><tr><td>연혁</td></tr></table>`
    vi.stubGlobal("fetch", vi.fn(async () => new Response(page, { status: 200 })))
    expect(await (await fetchWithRetry(LAW, { allowHtmlBody: true })).text()).toBe(page)
    vi.stubGlobal("fetch", vi.fn(async () => new Response(NOTICE, { status: 200 })))
    await expect(fetchWithRetry(LAW, { allowHtmlBody: true })).rejects.toBeInstanceOf(UpstreamUnavailableError)
  })

  it("본문 안에 script 글자가 든 정상 자료는 그대로다", async () => {
    const xml = `<?xml version="1.0"?><PrecSearch><totalCnt>1</totalCnt><prec><사건명><![CDATA[<script>alert('x')</script>]]></사건명></prec></PrecSearch>`
    vi.stubGlobal("fetch", vi.fn(async () => new Response(xml, { status: 200 })))
    expect(await (await fetchWithRetry(LAW)).text()).toBe(xml)
  })
})

describe("접속되지 않는 업스트림", () => {
  it("연결이 다섯 번 잇따라 실패하면 다음 호출은 접속하지 않고 바로 답한다", async () => {
    const seen = vi.fn(async () => { throw connectError() })
    vi.stubGlobal("fetch", seen)
    await expect(fetchWithRetry(LAW, { retryDelay: 1 })).rejects.toThrow("UND_ERR_CONNECT_TIMEOUT")
    expect(seen).toHaveBeenCalledTimes(4)
    // 다섯째 실패에서 열리고, 같은 호출의 남은 시도도 멈춘다
    const second = await fetchWithRetry(LAW, { retryDelay: 1 }).catch(e => e)
    expect(second).toBeInstanceOf(UpstreamUnavailableError)
    expect(seen).toHaveBeenCalledTimes(5)
    await expect(fetchWithRetry(LAW, { retryDelay: 1 })).rejects.toBeInstanceOf(UpstreamUnavailableError)
    expect(seen).toHaveBeenCalledTimes(5)
    const text = formatToolError(second, "search_law").content[0].text
    expect(text).toContain("[UPSTREAM_NO_DATA] www.law.go.kr 에 접속되지 않습니다(연결 5회 연속 실패)")
    expect(text).toContain("자료가 없다는 뜻이 아닙니다")
  })

  it("쉬는 시간이 끝나면 한 요청만 통과하고, 응답이 오면 풀린다", () => {
    for (let i = 0; i < 5; i++) noteUpstreamFailure("h", connectError(), 1000)
    expect(() => assertUpstreamReachable("h", 1000 + OPEN_MS - 1)).toThrow(UpstreamUnavailableError)
    expect(() => assertUpstreamReachable("other", 1000)).not.toThrow()
    expect(() => assertUpstreamReachable("h", 1000 + OPEN_MS)).not.toThrow()
    expect(() => assertUpstreamReachable("h", 1000 + OPEN_MS)).toThrow(UpstreamUnavailableError)
    noteUpstreamResponse("h")
    expect(() => assertUpstreamReachable("h", 1000 + OPEN_MS)).not.toThrow()
    // 장애의 시작과 끝이 서버 로그에 한 줄씩 남는다
    expect(vi.mocked(console.error).mock.calls.map(c => c[0])).toEqual([
      "[upstream] h 연결 5회 연속 실패(UND_ERR_CONNECT_TIMEOUT): 15초마다 한 번씩만 확인",
      "[upstream] h 다시 연결됨",
    ])
  })

  it("사이에 응답이 하나라도 오면 처음부터 다시 친다", () => {
    for (let i = 0; i < 4; i++) noteUpstreamFailure("h", connectError(), 0)
    noteUpstreamResponse("h")
    for (let i = 0; i < 4; i++) noteUpstreamFailure("h", connectError(), 0)
    expect(() => assertUpstreamReachable("h", 0)).not.toThrow()
  })

  it("시간 초과와 끊긴 연결은 치지 않고, 주소가 여럿인 연결 실패는 친다", () => {
    for (let i = 0; i < 9; i++) {
      noteUpstreamFailure("h", Object.assign(new Error("aborted"), { name: "AbortError" }), 0)
      noteUpstreamFailure("h", connectError("UND_ERR_SOCKET"), 0)
      noteUpstreamFailure("h", null, 0)
    }
    expect(() => assertUpstreamReachable("h", 0)).not.toThrow()
    for (let i = 0; i < 5; i++) noteUpstreamFailure("h", { cause: { errors: [{ code: "ECONNREFUSED" }] } }, 0)
    expect(() => assertUpstreamReachable("h", 0)).toThrow(UpstreamUnavailableError)
  })
})

it("pauses the affected host on an explicit IP restriction and allows one recovery probe", async () => {
  let time = Date.now()
  vi.spyOn(Date, "now").mockImplementation(() => time)
  const seen = vi.fn(async () => new Response("<script>alert('접근제한된 IP 입니다.');</script>"))
  vi.stubGlobal("fetch", seen)
  await expect(fetchWithRetry(LAW, { retries: 0 })).rejects.toBeInstanceOf(UpstreamUnavailableError)
  await expect(fetchWithRetry(LAW)).rejects.toBeInstanceOf(UpstreamUnavailableError)
  expect(seen).toHaveBeenCalledTimes(1)
  time += 60_001
  seen.mockImplementation(async () => new Response("<LawSearch/>"))
  const probe = fetchWithRetry(LAW)
  await expect(fetchWithRetry(LAW)).rejects.toBeInstanceOf(UpstreamUnavailableError)
  await expect(probe).resolves.toBeInstanceOf(Response)
  expect((await fetchWithRetry(LAW)).ok).toBe(true)
  expect(seen).toHaveBeenCalledTimes(3)
})
