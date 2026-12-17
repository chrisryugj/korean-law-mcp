import { afterEach, describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { lawCache } from "../lib/cache.js"
import { ExecutionLimitError } from "../lib/execution-limits.js"
import { runWithRequestContext } from "../lib/session-state.js"
import { searchLawFallbacks } from "./search-fallbacks.js"
import { explainLegalTerm } from "./explain-legal-term.js"
import { getTermArticles } from "./knowledge-base.js"
import { getPenalties } from "./penalties.js"

// 다른 도구가 보조로 부르는 공개 도구는 예산 소진·취소를 isError 결과로 바꾸면 안 된다.
// 호출부는 isError 를 "없음"으로 읽어 "0건"·"찾지 못했습니다"로 내보낸다.
const budget = async (): Promise<never> => {
  throw new ExecutionLimitError("Request upstream work budget exceeded (max 48 attempts).")
}
const EMPTY_ADMRUL = "<AdmRulSearch><totalCnt>0</totalCnt></AdmRulSearch>"
const EMPTY_EFLAW = "<LawSearch><totalCnt>0</totalCnt></LawSearch>"

afterEach(() => {
  lawCache.clear()
})

describe("search_law 0건 폴백: 보조 검색의 예산 소진", () => {
  it("행정규칙 폴백이 예산 소진이면 0건으로 끝내지 않고 던진다", async () => {
    const apiClient = {
      searchLaw: async () => EMPTY_EFLAW,
      searchAdminRule: budget,
    } as unknown as LawApiClient
    await expect(
      searchLawFallbacks(apiClient, { query: "외국환거래규정", display: 20 }, Promise.resolve([]))
    ).rejects.toBeInstanceOf(ExecutionLimitError)
  })

  it("자치법규 폴백이 예산 소진이면 0건으로 끝내지 않고 던진다", async () => {
    const apiClient = {
      searchLaw: async () => EMPTY_EFLAW,
      searchAdminRule: async () => EMPTY_ADMRUL,
      searchOrdinance: budget,
    } as unknown as LawApiClient
    await expect(
      searchLawFallbacks(apiClient, { query: "광진구 주차장 조례", display: 20 }, Promise.resolve([]))
    ).rejects.toBeInstanceOf(ExecutionLimitError)
  })

  it("요청이 취소되면 행정규칙 폴백 실패를 0건으로 읽지 않는다", async () => {
    const controller = new AbortController()
    controller.abort(new Error("client disconnected"))
    const apiClient = {
      searchLaw: async () => EMPTY_EFLAW,
      searchAdminRule: async () => { throw new Error("aborted") },
    } as unknown as LawApiClient
    await expect(
      runWithRequestContext({ signal: controller.signal }, () =>
        searchLawFallbacks(apiClient, { query: "은행업감독규정", display: 20 }, Promise.resolve([])))
    ).rejects.toThrow("aborted")
  })
})

describe("explain_legal_term: 용어 도구의 예산 소진", () => {
  it("용어 도구가 예산 소진이면 [NOT_FOUND] 로 끝내지 않고 던진다", async () => {
    const apiClient = { fetchApi: budget } as unknown as LawApiClient
    await expect(explainLegalTerm(apiClient, { term: "전세금" })).rejects.toBeInstanceOf(ExecutionLimitError)
  })

  it("get_term_articles 의 연계 조회 catch 도 예산 소진을 '조회 실패' 결과로 바꾸지 않는다", async () => {
    const apiClient = { fetchApi: budget } as unknown as LawApiClient
    await expect(getTermArticles(apiClient, { term: "전세금", display: 10 })).rejects.toBeInstanceOf(ExecutionLimitError)
  })
})

describe("get_penalties: 부과기준 별표 조회의 예산 소진", () => {
  it("별표 조회가 예산 소진이면 '별표를 찾지 못했습니다'로 끝내지 않는다", async () => {
    const lawJson = { 법령: {
      기본정보: { 법령명_한글: "근로기준법", 법령ID: "001872", 시행일자: "20261008" },
      조문: { 조문단위: [
        { 조문여부: "전문", 조문번호: "107", 조문내용: "제12장 벌칙" },
        { 조문여부: "조문", 조문번호: "116", 조문제목: "과태료", 조문내용: "제116조(과태료) ① 제48조를 위반한 자에게는 500만원 이하의 과태료를 부과한다." },
      ] },
    } }
    const apiClient = {
      searchLaw: vi.fn(async () => `<LawSearch><totalCnt>1</totalCnt><law id="1"><법령일련번호>285279</법령일련번호><법령명한글><![CDATA[근로기준법]]></법령명한글><법령ID>001872</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`),
      getLawText: vi.fn(async () => JSON.stringify(lawJson)),
      getAnnexes: budget,
    } as unknown as LawApiClient
    const r = await getPenalties(apiClient, { lawName: "근로기준법" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("budget exceeded")
    expect(r.content[0].text).not.toContain("부과기준 별표를 찾지 못했습니다")
  })
})
