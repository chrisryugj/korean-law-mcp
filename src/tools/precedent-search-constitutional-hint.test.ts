/**
 * 판례 검색(search_decisions domain=precedent)에 헌재 사건번호를 주면 판례 DB 에는 늘 0건이다.
 * "[NOT_FOUND] … '검색 실패'를 보고하세요"와 해석례·법령 검색만 안내하면 실존 결정을 없다고 말하게 된다.
 * 헌재결정례에서 찾으라고 안내한다 (#229 리뷰)
 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { searchPrecedents } from "./precedents.js"

const empty = { fetchApi: async () => `<PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>` } as unknown as LawApiClient

describe("판례 검색에 헌재 사건번호", () => {
  it.each([
    [{ query: "97헌바26" }],
    [{ caseNumber: "97헌바 26" }],
    [{ query: "헌재 97헌바26 결정 요지" }],
  ])("헌재결정례로 안내한다 %o", async args => {
    const r = await searchPrecedents(empty, { display: 20, page: 1, ...args })
    const text = r.content[0].text
    expect(text).toContain("헌재 사건번호")
    expect(text).toContain('search_decisions(domain="constitutional", options={caseNumber:"97헌바26"}, sort="nasc")')
    expect(text).toContain('caseNumber:"97헌바26"')
  })

  it("판례 사건번호에는 헌재 안내를 붙이지 않는다", async () => {
    const r = await searchPrecedents(empty, { display: 20, page: 1, query: "2013다61381" })
    expect(r.content[0].text).not.toContain("헌재")
  })
})
