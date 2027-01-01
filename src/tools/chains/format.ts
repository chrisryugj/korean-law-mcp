/**
 * 체인 출력 조립 -- 섹션 머리, 실패·NOT_FOUND 마커, 갈래 싣기, 응답 래핑
 */
import { requestContext } from "../../lib/session-state.js"
import { truncateSections } from "../../lib/schemas.js"
import { formatToolError } from "../../lib/errors.js"
import type { ToolResponse } from "../../lib/types.js"
import { timedOutSection, timedOutChainNotice, type LegOutcome } from "../chain-deadline.js"
import { formatSections, formatSuggestedActions } from "../scenarios/index.js"
import type { ScenarioType, ScenarioResult } from "../scenarios/index.js"
import type { CallResult } from "./shared.js"

export function sec(title: string, content: string): string {
  if (!content || !content.trim()) return ""
  return `\n▶ ${title}\n${content}\n`
}

/** 부분 실패 시 사용자에게 왜 빠졌는지 알림 — LLM 환각 방지용 명시적 마커(0건은 NOT_FOUND, 못 받은 것은 그 라벨) */
export function secOrSkip(title: string, result: CallResult): string {
  if (!result.isError) return sec(title, result.text)
  const text = (result.text ?? "").trim()
  // 0건과 조회 실패는 다른 말이다. 0건에 실패라고 적으면 있는지 모른다는 뜻이 되고, 실패에 0건이라고 적으면 없다는 뜻이 된다
  const label = /^\[(NOT_FOUND|UNCONFIRMED|UPSTREAM_NO_DATA)\]/.exec(text)?.[1] ?? "FAILED"
  const note = label === "NOT_FOUND" ? "검색 결과 없음" : "이 섹션은 조회를 마치지 못함(자료가 없다는 뜻이 아님)"
  // 왜 빠졌는지 200자까지 노출한다 (LLM이 원인 파악 가능하게)
  const reason = text ? `   사유: ${text.length > 200 ? text.slice(0, 200) + "..." : text}\n` : ""
  return `\n▶ ${title} [${label}]\n   ⚠️ ${note}. LLM은 내용을 추측/생성하지 마세요.\n${reason}`
}

export function noResult(query: string, attempts: string[] = []): ToolResponse {
  const keywords = query.trim().split(/\s+/)
  const lines = [`[NOT_FOUND] '${query}' 관련 법령을 찾을 수 없습니다.`]
  lines.push("")
  lines.push("⚠️ 이 체인은 기반 법령을 찾지 못해 실행을 중단했습니다. LLM은 법령·조문·판례를 추측/생성하지 마세요. 사용자에게 '검색 실패'를 명시 보고하세요.")
  // 무엇으로 찾아봤는지 밝힌다 — 안 밝히면 이용자는 다르게 물을 방법을 모른다(#105)
  if (attempts.length) {
    lines.push("")
    lines.push(`시도한 검색어: ${attempts.map(a => `"${a}"`).join(" → ")}`)
  }
  if (keywords.length >= 2) {
    lines.push("")
    lines.push("힌트: 법제처 API는 공백 구분 키워드를 AND 조건으로 처리합니다. 키워드가 많을수록 결과가 줄어듭니다.")
    lines.push(`재시도 제안: "${keywords[0]}" 또는 "${keywords.slice(0, 2).join(" ")}"`)
  } else {
    lines.push("검색어를 확인해주세요.")
  }
  return {
    content: [{ type: "text", text: lines.join("\n") }],
    isError: true,
  }
}

export function wrapResult(text: string): ToolResponse {
  return { content: [{ type: "text", text: truncateSections(text) }] }
}

export function wrapError(error: unknown, toolName?: string): ToolResponse {
  const resp = formatToolError(error, toolName)
  return {
    content: [{ type: "text", text: resp.content[0].type === "text" ? resp.content[0].text : String(error) }],
    isError: true,
  }
}

/**
 * 프리픽스(기반 탐색) 단계에서 데드라인이 만료된 체인의 부분 반환 (#150).
 * 그 시점까지 모은 섹션을 그대로 싣고 말미에 만료를 밝힌다 — 부분 결과는 유효한
 * 답이므로 isError 가 아니다(#131과 같은 계약).
 */
export function expiredChainResult(parts: string[]): ToolResponse {
  return wrapResult([...parts, "", timedOutChainNotice()].join("\n"))
}

/**
 * 데드라인과 경주한 갈래 하나를 싣는다 (#131·#150 규칙, 2026-09-23 리뷰 B#13).
 * 시간 안에 받았으면 싣고(실패면 secOrSkip 이 사유를 남긴다), 못 받았으면 마커를 단다.
 * 요청하지 않은 갈래(Promise.resolve(null))도 만료 뒤에 race 되면 {ok:false}가 되므로
 * requested 로 가린다: 안 시킨 조회에 타임아웃 마커를 달지 않는다.
 */
export function pushLeg(
  parts: string[],
  outcome: LegOutcome<CallResult | null>,
  title: string,
  toolHint: string,
  requested = true
): void {
  if (!outcome.ok) {
    if (requested) parts.push(timedOutSection(title, toolHint))
    return
  }
  if (outcome.value) parts.push(secOrSkip(title, outcome.value))
}

/** 시나리오 갈래 조립. 규칙은 pushLeg 와 같다 (시나리오가 없으면 마커도 없다). */
export function pushScenarioLeg(
  parts: string[],
  outcome: LegOutcome<ScenarioResult | null>,
  scenario: ScenarioType | null
): void {
  if (!outcome.ok) {
    if (scenario) parts.push(timedOutSection(`시나리오(${scenario})`, requestContext.getStore()?.directory ? "chain_full_research" : "legal_research"))
    return
  }
  if (outcome.value) {
    parts.push(formatSections(outcome.value.sections))
    parts.push(formatSuggestedActions(outcome.value.suggestedActions))
  }
}
