/**
 * chain_ordinance_compare -- 조례 비교 연구
 */
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { findLaws, type LawInfo } from "../../lib/law-search.js"
import { raceDeadline, timedOutSection, type LegOutcome } from "../chain-deadline.js"
import { runScenario, detectScenario } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { getThreeTier } from "../three-tier.js"
import { searchInterpretations } from "../interpretations.js"
import { searchOrdinance } from "../ordinance-search.js"
import { getOrdinance } from "../ordinance.js"
import { detectExpansions, stripOrdinanceKeywords } from "../chain-routing.js"
import { getRequestSignal } from "../../lib/session-state.js"
import { chainQuery, callTool, errorCallResult, type CallResult } from "./shared.js"
import { sec, secOrSkip, wrapResult, pushLeg, pushScenarioLeg } from "./format.js"
import { withChainDeadline } from "./deadline.js"

// ========================================
// 5. chain_ordinance_compare -- 조례 비교 연구
// ========================================

export const chainOrdinanceCompareSchema = z.object({
  query: chainQuery("조례 관련 키워드 (예: '주민자치회', '개발행위 허가 기준')"),
  parentLaw: z.string().optional().describe("상위 법령명 (예: '지방자치법'). 미지정 시 자동 검색."),
  scenario: z.enum(["compliance"]).optional()
    .describe("확장 시나리오. compliance=조례 상위법 적합성 검증 (헌재·행심 위법 판결 + 상위법 근거 분석). 미지정 시 쿼리에서 자동 감지."),
  apiKey: z.string().optional(),
})

export async function chainOrdinanceCompare(
  apiClient: LawApiClient,
  input: z.infer<typeof chainOrdinanceCompareSchema>
): Promise<ToolResponse> {
  // 상위법·조례·해석례·시나리오 갈래는 서로 독립인데 순차였고 데드라인도 없었다.
  // 데드라인+동시 갈래+부분 결과로 바꾼다 (2026-09-23 리뷰 B#7). 출력 순서는 그대로다.
  const parts = [`═══ 조례 비교 연구: ${input.query} ═══`]
  return withChainDeadline(parts, async dl => {
    // Step 1: 상위 법령 확인 (조례/지역명은 법령 검색에서 제거)
    const parentQuery = input.parentLaw || stripOrdinanceKeywords(input.query)
    // 상위 법령은 보조 갈래다. 검색 장애가 던지면 조례 검색까지 체인 전체가 wrapError 로 죽던 것을
    // 이 섹션의 실패 마커로 가둔다 (2026-09-23 리뷰 B#11)
    const parentP = (async (): Promise<{ laws: LawInfo[]; failure?: CallResult }> => {
      if (!parentQuery) return { laws: [] }
      try {
        return { laws: await findLaws(apiClient, parentQuery, input.apiKey, 2) }
      } catch (error) {
        if (getRequestSignal()?.aborted) throw error
        return { laws: [], failure: errorCallResult(error, "search_law") }
      }
    })()

    // Step 2: 조례 검색 — "조례"/"규칙" 제거 (이미 조례 DB에서 검색하므로)
    const ordinanceQuery = input.query.replace(/\s*(조례|규칙|자치법규)\s*/g, " ").trim() || input.query

    // 키워드 확장
    const exp = detectExpansions(input.query)
    const wantsInterp = exp.includes("interpretation")

    // Scenario 확장 (ctx.law 는 상위 법령 결과를 받아 넘긴다)
    const scenario = (input.scenario || detectScenario(input.query, "chain_ordinance_compare")) as ScenarioType | null

    const [parentO, threeTierO, ordinance, interpO, srO] = await Promise.all([
      raceDeadline(dl, parentP),
      // 3단 비교 (위임 근거 확인)
      raceDeadline(dl, parentP.then(r => r.laws.length > 0
        ? callTool(getThreeTier, apiClient, { mst: r.laws[0].mst, apiKey: input.apiKey })
        : null)),
      (async () => {
        const none: LegOutcome<CallResult | null> = { ok: true, value: null }
        const searchO = await raceDeadline(dl,
          callTool(searchOrdinance, apiClient, { query: ordinanceQuery, display: 20, apiKey: input.apiKey }))
        if (!searchO.ok || searchO.value.isError) return { searchO, detailO: none }
        // Step 3: 상위 1건 전문 자동 조회
        // 자치법규일련번호 추출: "[숫자]" 패턴 (search_ordinance 출력의 "[일련번호] 법규명" 형식)
        const seqMatch = searchO.value.text.match(/\[(\d{5,})\]/)
        if (!seqMatch) return { searchO, detailO: none }
        const detailO = await raceDeadline(dl,
          callTool(getOrdinance, apiClient, { ordinSeq: seqMatch[1], apiKey: input.apiKey }))
        return { searchO, detailO }
      })(),
      raceDeadline(dl, wantsInterp
        ? callTool(searchInterpretations, apiClient, { query: input.query, display: 5, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, scenario
        ? parentP.then(r => runScenario(scenario, {
            apiClient,
            query: input.query,
            law: r.laws.length > 0 ? r.laws[0] : undefined,
            apiKey: input.apiKey,
          } as ScenarioContext))
        : Promise.resolve(null)),
    ])

    if (!parentO.ok) {
      if (parentQuery) parts.push(timedOutSection("상위 법령", "search_law"))
    } else if (parentO.value.failure) {
      parts.push(secOrSkip("상위 법령", parentO.value.failure))
    } else if (parentO.value.laws.length > 0) {
      const p = parentO.value.laws[0]
      parts.push(sec("상위 법령", `${p.lawName} (${p.lawType}) | MST: ${p.mst}`))
      pushLeg(parts, threeTierO, "위임 체계 (법률·시행령·시행규칙)", "get_three_tier")
    }

    pushLeg(parts, ordinance.searchO, "전국 자치법규 검색 결과", "search_ordinance")
    pushLeg(parts, ordinance.detailO, "조례 전문 (상위 1건)", "get_ordinance")
    pushLeg(parts, interpO, "법령 해석례", "search_interpretations", wantsInterp)
    pushScenarioLeg(parts, srO, scenario)

    return wrapResult(parts.join("\n"))
  })
}
