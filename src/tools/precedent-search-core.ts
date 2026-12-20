import type { LawApiClient } from "../lib/api-client.js"
import { parsePrecedentXML, type PrecedentItem } from "../lib/xml-parser.js"
import { buildCompactLegalQueries } from "./compact-query-planner.js"
import type { AiLawArticleSignal } from "./life-law.js"
import type { SearchPrecedentsInput } from "./precedents.js"
import { rethrowIfFatal } from "../lib/fatal-errors.js"
import { extractCaseNumbers, fieldHasExactCase } from "../lib/case-citation.js"

export type PrecedentSearchMode = 1 | 2
export type PrecedentSearchScope = PrecedentSearchMode | "both"

/** search 인자 정규화. search_decisions 의 options 는 스키마 검증 없이 넘어와 "2" 같은 문자열도 온다. */
export function precedentSearchScope(args: SearchPrecedentsInput): PrecedentSearchScope {
  const value = String(args.search ?? 1)
  if (value === "both") return "both"
  return value === "2" ? 2 : 1
}

export interface PrecedentSearchAttempt {
  /** 원천이 명시한 첫 쪽 0건. 로컬 필터·불완전 후보 스캔의 0건에는 붙이지 않는다. */
  emptyConfirmed?: true
  query?: string
  caseNumber?: string
  search?: PrecedentSearchMode
  fromDate?: string
  toDate?: string
  reason: string
  totalCount: number
  hitCount: number
  success: boolean
  outOfRequestedDateRange?: boolean
  semanticAnchor?: string
  validationTermGroups?: string[][]
  requiresResultValidation?: boolean
  validationFailed?: boolean
  error?: string
  /** 사건번호 검색의 쪽 정보. totalCount 는 이 쪽의 정확 일치 건수라 후보 수와 따로 둔다 (#226) */
  caseNumberScan?: CaseNumberScan
}

/**
 * 사건번호(nb=) 검색은 전방 일치라 업스트림 totalCnt 가 정확 일치 건수가 아니다(#226).
 * 이 쪽까지 본 후보 수와 남은 후보가 있는지를 정확 일치 건수(totalCount)와 따로 알린다.
 */
export interface CaseNumberScan {
  /** 업스트림 전방 일치 후보 수 */
  candidateCount: number
  /** 이 쪽까지(앞쪽 포함) 확인한 후보 수 */
  checked: number
  /** 후보를 끝까지 봤는지. false 면 다음 쪽에 정확 일치가 더 있을 수 있다 */
  complete: boolean
  /** 남은 후보가 있으면 이어서 볼 쪽 번호 */
  nextPage?: number
  /** 응답의 쪽 번호가 요청과 달랐다 (#241). 그 응답은 어느 쪽인지 알 수 없어 확인 건수에 넣지 않았다 */
  pageMismatch?: { requested: number; received: number }
}

export interface PrecedentHit {
  id: string
  title: string
  caseNumber?: string
  court?: string
  date?: string
  decisionType?: string
  sourceQuery?: string
  semanticAnchor?: string
  searchMode: PrecedentSearchMode
  outOfRequestedDateRange?: boolean
}

export interface StructuredPrecedentSearchResult {
  originalArgs: SearchPrecedentsInput
  totalCount: number
  page: number
  hits: PrecedentHit[]
  attempts: PrecedentSearchAttempt[]
  fallbackUsed: boolean
  successfulAttempt?: PrecedentSearchAttempt
  /** 사건번호 검색일 때만. 결과를 낸 시도(없으면 첫 사건번호 시도)의 쪽 정보 (#226) */
  caseNumberScan?: CaseNumberScan
}

export interface PrecedentSearchContext {
  aiLawArticles?: AiLawArticleSignal[]
  route?: {
    params?: Record<string, unknown>
    pipeline?: Array<{ params?: Record<string, unknown> }>
  }
  documentHints?: string[]
  fallbackPolicy?: "full" | "body" | "none"
  maxFallbackAttempts?: number
  validateResult?: (input: PrecedentSearchValidationInput) => boolean | Promise<boolean>
}

export interface PrecedentSearchValidationInput {
  originalArgs: SearchPrecedentsInput
  attempt: PrecedentSearchAttempt
  hits: PrecedentHit[]
}

