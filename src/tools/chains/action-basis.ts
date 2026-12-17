/**
 * chain_action_basis -- 처분/허가 근거 확인
 */
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { resolveChainBaseLaw, baseLawAiSignals } from "../chain-law-lookup.js"
import { raceDeadline } from "../chain-deadline.js"
import { runScenario, detectScenario } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { getThreeTier } from "../three-tier.js"
import { searchPrecedents } from "../precedents.js"
import { searchInterpretations } from "../interpretations.js"
import { searchAdminAppeals } from "../admin-appeals.js"
import { getAnnexes } from "../annex.js"
import { detectExpansions } from "../chain-routing.js"
import { chainQuery, chainTerms, callTool, shouldFetchAnnexSeparately, LAW_NAME_TOKEN_RE } from "./shared.js"
import { noResult, wrapResult, expiredChainResult, pushLeg, pushScenarioLeg } from "./format.js"
import { searchThenDetail, withChainDeadline } from "./deadline.js"

// ========================================
// 2. chain_action_basis -- 처분/허가 근거 확인
// ========================================

export const chainActionBasisSchema = z.object({
  query: chainQuery("처분 유형 + 키워드 (예: '건축허가 거부 근거', '보조금 환수')"),
  scenario: z.enum(["penalty"]).optional()
    .describe("확장 시나리오. penalty=처분·벌칙 기준 종합 (별표 처분기준표 + 감경 판례 + 개정이력). 미지정 시 쿼리에서 자동 감지."),
  terms: chainTerms,
  apiKey: z.string().optional(),
})

export async function chainActionBasis(
  apiClient: LawApiClient,
  input: z.infer<typeof chainActionBasisSchema>
): Promise<ToolResponse> {
  // 데드라인은 기반 법령 탐색부터 묶는다 — 프리픽스가 시계 밖이면 5초 설정에
  // 19.5초를 실측했다(#150). 시계·만료·env 오류 형식화는 withChainDeadline 한 벌이 맡는다.
  const expiredHeader = [`═══ 처분 근거 확인: ${input.query} ═══`]
  return withChainDeadline(expiredHeader, async dl => {
    // 법령명 없는 질의("음식점 영업정지 근거")는 검색 2회를 헛친 뒤에야 의미검색에 닿았다(1.75초) — 그때만 미리 띄운다
    const aiSignals = LAW_NAME_TOKEN_RE.test(input.query) ? undefined
      : baseLawAiSignals(apiClient, input.query, input.apiKey)
    void aiSignals?.catch(() => {})  // 1·2단계에서 끝나면 아무도 기다리지 않는다
    const baseO = await raceDeadline(dl, resolveChainBaseLaw(apiClient, input.query, input.apiKey, 3, { aiSignals, terms: input.terms }))
    if (!baseO.ok) return expiredChainResult(expiredHeader)
    const laws = baseO.value.laws
    if (laws.length === 0) {
      // 만료로 탐색이 끊겨 비었을 수 있다 — 그때 NOT_FOUND 는 "없다"는 거짓말이 된다
      if (dl.expired()) return expiredChainResult(expiredHeader)
      return noResult(input.query, baseO.value.attempts)
    }

    const p = laws[0]
    const parts = [`═══ 처분 근거 확인: ${p.lawName} ═══`]

    const exp = detectExpansions(input.query)
    const scenario = (input.scenario || detectScenario(input.query, "chain_action_basis")) as ScenarioType | null
    const wantsAnnex = shouldFetchAnnexSeparately(exp, scenario)

    // 기반 법령이 정해지면 이후 4갈래는 서로를 기다릴 이유가 없다 — 전에는 순차라
    // 왕복이 그대로 누적됐다(실측 35초, 클라이언트 기본 타임아웃 60초에 근접)(#131).
    // 출력 순서는 조립 단계에서 그대로 지킨다.
    const searchQuery = p.lawName  // input.query는 AND 키워드 과다로 결과 없을 수 있음

    // 업스트림 꼬리는 병렬화로 못 막는다 — 시간이 다하면 받은 것까지 조립하고
    // 못 받은 자리는 마커로 남긴다(#131). 근거 갈래(검색→상세)는 단계별로 race —
    // 통짜로 race 하면 상세 만료가 이미 받은 검색 3종까지 폐기한다(#150).
    const [threeTier, interp, prec, appeal, annexes, sr] = await Promise.all([
      raceDeadline(dl, callTool(getThreeTier, apiClient, { mst: p.mst, apiKey: input.apiKey })),
      searchThenDetail(dl, apiClient, "search_interpretations",
        () => callTool(searchInterpretations, apiClient, { query: searchQuery, display: 5, apiKey: input.apiKey }),
        input.apiKey),
      searchThenDetail(dl, apiClient, "search_precedents",
        () => callTool(searchPrecedents, apiClient, { query: searchQuery, display: 5, apiKey: input.apiKey }),
        input.apiKey),
      searchThenDetail(dl, apiClient, "search_admin_appeals",
        () => callTool(searchAdminAppeals, apiClient, { query: searchQuery, display: 5, apiKey: input.apiKey }),
        input.apiKey),
      raceDeadline(dl, wantsAnnex
        ? callTool(getAnnexes, apiClient, { lawName: p.lawName, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, scenario
        ? runScenario(scenario, { apiClient, query: input.query, law: p, apiKey: input.apiKey } as ScenarioContext)
        : Promise.resolve(null)),
    ])

    pushLeg(parts, threeTier, "법령 체계 (법률·시행령·시행규칙)", "get_three_tier")

    pushLeg(parts, interp.searchO, "법령 해석례", "search_interpretations")
    pushLeg(parts, prec.searchO, "관련 판례", "search_decisions")
    pushLeg(parts, appeal.searchO, "행정심판례", "search_decisions")

    pushLeg(parts, interp.detailO, "법령 해석례 상세", "search_interpretations")
    pushLeg(parts, prec.detailO, "관련 판례 상세", "get_decision_text")
    pushLeg(parts, appeal.detailO, "행정심판례 상세", "get_decision_text")

    pushLeg(parts, annexes, "별표 (과태료/기준표)", "get_annexes", wantsAnnex)
    pushScenarioLeg(parts, sr, scenario)

    return wrapResult(parts.join("\n"))
  })
}
