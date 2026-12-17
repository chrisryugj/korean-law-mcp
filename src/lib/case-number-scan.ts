/**
 * 사건번호 검색(nb=)의 쪽 넘기기 (#226)
 *
 * 법제처 nb= 는 전방 일치다. "80다7"로 물으면 80다7100·80다7101… 같은 후보가 먼저 차고
 * 정확히 같은 80다7 은 다음 쪽에 있을 수 있다. 첫 쪽만 보고 "검색되지 않음"으로 끝내면
 * 실존 판례를 미확인으로 돌려보낸다. 정확 일치가 나오거나 후보가 바닥날 때까지 한도 안에서
 * 쪽을 넘기고, 한도에 걸리거나 응답이 중간에 비면 그 사실을 남긴다.
 */
import type { LawApiClient } from "./api-client.js"
import { ErrorCodes } from "./errors.js"
import type { ToolResponse } from "./types.js"
import { parseConstitutionalXML, parsePrecedentXML, type ConstitutionalItem, type PrecedentItem } from "./xml-parser.js"

export interface CasePage<T> {
  items: T[]
  totalCnt: number
  /** 응답이 스스로 밝힌 쪽 번호. 요청한 쪽과 다르면 그 응답은 어느 쪽인지 믿을 수 없다.
   *  법제처 검색 응답은 루트의 <page> 로 요청한 쪽을 돌려준다(2026-12-17 실측, prec·detc 1·2쪽).
   *  parseSearchXML 은 <page> 가 없으면 1 로 읽으므로, 2쪽 이후 응답에 태그가 빠지면 불일치(미확인)로 본다 */
  page?: number
}

export interface CaseScan<T> {
  /** 처음 정확 일치가 나온 쪽의 일치 항목들 (없으면 빈 배열) */
  hits: T[]
  /** 1쪽 원 결과. 정확 일치가 없을 때 cite_check 가 전방 일치 후보를 재조회 안내로만 적는 데 쓴다 */
  firstItems: T[]
  /** 업스트림 totalCnt. 정확 일치 건수가 아니라 후보 수다(판례는 전방 일치, 헌재결정례는 비슷한 번호까지) */
  candidateCount: number
  /** 실제로 받아 본 후보 수 */
  checked: number
  /** 조회한 쪽 수 */
  pages: number
  /** found: 일치 발견, exhausted: 후보를 다 봄, limit: 쪽 한도, empty: 후보가 남았는데 응답이 빔,
   *  page-mismatch: 응답 쪽 번호가 요청과 달라 조회 완전성을 확인할 수 없음 */
  stop: "found" | "exhausted" | "limit" | "empty" | "page-mismatch"
}

export async function scanCasePages<T>(
  fetchPage: (page: number) => Promise<CasePage<T>>,
  isMatch: (item: T) => boolean,
  maxPages: number
): Promise<CaseScan<T>> {
  let firstItems: T[] = []
  let candidateCount = 0
  let checked = 0
  for (let page = 1; page <= maxPages; page++) {
    const { items, totalCnt, page: reportedPage } = await fetchPage(page)
    if (page === 1) firstItems = items
    candidateCount = Math.max(candidateCount, totalCnt)
    // 응답 쪽 번호가 요청과 다르면(예: 2쪽을 물었는데 page=1) 그 응답이 실제로 어느
    // 쪽인지, 빠진 쪽이 있는지 알 수 없다. 그 안에서 정확 일치를 찾았어도 조회가
    // 완전했다는 근거가 되지 않으므로 확정하지 않고 미확인으로 남긴다.
    if (reportedPage !== undefined && reportedPage !== page) {
      return { firstItems, candidateCount, checked, hits: [], pages: page, stop: "page-mismatch" }
    }
    checked += items.length
    const hits = items.filter(isMatch)
    const base = { firstItems, candidateCount, checked, pages: page }
    if (hits.length > 0) return { ...base, hits, stop: "found" }
    if (checked >= candidateCount) return { ...base, hits, stop: "exhausted" }
    if (items.length === 0) return { ...base, hits, stop: "empty" }
  }
  return { hits: [], firstItems, candidateCount, checked, pages: maxPages, stop: "limit" }
}

/** 헌재결정례 조회의 출처 이름. incompleteScanNote 가 후보 표기를 가른다 */
export const DETC_SOURCE = "헌재결정례"