interface SearchOnceInput {
  query?: string
  caseNumber?: string
  search: PrecedentSearchMode
  reason: string
  semanticAnchor?: string
  validationTermGroups?: string[][]
  requiresResultValidation?: boolean
  relaxDateRange?: boolean
  /** 보정 검색이 골라낸 사건번호: 사용자가 쪽을 정하지 않았으므로 정확 일치가 나올 때까지 몇 쪽 더 본다 (#226) */
  followCasePages?: boolean
}

/** followCasePages 일 때 볼 최대 쪽 수 (시작 쪽 포함) */
const FOLLOW_CASE_MAX_PAGES = 3

interface SearchOnceResult {
  attempt: PrecedentSearchAttempt
  page: number
  hits: PrecedentHit[]
  rawHits: PrecedentHit[]
}

function cleanDate(date?: string): string | undefined {
  const value = (date || "").replace(/[.\-\s]/g, "")
  return value || undefined
}

function isDateInRange(date: string | undefined, fromDate?: string, toDate?: string): boolean {
  const normalized = cleanDate(date)
  if (!normalized) return true
  // 범위 끝도 같은 형태(숫자만)로 맞춘다 — "2024-12-31"·"2024.12.31" 도 prncYd 로는 숫자만 넘어가므로
  // 문자열 그대로 비교하면 같은 해의 판례가 전부 범위 밖으로 걸러진다.
  const from = cleanDate(fromDate)
  const to = cleanDate(toDate)
  if (from && normalized < from) return false
  if (to && normalized > to) return false
  return true
}

function todayYmd(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000) // 한국 시각
  return d.toISOString().slice(0, 10).replace(/-/g, "")
}

function hasDateRange(args: SearchPrecedentsInput): boolean {
  return !!(args.fromDate || args.toDate)
}

function resultTotalCount(args: SearchPrecedentsInput, attempt: PrecedentSearchAttempt, hits: PrecedentHit[]): number {
  return hasDateRange(args) ? hits.length : attempt.totalCount
}

function toHit(
  item: PrecedentItem,
  sourceQuery: string | undefined,
  searchMode: PrecedentSearchMode,
  semanticAnchor?: string
): PrecedentHit {
  return {
    id: item.판례일련번호,
    title: item.판례명,
    caseNumber: item.사건번호 || undefined,
    court: item.법원명 || undefined,
    date: cleanDate(item.선고일자) || item.선고일자 || undefined,
    decisionType: item.판결유형 || undefined,
    // 판례상세링크는 싣지 않는다 (2026-09-23 리뷰 C5). 업스트림 링크는 요청 키(OC=)를 박은 채
    // &amp; 로 인코딩돼 와서(실측) 찍으면 서버 폴백 키가 새고 링크로도 못 쓴다. 후속 조회는 id 로 한다.
    sourceQuery,
    semanticAnchor,
    searchMode,
  }
}

function attemptKey(input: SearchOnceInput): string {
  if (input.caseNumber) return `case:${input.caseNumber}`
  return `query:${input.search}:${input.query || ""}`
}

function markDateRelaxed(hits: PrecedentHit[], args: SearchPrecedentsInput): PrecedentHit[] {
  return hits.map(hit => ({
    ...hit,
    outOfRequestedDateRange: !isDateInRange(hit.date, args.fromDate, args.toDate),
  }))
}

function caseNumberScan(
  candidateCount: number, page: number, display: number, itemsOnPage: number,
  pageMismatch?: CaseNumberScan["pageMismatch"]
): CaseNumberScan {
  // 쪽 번호가 어긋난 응답은 세지 않는다. 같은 쪽을 다시 부르라고 nextPage 로 돌리지도 않는다 (#241)
  if (pageMismatch) {
    return { candidateCount, checked: Math.min(candidateCount, (page - 1) * display), complete: false, pageMismatch }
  }
  const checked = Math.min(candidateCount, (page - 1) * display + itemsOnPage)
  const complete = checked >= candidateCount
  // 후보가 남았는데 이 쪽이 비었으면 다음 쪽 번호를 주지 않는다. 렌더가 "응답이 비었다"로 밝힌다
  return { candidateCount, checked, complete, nextPage: !complete && itemsOnPage > 0 ? page + 1 : undefined }
}

