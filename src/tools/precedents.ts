import { z } from "zod"
import type { LawApiClient } from "../lib/api-client.js"
import { cleanHtml } from "../lib/article-parser.js"
import { truncateResponse } from "../lib/schemas.js"
import { SimpleCache } from "../lib/cache.js"
import { ErrorCodes, LawApiError, dateFilterNote, formatToolError, notFoundResponse } from "../lib/errors.js"
import { fetchWithRetry } from "../lib/fetch-with-retry.js"
import { readResponseText } from "../lib/response-body.js"
import { UpstreamRecordMissingError } from "../lib/upstream-miss.js"
import { containsHtmlMarkup } from "../lib/body-shape.js"
import { fieldText } from "../lib/precedent-body.js"
import { rethrowIfFatal } from "../lib/fatal-errors.js"
import { throwIfRequestCancelled } from "../lib/session-state.js"
import {
  type ExternalHttpsProxyConfig,
  getExternalHttpsProxyConfig,
  requestExternalHttps,
} from "../lib/external-https-proxy.js"
import {
  compactBody,
  densifyLawRefs,
  densifyPrecedentRefs,
  stripRepeatedSummary,
} from "../lib/decision-compact.js"
import {
  type CaseNumberScan,
  precedentSearchScope,
  searchPrecedentsStructured,
  type StructuredPrecedentSearchResult,
} from "./precedent-search-core.js"
import { scanPrecedentCase, incompleteScanNote, multipleCaseNumbersResponse, unconfirmedCaseResponse } from "../lib/case-number-scan.js"
import { extractCaseNumbers, fieldHasExactCase, isConstitutionalCaseNumber } from "../lib/case-citation.js"
import { getConstitutionalDecisionByCaseNumber } from "./constitutional-decisions.js"

