/**
 * #241: 사건번호 검색에서 요청한 쪽과 응답의 쪽 번호가 다르면 그 응답을 확인 건수에 넣지 않는다.
 * 2쪽을 물었는데 1쪽이 다시 오면 아직 보지 못한 후보까지 확인한 것으로 표시해
 * caseNumberScan.complete 가 true 가 되고, 이 신호로 조회를 끝내는 호출자가 정확 일치를 놓쳤다.
 * 같은 꼴: 검색 보정의 쪽 따라가기(followCasePages), 헌재결정례 사건번호 검색의 다음 쪽 안내.
 */
import { beforeEach, describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { searchPrecedentsStructured } from "./precedent-search-core.js"
import { precedentCache, renderPrecedentSearchResult, searchPrecedents } from "./precedents.js"
import { searchConstitutionalDecisions } from "./constitutional-decisions.js"

beforeEach(() => precedentCache.clear())

/** 이슈 본문의 재현 모의 응답. repeat 이면 어느 쪽을 물어도 1쪽을 돌려준다 */
function issueApi(repeat: boolean) {
  const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
    const page = repeat ? 1 : Number(q.page)
    const no = page === 1 ? "80다71" : "80다7"
    return `<PrecSearch><totalCnt>2</totalCnt><page>${page}</page>` +
      `<prec><판례일련번호>${page}</판례일련번호><사건명>시험</사건명>` +
      `<사건번호>${no}</사건번호><법원명>대법원</법원명><선고일자>19800909</선고일자></prec></PrecSearch>`
  }
  return { fetchApi } as unknown as LawApiClient
}

const precRows = (nums: string[], start: number) => nums.map((s, i) =>
  `<prec><판례일련번호>${start + i + 1}</판례일련번호><사건명>시험</사건명>` +
  `<사건번호>${s}</사건번호><법원명>대법원</법원명><선고일자>19800909</선고일자></prec>`).join("")

describe("searchPrecedentsStructured: 응답 쪽 번호가 요청과 다르면 (#241)", () => {
  it("정상 응답은 종전대로 2쪽에서 후보를 다 본 것으로 표시한다", async () => {
    const r = await searchPrecedentsStructured(issueApi(false), { caseNumber: "80다7", display: 1, page: 2 })
    expect(r.hits.map(h => h.id)).toEqual(["2"])
    expect(r.caseNumberScan).toEqual({ candidateCount: 2, checked: 2, complete: true })
  })

  it("2쪽을 물었는데 1쪽이 다시 오면 확인 건수에 넣지 않고 미완료 사유를 남긴다", async () => {
    const r = await searchPrecedentsStructured(issueApi(true), { caseNumber: "80다7", display: 1, page: 2 })
    expect(r.hits).toEqual([])
    expect(r.caseNumberScan).toEqual({
      candidateCount: 2, checked: 1, complete: false, pageMismatch: { requested: 2, received: 1 },
    })
  })

  it("첫 쪽 요청은 반복 응답이어도 종전과 같다", async () => {
    const r = await searchPrecedentsStructured(issueApi(true), { caseNumber: "80다7", display: 1, page: 1 })
    expect(r.caseNumberScan).toEqual({ candidateCount: 2, checked: 1, complete: false, nextPage: 2 })
  })

  it("쪽 번호가 어긋난 응답에 정확 일치가 들어 있어도 그 쪽의 결과로 쓰지 않는다", async () => {
    // 2쪽 이후 응답에 <page> 가 빠지면 1쪽으로 읽혀 불일치다 (#231 에서 정한 규칙)
    const fetchApi = async () => `<PrecSearch><totalCnt>2</totalCnt>${precRows(["80다7"], 1)}</PrecSearch>`
    const r = await searchPrecedentsStructured({ fetchApi } as unknown as LawApiClient, { caseNumber: "80다7", display: 1, page: 2 })
    expect(r.hits).toEqual([])
    expect(r.caseNumberScan?.complete).toBe(false)
    expect(r.caseNumberScan?.pageMismatch).toEqual({ requested: 2, received: 1 })
  })

  it("렌더는 NOT_FOUND 대신 요청·응답 쪽 번호와 같은 쪽 재조회를 알린다", async () => {
    const out = await searchPrecedents(issueApi(true), { caseNumber: "80다7", display: 1, page: 2 })
    const text = out.content[0].text
    expect(text).not.toContain("[NOT_FOUND]")
    expect(text).toContain("2페이지를 요청했는데 법제처 응답은 1페이지")
    expect(text).toContain("후보 2건 중 1건만 확인")
    expect(text).toContain("page=2")
    expect(text).not.toContain("page=3")
    expect(text).toContain("부존재로 단정하지 마세요")
  })

  it("renderPrecedentSearchResult 도 같은 미확인 문구를 낸다 (search_decisions·impact_map 경로)", async () => {
    const r = await searchPrecedentsStructured(issueApi(true), { caseNumber: "80다7", display: 1, page: 2 })
    expect(renderPrecedentSearchResult(r)).toContain("검색 미완료")
  })
})