async function runPrecedentSearchOnce(
  apiClient: LawApiClient,
  args: SearchPrecedentsInput,
  input: SearchOnceInput
): Promise<SearchOnceResult> {
  // 참조 법령과 검색어를 함께 넘기면 법제처가 둘을 엉뚱하게 섞는다(해고+근로기준법 → 1970년 판례 1건, 참조 법령만이면 3,141건).
  // 참조 법령이 있으면 검색어는 넘기지 않고, 받아 온 판례(100건)의 사건명에서 거른다
  const refFilter = args.refLaw && input.query && !input.caseNumber ? input.query.trim().split(/\s+/).filter(Boolean) : undefined
  const extraParams: Record<string, string> = {
    // 쪽을 따라가는 사건번호 보정 검색도 100건씩 받는다. 정확 일치만 남으므로 표시 건수는 늘지 않는다
    display: refFilter || input.followCasePages ? "100" : String(args.display || 20),
    page: String(args.page || 1),
  }
  if (input.query && !args.refLaw) extraParams.query = input.query
  if (input.search === 2) extraParams.search = "2"
  if (input.caseNumber) extraParams.nb = input.caseNumber
  if (args.court) extraParams.curt = args.court
  // 참조 법령(법제처 판례 목록 JO: 참조법령명). 판결 참조조문에 그 법령이 든 판례만
  if (args.refLaw) extraParams.JO = args.refLaw
  if (args.sort) extraParams.sort = args.sort
  // 선고일 범위는 법제처에 넘긴다(prncYd). 종전엔 받아 온 한 페이지 안에서만 걸러, 오래된 기간을 물으면 최신 판례 한 페이지가
  // 다 걸러지고 「기간 밖 대체 결과」만 남았다(손해배상·대법원·2015년: 법제처 98건 → 우리 0건). 기간을 푼 재시도는 넘기지 않는다
  if (hasDateRange(args) && !input.relaxDateRange) extraParams.prncYd = `${args.fromDate?.replace(/\D/g, "") || "19000101"}~${args.toDate?.replace(/\D/g, "") || todayYmd()}`

  const fetchPage = async (page: number) => parsePrecedentXML(await apiClient.fetchApi({
    endpoint: "lawSearch.do",
    target: "prec",
    extraParams: { ...extraParams, page: String(page) },
    apiKey: args.apiKey,
  }))
  const firstPage = Number(extraParams.page)
  let lastPage = firstPage
  let parsed = await fetchPage(firstPage)
  // 사건번호 검색에서 응답의 쪽 번호가 요청과 다르면(2쪽을 물었는데 1쪽이 다시 옴) 그 응답이
  // 어느 쪽 후보인지 알 수 없다. 확인 건수에도 결과에도 넣지 않고 미완료 사유로 남긴다 (#241, #231 과 같은 규칙)
  const mismatchAt = (page: number) =>
    input.caseNumber && parsed.page !== page ? { requested: page, received: parsed.page } : undefined
  let pageMismatch = mismatchAt(firstPage)
  const isExact = (item: PrecedentItem) => fieldHasExactCase(item.사건번호 || "", input.caseNumber!)
  while (!pageMismatch && input.followCasePages && lastPage - firstPage + 1 < FOLLOW_CASE_MAX_PAGES && !parsed.items.some(isExact) &&
    parsed.items.length > 0 && lastPage * Number(extraParams.display) < parsed.totalCnt) {
    parsed = await fetchPage(++lastPage)
    pageMismatch = mismatchAt(lastPage)
  }
  const pageItems = pageMismatch ? [] : parsed.items
  const items = input.caseNumber
    ? pageItems.filter(isExact)
    : refFilter
      ? pageItems.filter(item => refFilter.every(w => (item.판례명 || "").includes(w))).slice(0, args.display || 20)
      : pageItems
  const rawHits = items.map(item => toHit(item, input.query, input.search, input.semanticAnchor))
  const hits = input.relaxDateRange || !hasDateRange(args)
    ? markDateRelaxed(rawHits, args)
    : rawHits.filter(hit => isDateInRange(hit.date, args.fromDate, args.toDate))

  const attempt: PrecedentSearchAttempt = {
    ...(parsed.emptyConfirmed && firstPage === 1 ? { emptyConfirmed: true as const } : {}),
    query: input.query,
    caseNumber: input.caseNumber,
    search: input.search,
    fromDate: args.fromDate,
    toDate: args.toDate,
    reason: input.reason,
    totalCount: input.caseNumber || refFilter ? items.length : parsed.totalCnt,
    hitCount: hits.length,
    success: hits.length > 0,
    outOfRequestedDateRange: input.relaxDateRange ? hits.some(hit => hit.outOfRequestedDateRange) : undefined,
    semanticAnchor: input.semanticAnchor,
    validationTermGroups: input.validationTermGroups,
    requiresResultValidation: input.requiresResultValidation,
    caseNumberScan: input.caseNumber
      ? caseNumberScan(parsed.totalCnt, lastPage, Number(extraParams.display), parsed.items.length, pageMismatch)
      : undefined,
  }

  return {
    attempt,
    page: parsed.page,
    hits,
    rawHits,
  }
}

