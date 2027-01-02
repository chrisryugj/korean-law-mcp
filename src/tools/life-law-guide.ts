/**
 * 찾기 쉬운 생활법령정보(easylaw.go.kr, 법제처) 해설 검색.
 *
 * 생활법령 Open API 서비스키(EASYLAW_SERVICE_KEY)가 있으면 키워드 통합검색을 직접 부르고(분류 10종, 본문 전문 식별값 포함),
 * 지자체 생활조례(region)·외국어 생활법령(lang)도 연다. 직접 검색이 비면 낱말을 줄여 다시 찾는다.
 * 그래도 없거나 키가 없으면 법제처가 2026. 11. 23. 공개한 생활법령 MCP(https://open.easylaw.go.kr/mcp, 인증키 없음)의
 * search_life_law 로 대신한다(검색어를 줄이거나 넓혀 다시 찾는다).
 */
import { z } from "zod"
import type { LawApiClient } from "../lib/api-client.js"
import { fetchWithRetry } from "../lib/fetch-with-retry.js"
import { truncateResponse } from "../lib/schemas.js"
import { formatToolError, LawApiError, ErrorCodes } from "../lib/errors.js"
import { rethrowIfFatal } from "../lib/fatal-errors.js"
import { cleanHtml } from "../lib/article-parser.js"
import type { ToolResponse } from "../lib/types.js"
import { easylawConfigured } from "../lib/easylaw-client.js"
import { aiSearchQuery } from "./chain-law-lookup.js"
import { directAllKeyword, directEasyBylaw, directMultiLang, LIFE_LAW_LANGS } from "./life-law-direct.js"

export const LIFE_LAW_MCP_URL = "https://open.easylaw.go.kr/mcp"

export const searchLifeLawSchema = z.object({
  question: z.string().min(1).describe("생활 속 법률 질문. 이름·연락처 같은 개인정보는 뺀다 (예: '전세 보증금을 집주인이 안 돌려주면 어떻게 하나요?')"),
  keywords: z.array(z.string()).max(4).optional().describe(
    "선택. 자동 추출 대신 쓸 핵심 명사 2~4개. 본문 문자열 검색이라 결과가 없으면 같은 뜻의 다른 말(집주인→임대인, 월급→임금)로 바꿔 다시 찾는다"
  ),
  maxItems: z.number().min(1).max(10).default(3).describe("분류별 최대 건수 (1~10, 기본 3)"),
  region: z.string().optional().describe("선택. 지자체 이름(예: '광진구', '경기도 연천군'). 주면 그 지자체 조례를 쉬운 말로 풀어 쓴 생활조례 해설에서 찾는다"),
  lang: z.enum(Object.keys(LIFE_LAW_LANGS) as [string, ...string[]]).optional().describe("선택. 외국어 생활법령 목록 언어. keywords 가 있으면 그 언어 제목에서 거른다"),
})

export type SearchLifeLawInput = z.infer<typeof searchLifeLawSchema>

/** 분류마다 필드 이름이 다르다(2026. 11. 28. 실응답): 관심규정해설 ov·tree, 백문백답 onhunqueCts(질문)·onhunansCts(답),
 *  대법원판례 judItm(판시사항)·precGst(판결요지), 헌법재판소결정례 dtmItm·detcGst, 백문백답 법령명 onhunqueConLsiNm, 카드뉴스 kwrdNm·easycsmlsNm */
type LifeLawItem = Record<string, unknown>
interface LifeLawSection { section?: string; count?: number; items?: LifeLawItem[] }
export interface LifeLawResult {
  query_used?: string
  broadened?: boolean
  note?: string
  sections?: LifeLawSection[]
}

/** SSE(text/event-stream) 또는 JSON 응답에서 JSON-RPC 결과를 꺼낸다 */
export function parseLifeLawResponse(body: string): LifeLawResult {
  const dataLines = body.split(/\r?\n/).filter(l => l.startsWith("data:")).map(l => l.slice(5).trim())
  const raw = dataLines.length ? dataLines[dataLines.length - 1] : body.trim()
  const rpc = JSON.parse(raw) as { result?: { structuredContent?: unknown; content?: Array<{ text?: string }>; isError?: boolean }; error?: { message?: string } }
  if (rpc.error) throw new LawApiError(`생활법령 MCP 오류: ${rpc.error.message ?? "알 수 없음"}`, ErrorCodes.API_ERROR)
  const result = rpc.result
  if (!result) throw new LawApiError("생활법령 MCP 응답에 결과가 없습니다", ErrorCodes.API_ERROR)
  const text = result.content?.[0]?.text ?? ""
  if (result.isError) throw new LawApiError(`생활법령 MCP 오류: ${text.slice(0, 200)}`, ErrorCodes.API_ERROR)
  const structured = result.structuredContent as LifeLawResult | undefined
  return structured && typeof structured === "object" ? structured : JSON.parse(text) as LifeLawResult
}

