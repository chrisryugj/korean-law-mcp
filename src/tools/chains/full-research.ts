/**
 * chain_full_research -- 종합 리서치
 */
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import {
  NON_LAW_NAME_RE,
  scoreLawRelevance,
  type LawInfo,
} from "../../lib/law-search.js"
import { routeQuery } from "../../lib/query-router.js"
import { resolveChainBaseLaw } from "../chain-law-lookup.js"
import { raceDeadline, timedOutSection } from "../chain-deadline.js"
import { runScenario, detectScenario, scenarioProvides } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { searchInterpretations } from "../interpretations.js"
import { getAnnexes } from "../annex.js"
import { getLawText } from "../law-text.js"
import { detectExpansions } from "../chain-routing.js"
import { getRequestSignal } from "../../lib/session-state.js"
import { chainQuery, chainTerms, callTool, callAiLaw, errorCallResult, shouldFetchAnnexSeparately, type CallResult } from "./shared.js"
import { secOrSkip, wrapResult, pushLeg, pushScenarioLeg } from "./format.js"
import { searchThenDetail, withChainDeadline, type StagedOutcomes } from "./deadline.js"
import { precedentSearchThenDetail, PRECEDENT_FALLBACK_LIMIT } from "./precedent.js"

function filterReliableLawResults(laws: LawInfo[], query: string): LawInfo[] {
  const queryWords = query.replace(NON_LAW_NAME_RE, " ")
    .trim()
    .split(/\s+/)
    .filter(word => word.length > 0)

  return laws.filter(law => scoreLawRelevance(law.lawName, query, queryWords) > 5)
}

function selectLawTextSource(laws: LawInfo[], query: string): { reliableLaws: LawInfo[], textLaw?: LawInfo, lowConfidence: boolean } {
  const reliableLaws = filterReliableLawResults(laws, query)
  if (reliableLaws.length > 0) {
    return { reliableLaws, textLaw: reliableLaws[0], lowConfidence: false }
  }
  return { reliableLaws, textLaw: laws[0], lowConfidence: laws.length > 0 }
}

// ========================================
// 6. chain_full_research -- 종합 리서치
// ========================================

export const chainFullResearchSchema = z.object({
  query: chainQuery("자연어 질문 (예: '기간제 근로자 2년 초과 사용', '음주운전 처벌 기준', '전세금 못 받았어')"),
  scenario: z.enum(["customs", "action_plan"]).optional()
    .describe("확장 시나리오. customs=관세·통관 종합 | action_plan=이럴 땐 이렇게, 5단계 안내(v4.0, 진단→권리→기관/기한→서류→함정). 미지정 시 쿼리에서 자동 감지."),
  terms: chainTerms,
  apiKey: z.string().optional(),
})