/** 정확 일치를 못 찾았는데 후보를 다 보지 못한 사유. 다 봤거나 찾았으면 undefined */
export function incompleteScanNote(scan: CaseScan<unknown>, source: string): string | undefined {
  // 헌재결정례의 nb= 는 전방 일치가 아니다(97헌바26 → 2011헌바269·2019헌바26) (#229)
  const kind = source === DETC_SOURCE ? "사건번호 검색 후보" : "전방 일치 후보"
  const rest = `${kind} ${scan.candidateCount}건 중 ${scan.checked}건만 확인했습니다`
  if (scan.stop === "limit") return `${source} ${scan.pages}페이지 조회 한도에 도달해 ${rest}`
  if (scan.stop === "empty") return `${source} ${scan.pages}페이지 응답이 비어 ${rest}`
  if (scan.stop === "page-mismatch") return `${source} ${scan.pages}페이지 응답의 쪽 번호가 요청과 달라 조회 완전성을 확인할 수 없어 ${rest}`
  return undefined
}

/**
 * 정확 일치를 못 찾았는데 후보를 다 보지 못한 경우의 도구 응답 (#229 리뷰).
 * [NOT_FOUND]·"'해당 데이터 없음'을 명시하세요"를 붙이지 않는다. 부존재가 아니라 미확인이다
 */
export function unconfirmedCaseResponse(subject: string, gap: string, retry: string): ToolResponse {
  return {
    content: [{
      type: "text",
      text: `[${ErrorCodes.UNCONFIRMED}] ${subject}을 확인하지 못했습니다(검색 미완료). ${gap}.\n\n` +
        `⚠️ 부존재로 단정하지 마세요. 내용을 추측해 만들지도 마세요. ${retry}`,
    }],
    isError: true,
  }
}

/**
 * 사건번호 하나를 받는 도구에 둘 이상이 들어온 경우 (#229 리뷰). 이어 붙여 찾거나 첫 번호만 보면
 * 부존재·엉뚱한 판정이 나온다. 뽑은 번호를 모두 밝히고 번호마다 부를 호출을 적는다.
 * callFor 는 사건번호를 받아 그 번호 하나로 부를 호출 문자열을 만든다
 */
export function multipleCaseNumbersResponse(caseNumbers: string[], callFor: (caseNo: string) => string): ToolResponse {
  return {
    content: [{
      type: "text",
      text: `[${ErrorCodes.INVALID_PARAM}] 사건번호가 ${caseNumbers.length}개 들어 있습니다: ${caseNumbers.join(", ")}. ` +
        `이 도구는 사건번호 하나씩 조회합니다. 사건번호마다 따로 부르세요:\n` +
        caseNumbers.map(cn => `  - ${callFor(cn)}`).join("\n"),
    }],
    isError: true,
  }
}

/** 판례 사건번호 조회의 쪽 크기·한도. 100건씩 3쪽이면 짧은 일련번호의 후보도 대부분 덮는다 */
const PREC_CASE_PAGE_SIZE = 100
const PREC_CASE_MAX_PAGES = 3

/** 판례(prec) 사건번호 조회. isMatch 를 만족하는 항목이 나올 때까지 쪽을 넘긴다 */
export function scanPrecedentCase(
  apiClient: LawApiClient,
  caseNo: string,
  isMatch: (item: PrecedentItem) => boolean,
  apiKey?: string
): Promise<CaseScan<PrecedentItem>> {
  return scanCasePages(
    async page => parsePrecedentXML(await apiClient.fetchApi({
      endpoint: "lawSearch.do",
      target: "prec",
      extraParams: { nb: caseNo, display: String(PREC_CASE_PAGE_SIZE), page: String(page) },
      apiKey,
    })),
    isMatch,
    PREC_CASE_MAX_PAGES
  )
}

/** 헌재결정례 사건번호 조회의 쪽 크기·한도. 판례 쪽과 같이 100건씩 3쪽 */
const DETC_CASE_PAGE_SIZE = 100
const DETC_CASE_MAX_PAGES = 3

/**
 * 헌재결정례(detc) 사건번호 조회. 헌재 결정은 판례(prec)에 없다 (#205).
 * detc 의 nb= 는 정확 일치가 아니라서(97헌바26 → 2019헌바26 등) isMatch 를 만족하는 항목이 나올 때까지 쪽을 넘긴다.
 * 결과는 기본이 사건명순이라 정확 일치가 수백 번째로 밀린다(2017헌마1 430건 중 181번째, 2022헌마1 788건 중 711번째).
 * 사건번호순(nasc)으로 받으면 실존 결정 20건을 표본으로 모두 83번째 안에 왔다 (#229)
 */
export function scanConstitutionalCase(
  apiClient: LawApiClient,
  caseNo: string,
  isMatch: (item: ConstitutionalItem) => boolean,
  apiKey?: string
): Promise<CaseScan<ConstitutionalItem>> {
  return scanCasePages(
    async page => parseConstitutionalXML(await apiClient.fetchApi({
      endpoint: "lawSearch.do",
      target: "detc",
      extraParams: { nb: caseNo, display: String(DETC_CASE_PAGE_SIZE), page: String(page), sort: "nasc" },
      apiKey,
    })),
    isMatch,
    DETC_CASE_MAX_PAGES
  )
}