function exactCaseNumber(args: SearchPrecedentsInput): string | undefined {
  if (args.caseNumber) return args.caseNumber.replace(/\s/g, "")
  if (precedentSearchScope(args) === 2) return undefined
  const query = (args.query || "").replace(/\s/g, "")
  const [caseNo] = extractCaseNumbers(query)
  return caseNo === query ? caseNo : undefined
}

function firstAttempt(args: SearchPrecedentsInput): SearchOnceInput {
  const caseNumber = exactCaseNumber(args)
  const search = precedentSearchScope(args) === 2 ? 2 : 1
  if (caseNumber) {
    return {
      caseNumber,
      search,
      reason: "case_number",
    }
  }

  return {
    query: args.query,
    search,
    reason: "original_query",
  }
}

function fallbackInputs(args: SearchPrecedentsInput, context: PrecedentSearchContext): SearchOnceInput[] {
  const originalQuery = args.query || args.caseNumber || ""
  const inputs: SearchOnceInput[] = []
  const fallbackPolicy = context.fallbackPolicy ?? "full"

  if (fallbackPolicy === "none" || exactCaseNumber(args)) return inputs

  if (args.query && precedentSearchScope(args) !== 2) {
    inputs.push({
      query: args.query,
      search: 2,
      reason: "body_search",
    })
  }

  if (fallbackPolicy === "body") return inputs

  const candidates = buildCompactLegalQueries({
    originalQuery,
    includeOriginal: true,
    caseNumber: args.caseNumber,
    documentHints: context.documentHints,
    aiLawArticles: context.aiLawArticles,
    route: context.route,
    max: context.maxFallbackAttempts ?? 5,
  })

  for (const candidate of candidates) {
    const requiresResultValidation = candidate.requiresResultValidation ||
      candidate.source === "ai_law_article_title" ||
      candidate.source === "ai_law_law_article_title"
    if (candidate.source === "case_number") {
      inputs.push({
        caseNumber: candidate.query,
        search: candidate.search,
        reason: "case_number",
        semanticAnchor: candidate.semanticAnchor,
        validationTermGroups: candidate.validationTermGroups,
        requiresResultValidation,
        followCasePages: true,
      })
    } else {
      inputs.push({
        query: candidate.query,
        search: candidate.search,
        reason: candidate.source,
        semanticAnchor: candidate.semanticAnchor,
        validationTermGroups: candidate.validationTermGroups,
        requiresResultValidation,
      })
    }
  }

  return inputs
}