const QUESTION_FIELDS = ["onhunqueCts", "judItm", "dtmItm", "kwrdNm"]
const BODY_FIELDS = ["ov", "onhunansCts", "precGst", "detcGst"]
const str = (v: unknown): string => (typeof v === "string" ? v : "")
const firstField = (it: LifeLawItem, keys: string[]): string => keys.map(k => str(it[k])).find(Boolean) ?? ""

/** 발췌 정리: 태그·엔티티를 풀고 공백을 하나로. 업스트림 검색어 강조가 남긴 "보증금 을" 같은 조사 앞 공백은 원문 그대로 둔다 */
function excerpt(ov: string, max = 600): string {
  const text = cleanHtml(ov).replace(/\s+/g, " ").trim()
  return text.length > max ? `${text.slice(0, max)}…` : text
}

export function renderLifeLawResult(args: SearchLifeLawInput, r: LifeLawResult): ToolResponse {
  const sections = (r.sections ?? []).filter(s => (s.items ?? []).length > 0)
  if (sections.length === 0) {
    const lines = [
      `[NOT_FOUND] 생활법령 '${args.question}' 검색 결과가 없습니다.`,
      "",
      "⚠️ 이 도구는 실제 데이터를 찾지 못했습니다. 결과를 추측하거나 지어내지 마세요.",
      "힌트: 생활법령 검색은 키워드가 본문에 글자 그대로 있어야 찾는 문자열 검색입니다. keywords 에 같은 뜻의 다른 표현(갱신→적성검사, 집주인→임대인, 월급→임금)을 2~4개 넣어 다시 찾으세요.",
    ]
    if (r.query_used) lines.splice(1, 0, `실제 검색어: ${r.query_used}`)
    return { content: [{ type: "text", text: lines.join("\n") }], isError: true }
  }
  const out: string[] = [`찾기 쉬운 생활법령정보(법제처) 검색 결과${r.query_used ? ` · 실제 검색어: ${r.query_used}` : ""}`]
  if (r.broadened || r.note) out.push(`※ ${r.note ?? "질문 전체로는 결과가 없어 검색어를 줄이거나 넓혀 조회했습니다. 결과가 질문과 맞는지 확인하세요."}`)
  for (const s of sections) {
    out.push("", `## ${s.section ?? "기타"} (${s.count ?? s.items!.length}건 중 ${s.items!.length}건)`)
    s.items!.forEach((it, i) => {
      const path = str(it.tree).split(">").map(p => p.trim()).filter(Boolean).join(" > ")
      out.push(`${i + 1}. ${str(it.title) || str(it.easycsmlsNm) || "(제목 없음)"}${path ? ` [${path}]` : ""}`)
      const question = excerpt(firstField(it, QUESTION_FIELDS), 300)
      if (question) out.push(`   질문·쟁점: ${question}`)
      const body = excerpt(firstField(it, BODY_FIELDS))
      if (body) out.push(`   발췌: ${body}`)
      if (str(it.onhunqueConLsiNm)) out.push(`   관련 법령: ${str(it.onhunqueConLsiNm).split(",").join(", ")}`)
      if (str(it.link)) out.push(`   원문: ${str(it.link)}`)
    })
  }
  out.push("", "발췌문은 생활법령정보의 해설입니다. 답에 쓸 때는 원문 링크를 출처로 밝히고, 인용된 조문은 현행 법령 본문으로 확인하세요.")
  return { content: [{ type: "text", text: truncateResponse(out.join("\n")) }] }
}

const FOOTER = "\n\n발췌문은 생활법령정보의 해설입니다. 답에 쓸 때는 원문 링크를 출처로 밝히고, 인용된 조문은 현행 법령 본문으로 확인하세요."
const text = (t: string, isError?: boolean): ToolResponse => ({ content: [{ type: "text", text: truncateResponse(t) }], ...(isError ? { isError } : {}) })

