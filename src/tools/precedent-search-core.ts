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
}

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

async function runPrecedentSearchOnce(
  apiClient: LawApiClient,
  args: SearchPrecedentsInput,
  input: SearchOnceInput
): Promise<SearchOnceResult> {
  // 참조 법령과 검색어를 함께 넘기면 법제처가 둘을 엉뚱하게 섞는다(해고+근로기준법 → 1970년 판례 1건, 참조 법령만이면 3,141건).
  // 참조 법령이 있으면 검색어는 넘기지 않고, 받아 온 판례(100건)의 사건명에서 거른다
  const refFilter = args.refLaw && input.query && !input.caseNumber ? input.query.trim().split(/\s+/).filter(Boolean) : undefined
  const extraParams: Record<string, string> = {
    display: refFilter ? "100" : String(args.display || 20),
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

  const xmlText = await apiClient.fetchApi({
    endpoint: "lawSearch.do",
    target: "prec",
    extraParams,
    apiKey: args.apiKey,
  })
  const parsed = parsePrecedentXML(xmlText)
  const items = input.caseNumber
    ? parsed.items.filter(item => fieldHasExactCase(item.사건번호 || "", input.caseNumber!))
    : refFilter
      ? parsed.items.filter(item => refFilter.every(w => (item.판례명 || "").includes(w))).slice(0, args.display || 20)
      : parsed.items
  const rawHits = items.map(item => toHit(item, input.query, input.search, input.semanticAnchor))
  const hits = input.relaxDateRange || !hasDateRange(args)
    ? markDateRelaxed(rawHits, args)
    : rawHits.filter(hit => isDateInRange(hit.date, args.fromDate, args.toDate))

  const attempt: PrecedentSearchAttempt = {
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
    }
  }

  return {
    originalArgs: args,
    totalCount: 0,
    page,
    hits: [],
    attempts,
    fallbackUsed: attempts.length > 1,
  }
}
