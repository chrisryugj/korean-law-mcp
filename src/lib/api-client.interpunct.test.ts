/**
 * 법제처 검색은 법령·행정규칙 밖에서 "·"(U+00B7)가 든 검색어에 0건을 준다. "ㆍ"(U+318D)로 바꿔 보내는지 본다.
 * 2026-12-23 실측: 판례 "표시·광고" 0 → "표시ㆍ광고" 13, 해석례 "설치·운영" 0 → 127, 자치법규 "설치·운영" 0 → 13,986,
 * 별표 "식품 등의 표시·광고에 관한 법률 시행규칙" 0 → 13
 */
import { afterEach, describe, expect, it, vi } from "vitest"
import { LawApiClient } from "./api-client.js"

const sent: string[] = []
const client = () => {
  sent.length = 0
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
    sent.push(String(url))
    return new Response("<LawSearch><totalCnt>0</totalCnt></LawSearch>", { status: 200 })
  }))
  return new LawApiClient({ apiKey: "test" })
}
const queries = () => sent.map((u) => new URL(u).searchParams.get("query"))

describe("검색어의 가운뎃점", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("모든 검색 메서드가 'ㆍ' 로 바꿔 보낸다", async () => {
    const c = client()
    await c.searchLaw("식품 등의 표시·광고에 관한 법률")
    await c.searchAdminRule({ query: "훈령·예규 등의 발령 및 관리에 관한 규정" })
    await c.searchOrdinance({ query: "서울특별시 중구 소속위원회의 설치·운영에 관한 조례" })
    await c.getAnnexes({ lawName: "식품 등의 표시·광고에 관한 법률 시행규칙" })
    await c.fetchApi({ endpoint: "lawSearch.do", target: "prec", type: "XML", extraParams: { query: "표시·광고", search: "2" } })
    expect(queries()).toEqual([
      "식품 등의 표시ㆍ광고에 관한 법률",
      "훈령ㆍ예규 등의 발령 및 관리에 관한 규정",
      "서울특별시 중구 소속위원회의 설치ㆍ운영에 관한 조례",
      "식품 등의 표시ㆍ광고에 관한 법률 시행규칙",
      "표시ㆍ광고",
    ])
  })

  it("모양이 비슷한 다른 가운뎃점도 바꾼다", async () => {
    const c = client()
    for (const dot of "‧•・･∙⋅ㆍ") await c.fetchApi({ endpoint: "lawSearch.do", target: "expc", type: "XML", extraParams: { query: `설치${dot}운영` } })
    expect(new Set(queries())).toEqual(new Set(["설치ㆍ운영"]))
  })

  it("검색어 밖의 값과 상세 조회 값은 그대로 보낸다", async () => {
    const c = client()
    await c.fetchApi({ endpoint: "lawSearch.do", target: "prec", type: "XML", extraParams: { query: "표시", curt: "가·나" } })
    await c.fetchApi({ endpoint: "lawService.do", target: "lstrm", type: "XML", extraParams: { query: "표시·광고" } })
    expect(sent.map((u) => new URL(u).searchParams.get("curt"))).toEqual(["가·나", null])
    expect(queries()).toEqual(["표시", "표시·광고"])
  })
})
