/** #226: 사건번호 전방 일치 후보 101건 중 정확 일치가 2쪽에 있을 때, 검색·본문·인용 추적 경로 */
import { beforeEach, describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { searchPrecedentsStructured } from "./precedent-search-core.js"
import { getPrecedentText, precedentCache, renderPrecedentSearchResult, searchPrecedents } from "./precedents.js"
import { citeCheck } from "./cite-check.js"
import { searchConstitutionalDecisions } from "./constitutional-decisions.js"

beforeEach(() => precedentCache.clear())

const issueNums = () => [...Array.from({ length: 100 }, (_, i) => `80다7${100 + i}`), "80다7"]

/** 이슈 본문의 재현 모의 응답. lawService.do(본문)는 일련번호를 그대로 돌려준다 */
function issueApi(nums = issueNums()) {
  const asked: Array<Record<string, string>> = []
  const fetchApi = async ({ endpoint, extraParams: q }: { endpoint: string; extraParams: Record<string, string> }) => {
    if (endpoint === "lawService.do") {
      return JSON.stringify({ PrecService: { 판례정보일련번호: q.ID, 사건명: "시험", 사건번호: "80다7", 법원명: "대법원",
        선고일자: "19800909", 판시사항: "판시", 판결요지: "요지", 판례내용: "내용" } })
    }
    asked.push(q)
    if (!q.nb) return `<PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>`
    const n = Number(q.display), page = Number(q.page || 1), start = (page - 1) * n
    const rows = nums.slice(start, start + n).map((s, i) =>
      `<prec><판례일련번호>${start + i + 1}</판례일련번호><사건명>시험</사건명>` +
      `<사건번호>${s}</사건번호><법원명>대법원</법원명><선고일자>19800909</선고일자></prec>`)
    return `<PrecSearch><totalCnt>${nums.length}</totalCnt><page>${page}</page>${rows.join("")}</PrecSearch>`
  }
  return { api: { fetchApi } as unknown as LawApiClient, asked }
}

describe("searchPrecedentsStructured: 사건번호 쪽 정보 (#226)", () => {
  it("1쪽 정확 일치 0건과 검색 미완료를 구분하고 다음 쪽을 알린다", async () => {
    const { api } = issueApi()
    const r = await searchPrecedentsStructured(api, { caseNumber: "80다7", display: 100, page: 1 })
    expect(r.totalCount).toBe(0)
    expect(r.hits).toEqual([])
    expect(r.caseNumberScan).toEqual({ candidateCount: 101, checked: 100, complete: false, nextPage: 2 })
  })

  it("2쪽을 직접 지정하면 정확 일치 1건을 받고 후보를 다 본 것으로 표시한다", async () => {
    const { api } = issueApi()
    const r = await searchPrecedentsStructured(api, { caseNumber: "80다7", display: 100, page: 2 })
    expect(r.totalCount).toBe(1)
    expect(r.hits.map(h => h.id)).toEqual(["101"])
    expect(r.caseNumberScan).toEqual({ candidateCount: 101, checked: 101, complete: true })
  })

  it("전방 일치 후보 수를 정확 일치 건수로 표시하지 않는다", async () => {
    const { api } = issueApi()
    const r = await searchPrecedentsStructured(api, { caseNumber: "80다7", display: 100, page: 2 })
    const text = renderPrecedentSearchResult(r)
    expect(text).not.toContain("총 101건")
    expect(text).toContain("정확 일치 1건")
    expect(text).toContain("전방 일치 후보 101건")
  })

  it("1쪽에 정확 일치가 없고 후보가 남았으면 NOT_FOUND 대신 다음 쪽 조회를 안내한다", async () => {
    const { api } = issueApi()
    const out = await searchPrecedents(api, { caseNumber: "80다7", display: 100, page: 1 })
    const text = out.content[0].text
    expect(text).not.toContain("[NOT_FOUND]")
    expect(text).toContain("page=2")
    expect(text).toContain("부존재로 단정하지 마세요")
    expect(out.isError).toBeFalsy()
  })

  it("후보를 다 본 사건번호 검색은 종전처럼 총 N건으로 표시한다", async () => {
    const { api } = issueApi(["2013다61381"])
    const r = await searchPrecedentsStructured(api, { caseNumber: "2013다61381", display: 20, page: 1 })
    expect(r.caseNumberScan).toEqual({ candidateCount: 1, checked: 1, complete: true })
    expect(renderPrecedentSearchResult(r)).toContain("총 1건")
  })

  it("1쪽에 정확 일치가 있어도 후보가 남았으면 다음 쪽에 같은 사건번호가 더 있을 수 있다고 알린다", async () => {
    const { api } = issueApi(["80다7", ...Array.from({ length: 30 }, (_, i) => `80다7${100 + i}`)])
    const r = await searchPrecedentsStructured(api, { caseNumber: "80다7", display: 20, page: 1 })
    expect(r.totalCount).toBe(1)
    expect(r.caseNumberScan?.nextPage).toBe(2)
    expect(renderPrecedentSearchResult(r)).toContain("page=2")
  })
})

describe("검색 보정이 고른 사건번호 (#226)", () => {
  it("문장 속 사건번호로 보정 검색할 때는 쪽을 따라가 정확 일치를 찾고 page 안내를 붙이지 않는다", async () => {
    // 보정 검색의 사건번호 인식(COURT_CASE_PATTERN)은 4자리 연도만 받으므로 4자리 연도로 재현한다
    const { api, asked } = issueApi([...Array.from({ length: 100 }, (_, i) => `2013다7${100 + i}`), "2013다7"])
    const r = await searchPrecedentsStructured(api, { query: "대법원 2013다7 판결 요지", display: 20, page: 1 })
    expect(r.hits.map(h => h.caseNumber)).toEqual(["2013다7"])
    expect(r.caseNumberScan).toBeUndefined()
    expect(asked.filter(q => q.nb).map(q => [q.display, q.page])).toEqual([["100", "1"], ["100", "2"]])
    expect(renderPrecedentSearchResult(r)).not.toContain("page=")
  })
})

describe("사건번호로 찾는 다른 경로도 다음 쪽을 본다 (#226)", () => {
  it("get_precedent_text caseNumber 는 2쪽의 정확 일치 판례 본문을 준다", async () => {
    const { api, asked } = issueApi()
    const r = await getPrecedentText(api, { caseNumber: "80다7" })
    expect(r.isError).toBeFalsy()
    expect(r.content[0].text).toContain("80다7")
    expect(asked.map(q => q.page)).toEqual(["1", "2"])
  })

  it("get_precedent_text caseNumber 가 쪽 한도에 걸리면 NOT_FOUND 에 한도를 밝힌다", async () => {
    const { api } = issueApi(Array.from({ length: 1000 }, (_, i) => `80다7${1000 + i}`))
    const r = await getPrecedentText(api, { caseNumber: "80다7" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("조회 한도")
  })

  it("cite_check 는 전방 일치 이웃 대신 2쪽의 정확 일치 판례를 대상으로 삼는다", async () => {
    const { api } = issueApi()
    const r = await citeCheck(api, { caseNumber: "80다7", display: 20, deepScan: false })
    const text = r.content[0].text
    expect(text).not.toContain("입력 사건번호와 다른 판례")
    expect(text).toContain("선고 80다7 ")
  })

  it("cite_check 가 정확 일치를 다 찾지 못한 채 이웃 판례를 특정하면 그 사유를 함께 밝힌다", async () => {
    const { api } = issueApi(Array.from({ length: 1000 }, (_, i) => `80다7${1000 + i}`))
    const r = await citeCheck(api, { caseNumber: "80다7", display: 20, deepScan: false })
    const text = r.content[0].text
    expect(text).toContain("입력 사건번호와 다른 판례")
    expect(text).toContain("조회 한도")
  })

  it("헌재 결정례 사건번호 검색은 전방 일치 후보 수를 정확 일치처럼 표시하지 않는다", async () => {
    const fetchApi = async () => `<DetcSearch><totalCnt>101</totalCnt><page>1</page>` +
      `<Detc><헌재결정례일련번호>1</헌재결정례일련번호><사건명>x</사건명><사건번호>2019헌바10</사건번호>` +
      `<종국일자>20000101</종국일자></Detc></DetcSearch>`
    const r = await searchConstitutionalDecisions({ fetchApi } as unknown as LawApiClient,
      { caseNumber: "2019헌바1", display: 20, page: 1 })
    expect(r.content[0].text).toContain("전방 일치 후보 101건")
    expect(r.content[0].text).not.toContain("(총 101건")
  })
})
