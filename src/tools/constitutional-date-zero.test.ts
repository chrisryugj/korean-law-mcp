/**
 * 헌재결정례는 옛 결정 일부의 종국일자를 "0" 으로 준다 (실측: 90헌마1, 헌재결정례일련번호 56101).
 * 그대로 쓰면 "헌법재판소 0 결정 90헌마1"·"종국일자: 0" 이 된다. 날짜가 아니면 비운다 (#229 리뷰)
 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { verifyCaseCitations } from "../lib/case-citation.js"
import { parseConstitutionalXML } from "../lib/xml-parser.js"
import { citeCheck } from "./cite-check.js"
import { getConstitutionalDecisionText, searchConstitutionalDecisions } from "./constitutional-decisions.js"

const search = `<DetcSearch><totalCnt>1</totalCnt><page>1</page><Detc id="83"><헌재결정례일련번호>56101</헌재결정례일련번호>` +
  `<종국일자>0</종국일자><사건번호>90헌마1</사건번호><사건명><![CDATA[불기소처분에 대한 헌법소원]]></사건명></Detc></DetcSearch>`
const service = JSON.stringify({ DetcService: { 헌재결정례일련번호: "56101", 사건번호: "90헌마1", 사건명: "불기소처분에 대한 헌법소원", 종국일자: "0", 전문: "전문 본문" } })
const api = { fetchApi: async (o: { endpoint: string }) => o.endpoint === "lawService.do" ? service : search } as unknown as LawApiClient

describe("헌재결정례 종국일자 0", () => {
  it("검색 결과 파싱에서 날짜가 아닌 0 은 빈 값이다", () => {
    expect(parseConstitutionalXML(search).items[0].종국일자).toBe("")
  })

  it("verify_citations·cite_check·검색·본문이 '0' 을 날짜처럼 쓰지 않는다", async () => {
    const v = await verifyCaseCitations(api, "헌재 90헌마1 결정")
    expect(v.lines[0]).toBe("✓ 90헌마1 실존 — 헌법재판소 불기소처분에 대한 헌법소원")
    const c = await citeCheck(api, { caseNumber: "90헌마1", display: 20, deepScan: false })
    expect(c.content[0].text).toContain("대상: 헌법재판소 결정 90헌마1")
    const s = await searchConstitutionalDecisions(api, { caseNumber: "90헌마1", display: 20, page: 1 })
    expect(s.content[0].text).toContain("종국일: N/A")
    const t = await getConstitutionalDecisionText(api, { id: "56101" })
    expect(t.content[0].text).toContain("종국일자: N/A")
  })
})
