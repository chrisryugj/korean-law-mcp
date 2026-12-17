/**
 * 체인 데드라인 틀과 검색 → 상세조회 2단 갈래 경주
 */
import type { LawApiClient } from "../../lib/api-client.js"
import type { ToolResponse } from "../../lib/types.js"
import {
  startChainDeadline,
  raceDeadline,
  type ChainDeadline,
  type LegOutcome,
} from "../chain-deadline.js"
import { fetchSearchDetailChain } from "../search-detail-chain.js"
import { runWithRequestContext } from "../../lib/session-state.js"
import type { CallResult } from "./shared.js"
import { expiredChainResult, wrapError } from "./format.js"

/**
 * 검색 → 상세조회 2단 갈래를 단계별로 데드라인과 경주시킨다 (#150).
 * 갈래 전체를 하나로 race 하면 상세 단계 만료가 이미 받은 검색 결과까지 폐기한다 —
 * 검색이 시간 안에 왔으면 싣고, 상세만 마커로 남긴다.
 * 검색 자체가 만료면 상세는 {ok:true, null}로 둔다 — 검색 마커가 이미 사유를 말하므로
 * 상세 마커까지 겹치면 같은 원인을 두 번 보고하게 된다.
 */
export async function searchThenDetail(
  deadline: ChainDeadline,
  apiClient: LawApiClient,
  searchTool: string,
  search: () => Promise<CallResult>,
  apiKey?: string
): Promise<{ searchO: LegOutcome<CallResult>; detailO: LegOutcome<CallResult | null> }> {
  const searchO = await raceDeadline(deadline, search())
  if (!searchO.ok) return { searchO, detailO: { ok: true, value: null } }
  const detailO = await raceDeadline(
    deadline,
    fetchSearchDetailChain(apiClient, searchTool, searchO.value, { apiKey })
  )
  return { searchO, detailO }
}

export type StagedOutcomes = { searchO: LegOutcome<CallResult>; detailO: LegOutcome<CallResult | null> }

/**
 * 체인 데드라인 틀 (2026-09-23 리뷰 B#13).
 * 데드라인 체인마다 같은 try/finally 사본이 있었고, 그 안에 #150 규칙이 담겨 있다: 기반 탐색(프리픽스)부터
 * 시계 안에서 돈다, 만료 뒤 던져진 오류는 그때까지 모은 섹션의 부분 반환으로 바꾼다, env 오류
 * (resolveChainDeadlineMs throw)도 wrapError 로 형식화한다, 타이머는 반드시 해제한다.
 * 체인을 늘릴 때 사본마다 어긋나지 않게 한 곳에 둔다.
 *
 * @param expiredParts 만료 시 싣는 머리글·섹션. 호출부가 채워 나가면 채운 만큼 실린다.
 */
export async function withChainDeadline(
  expiredParts: string[],
  body: (deadline: ChainDeadline) => Promise<ToolResponse>
): Promise<ToolResponse> {
  let deadline: ChainDeadline | undefined
  try {
    deadline = startChainDeadline()
    const dl = deadline
    // 체인 전체를 데드라인 신호 아래에서 실행한다 — 만료 시 진행 중 업스트림
    // 요청이 함께 끊긴다. race 는 신호를 무시하는 업스트림에서도 벽시계를 묶는다.
    return await runWithRequestContext({ signal: dl.signal }, () => body(dl))
  } catch (error) {
    if (deadline?.expired()) return expiredChainResult(expiredParts)
    return wrapError(error)
  } finally {
    deadline?.dispose()
  }
}
