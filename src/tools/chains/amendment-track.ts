/**
 * chain_amendment_track -- 개정 추적
 */
import { toolHint } from "../../lib/tool-hint.js"
import { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { resolveChainBaseLaw } from "../chain-law-lookup.js"
import { raceDeadline } from "../chain-deadline.js"
import { runScenario, detectScenario } from "../scenarios/index.js"
import type { ScenarioType, ScenarioContext } from "../scenarios/index.js"
import { compareOldNew } from "../comparison.js"
import { getArticleHistory } from "../article-history.js"
import { joInText } from "../../lib/jo-filter.js"
import { chainQuery, callTool } from "./shared.js"
import { noResult, wrapResult, expiredChainResult, pushLeg, pushScenarioLeg } from "./format.js"
import { withChainDeadline } from "./deadline.js"

// ========================================
// 4. chain_amendment_track -- 개정 추적
// ========================================

export const chainAmendmentTrackSchema = z.object({
  query: chainQuery("법령명 (예: '관세법', '지방세특례제한법')"),
  mst: z.string().optional().describe("법령일련번호 (알고 있으면)"),
  lawId: z.string().optional().describe("법령ID (알고 있으면)"),
  scenario: z.enum(["timeline", "time_travel"]).optional()
    .describe("확장 시나리오. timeline=시계열 타임라인(판례·해석례 매핑) | time_travel=두 시점 본문 자동 diff(v4.0, fromDate/toDate 필요). 미지정 시 쿼리에서 자동 감지."),
  fromDate: z.string().regex(/^\d{8}$/).optional()
    .describe("[time_travel 전용] 비교 시작 시점 YYYYMMDD (예: '20240101')"),
  toDate: z.string().regex(/^\d{8}$/).optional()
    .describe("[time_travel 전용] 비교 종료 시점 YYYYMMDD (예: '20251101')"),
  date: z.string().regex(/^\d{8}$/).optional()
    .describe("[time_travel] 이 날 시행된 판과 그 직전 판을 비교 (fromDate·toDate 대신)"),
  includeHistory: z.boolean().optional().default(false)
    .describe("조문별 개정 이력(제정 시점부터 조문×개정 전건)을 함께 실을지. 기본 false — 실무에서 필요한 건 대개 최근 개정의 신구대조인데, 이 섹션이 응답 상한을 먼저 소진해 신구대조표가 잘린다 (#158)"),
  apiKey: z.string().optional(),
})

export async function chainAmendmentTrack(
  apiClient: LawApiClient,
  input: z.infer<typeof chainAmendmentTrackSchema>
): Promise<ToolResponse> {
  // 신구대조·이력·시나리오는 법령이 정해지면 서로 독립인데 순차였고 데드라인도 없었다.
  // 데드라인+동시 갈래+부분 결과로 바꾼다 (2026-09-23 리뷰 B#7). 출력 순서는 그대로다.
  const expiredHeader = [`═══ 개정 추적: ${input.query} ═══`]
  return withChainDeadline(expiredHeader, async dl => {
    let mst = input.mst
    let lawId = input.lawId
    let lawName = input.query

    // 법령 검색 (MST 모르면)
    if (!mst && !lawId) {
      const baseO = await raceDeadline(dl, resolveChainBaseLaw(apiClient, input.query, input.apiKey, 1))
      if (!baseO.ok) return expiredChainResult(expiredHeader)
      const laws = baseO.value.laws
      if (laws.length === 0) {
        if (dl.expired()) return expiredChainResult(expiredHeader)
        return noResult(input.query, baseO.value.attempts)
      }
      mst = laws[0].mst
      lawId = laws[0].lawId
      lawName = laws[0].lawName
    }

    const parts = [`═══ 개정 추적: ${lawName} ═══`]
    const id: Record<string, string> = mst ? { mst } : { lawId: lawId! }

    // 조문별 개정 이력 (lawId 필요, opt-in)
    // 제정 시점부터 전건을 나열해 5만 자 상한을 혼자 소진한다(산업안전보건법 1981~ = 4.9만 자
    // → 2.4만 자로 절단). 등록부를 연속 처리하는 준법 감시에서는 대개 잉여라 기본은 끈다 (#158).
    const wantsHistory = Boolean(lawId && input.includeHistory)

    // Scenario 확장
    const scenario = (input.scenario || detectScenario(input.query, "chain_amendment_track")) as ScenarioType | null
    const law = mst ? { lawName, lawId: lawId || "", mst, lawType: "" } : undefined
    const extras: Record<string, unknown> = {}
    if (input.fromDate) extras.fromDate = input.fromDate
    if (input.toDate) extras.toDate = input.toDate
    if (input.date) extras.date = input.date

    // 질의에 조를 하나 적었으면 신구대조표도 그 조만 싣는다. 종전엔 조 번호를 버리고 바뀐 조를 모두 실었다
    const jos = joInText(input.query)
    const jo = jos.length === 1 ? `제${jos[0].no}조${jos[0].branch ? `의${jos[0].branch}` : ""}` : undefined

    const [oldNew, history, sr] = await Promise.all([
      raceDeadline(dl, callTool(compareOldNew, apiClient, { ...id, ...(jo ? { jo } : {}), apiKey: input.apiKey })),
      raceDeadline(dl, wantsHistory
        ? callTool(getArticleHistory, apiClient, { lawId, apiKey: input.apiKey })
        : Promise.resolve(null)),
      raceDeadline(dl, scenario
        ? runScenario(scenario, { apiClient, query: input.query, law, apiKey: input.apiKey, extras } as ScenarioContext)
        : Promise.resolve(null)),
    ])

    // Step 1: 신구대조표
    pushLeg(parts, oldNew, "신구대조표 (최근 개정)", "compare_old_new")

    // Step 2: 조문별 개정 이력
    if (lawId) {
      if (input.includeHistory) {
        pushLeg(parts, history, "조문별 개정 이력", "get_article_history")
      } else {
        parts.push(`\n[조문별 개정 이력 생략] 제정 시점부터의 조문×개정 전건이라 응답 상한을 소진합니다. ` +
          `필요하면 includeHistory=true 또는 ${toolHint("get_article_history", `lawId:"${lawId}", jo:"제N조"`)}.`)
      }
    }

    pushScenarioLeg(parts, sr, scenario)

    return wrapResult(parts.join("\n"))
  })
}
