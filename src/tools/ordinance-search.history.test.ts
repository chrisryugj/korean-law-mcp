import { describe, it, expect, vi } from "vitest"
import { searchOrdinance, SearchOrdinanceSchema } from "./ordinance-search.js"
import { LawApiClient } from "../lib/api-client.js"

const XML =
  `<?xml version="1.0" encoding="UTF-8"?><OrdinSearch><target>ordin</target><totalCnt>2</totalCnt><page>1</page>` +
  `<law id="1"><자치법규일련번호>2000002</자치법규일련번호><자치법규명><![CDATA[제주특별자치도 자치경찰공무원 임용 등에 관한 조례]]></자치법규명><지자체기관명>제주특별자치도</지자체기관명><공포일자>20260408</공포일자><공포번호>4299</공포번호><제개정구분명>일부개정</제개정구분명><시행일자>20260408</시행일자></law>` +
  `<law id="2"><자치법규일련번호>2000001</자치법규일련번호><자치법규명><![CDATA[제주특별자치도 자치경찰공무원 임용 등에 관한 조례]]></자치법규명><지자체기관명>제주특별자치도</지자체기관명><공포일자>20240715</공포일자><공포번호>3776</공포번호><제개정구분명>일부개정</제개정구분명><시행일자>20240715</시행일자></law>` +
  `</OrdinSearch>`

function client() {
  type Params = Parameters<LawApiClient["searchOrdinance"]>[0]
  const calls: Params[] = []
  const c = { async searchOrdinance(p: Params) { calls.push(p); return XML } } as unknown as LawApiClient
  return { c, calls }
}

describe("search_ordinance history", () => {
  it("history=true 면 nw=2 와 시행일 내림차순으로 조회하고 판별 번호·공포번호를 낸다", async () => {
    const { c, calls } = client()
    const r = await searchOrdinance(c, { query: "제주특별자치도 자치경찰공무원 임용 등에 관한 조례", display: 20, history: true, effectiveRange: "20240101~20261231" })
    expect(calls[0].nw).toBe("2")
    expect(calls[0].sort).toBe("efdes")
    expect(calls[0].efYd).toBe("20240101~20261231")
    const text = r.content[0].text
    expect(text).toContain("연혁 검색 결과")
    expect(text).toContain("[2000001]")
    expect(text).toContain("공포번호: 3776 (일부개정)")
  })
  it.each(["20230229~20231231", "20241231~20240101", "20240101~20241301"])("잘못된 시행일 범위 %s를 거부한다", effectiveRange => {
    expect(SearchOrdinanceSchema.safeParse({ query: "조례", effectiveRange }).success).toBe(false)
  })
  it("윤일과 같은 날 범위를 허용한다", () => {
    expect(SearchOrdinanceSchema.safeParse({ query: "조례", effectiveRange: "20240229~20240229" }).success).toBe(true)
  })
  it("API가 시행일 범위를 무시해도 다른 판으로 안내하지 않는다", async () => {
    const { c } = client()
    const r = await searchOrdinance(c, { query: "제주 조례", display: 20, history: true, effectiveRange: "20240101~20241231" })
    expect(r.content[0].text).toContain("[2000001]")
    expect(r.content[0].text).not.toContain("2000002")
  })
  it("법제처 요청 URL에 연혁과 시행일 범위를 전달하고 현행 기본값은 유지한다", async () => {
    const requests: URLSearchParams[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      requests.push(new URL(url).searchParams)
      return new Response(XML, { status: 200 })
    })
    try {
      const api = new LawApiClient({ apiKey: "test" })
      await searchOrdinance(api, { query: "제주 조례", display: 20, history: true, effectiveRange: "20240101~20241231" })
      await searchOrdinance(api, { query: "제주 조례", display: 20 })
      expect(requests[0].get("nw")).toBe("2")
      expect(requests[0].get("efYd")).toBe("20240101~20241231")
      expect(requests[0].get("sort")).toBe("efdes")
      expect(requests[1].has("nw")).toBe(false)
      expect(requests[1].has("efYd")).toBe(false)
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it("history 미지정이면 nw 를 보내지 않는다", async () => {
    const { c, calls } = client()
    await searchOrdinance(c, { query: "제주 조례", display: 20 })
    expect(calls[0].nw).toBeUndefined()
  })
})