export async function chainFullResearch(
  apiClient: LawApiClient,
  input: z.infer<typeof chainFullResearchSchema>
): Promise<ToolResponse> {
  // 체인 전체를 덮는 시계 — Step 1(기반 검색)부터 신호 아래 묶는다. 프리픽스가 시계
  // 밖이면 5초 설정에 19.5초를 실측했고, 만료 뒤에 시작한 tail race 가 요청도 안 한
  // 갈래에 가짜 마커를 달았다(#150). 만료 시 그때까지 모은 섹션으로 부분 반환한다.
  const parts = [`═══ 종합 리서치: ${input.query} ═══`]
  return withChainDeadline(parts, async dl => {
    // Step 1: AI 검색 + 법령 검색 + 해석례를 병렬 실행하고, 판례는 AI 구조화 신호를 받은 뒤 공통 core로 검색한다.
    // AI 검색은 한 번만 친다. 기반 법령 탐색 3단계(의미검색)가 같은 질의로 다시 치던 것을 이 결과로
    // 넘겨받는다 (2026-09-23 리뷰 B#10). 그 단계는 종전처럼 상위 5건의 법령명만 본다.
    const aiP = callAiLaw(apiClient, { query: input.query, search: "0", display: 10, page: 1, apiKey: input.apiKey })
    const aiSignals = aiP.then(r => (r.aiLawArticles || []).filter(s => s.sourceIndex < 5), () => [])
    // 기반 법령 검색 장애를 "관련 법령 없음"으로 삼키지 않는다. 본문·별표 갈래가 조용히 빠지던 것을
    // 실패 마커로 밝힌다 (B#11). throw 는 Promise.all 전체를 죽이므로 결과로 돌려준다.
    const findBaseLaws = async (): Promise<{ laws: LawInfo[]; failure?: CallResult }> => {
      try {
        return { laws: (await resolveChainBaseLaw(apiClient, input.query, input.apiKey, 2, { aiSignals, terms: input.terms })).laws }
      } catch (error) {
        if (getRequestSignal()?.aborted) throw error
        return { laws: [], failure: errorCallResult(error, "search_law") }
      }
    }
    // Step 1 갈래는 각각 따로, 띄우는 시점에 race 를 건다. 그래야 시간 안에 끝난 갈래의 결과가 남는다:
    // 만료 뒤에 새로 건 race 는 이미 끝난 작업에도 {ok:false} 다. 종전엔 AI·기반 탐색·해석례를 한 덩어리로
    // race 해서, 최대 3단계 직렬인 기반 탐색 하나가 만료되면 시간 안에 받은 AI·해석례·판례(검색·상세)까지
    // 버리고 머리글과 "받은 전부" 고지만 냈다(실측: 법령 검색만 8초 지연, 나머지 80ms 안 수신 → 111자).
    const aiO = raceDeadline(dl, aiP)
    const interp = searchThenDetail(dl, apiClient, "search_interpretations",
      () => callTool(searchInterpretations, apiClient, { query: input.query, display: 5, apiKey: input.apiKey }),
      input.apiKey)
    // 판례(AI 신호만 필요)·해석례 상세(해석례 검색만 필요)는 기반 법령 탐색을 기다리지 않는다(종전 526ms 유휴).
    // 판례도 검색과 근거(상세)를 단계별로 race 한다: 상세가 늦어도 받은 검색 목록은 싣는다
    const prec = aiO.then((ai): Promise<StagedOutcomes> | StagedOutcomes => ai.ok
      ? precedentSearchThenDetail(dl, apiClient,
          { query: input.query, display: 5, apiKey: input.apiKey },
          { aiLawArticles: ai.value.aiLawArticles, route: routeQuery(input.query), maxFallbackAttempts: PRECEDENT_FALLBACK_LIMIT })
      : { searchO: { ok: false }, detailO: { ok: true, value: null } })
    void Promise.all([aiO, interp, prec]).catch(() => {})  // 기반 탐색이 던져 일찍 끝나면 아무도 기다리지 않는다
    const baseO = await raceDeadline(dl, findBaseLaws())
    // 기반 탐색이 만료되면 법령에 딸린 갈래(본문·별표·시나리오)는 띄우지 못한다. 그 자리만 마커로 남긴다
    const { reliableLaws: lawsResult, textLaw, lowConfidence } =
      selectLawTextSource(baseO.ok ? baseO.value.laws : [], input.query)

    // Scenario 확장
    const scenario = (input.scenario || detectScenario(input.query, "chain_full_research")) as ScenarioType | null

    // 키워드 확장 — 시나리오(customs·action_plan)가 같은 법령의 별표를 이미 싣는다면 생략(#131).
    // 이 체인은 서식(annex_form)도 같은 조회로 받으므로 함께 가린다
    const exp = detectExpansions(input.query)
    const providesAnnex = scenarioProvides(scenario).includes("annex")
    const annexAsked = shouldFetchAnnexSeparately(exp, scenario) || (exp.includes("annex_form") && !providesAnnex)
    const wantsAnnex = lawsResult.length > 0 && annexAsked

    // 기반 법령 뒤의 갈래(본문·별표·시나리오)와 이미 띄운 판례·해석례는 서로 독립이다. 종전엔 본문 → 판례 →
    // 나머지 순차였고, 본문·판례 단계에서 만료되면 Step 1 에 이미 받은 해석례까지 버린 채 "위까지가 시간 안에
    // 받은 전부"라고 밝혔다 (2026-09-23 리뷰 B#4·B#8). 함께 띄우고, 싣는 순서는 종전 그대로 지킨다.
    const [aiR, precR, interpR, lawTextO, annexO, srO] = await Promise.all([
      aiO,
      prec,
      interp,
      raceDeadline(dl, textLaw
        ? callTool(getLawText, apiClient, { mst: textLaw.mst, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, wantsAnnex
        ? callTool(getAnnexes, apiClient, { lawName: lawsResult[0].lawName, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, baseO.ok && scenario
        ? runScenario(scenario, {
            apiClient,
            query: input.query,
            law: lawsResult.length > 0 ? lawsResult[0] : undefined,
            apiKey: input.apiKey,
          } as ScenarioContext)
        : Promise.resolve(null)),
    ])

    pushLeg(parts, aiR, "AI 법령검색 결과", "search_ai_law")

    // 법령 본문 (첫 번째 결과)
    if (!baseO.ok) parts.push(timedOutSection("법령 본문 (기반 법령 검색)", "search_law"))
    else if (baseO.value.failure) parts.push(secOrSkip("법령 본문 (기반 법령 검색)", baseO.value.failure))
    if (textLaw) {
      const confidenceSuffix = lowConfidence ? " (관련도 낮음)" : ""
      pushLeg(parts, lawTextO, `${textLaw.lawName} 본문${confidenceSuffix}`, "get_law_text")
    }

    pushLeg(parts, precR.searchO, "관련 판례", "search_decisions")
    pushLeg(parts, interpR.searchO, "법령 해석례", "search_interpretations")

    // 상세는 검색과 단계별이다. 검색이 만료됐으면 검색 마커가 사유를 이미 말하므로 상세 마커는 없다
    pushLeg(parts, precR.detailO, "관련 판례 상세", "get_decision_text")
    pushLeg(parts, interpR.detailO, "법령 해석례 상세", "search_interpretations")
    // 기반 탐색이 만료됐으면 별표는 법령을 몰라 못 띄웠다. 질의가 원했다면 그 자리도 마커로 밝힌다
    pushLeg(parts, annexO, "별표/서식", "get_annexes", wantsAnnex || (!baseO.ok && annexAsked))
    pushScenarioLeg(parts, srO, scenario)

    return wrapResult(parts.join("\n"))
  })
}
