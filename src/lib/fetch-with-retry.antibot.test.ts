import { afterEach, describe, expect, it, vi } from "vitest"
import { fetchWithRetry } from "./fetch-with-retry.js"

const URL_ = "https://www.law.go.kr/DRF/lawService.do?target=law&MST=1"
const REDIRECT = `<script>var x={t:'/DRF',h:'/next',o:'?token=1'};location.assign(x.t+x.h+x.o);</script>`

afterEach(() => vi.unstubAllGlobals())

// 재시도 판정은 안티봇 우회로 바뀐 응답을 보고 해야 한다. 원본(200 챌린지 페이지)으로 판정하면
// 우회 홉이 받은 503 을 재시도 없이 그대로 돌려준다.
describe("fetchWithRetry: 안티봇 우회 뒤 응답으로 재시도를 판정한다", () => {
  it("우회 홉이 503 이면 남은 시도로 다시 묻는다", async () => {
    const seen: string[] = []
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      seen.push(url)
      if (seen.length === 1) return new Response(REDIRECT, { status: 200 })
      if (seen.length === 2) return new Response("unavailable", { status: 503 })
      return new Response("<ok/>", { status: 200 })
    }))

    const res = await fetchWithRetry(URL_, { retries: 3, retryDelay: 1, retryOn: [404, 429, 503, 504] })
    expect(res.status).toBe(200)
    expect(await res.text()).toBe("<ok/>")
    expect(seen).toEqual([URL_, "https://www.law.go.kr/DRF/next?token=1", URL_])
  })

  it("마지막 시도에서 우회 홉이 503 이면 그 응답을 돌려준다", async () => {
    let calls = 0
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls++
      return calls === 1 ? new Response(REDIRECT, { status: 200 }) : new Response("unavailable", { status: 503 })
    }))

    const res = await fetchWithRetry(URL_, { retries: 0, retryDelay: 1 })
    expect(res.status).toBe(503)
    expect(calls).toBe(2)
  })
})