/** 혼자서는 주제가 되지 못하는 말: 한 자 낱말(못·안·때), 부사, 장소·상대를 나타내는 말(회사에서·친구에게) */
const NOT_TOPIC = /^.$|^(갑자기|계속|자꾸|너무|혹시|어떻게|얼마나|언제|어디서|누가)$|(에서|에게|한테|으로|부터|까지)$/u

/**
 * 질문 전체로 0건일 때 다시 찾을 검색어: 뒤(서술어)부터 낱말을 줄이고, 그래도 없으면 낱말 하나씩.
 * 조사는 업스트림이 처리하므로 떼지 않는다("영업허가" 55건, "영업허" 2건). 긴 사연은 앞 낱말만 남으면
 * 다른 주제가 되므로(퇴직금 질문이 "작은 음식점") 줄이지 않는다. 공개 MCP 와 keywords 안내에 맡긴다
 */
export function shorterQueries(query: string): string[] {
  const words = query.split(/[\s?？!.,]+/u).filter(Boolean)
  if (words.length > 6) return []
  const shorter = words.map((_, i) => words.slice(0, words.length - i)).filter(w => !NOT_TOPIC.test(w[w.length - 1])).map(w => w.join(" "))
  return [...new Set([...shorter, ...words.filter(w => !NOT_TOPIC.test(w))])].filter(q => q !== query).slice(0, 5)
}

/**
 * 일상말 질문 → 생활법령이 쓰는 말. 검색이 글자 그대로 찾는 방식이라 "월급" 은 유족구조금이, "빚을" 은 동업계약이 먼저 나온다.
 * 오른쪽 말은 2027-01-01 에 하나씩 찾아 첫 결과가 그 주제의 해설인 것만 골랐다
 */
const LEGAL_WORDS: Array<[RegExp, string]> = [
  [/(?<!\S)(월급|임금|알바비|시급)[을이도은]?\s(.*\s)?(못\s?받|안\s?[주줘줬준]|밀[리렸려])/u, "임금체불"],
  [/퇴직금[을이도은]?\s(.*\s)?(못\s?받|안\s?[주줘줬준])/u, "퇴직금 지급"],
  [/(회사|직장|알바|가게|사장).*(잘렸|잘리|나가라|나오지\s?말|그만두라)|해고\s?(당|됐|되었|통보)/u, "부당해고"],
  [/보증금[을이도은]?\s(.*\s)?(못\s?(돌려|받)|안\s?(돌려|[주줘줬준]))/u, "보증금 반환"],
  [/(월세|임대료)[를가도는]?\s(.*\s)?([못안]\s?[내냈]|밀[리렸려])/u, "차임 연체"],
  [/(빌려|꿔)\s?[준줬]\S*\s돈|돈[을도]?\s(.*\s)?(빌려|꿔)\s?[준줬]/u, "대여금"],
  [/빚[을이도]?\s(.*\s)?(못\s?갚[겠을]|감당)/u, "개인회생"],
  [/(윗집|아랫집|위층|아래층|옆집|이웃).*(시끄|소음|쿵쿵)/u, "층간소음"],
  [/택배[가를도]?\s(.*\s)?(없어|분실|잃어|사라|안\s?[왔와])/u, "택배 분실"],
  [/(?<!\S)(개|강아지|반려견)(가|에게|한테)\s(.*\s)?물[었렸려리]/u, "반려견 사고"],
]

/** 법제처 공개 생활법령 MCP 의 search_life_law (서비스키 없이) */
async function proxySearch(args: SearchLifeLawInput, limits: { retries: number; timeout?: number } = { retries: 1 }): Promise<{ res: ToolResponse; queryUsed?: string }> {
  const body = JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "search_life_law",
      arguments: { question: args.question, max_items: args.maxItems ?? 3, ...(args.keywords?.length ? { keywords: args.keywords } : {}) },
    },
  })
  const res = await fetchWithRetry(LIFE_LAW_MCP_URL, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body,
    ...limits,
  })
  if (!res.ok) throw new LawApiError(`생활법령 MCP HTTP ${res.status}`, ErrorCodes.API_ERROR, ["잠시 뒤 다시 시도하세요"])
  const parsed = parseLifeLawResponse(await res.text())
  return { res: renderLifeLawResult(args, parsed), queryUsed: parsed.query_used }
}

