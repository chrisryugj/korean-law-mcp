/**
 * chain_procedure_detail -- 절차/비용/서식
 */
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { findLaws } from "../../lib/law-search.js"
import { resolveChainBaseLaw } from "../chain-law-lookup.js"
import { raceDeadline, timedOutSection } from "../chain-deadline.js"
import { runScenario, detectScenario } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { getThreeTier } from "../three-tier.js"
import { getAnnexes } from "../annex.js"
import { getRequestSignal } from "../../lib/session-state.js"
import { chainQuery, chainTerms, callTool, callAiLaw, errorCallResult, type CallResult } from "./shared.js"
import { secOrSkip, noResult, wrapResult, pushLeg, pushScenarioLeg } from "./format.js"
import { withChainDeadline } from "./deadline.js"

// ========================================
// 7. chain_procedure_detail -- 절차/비용/서식
// ========================================

export const chainProcedureDetailSchema = z.object({
  query: chainQuery("절차/비용 관련 질문 (예: '여권발급 절차 수수료', '건축허가 신청 방법')"),
  scenario: z.enum(["manual"]).optional()
    .describe("확장 시나리오. manual=공무원 처리 매뉴얼 (행정규칙 + 자치법규 특칙 + 해석례 추가). 미지정 시 쿼리에서 자동 감지."),
  terms: chainTerms,
  apiKey: z.string().optional(),
})

export async function chainProcedureDetail(
  apiClient: LawApiClient,
  input: z.infer<typeof chainProcedureDetailSchema>
): Promise<ToolResponse> {
  // 3단비교·별표 2종·AI 보완·시나리오는 법령이 정해지면 서로 독립인데 순차였고 데드라인도 없었다.
  // 데드라인+동시 갈래+부분 결과로 바꾼다 (2026-09-23 리뷰 B#7). 출력 순서는 그대로다.
  const parts = [`═══ 절차/비용 안내: ${input.query} ═══`]
  return withChainDeadline(parts, async dl => {
    // AI 검색은 한 번만 친다. 보완 정보 섹션(Step 4)과 기반 법령 탐색 3단계(의미검색)가 같은 요청
    // (display 5)을 두 번 보냈다 (2026-09-23 리뷰 B#10). 미리 띄워 두고 두 곳이 나눠 쓴다.
    const aiP = callAiLaw(apiClient, { query: input.query, search: "0", display: 5, page: 1, apiKey: input.apiKey })
    // AI 갈래의 race 는 띄우는 시점에 건다. 그래야 기반 탐색이 만료돼도 시간 안에 온 AI 결과가 남는다:
    // 만료 뒤에 새로 건 race 는 이미 끝난 작업에도 {ok:false} 다
    const aiO = raceDeadline(dl, aiP)
    // 기반 법령을 못 찾아 일찍 돌아가면 aiO 를 아무도 기다리지 않는다. 거부가 미처리로 남지 않게 붙여 둔다
    void aiO.catch(() => {})
    const aiSignals = aiP.then(r => r.aiLawArticles || [], () => [])

    // Scenario 확장
    const scenario = (input.scenario || detectScenario(input.query, "chain_procedure_detail")) as ScenarioType | null

    // 기반 법령 탐색(최대 3단계 직렬)이 만료되면 법령에 딸린 갈래(3단비교·별표·시나리오)는 띄우지 못한다.
    // 그 자리만 마커로 두고 받은 AI 검색은 싣는다. 종전엔 AI 가 89ms 에 와도 머리글과 "받은 전부" 고지만 냈다
    const expiredAtBase = async (): Promise<ToolResponse> => {
      parts.push(timedOutSection("법령 체계·별표/서식 (기반 법령 검색)", "search_law"))
      pushLeg(parts, await aiO, "AI 검색 보완 정보", "search_ai_law")
      pushScenarioLeg(parts, { ok: false }, scenario)
      return wrapResult(parts.join("\n"))
    }

    // Step 1: 법령 검색
    const baseO = await raceDeadline(dl, resolveChainBaseLaw(apiClient, input.query, input.apiKey, 3, { aiSignals, terms: input.terms }))
    if (!baseO.ok) return expiredAtBase()
    const laws = baseO.value.laws
    if (laws.length === 0) {
      if (dl.expired()) return expiredAtBase()
      return noResult(input.query, baseO.value.attempts)
    }

    const p = laws[0]
    parts.push(`법령: ${p.lawName} (${p.lawType}) | MST: ${p.mst}`)

    const [threeTier, annexFee, annexForm, aiResult, sr] = await Promise.all([
      // Step 2: 3단 비교 (절차 체계 파악)
      raceDeadline(dl, callTool(getThreeTier, apiClient, { mst: p.mst, apiKey: input.apiKey })),
      // Step 3: 별표(수수료/과태료) + 서식(신청서) 병렬
      raceDeadline(dl, callTool(getAnnexes, apiClient, { lawName: p.lawName, apiKey: input.apiKey })),
      // 시행규칙에도 별표가 있을 수 있으므로 시행규칙명으로도 시도
      raceDeadline(dl, (async (): Promise<CallResult> => {
        const ruleNameCandidates = [
          p.lawName.replace(/법$/, '법 시행규칙'),
          p.lawName.replace(/법$/, '법 시행령'),
        ].filter(name => name !== p.lawName)
        try {
          for (const candidate of ruleNameCandidates) {
            const rules = await findLaws(apiClient, candidate, input.apiKey, 1)
            // 하위법령이 없으면 검색이 "시행규칙"을 떼고 모법을 준다 — 옆 갈래와 같은 별표를 두 번 받지 않게 이름이 같을 때만
            if (rules.length > 0 && rules[0].lawName.replace(/\s/g, "") === candidate.replace(/\s/g, "")) {
              return await callTool(getAnnexes, apiClient, { lawName: rules[0].lawName, apiKey: input.apiKey })
            }
          }
        } catch (error) {
          // 보조 갈래의 법령 검색 장애가 체인 전체를 죽이지 않게 이 섹션의 실패로 가둔다 (B#11)
          if (getRequestSignal()?.aborted) throw error
          return errorCallResult(error, "search_law")
        }
        return { text: "", isError: false }  // 하위법령이 없을 뿐 실패가 아니다 — 섹션을 싣지 않는다
      })()),
      // Step 4: AI 검색으로 보완 (절차 상세)
      aiO,
      raceDeadline(dl, scenario
        ? runScenario(scenario, { apiClient, query: input.query, law: p, apiKey: input.apiKey } as ScenarioContext)
        : Promise.resolve(null)),
    ])

    pushLeg(parts, threeTier, "법령 체계 (절차 근거)", "get_three_tier")
    pushLeg(parts, annexFee, `${p.lawName} 별표/서식`, "get_annexes")
    if (!annexForm.ok) parts.push(timedOutSection("시행규칙 별표/서식", "get_annexes"))
    else if (annexForm.value.text || annexForm.value.isError) parts.push(secOrSkip("시행규칙 별표/서식", annexForm.value))
    pushLeg(parts, aiResult, "AI 검색 보완 정보", "search_ai_law")
    pushScenarioLeg(parts, sr, scenario)

    return wrapResult(parts.join("\n"))
  })
}
