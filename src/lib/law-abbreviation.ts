/**
 * 법령명 줄임말(#244 4.15.60 평가). 공문은 글에서 다루는 법률을 "법", 그 시행령을 "영"·"시행령", 시행규칙을 "시행규칙" 으로
 * 줄여 쓴다("(법 제28조의6 대응을 위함)", "| 영 제28조 제1항 제1호 |"). 정의 괄호("(이하 "법"이라 한다)") 없이 줄여 써도
 * 글에 나온 법률이 하나뿐이면 그 법률이다. 둘 이상이면 어느 것인지 모르니 미상으로 둔다
 */
import { INTERPUNCT_CHARS } from "./law-search.js"

const SUBORDINATE_RE = /\s*(?:시행령|시행규칙)$/
const STATUTE_RE = /(?:법|법률)$/
// 시행령·시행규칙 앞이 법령명으로 끝나면("서울특별시 주차장 설치 및 관리 조례 시행규칙") 줄임말이 아니다
const NAME_END_RE = /(?:법률|법|령|규칙|규정|조례)$/
// 앞이 한글이 아닌 자리의 줄임말. "의료법"·"도로교통법시행령" 의 끝 글자는 줄임말이 아니다
const ABBREV_TAIL_RE = /(?:^|[^가-힣])(법|영|시행령|시행규칙)$/
const BRACKETED_RE = /(?:「([^「」\n]{2,80})」|『([^『』\n]{2,80})』|【([^【】\n]{2,80})】)/g
const KEY_RE = new RegExp(`[\\s${INTERPUNCT_CHARS}]`, "g")

/** 글에 나온 법률이 하나뿐이면 그 이름. names 는 글에서 읽은 법령명이고, 조 인용 없이 괄호로만 든 법령명도 센다 */
export function soleStatute(names: Array<string | undefined>, text: string): string | undefined {
  const found = new Map<string, string>()
  const note = (name: string) => {
    const base = name.replace(SUBORDINATE_RE, "").trim()
    if (STATUTE_RE.test(base)) found.set(base.replace(KEY_RE, ""), base)
  }
  for (const n of names) if (n) note(n)
  for (const m of text.matchAll(BRACKETED_RE)) note((m[1] ?? m[2] ?? m[3]).trim())
  return found.size === 1 ? [...found.values()][0] : undefined
}

/**
 * 이 자리보다 앞에 나온 줄임말은 statute 를 가리키는지 의심스럽다(없으면 -1). 조·별표를 들어 인용한 적 없이 낱말 풀이로만 나온 법률("「외국인투자 촉진법」에
 * 따른 외국인투자기업")은 그보다 먼저 나온 "영 별표 1의2" 의 법이 아닐 수 있다. 그 글의 영은 출입국관리법 시행령이었다
 */
export function doubtfulBefore(text: string, statute: string): number {
  const chars = [...statute.replace(KEY_RE, "")].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  const name = chars.join(`[\\s${INTERPUNCT_CHARS}]*`)
  const cited = new RegExp(`${name}[\\s」』】*]*(?:시행령|시행규칙)?[\\s」』】*\\[(<〔]*(?:제\\s*\\d+\\s*조|별[표지])`)
  return cited.test(text) ? -1 : text.search(new RegExp(name))
}

/**
 * 인용 앞 글이 줄임말로 끝나면 그 줄임말. name 은 같은 글에서 읽은 법령명이다.
 * "개인정보 보호법 시행령" 의 "시행령" 은 줄임말이 아니고, 문장 낱말 뒤("등에 싣는 등 시행령")면 줄임말이다
 */
export function lawAbbreviation(lookback: string, name: string | undefined): string | undefined {
  const m = lookback.replace(/[\s*]+$/, "").match(ABBREV_TAIL_RE)
  if (!m) return undefined
  if (name && name !== m[1] && NAME_END_RE.test(name.replace(SUBORDINATE_RE, "").trim())) return undefined
  return m[1]
}

/** 줄임말이 가리키는 법령명. base 는 그 법률(시행령 이름이어도 법률로 되돌린다) */
export function expandAbbreviation(abbr: string, base: string): string {
  const statute = base.replace(SUBORDINATE_RE, "").trim()
  return abbr === "법" ? statute : `${statute} ${abbr === "영" ? "시행령" : abbr}`
}