export const searchPrecedentsSchema = z.object({
  query: z.string().optional().describe("검색 키워드 (예: '자동차', '담보권')"),
  search: z.union([z.number().int().min(1).max(2), z.literal("both")]).optional()
    .describe("검색범위: 1=판례명 검색(기본), 2=본문검색, \"both\"=판례명+본문 합침(법리·사실관계·유사판례 탐색용, 판례ID 중복 제거)"),
  court: z.string().optional().describe("법원명 필터 (예: '대법원', '서울고등법원')"),
  caseNumber: z.string().optional().describe("사건번호 (예: '2009느합133'). 법제처가 전방 일치로 찾으므로 정확히 같은 사건번호만 보이고, 후보가 남으면 이어 볼 page 를 안내한다"),
  display: z.number().min(1).max(100).default(20).describe("결과 수 (기본:20, 최대:100)"),
  page: z.number().min(1).default(1).describe("페이지 번호 (기본:1)"),
  sort: z.enum(["lasc", "ldes", "dasc", "ddes", "nasc", "ndes"]).optional()
    .describe("정렬: lasc/ldes(법령명), dasc/ddes(날짜), nasc/ndes(사건번호)"),
  refLaw: z.string().optional().describe("참조 법령명 (예: '근로기준법'). 판결이 참조조문으로 든 법령으로 거름"),
  fromDate: z.string().optional().describe("선고일 시작 (YYYYMMDD)"),
  toDate: z.string().optional().describe("선고일 종료 (YYYYMMDD)"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

export type SearchPrecedentsInput = z.infer<typeof searchPrecedentsSchema>;

function renderNoPrecedentResult(result: StructuredPrecedentSearchResult): string {
  const kw = result.originalArgs.query || result.originalArgs.caseNumber || "관련 키워드"
  const keywords = kw.trim().split(/\s+/)
  const { fromDate, toDate } = result.originalArgs
  const lines = [`[NOT_FOUND] '${kw}' 판례 검색 결과가 없습니다.`, "", "⚠️ LLM은 판례를 추측/생성하지 마세요. 사용자에게 '검색 실패'를 보고하세요.", ...dateFilterNote({ fromDate, toDate })]
  // 헌재 결정은 판례(prec)에 없어 이 검색에는 늘 0건이다. 결정이 없다는 뜻이 아니다 (#229)
  const ccNo = extractCaseNumbers(kw).find(isConstitutionalCaseNumber)
  if (ccNo) {
    lines.push("")
    lines.push(`ℹ️ '${ccNo}'은 헌재 사건번호입니다. 헌재 결정은 판례가 아니라 헌재결정례에 수록돼 판례 검색에는 나오지 않습니다. 이 결과로 결정이 없다고 하지 마세요.`)
    lines.push(`다음: search_decisions(domain="constitutional", options={caseNumber:"${ccNo}"}, sort="nasc") 또는 execute_tool(tool_name="get_precedent_text", params={caseNumber:"${ccNo}"}) 로 결정 본문`)
  }
  // 보정 검색이 고른 사건번호의 쪽 번호가 어긋났으면 그 사건번호는 다 보지 못했다 (#241)
  for (const attempt of result.attempts) {
    const mismatch = attempt.caseNumberScan?.pageMismatch
    if (!attempt.caseNumber || !mismatch) continue
    lines.push("")
    lines.push(`⚠ 사건번호 '${attempt.caseNumber}' 보정 검색은 ${mismatch.requested}페이지를 요청했는데 법제처 응답은 ${mismatch.received}페이지라 ` +
      `후보 ${attempt.caseNumberScan!.candidateCount}건 중 ${attempt.caseNumberScan!.checked}건만 확인했습니다(검색 미완료). 그 판례의 부존재로 단정하지 마세요. ` +
      `잠시 뒤 search_decisions(domain="precedent", options={caseNumber:"${attempt.caseNumber}"}, display=100, page=${mismatch.requested}) 로 다시 조회하세요.`)
  }
  if (keywords.length >= 2) {
    lines.push("")
    lines.push("힌트: 법제처 API는 공백 구분 키워드를 AND 조건으로 처리합니다. 키워드가 많을수록 결과가 줄어듭니다.")
    lines.push(`재시도 제안: "${keywords[0]}" 또는 "${keywords.slice(0, 2).join(" ")}"`)
  }
  if (result.attempts.length > 1) {
    lines.push("")
    lines.push(`검색 보정 시도: ${result.attempts.map(attempt => {
      const label = attempt.caseNumber || attempt.query || "(빈 검색어)"
      const scope = attempt.search === 2 ? ", 본문검색" : ""
      return `${label}${scope}`
    }).join(" → ")}`)
  }
  lines.push("")
  lines.push("대안:")
  lines.push(`  1. 해석례 검색: search_decisions(domain="interpretation", query="${kw}")`)
  lines.push(`  2. 법령 검색: search_law(query="${kw}")`)
  return lines.join("\n")
}

/**
 * 사건번호 검색은 전방 일치라 이 쪽에 정확 일치가 없어도 다음 쪽에 있을 수 있다 (#226).
 * 후보를 다 보지 못했으면 NOT_FOUND 로 끝내지 않고 확인한 범위와 이어 볼 쪽을 알린다.
 */
function renderIncompleteCaseResult(result: StructuredPrecedentSearchResult, scan: CaseNumberScan): string {
  const caseNo = result.originalArgs.caseNumber || result.originalArgs.query || ""
  const mismatch = scan.pageMismatch
  if (mismatch) {
    return [
      `사건번호 '${caseNo}' 정확 일치 판례를 ${mismatch.requested}페이지에서 확인하지 못했습니다(검색 미완료).`,
      `${mismatch.requested}페이지를 요청했는데 법제처 응답은 ${mismatch.received}페이지라 어느 쪽 후보인지 알 수 없어 확인 건수에 넣지 않았습니다. ` +
        `전방 일치 후보 ${scan.candidateCount}건 중 ${scan.checked}건만 확인했습니다.`,
      `다음: 잠시 뒤 같은 조건에 page=${mismatch.requested} 로 다시 조회하세요.`,
      "",
      "⚠️ 부존재로 단정하지 마세요. 판례를 추측해 만들지도 마세요.",
    ].join("\n")
  }
  const lines = [
    `사건번호 '${caseNo}' 정확 일치 판례가 ${result.page}페이지까지 확인한 후보에는 없습니다(검색 미완료).`,
    `법제처 사건번호 검색은 전방 일치라 후보 ${scan.candidateCount}건 중 ${scan.checked}건만 확인했습니다.`,
    scan.nextPage
      ? `다음: 같은 조건에 page=${scan.nextPage} 를 넣어 이어서 조회하세요.`
      : `${result.page}페이지 응답이 비어 나머지 후보를 받지 못했습니다. 잠시 뒤 다시 조회하세요.`,
    "",
    "⚠️ 부존재로 단정하지 마세요. 판례를 추측해 만들지도 마세요.",
  ]
  return lines.join("\n")
}

export function renderPrecedentSearchResult(result: StructuredPrecedentSearchResult): string {
  const args = result.originalArgs
  const scan = result.caseNumberScan
  if (result.hits.length === 0) {
    return scan && !scan.complete ? renderIncompleteCaseResult(result, scan) : renderNoPrecedentResult(result)
  }

  // both 로 두 검색이 다 돈 경우: attempts[0]=제목, [1]=본문 (fallback 으로 넘어갔으면 일반 렌더)
  const both = precedentSearchScope(args) === "both" && !result.fallbackUsed && result.attempts.length === 2
  const scopeCount = (i: number) => (args.fromDate || args.toDate) ? result.attempts[i].hitCount : result.attempts[i].totalCount
  // 사건번호 검색의 totalCount 는 이 쪽의 정확 일치 건수다. 1쪽에서 후보를 다 본 경우만 "총"이라 쓴다 (#226)
  const caseScanHeader = scan && !(scan.complete && result.page === 1)
    ? `판례 검색 결과 (사건번호 정확 일치 ${result.totalCount}건: 전방 일치 후보 ${scan.candidateCount}건 중 ${scan.checked}건까지 확인, ${result.page}페이지)`
    : undefined
  let output = both
    ? `판례 검색 결과 (제목검색 ${scopeCount(0)}건 · 본문검색 ${scopeCount(1)}건, 중복 제외 ${result.hits.length}건 표시, ${result.page}페이지)`
    : caseScanHeader ?? `판례 검색 결과 (총 ${result.totalCount}건, ${result.page}페이지)`
  if (args.fromDate || args.toDate) {
    output += ` [기간: ${args.fromDate || "시작"} ~ ${args.toDate || "종료"}]`
  }
  output += `:\n\n`

  for (const hit of result.hits) {
    output += `[${hit.id}] ${hit.title}\n`
    output += `  사건번호: ${hit.caseNumber || "N/A"}\n`
    output += `  법원: ${hit.court || "N/A"}\n`
    output += `  선고일: ${hit.date || "N/A"}\n`
    output += `  판결유형: ${hit.decisionType || "N/A"}\n`
    if (hit.outOfRequestedDateRange) {
      output += `  범위: 요청 기간 밖 fallback 결과\n`
    }
    if (both) {
      output += `  적중: ${hit.searchMode === 2 ? "본문검색" : "제목검색"}\n`
    }
    output += `\n`
  }

  if (result.fallbackUsed && result.successfulAttempt) {
    const attempt = result.successfulAttempt
    const label = attempt.caseNumber || attempt.query || "(빈 검색어)"
    const scope = attempt.search === 2 ? "본문검색" : "제목검색"
    const dateNote = attempt.outOfRequestedDateRange ? ", 요청 기간 밖 결과 포함" : ""
    output += `검색 보정: ${attempt.reason}="${label}" (${scope}${dateNote})\n\n`
  }

  if (scan?.nextPage) {
    output += `⚠ 사건번호 검색은 전방 일치라 후보 ${scan.candidateCount}건 중 ${scan.checked}건까지만 확인했습니다. 같은 사건번호의 판례가 더 있을 수 있으니 page=${scan.nextPage} 로 이어서 조회하세요.\n\n`
  }

  // 안내는 직접 노출 도구(V3_EXPOSED)로 적는다. get_precedent_text·find_similar_precedents 는
  // 목록에 없어서 이름 그대로 부르면 클라이언트가 막는다.
  if (result.hits[0]?.id) {
    output += `💡 다음: get_decision_text(domain="precedent", id="${result.hits[0].id}") 로 판결문 전문. full=true 로 축약 해제. 유사판례 원하면 execute_tool(tool_name="find_similar_precedents", params={query:"…"}) 사용.\n`
  }

  // 제목에 우연히 맞은 몇 건으로 끝났을 수 있다 (#167). 법리 탐색이면 본문검색 쪽이 훨씬 넓다.
  const attempt = result.successfulAttempt
  if (args.query && !result.fallbackUsed && attempt?.reason === "original_query" && attempt.search === 1 &&
      precedentSearchScope(args) === 1 && result.totalCount <= 3) {
    output += `💡 제목검색 적중이 ${result.totalCount}건뿐입니다. 법리·사실관계·유사판례 탐색이면 본문검색도 보세요: search_decisions(domain="precedent", query="${args.query}", options={search:"both"}) (본문만은 search:2).\n`
  }

  return output
}

export async function searchPrecedents(
  apiClient: LawApiClient,
  args: SearchPrecedentsInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    const { validatePrecedentSearchResult } = await import("./precedent-evidence.js")
    const result = await searchPrecedentsStructured(apiClient, args, {
      validateResult: validation => validatePrecedentSearchResult(apiClient, validation, { apiKey: args.apiKey }),
    })
    const output = renderPrecedentSearchResult(result)
    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }],
      // 다음 쪽에 후보가 남은 사건번호 검색은 실패가 아니다: 이어서 볼 쪽을 안내한다 (#226)
      isError: (result.hits.length === 0 && !result.caseNumberScan?.nextPage) || undefined,
      ...(result.hits.length === 0 && result.attempts.length > 0 && result.attempts.every(a => a.emptyConfirmed)
        ? { _meta: { emptyConfirmed: true as const } } : {}),
    };
  } catch (error) {
    return formatToolError(error, "search_precedents")
  }
}

