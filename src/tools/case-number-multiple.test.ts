/**
 * get_precedent_text(caseNumber)·cite_check 에 사건번호를 둘 이상 주면 (#229 리뷰)
 * get_precedent_text 는 이어 붙인 문자열로 찾아 [NOT_FOUND], cite_check 는 첫 번호만 말없이 봤다.
 * 뽑은 사건번호를 모두 밝히고 번호마다 따로 부르라고 [INVALID_PARAMETER] 로 돌려준다.
 * verify_citations 는 여러 인용을 한 번에 보는 도구라 그대로다.
 */
import { beforeEach, describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { verifyCaseCitations } from "../lib/case-citation.js"
import { citeCheck } from "./cite-check.js"
import { getPrecedentText, precedentCache } from "./precedents.js"

beforeEach(() => precedentCache.clear())

function client() {
  const asked: string[] = []
  const fetchApi = async ({ target, endpoint, extraParams: q }: { target: string; endpoint: string; extraParams: Record<string, string> }) => {
    asked.push(`${target}:${q.nb ?? q.query ?? ""}`)
    if (target === "detc" && endpoint === "lawService.do") {
      return JSON.stringify({ DetcService: { 헌재결정례일련번호: "137343", 사건번호: "97헌바26", 사건명: "도시계획법 제6조 위헌소원", 종국일자: "19991021", 전문: "결정 전문" } })
    }
    if (target === "detc") {
      return `<DetcSearch><totalCnt>1</totalCnt><page>1</page><Detc><헌재결정례일련번호>137343</헌재결정례일련번호>` +
        `<사건명>도시계획법 제6조 위헌소원</사건명><사건번호>97헌바26</사건번호><종국일자>1999.10.21</종국일자></Detc></DetcSearch>`
    }
    return `<PrecSearch><totalCnt>1</totalCnt><page>1</page><prec><판례일련번호>9</판례일련번호><사건명>손해배상(기)</사건명>` +
      `<사건번호>2013다61381</사건번호><법원명>대법원</법원명><선고일자>2018.10.30</선고일자></prec></PrecSearch>`
  }
  return { api: { fetchApi } as unknown as LawApiClient, asked }
}

function expectMultiple(text: string, call: string) {
  expect(text.startsWith("[INVALID_PARAMETER]")).toBe(true)
  expect(text).not.toContain("NOT_FOUND")
  expect(text).toContain("2013다61381, 97헌바26")
  expect(text).toContain(`${call}"2013다61381"`)
  expect(text).toContain(`${call}"97헌바26"`)
}

describe("사건번호를 둘 이상 주면", () => {
  it("get_precedent_text 는 조회하지 않고 번호마다 따로 부르라고 한다", async () => {
    const { api, asked } = client()
    const r = await getPrecedentText(api, { caseNumber: "2013다61381, 97헌바26" })
    expect(r.isError).toBe(true)
    expectMultiple(r.content[0].text, 'execute_tool(tool_name="get_precedent_text", params={caseNumber:')
    expect(asked).toEqual([])
  })

  it("cite_check 는 첫 번호만 보지 않고 번호마다 따로 부르라고 한다", async () => {
    const { api, asked } = client()
    const r = await citeCheck(api, { caseNumber: "대법원 2013다61381 판결과 헌재 97헌바26 결정", display: 20, deepScan: false })
    expect(r.isError).toBe(true)
    expectMultiple(r.content[0].text, 'legal_analysis(mode="cite_check", caseNumber=')
    expect(asked).toEqual([])
  })

  it("같은 번호가 되풀이되면 하나로 본다", async () => {
    const { api } = client()
    const r = await getPrecedentText(api, { caseNumber: "97헌바26 (97헌바 26)" })
    expect(r.isError).toBeFalsy()
  })

  it("verify_citations 는 여러 인용을 그대로 하나씩 확인한다", async () => {
    const { api } = client()
    const r = await verifyCaseCitations(api, "대법원 2013다61381 판결과 헌재 97헌바26 결정")
    expect(r.total).toBe(2)
    expect(r.ok).toBe(2)
  })
})
