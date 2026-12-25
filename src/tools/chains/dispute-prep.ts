/**
 * chain_dispute_prep -- 불복/쟁송 대비 (입력 스키마는 chain-routing.ts)
 */
import type { z } from "zod"
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import { routeQuery } from "../../lib/query-router.js"
import { searchInterpretations } from "../interpretations.js"
import { searchAdminAppeals } from "../admin-appeals.js"
import { detectExpansions, detectDomain, DISPUTE_DOMAIN_SEARCH, chainDisputePrepSchema } from "../chain-routing.js"
import { callTool } from "./shared.js"
import { wrapResult, pushLeg } from "./format.js"
import { searchThenDetail, withChainDeadline } from "./deadline.js"
import { precedentSearchThenDetail } from "./precedent.js"

// ========================================
// 3. chain_dispute_prep -- 불복/쟁송 대비
// ========================================

export async function chainDisputePrep(
  apiClient: LawApiClient,
  input: z.infer<typeof chainDisputePrepSchema>
): Promise<ToolResponse> {
  // 이 체인은 검색 뒤 상세조회가 순차 사다리라 한 갈래의 꼬리가 전체를 인질로 잡았다 —
  // action_basis·full_research 와 같은 데드라인+부분 결과 패턴을 적용한다(#150)
  const parts = [`═══ 쟁송 대비: ${input.query} ═══\n관련 판례와 재결례를 모은 자료이며 법률 자문이 아닙니다. 소송과 불복 여부는 변호사와 상담해 정하세요.`]
  return withChainDeadline(parts, async dl => {
    const domain = input.domain || detectDomain(input.query) || "general"
    const domainSearch = DISPUTE_DOMAIN_SEARCH[domain]
    const exp = detectExpansions(input.query)

    // 검색→상세 갈래는 판례까지 모두 단계별로 race 한다. 판례를 통짜로 race 하면 상세가 늦을 때
    // 받은 검색 목록까지 마커로 바뀐다. 출력 순서는 조립에서 지킨다.
    const [prec, appeal, domainR, interp] = await Promise.all([
      precedentSearchThenDetail(dl, apiClient,
        { query: input.query, display: 8, apiKey: input.apiKey },
        { route: routeQuery(input.query) }),
      searchThenDetail(dl, apiClient, "search_admin_appeals",
        () => callTool(searchAdminAppeals, apiClient, { query: input.query, display: 8, apiKey: input.apiKey }),
        input.apiKey),
      domainSearch
        ? searchThenDetail(dl, apiClient, domainSearch.searchTool,
            () => callTool(domainSearch.handler, apiClient, { query: input.query, display: 5, apiKey: input.apiKey }),
            input.apiKey)
        : Promise.resolve(null),
      exp.includes("interpretation")
        ? searchThenDetail(dl, apiClient, "search_interpretations",
            () => callTool(searchInterpretations, apiClient, { query: input.query, display: 5, apiKey: input.apiKey }),
            input.apiKey)
        : Promise.resolve(null),
    ])

    pushLeg(parts, prec.searchO, "대법원 판례", "search_decisions")
    pushLeg(parts, appeal.searchO, "행정심판례", "search_decisions")

    pushLeg(parts, prec.detailO, "대법원 판례 상세", "get_decision_text")
    pushLeg(parts, appeal.detailO, "행정심판례 상세", "get_decision_text")

    if (domainR && domainSearch) {
      pushLeg(parts, domainR.searchO, domainSearch.label, domainSearch.searchTool)
      pushLeg(parts, domainR.detailO, `${domainSearch.label} 상세`, "get_decision_text")
    }

    if (interp) {
      pushLeg(parts, interp.searchO, "법령 해석례", "search_interpretations")
      pushLeg(parts, interp.detailO, "법령 해석례 상세", "search_interpretations")
    }

    return wrapResult(parts.join("\n"))
  })
}
