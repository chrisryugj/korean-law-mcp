import { describe, it, expect } from "vitest"
import { searchOrdinance } from "./ordinance-search.js"
import type { LawApiClient } from "../lib/api-client.js"

const XML =
  `<?xml version="1.0" encoding="UTF-8"?><OrdinSearch><target>ordin</target><totalCnt>2</totalCnt><page>1</page>` +
  `<law id="1"><자치법규일련번호>2000002</자치법규일련번호><자치법규명><![CDATA[제주특별자치도 자치경찰공무원 임용 등에 관한 조례]]></자치법규명><지자체기관명>제주특별자치도</지자체기관명><공포일자>20260408</공포일자><공포번호>4299</공포번호><제개정구분명>일부개정</제개정구분명><시행일자>20260408</시행일자></law>` +
  `<law id="2"><자치법규일련번호>2000001</자치법규일련번호><자치법규명><![CDATA[제주특별자치도 자치경찰공무원 임용 등에 관한 조례]]></자치법규명><지자체기관명>제주특별자치도</지자체기관명><공포일자>20240715</공포일자><공포번호>3776</공포번호><제개정구분명>일부개정</제개정구분명><시행일자>20240715</시행일자></law>` +
  `</OrdinSearch>`

function client() {
  const calls: any[] = []
  const c = { async searchOrdinance(p: any) { calls.push(p); return XML } } as unknown as LawApiClient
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
  it("history 미지정이면 nw 를 보내지 않는다", async () => {
    const { c, calls } = client()
    await searchOrdinance(c, { query: "제주 조례", display: 20 })
    expect(calls[0].nw).toBeUndefined()
  })
})
