/**
 * 조 번호 없이 낫표·겹낫표·겹꺾쇠로만 든 법률·규정(#246). "「건축법」에 따른 건축물로서 같은 법 제11조" 의 "같은 법" 은 건축법이다.
 * verify_citations 와 조례 대조는 "같은 법" 이 가리킬 법률을 조 번호와 함께 인용된 법률에서만 바꿔, 이 꼴을 앞의 다른 법률로 풀었다.
 */
import { wholeLawName } from "./citation-lookback.js"

const BRACKETED_RE = /(?:「([^「」\n]{2,80})」|『([^『』\n]{2,80})』|【([^【】\n]{2,80})】)/g
const SUBORDINATE_RE = /\s*(?:시행령|시행규칙)$/
// 낫표 법률과 "같은 법" 사이가 쉼표·마침표 등으로 끊기면 그 법률을 가리키지 않는다. 법제처 해석례(21-0307)의
// "「의료법」 제33조제2항제4호 … 「민법」이나 특별법에 따라 설립된 비영리법인이 … 받아야 하고, 그 위임에 따라 같은 법 시행령" 은 의료법이다
const CLAUSE_BREAK_RE = /[,.;:]|\n\s*\n/

/**
 * "같은 법" 바로 앞 글 조각(앞 인용 끝부터)에서 마지막으로 낫표·겹낫표·겹꺾쇠에 든 법률명. 그 뒤로 절이 끊기지 않았을 때만 낸다.
 * "같은 법" 은 법률만 가리키므로 시행령·시행규칙을 떼고 법·법률로 끝나는 이름만 본다(조례·규칙·규정·고시는 아니다).
 * name 은 괄호 안 그대로(시행령 꼬리 포함), index 는 조각 안 자리
 */
export function bracketedStatuteInClause(segment: string): { name: string; index: number } | undefined {
  let last: { name: string; index: number; end: number } | undefined
  for (const m of segment.matchAll(BRACKETED_RE)) {
    const raw = m[1] ?? m[2] ?? m[3]
    const name = raw.replace(/\s+/g, " ").trim()
    const base = name.replace(SUBORDINATE_RE, "")
    if (/(?:법|법률)$/.test(base) && !/^(?:같은|동)\s*법/.test(base)) last = { name, index: m.index!, end: m.index! + m[0].length }
  }
  if (!last || CLAUSE_BREAK_RE.test(segment.slice(last.end))) return undefined
  return { name: last.name, index: last.index }
}

/**
 * "이 기준"·"같은 조례" 앞 글 조각에서 마지막으로 낫표·겹낫표·겹꺾쇠에 든 같은 종류(kind)의 규정 이름.
 * allowComma 가 false 면 절 경계(쉼표·마침표)를 넘지 않고, true 면 같은 문단 안(빈 줄 전)까지 허용한다.
 */
export function bracketedRuleInClause(segment: string, kind: string, allowComma = false): { name: string; index: number } | undefined {
  let last: { name: string; index: number; end: number } | undefined
  for (const m of segment.matchAll(BRACKETED_RE)) {
    const name = wholeLawName(m[1] ?? m[2] ?? m[3])
    if (name && name.endsWith(kind) && !new RegExp(`^(?:같은|동|이|본)\\s*${kind}$`).test(name)) {
      last = { name, index: m.index!, end: m.index! + m[0].length }
    }
  }
  const stopRe = allowComma ? /\n\s*\n/ : CLAUSE_BREAK_RE
  if (!last || stopRe.test(segment.slice(last.end))) return undefined
  return { name: last.name, index: last.index }
}