describe("검색 보정의 쪽 따라가기도 어긋난 쪽을 세지 않는다 (#241)", () => {
  /** 101건 중 정확 일치가 2쪽에 있다. repeat 이면 2쪽 요청에 1쪽을 다시 준다 */
  function followApi(repeat: boolean) {
    const nums = [...Array.from({ length: 100 }, (_, i) => `80다7${100 + i}`), "80다7"]
    const asked: Array<Record<string, string>> = []
    const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
      asked.push(q)
      if (!q.nb) return `<PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>`
      const n = Number(q.display), page = repeat ? 1 : Number(q.page), start = (page - 1) * n
      return `<PrecSearch><totalCnt>${nums.length}</totalCnt><page>${page}</page>${precRows(nums.slice(start, start + n), start)}</PrecSearch>`
    }
    return { api: { fetchApi } as unknown as LawApiClient, asked }
  }

  it("2쪽 요청에 1쪽이 다시 오면 그 시도의 쪽 정보를 완료로 적지 않는다", async () => {
    const { api, asked } = followApi(true)
    const r = await searchPrecedentsStructured(api, { query: "대법원 80다7 판결 요지", display: 20, page: 1 })
    const attempt = r.attempts.find(a => a.caseNumber === "80다7")
    expect(attempt?.caseNumberScan).toEqual({
      candidateCount: 101, checked: 100, complete: false, pageMismatch: { requested: 2, received: 1 },
    })
    expect(attempt?.success).toBe(false)
    // 어긋난 응답을 받은 뒤 다음 쪽으로 넘어가지도, 같은 쪽을 다시 부르지도 않는다
    expect(asked.filter(q => q.nb).map(q => q.page)).toEqual(["1", "2"])
  })

  it("보정 검색까지 결과가 없으면 어긋난 쪽 때문에 그 사건번호를 다 보지 못했다고 밝힌다", async () => {
    const { api } = followApi(true)
    const out = await searchPrecedents(api, { query: "대법원 80다7 판결 요지", display: 20, page: 1 })
    const text = out.content[0].text
    expect(text).toContain("사건번호 '80다7' 보정 검색은 2페이지를 요청했는데 법제처 응답은 1페이지")
    expect(text).toContain("부존재로 단정하지 마세요")
  })

  it("정상 응답이면 종전대로 2쪽의 정확 일치를 찾는다", async () => {
    const { api } = followApi(false)
    const r = await searchPrecedentsStructured(api, { query: "대법원 80다7 판결 요지", display: 20, page: 1 })
    expect(r.hits.map(h => h.caseNumber)).toEqual(["80다7"])
  })
})

describe("헌재결정례 사건번호 검색: 응답 쪽 번호가 요청과 다르면 (#241)", () => {
  const detcRow = (id: number, no: string) => `<Detc><헌재결정례일련번호>${id}</헌재결정례일련번호><사건명>x</사건명>` +
    `<사건번호>${no}</사건번호><종국일자>20200101</종국일자></Detc>`

  it("2쪽을 물었는데 1쪽이 다시 오면 같은 쪽을 다음 쪽으로 안내하지 않고 어긋남을 알린다", async () => {
    const fetchApi = async () => `<DetcSearch><totalCnt>2</totalCnt><page>1</page>${detcRow(1, "97헌바261")}</DetcSearch>`
    const r = await searchConstitutionalDecisions({ fetchApi } as unknown as LawApiClient,
      { caseNumber: "97헌바26", display: 1, page: 2 })
    const text = r.content[0].text
    expect(text).toContain("2페이지를 요청했는데 법제처 응답은 1페이지")
    expect(text).not.toContain("1번째까지 봤습니다")
    expect(text).toContain("부존재로 단정하지 마세요")
  })

  it("2쪽 응답이 비고 쪽 번호가 빠져도 후보에 없다고 단정하지 않는다", async () => {
    const fetchApi = async () => `<DetcSearch><totalCnt>2</totalCnt></DetcSearch>`
    const r = await searchConstitutionalDecisions({ fetchApi } as unknown as LawApiClient,
      { caseNumber: "97헌바26", display: 1, page: 2 })
    const text = r.content[0].text
    expect(text).not.toContain("후보 2건에 없습니다")
    expect(text).toContain("2페이지를 요청했는데 법제처 응답은 1페이지")
  })

  it("정상 2쪽 응답은 종전대로다", async () => {
    const fetchApi = async () => `<DetcSearch><totalCnt>2</totalCnt><page>2</page>${detcRow(2, "97헌바26")}</DetcSearch>`
    const r = await searchConstitutionalDecisions({ fetchApi } as unknown as LawApiClient,
      { caseNumber: "97헌바26", display: 1, page: 2 })
    expect(r.content[0].text).not.toContain("요청했는데")
    expect(r.content[0].text).not.toContain("정확히 같은 사건번호")
  })
})