export const getPrecedentTextSchema = z.object({
  id: z.string().optional().describe("판례일련번호 (search_precedents 결과에서 획득)"),
  caseNumber: z.string().optional().describe("사건번호 (id 대신, 예: '2013다61381'). 사건번호로 찾아 그 판례를 준다. 헌재 사건번호(예: '97헌바26')는 헌재결정례에서 찾아 결정을 준다"),
  court: z.string().optional().describe("caseNumber 와 함께: 같은 사건번호가 여러 법원에 있을 때 법원명 (예: '대법원', '서울고등법원')"),
  caseName: z.string().optional().describe("사건명 (선택, 검증용)"),
  full: z.boolean().optional().describe("true=전문 그대로. 미지정 시 '전문' 섹션을 계단식 축약 (판시/요지/참조는 항상 full)"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

/** 도구 입력(id 또는 caseNumber) */
export type GetPrecedentTextArgs = z.infer<typeof getPrecedentTextSchema>;
/** 본문 조회 내부 입력. id 가 정해진 뒤 */
export type GetPrecedentTextInput = Omit<GetPrecedentTextArgs, "id"> & { id: string };

interface PrecedentBasic {
  판례명?: string
  사건번호?: string
  법원명?: string
  선고일자?: string
  사건종류명?: string
  판결유형?: string
}

interface PrecedentContent {
  판시사항?: string
  판결요지?: string
  참조조문?: string
  참조판례?: string
  전문?: string
}

/** 큰 판결문을 전역 법령 캐시 500건에 쌓지 않는다. JSON 파싱은 cache miss에만 한다. */
export const precedentCache = new SimpleCache(20)

/** 상세 렌더와 인용 추적이 같은 원문 record를 공유한다. 원시 JSON은 보관하지 않는다. */
export async function getPrecedentRecord(
  apiClient: LawApiClient,
  args: GetPrecedentTextInput,
): Promise<Record<string, unknown> | null> {
  throwIfRequestCancelled()
  const cacheKey = `${args.id}:${args.caseName ?? ""}`
  const cached = precedentCache.get<Record<string, unknown>>(cacheKey)
  if (cached) return cached
  const extraParams: Record<string, string> = { ID: args.id }
  if (args.caseName) extraParams.LM = args.caseName
  const text = await apiClient.fetchApi({
    endpoint: "lawService.do", target: "prec", type: "JSON", extraParams, apiKey: args.apiKey,
  })
  throwIfRequestCancelled()
  const data: unknown = JSON.parse(text)
  if (isMissingPrecedentJson(data)) return null
  const record = (data as { PrecService: Record<string, unknown> }).PrecService
  if (typeof record !== "object" || Array.isArray(record)) return null
  if (![record.판시사항, record.판결요지, record.판례내용].some(value => normalizeHtmlText(fieldText(value)))) {
    throw new LawApiError(`판례 ID ${args.id}: 메타데이터·참조만 반환되어 판결 본문을 확인하지 못했습니다. 자료의 부존재로 단정하지 마세요.`, ErrorCodes.UPSTREAM_NO_DATA)
  }
  precedentCache.set(cacheKey, record, 24 * 60 * 60 * 1000)
  return record
}

function formatPrecedentText(
  basic: PrecedentBasic,
  content: PrecedentContent,
  full?: boolean
): string {
  let output = `=== ${basic.판례명 || "판례"} ===\n\n`;

  output += `기본 정보:\n`;
  output += `  사건번호: ${basic.사건번호 || "N/A"}\n`;
  output += `  법원: ${basic.법원명 || "N/A"}\n`;
  output += `  선고일: ${basic.선고일자 || "N/A"}\n`;
  output += `  사건종류: ${basic.사건종류명 || "N/A"}\n`;
  output += `  판결유형: ${basic.판결유형 || "N/A"}\n\n`;

  if (content.판시사항) {
    output += `판시사항:\n${content.판시사항}\n\n`;
  }

  if (content.판결요지) {
    output += `판결요지:\n${content.판결요지}\n\n`;
  }

  if (content.참조조문) {
    output += `참조조문:\n${densifyLawRefs(content.참조조문)}\n\n`;
  }

  if (content.참조판례) {
    output += `참조판례:\n${densifyPrecedentRefs(content.참조판례)}\n\n`;
  }

  if (content.전문) {
    const deduped = stripRepeatedSummary(content.전문, [content.판시사항, content.판결요지]);
    const compacted = compactBody(deduped, { full });
    output += `전문:\n${compacted}\n`;
  }

  return output;
}

/** 테스트 도달용 공개. 프로덕션 소비자는 이 파일 안뿐이다 */
export function normalizeHtmlText(html: string): string {
  const withBlockBreaks = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|div|tr|table|tbody|thead|tfoot|ul|ol|li|h[1-6])\s*>/gi, "\n")
    .replace(/<\s*(p|div|tr|table|tbody|thead|tfoot|ul|ol|li|h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<\/\s*td\s*>/gi, "\t")
    .replace(/<\s*td\b[^>]*>/gi, "")

  return cleanHtml(withBlockBreaks)
    .replace(/\r/g, "")
    .replace(/\u00a0/g, " ")
    // 2026-09-23 리뷰 C7: `[ \t]+\n` 은 긴 공백 덩어리에서 제곱이다(&nbsp; 3만 개 842ms, 10만 개 13.8초).
    // 덩어리를 먼저 한 칸으로 접으면 같은 결과를 선형으로 낸다(퍼즈 30만 건 차이 0).
    .replace(/[ \t]{2,}/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function hasSubstantiveTaxlawBody(text: string): boolean {
  const compact = text.replace(/\s+/g, "")
  if (compact.length < 20) return false
  return !/(내용없음|본문없음|조회된내용이없습니다|자료가없습니다)/.test(compact)
}

function normalizeTaxlawBodyCandidate(value: unknown): string {
  if (typeof value !== "string") return ""
  const body = normalizeHtmlText(value)
  return hasSubstantiveTaxlawBody(body) ? body : ""
}

/** 국세청 법령해석 본문 조회(customs-interpretations.ts)도 같은 응답 구조를 쓴다 */
export function extractTaxlawEditorBody(actionData: any): string {
  const editorList = Array.isArray(actionData.dcmHwpEditorDVOList)
    ? actionData.dcmHwpEditorDVOList
    : []

  for (const item of editorList) {
    const value = typeof item?.dcmFleByte === "string" ? item.dcmFleByte : ""
    if (!containsHtmlMarkup(value) && value.length <= 100) continue
    const body = normalizeTaxlawBodyCandidate(value)
    if (body) return body
  }

  return ""
}

function extractTaxlawBody(actionData: any, dcm: any): string {
  return extractTaxlawEditorBody(actionData) || normalizeTaxlawBodyCandidate(dcm?.ntstDcmCntn)
}

function extractIframeSrc(html: string): string {
  return html.match(/<iframe\b[^>]*\bsrc\s*=\s*["']?\s*([^"'>\s]+)\s*["']?/i)?.[1] || ""
}

function extractHiddenPrecSeq(html: string): string {
  return html.match(/id\s*=\s*["']precSeq["'][^>]*value\s*=\s*["']?\s*(\d+)/i)?.[1] || ""
}

function normalizeUrl(url: string, base = "https://www.law.go.kr"): string {
  return new URL(url, base).toString()
}

function iframeMatchesPrecedentId(iframeUrl: string, id: string): boolean {
  try {
    return new URL(iframeUrl).searchParams.get("precSeq") === id
  } catch {
    return false
  }
}

function isMissingPrecedentJson(data: unknown): boolean {
  if (!data || typeof data !== "object") return true
  const obj = data as Record<string, unknown>
  return !obj.PrecService
}

async function fetchText(response: Response, context: string): Promise<string> {
  const text = await readResponseText(response)
  if (!response.ok) {
    throw new Error(`${context} failed with HTTP ${response.status}`)
  }
  return text
}

export async function fetchTaxlawAction(ntstDcmId: string, referer: string): Promise<any> {
  const body = new URLSearchParams({
    actionId: "ASIQTB002PR01",
    paramData: JSON.stringify({ dcmDVO: { ntstDcmId } }),
  })
  const headers = {
    "content-type": "application/x-www-form-urlencoded",
    "origin": "https://taxlaw.nts.go.kr",
    "referer": referer,
    "x-requested-with": "XMLHttpRequest",
  }

  const proxyConfig = getExternalHttpsProxyConfig()
  if (proxyConfig) {
    const response = await requestExternalHttps("https://taxlaw.nts.go.kr/action.do", {
      method: "POST",
      headers,
      body: body.toString(),
    }, proxyConfig)
    if (!response.ok) {
      throw new Error(`taxlaw action.do failed with HTTP ${response.status}`)
    }
    return JSON.parse(response.text)
  }

  const response = await fetchWithRetry("https://taxlaw.nts.go.kr/action.do", {
    method: "POST",
    headers,
    body: body.toString(),
  })

  const text = await fetchText(response, "taxlaw action.do")
  return JSON.parse(text)
}

function getResponseHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | null {
  const value = headers[name.toLowerCase()] ?? headers[name]
  if (Array.isArray(value)) return value[0] || null
  return value || null
}

async function fetchManualRedirect(
  url: string,
  proxyConfig: ExternalHttpsProxyConfig | null
): Promise<{ status: number; location: string | null }> {
  if (proxyConfig && new URL(url).protocol === "https:") {
    const response = await requestExternalHttps(url, {
      method: "GET",
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    }, proxyConfig)
    return {
      status: response.status,
      location: getResponseHeader(response.headers, "location"),
    }
  }

  const response = await fetchWithRetry(url, { redirect: "manual" })
  void response.body?.cancel().catch(() => {})
  return {
    status: response.status,
    location: response.headers.get("location"),
  }
}

/** 판례 본문 fallback 경로에서 따라가도 되는 호스트 (법제처·국세청만) */
function isAllowedFallbackHost(hostname: string): boolean {
  return /(^|\.)law\.go\.kr$/i.test(hostname) || /(^|\.)nts\.go\.kr$/i.test(hostname)
}

async function resolveTaxlawDetailUrl(iframeUrl: string): Promise<string> {
  let currentUrl = iframeUrl
  const proxyConfig = getExternalHttpsProxyConfig()
  for (let redirectCount = 0; redirectCount < 3; redirectCount++) {
    if (!isAllowedFallbackHost(new URL(currentUrl).hostname)) {
      throw new Error("precedent fallback redirect target is not an allowed host")
    }
    const iframeResponse = await fetchManualRedirect(currentUrl, proxyConfig)
    const location = iframeResponse.location
    if (!location) {
      throw new Error(`precedent iframe did not include taxlaw redirect location (HTTP ${iframeResponse.status})`)
    }

    const nextUrl = normalizeUrl(location, currentUrl)
    const parsedNextUrl = new URL(nextUrl)
    if (!isAllowedFallbackHost(parsedNextUrl.hostname)) {
      throw new Error("precedent fallback redirect target is not an allowed host")
    }
    if (parsedNextUrl.searchParams.get("ntstDcmId")) {
      return nextUrl
    }
    if (parsedNextUrl.hostname === "taxlaw.nts.go.kr") {
      throw new Error("HTML fallback response did not expose ntstDcmId")
    }
    currentUrl = nextUrl
  }

  throw new Error("HTML fallback response did not expose ntstDcmId")
}

/**
 * HTML 폴백 페이지가 "요청한 판례가 이 페이지에 없다"고 말한 경우.
 * 폴백 기구 자체가 깨진 것(iframe·ntstDcmId 누락 등)과 구별해야 한다 —
 * 전자는 자료 부존재의 두 번째 증거이고, 후자는 우리 쪽 복구 경로의 고장이다.
 */
class PrecedentAbsentError extends Error {
  constructor(id: string) {
    super(`판례 ID ${id}: 법제처 JSON 응답과 국세법령정보 HTML 폴백 어디에도 본문이 없습니다.`)
    this.name = "PrecedentAbsentError"
  }
}

async function fetchHtmlFallbackPrecedent(
  apiClient: LawApiClient,
  args: GetPrecedentTextInput,
  extraParams: Record<string, string>
): Promise<{ basic: PrecedentBasic; content: PrecedentContent }> {
  const html = await apiClient.fetchApi({
    endpoint: "lawService.do",
    target: "prec",
    type: "HTML",
    extraParams,
    apiKey: args.apiKey,
  })

  const hiddenPrecSeq = extractHiddenPrecSeq(html)
  const iframeSrc = extractIframeSrc(html)
  const iframeUrl = iframeSrc ? normalizeUrl(iframeSrc) : ""
  // 부존재 단정에는 양성 신호가 필요하다: 뷰어 페이지가 실제로 렌더됐고(precSeq 마커
  // 존재) 그 값이 요청 ID와 다를 때만 "그 판례가 없다"의 둘째 증거다. 마커 자체가 없는
  // 페이지(점검·안티봇 변형 등)는 자료 부존재가 아니라 폴백 기구 고장으로 취급한다.
  if (hiddenPrecSeq && hiddenPrecSeq !== args.id && !iframeMatchesPrecedentId(iframeUrl, args.id)) {
    throw new PrecedentAbsentError(args.id)
  }
  if (!iframeUrl) {
    throw new Error("HTML fallback response did not include a precedent iframe URL")
  }

  const taxlawDetailUrl = await resolveTaxlawDetailUrl(iframeUrl)
  const ntstDcmId = new URL(taxlawDetailUrl).searchParams.get("ntstDcmId")
  if (!ntstDcmId) {
    throw new Error("HTML fallback response did not expose ntstDcmId")
  }

  const actionJson = await fetchTaxlawAction(ntstDcmId, taxlawDetailUrl)
  const actionData = actionJson?.data?.ASIQTB002PR01
  const dcm = actionData?.dcmDVO
  if (!dcm) {
    throw new Error("HTML fallback taxlaw response did not include dcmDVO")
  }

  const body = extractTaxlawBody(actionData, dcm)
  if (!body) {
    throw new Error("HTML fallback taxlaw response did not include precedent body")
  }

  return {
    basic: {
      판례명: dcm.ntstDcmTtl,
      사건번호: dcm.ntstDcmDscmCntn || dcm.ntstPrdgHpnnNoCntn,
      법원명: dcm.ogzNm,
      선고일자: dcm.ntstDcmRgtDt,
      사건종류명: "국세법령정보시스템 판례",
      판결유형: dcm.ntstDcmClNm,
    },
    content: {
      판결요지: dcm.ntstDcmGistCntn && normalizeHtmlText(String(dcm.ntstDcmGistCntn)),
      전문: body,
    },
  }
}

export async function getPrecedentText(
  apiClient: LawApiClient,
  rawArgs: GetPrecedentTextArgs
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    let id = rawArgs.id
    if (!id && rawArgs.caseNumber) {
      // 사건번호로 판례일련번호를 찾는다 (같은 사건번호만). nb= 는 전방 일치라 정확 일치가
      // 뒤쪽에 있을 수 있어 한도 안에서 쪽을 넘긴다 (#226)
      // "헌법재판소 1999. 10. 21. 97헌바26 결정"처럼 인용 문장을 주면 사건번호가 하나일 때 그것으로 찾는다
      const compact = rawArgs.caseNumber.replace(/\s+/g, "")
      const inProse = extractCaseNumbers(rawArgs.caseNumber)
      if (inProse.length > 1) {
        return multipleCaseNumbersResponse(inProse, cn => `execute_tool(tool_name="get_precedent_text", params={caseNumber:"${cn}"})`)
      }
      const nb = inProse.length === 1 ? inProse[0] : compact
      // 헌재 결정은 판례(prec)에 없다. 헌재결정례에서 찾아 결정 본문을 준다 (#229)
      if (isConstitutionalCaseNumber(nb)) return await getConstitutionalDecisionByCaseNumber(apiClient, nb, rawArgs)
      const court = rawArgs.court?.replace(/\s+/g, "")
      const scan = await scanPrecedentCase(apiClient, nb, item =>
        fieldHasExactCase(item.사건번호 || "", nb) && (!court || (item.법원명 || "").replace(/\s+/g, "").includes(court)),
      rawArgs.apiKey)
      id = scan.hits[0]?.판례일련번호 || undefined
      if (!id) {
        const gap = incompleteScanNote(scan, "판례 검색")
        if (gap) {
          return unconfirmedCaseResponse(`사건번호 '${rawArgs.caseNumber}' 판례`, gap,
            `잠시 뒤 다시 조회하거나 search_decisions(domain="precedent", options={caseNumber:"${nb}"}, display=100, page=N) 로 쪽을 넘겨 확인하세요.`)
        }
        return { content: [{ type: "text", text: `[NOT_FOUND] 사건번호 '${rawArgs.caseNumber}' 판례를 찾지 못했습니다. 법원 표기·부호(다·도·두 등)를 확인하세요.` }], isError: true }
      }
    }
    if (!id) return { content: [{ type: "text", text: "[INVALID_INPUT] id(판례일련번호) 또는 caseNumber(사건번호) 가 필요합니다." }], isError: true }
    const args: GetPrecedentTextInput = { ...rawArgs, id }
    const extraParams: Record<string, string> = { ID: args.id };
    if (args.caseName) extraParams.LM = args.caseName;

    let prec: Record<string, unknown> | null
    try {
      prec = await getPrecedentRecord(apiClient, args)
    } catch (err) {
      rethrowIfFatal(err)
      // 확인 재시도까지 마친 미스는 판정이 끝났다 — HTML 폴백을 더 돌아도 같은 답이고
      // 왕복만 는다. 국세법령정보 판례는 이 가지로 오지 않는다: 실측(ID 615819)상
      // 88바이트 `{"Law": "일치하는 판례가 없습니다…"}` 봉투로 와서, 아래
      // isMissingPrecedentJson 분기가 폴백을 태운다.
      if (err instanceof UpstreamRecordMissingError) throw err
      if (err instanceof LawApiError && err.code === ErrorCodes.UPSTREAM_NO_DATA) throw err
      const fallback = await fetchHtmlFallbackPrecedent(apiClient, args, extraParams)
      const output = formatPrecedentText(fallback.basic, fallback.content, args.full)
      return {
        content: [{
          type: "text",
          text: truncateResponse(output)
        }]
      };
    }

  if (!prec) {
    const fallback = await fetchHtmlFallbackPrecedent(apiClient, args, extraParams)
    const output = formatPrecedentText(fallback.basic, fallback.content, args.full)
    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }]
    };
  }

  // API returns fields directly in PrecService, not nested
  const basic = {
    판례명: fieldText(prec.사건명),
    사건번호: fieldText(prec.사건번호),
    법원명: fieldText(prec.법원명),
    선고일자: fieldText(prec.선고일자),
    사건종류명: fieldText(prec.사건종류명),
    판결유형: fieldText(prec.판결유형)
  };
  // 법제처 JSON 필드는 줄바꿈을 <br/> 로 싣는다. 전문 축약의 문장 경계("다.\n")도 이걸 펴야 잡힌다.
  // 폴백 본문은 이미 정규화돼 오므로 여기(JSON 경로)서만 편다 — 두 번 돌리면 풀린 &lt; 뒤 글자가 태그로 지워진다
  const clean = (v: unknown) => normalizeHtmlText(fieldText(v))
  const content = {
    판시사항: clean(prec.판시사항),
    판결요지: clean(prec.판결요지),
    참조조문: clean(prec.참조조문),
    참조판례: clean(prec.참조판례),
    전문: clean(prec.판례내용)
  };

  const output = formatPrecedentText(basic, content, args.full)

  return {
    content: [{
      type: "text",
      text: truncateResponse(output)
    }]
  };
  } catch (error) {
    rethrowIfFatal(error)
    // 두 원천(JSON 봉투 + HTML 폴백)이 나란히 없다고 답한 경우만 부존재로 표면화한다.
    // 폴백 기구 고장은 여전히 외부 API 오류다.
    if (error instanceof PrecedentAbsentError) {
      return notFoundResponse(error.message, [
        "search_decisions{domain:'precedent'}로 사건번호·판례명을 다시 검색해 유효한 ID를 확인하세요.",
        "ID를 임의로 만들지 마세요.",
      ])
    }
    return formatToolError(error, "get_precedent_text")
  }
}