export async function searchPrecedentsStructured(
  apiClient: LawApiClient,
  args: SearchPrecedentsInput,
  context: PrecedentSearchContext = {}
): Promise<StructuredPrecedentSearchResult> {
  const attempts: PrecedentSearchAttempt[] = []
  const seen = new Set<string>()
  let page = args.page || 1
  const dateRelaxationCandidates: SearchOnceResult[] = []

  const run = async (input: SearchOnceInput): Promise<SearchOnceResult | null> => {
    const key = attemptKey(input)
    if (seen.has(key)) return null
    seen.add(key)

    const result = await runPrecedentSearchOnce(apiClient, args, input)
    attempts.push(result.attempt)
    page = result.page

    const validationHits = result.hits.length > 0 ? result.hits : hasDateRange(args) ? result.rawHits : []
    if (validationHits.length > 0 && result.attempt.requiresResultValidation && context.validateResult) {
      try {
        const accepted = await context.validateResult({
          originalArgs: args,
          attempt: result.attempt,
          hits: validationHits,
        })
        if (!accepted) {
          result.attempt.success = false
          result.attempt.hitCount = 0
          result.attempt.validationFailed = true
          result.attempt.error = "validation_failed"
          result.hits = []
        }
      } catch (error) {
        rethrowIfFatal(error)
        result.attempt.success = false
        result.attempt.hitCount = 0
        result.attempt.validationFailed = true
        result.attempt.error = error instanceof Error ? error.message : String(error)
        result.hits = []
      }
    }

    if (
      hasDateRange(args) &&
      result.rawHits.length > 0 &&
      result.hits.length === 0 &&
      !result.attempt.validationFailed &&
      dateRelaxationCandidates.length === 0
    ) {
      dateRelaxationCandidates.push(result)
    }
    return result
  }

  const initial = await run(firstAttempt(args))
  // 쪽 안내는 사건번호로 바로 찾은 검색에만 붙인다. 보정 검색이 고른 사건번호에 page 를 안내하면
  // 같은 page 가 원 검색어에도 걸려 엉뚱한 결과를 부른다 (#226)
  const primaryScan = exactCaseNumber(args) ? initial?.attempt.caseNumberScan : undefined

  // search="both" (#167): 제목 적중 몇 건으로 끝내지 않고 본문검색까지 합친다. 사건번호 exact 조회는 제외.
  if (initial && args.query && precedentSearchScope(args) === "both" && initial.attempt.reason === "original_query") {
    const body = await run({ query: args.query, search: 2, reason: "body_search" })
    const titleIds = new Set(initial.hits.map(hit => hit.id))
    const hits = [...initial.hits, ...(body?.hits ?? []).filter(hit => !titleIds.has(hit.id))]
    if (hits.length > 0) {
      return {
        originalArgs: args,
        totalCount: hasDateRange(args) ? hits.length : Math.max(initial.attempt.totalCount, body?.attempt.totalCount ?? 0),
        page,
        hits,
        attempts,
        fallbackUsed: false,
        successfulAttempt: initial.attempt.success ? initial.attempt : body?.attempt,
      }
    }
  }

  if (initial?.attempt.success) {
    return {
      originalArgs: args,
      totalCount: resultTotalCount(args, initial.attempt, initial.hits),
      page,
      hits: initial.hits,
      attempts,
      fallbackUsed: false,
      successfulAttempt: initial.attempt,
      caseNumberScan: primaryScan,
    }
  }

  for (const input of fallbackInputs(args, context)) {
    const result = await run(input)
    if (result?.attempt.success) {
      return {
        originalArgs: args,
        totalCount: resultTotalCount(args, result.attempt, result.hits),
        page,
        hits: result.hits,
        attempts,
        fallbackUsed: true,
        successfulAttempt: result.attempt,
      }
    }
  }

  const dateRelaxationCandidate = dateRelaxationCandidates[0]
  if (dateRelaxationCandidate) {
    const relaxedHits = markDateRelaxed(dateRelaxationCandidate.rawHits, args)
    const relaxedAttempt: PrecedentSearchAttempt = {
      ...dateRelaxationCandidate.attempt,
      reason: "date_relaxed",
      hitCount: relaxedHits.length,
      success: relaxedHits.length > 0,
      outOfRequestedDateRange: relaxedHits.some(hit => hit.outOfRequestedDateRange),
    }
    attempts.push(relaxedAttempt)
    return {
      originalArgs: args,
      totalCount: resultTotalCount(args, relaxedAttempt, relaxedHits),
      page,
      hits: relaxedHits,
      attempts,
      fallbackUsed: true,
      successfulAttempt: relaxedAttempt,
      caseNumberScan: primaryScan,
    }
  }

  return {
    originalArgs: args,
    totalCount: 0,
    page,
    hits: [],
    attempts,
    fallbackUsed: attempts.length > 1,
    caseNumberScan: primaryScan,
  }
}