export async function searchLifeLaw(_apiClient: LawApiClient, args: SearchLifeLawInput): Promise<ToolResponse> {
  try {
    const max = args.maxItems ?? 3
    const query = args.keywords?.length ? args.keywords.join(" ") : aiSearchQuery(args.question)
    if ((args.region || args.lang) && !easylawConfigured()) {
      return text("[INVALID_PARAMETER] region·lang 은 생활법령 Open API 서비스키(EASYLAW_SERVICE_KEY)가 있는 서버에서만 됩니다. 두 값을 빼고 다시 찾으세요.", true)
    }
    if (args.lang) {
      const list = await directMultiLang(LIFE_LAW_LANGS[args.lang], args.keywords?.join(" "))
      return list
        ? text(`찾기 쉬운 생활법령정보 외국어판(${args.lang}) 목록\n\n${list}${FOOTER}`)
        : text(`[NOT_FOUND] ${args.lang} 생활법령 목록에서 '${args.keywords?.join(" ")}' 를 찾지 못했습니다. keywords 를 빼면 전체 목록이 나옵니다.`, true)
    }
    if (args.region) {
      const r = await directEasyBylaw(query, args.region, max)
      if (r.text) return text(`찾기 쉬운 생활법령정보 생활조례 검색 · 검색어: ${r.used}\n\n${r.text}${FOOTER}`)
      return text(`[NOT_FOUND] 생활조례 '${r.used}' 에서 ${args.region} 해설을 찾지 못했습니다(전국 ${r.total}건${r.regions.length ? `, 지자체 예: ${r.regions.slice(0, 8).join(", ")}` : ""}). 생활조례는 일부 지자체·주제만 있습니다. 조례 원문은 자치법규 검색으로 확인하세요.`, true)
    }
    if (easylawConfigured()) {
      const direct = await directAllKeyword(query, max)
      if (direct) return text(`찾기 쉬운 생활법령정보(법제처) 검색 결과 · 검색어: ${query}${direct}${FOOTER}`)
      const legal = args.keywords?.length ? undefined : LEGAL_WORDS.find(([re]) => re.test(args.question))?.[1]
      const byLegal = legal && await directAllKeyword(legal, max)
      if (byLegal) return text(`찾기 쉬운 생활법령정보(법제처) 검색 결과 · 검색어: ${legal} (질문의 말로는 결과가 없어 법령에서 쓰는 말로 바꿔 찾음)\n※ 질문과 다른 내용이면 keywords 에 핵심 낱말 2~4개를 넣어 다시 찾으세요.${byLegal}${FOOTER}`)
      const shorter = shorterQueries(query)
      for (const q of shorter) {
        const found = await directAllKeyword(q, max)
        if (found) return text(`찾기 쉬운 생활법령정보(법제처) 검색 결과 · 검색어: ${q} (질문 전체로는 결과가 없어 줄여 찾음)\n※ 질문과 다른 내용이면 keywords 에 핵심 낱말 2~4개를 넣어 다시 찾으세요.${found}${FOOTER}`)
      }
      // 줄여도 없으면 공개 MCP 로 검색어를 넓혀 찾고, 그 검색어로 다시 직접 받는다(분류가 더 많다).
      // 공개 MCP 가 응답하지 않으면(2027-01-01, 20초 뒤 연결을 끊음) 오류가 아니라 직접 검색 0건으로 답한다
      let proxy: Awaited<ReturnType<typeof proxySearch>>
      try {
        proxy = await proxySearch(args, { retries: 0, timeout: 6000 })
      } catch (error) {
        rethrowIfFatal(error)
        return renderLifeLawResult(args, { query_used: [query, ...(legal ? [legal] : []), ...shorter].join(" / ") })
      }
      const used = proxy.queryUsed?.replace(/\*/g, "").trim()
      if (used && used !== query) {
        const again = await directAllKeyword(used, max)
        if (again) return text(`찾기 쉬운 생활법령정보(법제처) 검색 결과 · 검색어: ${used} (질문 전체로는 결과가 없어 줄여 찾음)${again}${FOOTER}`)
      }
      return proxy.res
    }
    return (await proxySearch(args)).res
  } catch (error) {
    return formatToolError(error, "search_life_law")
  }
}
