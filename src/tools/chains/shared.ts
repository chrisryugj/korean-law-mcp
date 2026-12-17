/**
 * 체인 공용 도우미 -- 입력 스키마 조각, 도구 호출 래퍼, 별표 중복 판정
 */
import { z } from "zod"
import { formatToolError } from "../../lib/errors.js"
import type { LawApiClient } from "../../lib/api-client.js"
import type { LooseToolResponse } from "../../lib/types.js"
import { scenarioProvides } from "../scenarios/index.js"
import type { ScenarioType } from "../scenarios/index.js"
import { searchAiLawStructured, type AiLawArticleSignal, type SearchAiLawInput } from "../life-law.js"
import { MAX_CHAIN_QUERY, type ExpansionType } from "../chain-routing.js"
import { getRequestSignal, throwIfRequestCancelled } from "../../lib/session-state.js"

export const chainQuery = (desc: string) => z.string().max(MAX_CHAIN_QUERY).describe(desc)
/** 법령명 없는 일상 질문의 쟁점을 법률용어로 바꾼 말: 기반 법령 의미검색에 질문보다 먼저 쓴다 */
export const chainTerms = z.array(z.string().max(40)).max(4).optional()
  .describe("법령명 없는 일상 질문이면 쟁점을 법률용어로 바꾼 말 2~4개 (예: '회사가 갑자기 그만두래요' → ['부당해고', '해고 예고']). 기반 법령을 찾을 때 질문보다 먼저 쓴다")

// ========================================
// Types
// ========================================

export interface CallResult {
  text: string
  isError: boolean
  aiLawArticles?: AiLawArticleSignal[]
}

// ========================================
// Helpers
// ========================================

export function errorCallResult(error: unknown, toolName: string): CallResult {
  const response = formatToolError(error, toolName)
  return {
    text: response.content?.[0]?.text || (error instanceof Error ? error.message : String(error)),
    isError: true,
  }
}

export async function callTool(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  handler: (apiClient: LawApiClient, input: any) => Promise<LooseToolResponse>,
  apiClient: LawApiClient,
  input: Record<string, unknown>
): Promise<CallResult> {
  try {
    throwIfRequestCancelled()
    const result = await handler(apiClient, input)
    throwIfRequestCancelled()
    return { text: result.content?.[0]?.text || "", isError: !!result.isError }
  } catch (e) {
    if (getRequestSignal()?.aborted) throw e
    return { text: `오류: ${e instanceof Error ? e.message : String(e)}`, isError: true }
  }
}

export async function callAiLaw(
  apiClient: LawApiClient,
  input: SearchAiLawInput
): Promise<CallResult> {
  try {
    throwIfRequestCancelled()
    const result = await searchAiLawStructured(apiClient, input)
    throwIfRequestCancelled()
    return {
      text: result.response.content?.[0]?.text || "",
      isError: !!result.response.isError,
      aiLawArticles: result.articleSignals,
    }
  } catch (e) {
    if (getRequestSignal()?.aborted) throw e
    return { text: `오류: ${e instanceof Error ? e.message : String(e)}`, isError: true }
  }
}

/**
 * 체인이 별표를 따로 받아야 하는가 (#131).
 *
 * 별표를 싣는 시나리오가 붙으면 체인은 받지 않는다 — 또 받으면 같은 파일을 두 번
 * 내려받아 파싱하고(실측 3.0초) 같은 표가 두 번 나온다.
 * 어느 시나리오가 무엇을 싣는지는 **시나리오가 선언**한다(scenarios/*.ts 의 PROVIDES).
 * 여기에 이름을 하드코딩하면 별표를 싣는 새 시나리오가 생길 때마다 중복이 되살아난다.
 */
export function shouldFetchAnnexSeparately(
  expansions: ExpansionType[],
  scenario: ScenarioType | null
): boolean {
  const wanted = expansions.includes("annex_fee") || expansions.includes("annex_table")
  return wanted && !scenarioProvides(scenario).includes("annex")
}

/** 질의에 법령명 모양 어절("관세법"·"… 시행령")이 있는가 — 없으면 기반 탐색이 의미검색까지 가야 한다 */
export const LAW_NAME_TOKEN_RE = /[가-힣](?:법|법률|시행령|시행규칙|규칙|규정)(?=\s|$)/
