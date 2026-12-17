/**
 * chain_law_system -- 법체계 파악
 */
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { resolveChainBaseLaw, baseLawAiSignals } from "../chain-law-lookup.js"
import { raceDeadline } from "../chain-deadline.js"
import { runScenario, detectScenario } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { getThreeTier } from "../three-tier.js"
import { getBatchArticles } from "../batch-articles.js"
import { getAnnexes } from "../annex.js"
import { detectExpansions } from "../chain-routing.js"
import { chainQuery, chainTerms, callTool, LAW_NAME_TOKEN_RE } from "./shared.js"
import { noResult, wrapResult, expiredChainResult, pushLeg, pushScenarioLeg } from "./format.js"
import { withChainDeadline } from "./deadline.js"

// ========================================
// 1. chain_law_system -- 법체계 파악
// ========================================

export const chainLawSystemSchema = z.object({
  query: chainQuery("법령명 또는 키워드 (예: '관세법', '건축법 허가')"),
  articles: z.array(z.string()).optional().describe("조회할 조문 번호 (예: ['제38조', '제39조'])"),
  scenario: z.enum(["delegation", "impact"]).optional()
    .describe("확장 시나리오. delegation=위임입법 미이행 감시, impact=개정 영향도 분석. 미지정 시 쿼리에서 자동 감지."),
  terms: chainTerms,
  apiKey: z.string().optional(),
})

export async function chainLawSystem(
  apiClient: LawApiClient,
  input: z.infer<typeof chainLawSystemSchema>
): Promise<ToolResponse> {
  // 기반 법령이 정해지면 네 갈래(3단비교·조문·별표·시나리오)는 서로를 기다릴 이유가 없는데 순차였고,
  // 데드라인도 없어 한 갈래가 매달리면(재시도 포함 최악 약 122초) 60초 클라이언트 한도 안에 아무것도
  // 못 받았다. action_basis 와 같은 데드라인+동시 갈래+부분 결과로 바꾼다 (2026-09-23 리뷰 B#7).
  // 출력 순서는 그대로다.
  const expiredHeader = [`═══ 법체계 확인: ${input.query} ═══`]
  return withChainDeadline(expiredHeader, async dl => {
    // 법령명 없는 질의("음식점 영업정지 근거")는 검색 2회를 헛친 뒤에야 의미검색에 닿았다(1.75초) — 그때만 미리 띄운다
    const aiSignals = LAW_NAME_TOKEN_RE.test(input.query) ? undefined
      : baseLawAiSignals(apiClient, input.query, input.apiKey)
    void aiSignals?.catch(() => {})  // 1·2단계에서 끝나면 아무도 기다리지 않는다
    const baseO = await raceDeadline(dl, resolveChainBaseLaw(apiClient, input.query, input.apiKey, 3, { aiSignals, terms: input.terms }))
    if (!baseO.ok) return expiredChainResult(expiredHeader)
    const laws = baseO.value.laws
    if (laws.length === 0) {
      // 만료로 탐색이 끊겨 비었을 수 있다. 그때 NOT_FOUND 는 "없다"는 거짓말이 된다
      if (dl.expired()) return expiredChainResult(expiredHeader)
      return noResult(input.query, baseO.value.attempts)
    }

    const p = laws[0]
    const parts = [
      `═══ 법체계 확인: ${p.lawName} ═══`,
      `법령ID: ${p.lawId} | MST: ${p.mst} | 구분: ${p.lawType}`,
    ]

    // 키워드 확장: 별표
    const exp = detectExpansions(input.query)
    const wantsAnnex = exp.includes("annex_fee") || exp.includes("annex_table") || exp.includes("annex_form")
    const wantsArticles = Boolean(input.articles?.length)
    // Scenario 확장
    const scenario = (input.scenario || detectScenario(input.query, "chain_law_system")) as ScenarioType | null

    const [threeTier, batch, annexes, sr] = await Promise.all([
      // 3단 비교
      raceDeadline(dl, callTool(getThreeTier, apiClient, { mst: p.mst, apiKey: input.apiKey })),
      // 조문 조회
      raceDeadline(dl, wantsArticles
        ? callTool(getBatchArticles, apiClient, { mst: p.mst, articles: input.articles, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, wantsAnnex
        ? callTool(getAnnexes, apiClient, { lawName: p.lawName, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, scenario
        ? runScenario(scenario, { apiClient, query: input.query, law: p, apiKey: input.apiKey } as ScenarioContext)
        : Promise.resolve(null)),
    ])

    pushLeg(parts, threeTier, "3단 비교 (법률·시행령·시행규칙)", "get_three_tier")
    pushLeg(parts, batch, "핵심 조문", "get_batch_articles", wantsArticles)
    pushLeg(parts, annexes, "별표/서식", "get_annexes", wantsAnnex)
    pushScenarioLeg(parts, sr, scenario)

    return wrapResult(parts.join("\n"))
  })
}
