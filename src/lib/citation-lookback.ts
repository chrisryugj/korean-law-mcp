/**
 * 조문 인용 앞에서 법령명을 찾을 글을 고른다(#244 법령 맞춤 평가). 인용 바로 앞 30자만 보면 놓치는 두 꼴:
 * - 표 칸 첫머리 인용("| 「의료법」 | 제21조제1항 |"): 법령명은 같은 행 바로 앞 칸에 있고 사이에 칸 경계("|")가 있다
 * - 정의 괄호("「공공기관의 정보공개에 관한 법률」(이하 “정보공개법”이라 함) 제10조"): 괄호가 30자를 먹어 법령명이 창 밖으로 밀린다
 */
const TABLE_ROW_RE = /^\s*(?:>\s*)?\|/
const DEFINITION_TAIL_RE = /\((?:이하|다음부터)[^()\n]{0,40}\)\s*$/
const WHITESPACE_RE = /\s/
const BLANK_RE = /^\s*$/

/**
 * 글 한 편의 줄바꿈·빈 줄 자리. 인용마다 줄 시작을 lastIndexOf 로 되짚고 앞 글을 잘라 빈 줄을 찾으면 인용이 많은 긴 글에서
 * 시간이 글 길이의 제곱으로 늘었다(줄바꿈 없는 16만 자 글의 조 인용 2만 개 1.8초, #244). 한 번 구해 두고 이분 탐색한다
 */
export interface TextIndex {
  /** at 이 든 줄의 시작. text.lastIndexOf("\n", at - 1) + 1 과 같다 */
  lineStart(at: number): number
  /** from 부터 to 앞까지에 빈 줄이 있는가. /\n\s*\n/.test(text.slice(from, to)) 와 같다 */
  paragraphBreak(from: number, to: number): boolean
}

export function indexText(text: string): TextIndex {
  const newlines: number[] = []
  for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) newlines.push(i)
  // 빈 줄은 이웃한 두 줄바꿈 사이가 공백뿐인 쌍이다. 정규식의 \s* 는 줄바꿈도 먹지만 그런 맞춤 안에는 이런 쌍이 늘 있다
  const blankFrom: number[] = []
  const blankTo: number[] = []
  for (let k = 0; k + 1 < newlines.length; k++) {
    if (BLANK_RE.test(text.slice(newlines[k] + 1, newlines[k + 1]))) {
      blankFrom.push(newlines[k])
      blankTo.push(newlines[k + 1])
    }
  }
  return {
    lineStart(at) {
      const k = firstAtOrAbove(newlines, at) - 1
      return k < 0 ? 0 : newlines[k] + 1
    },
    paragraphBreak(from, to) {
      const k = firstAtOrAbove(blankFrom, from)
      return k < blankFrom.length && blankTo[k] < to
    },
  }
}

/** 오름차순 values 에서 value 이상인 첫 자리(없으면 길이) */
function firstAtOrAbove(values: number[], value: number): number {
  let lo = 0
  let hi = values.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (values[mid] < value) lo = mid + 1
    else hi = mid
  }
  return lo
}

/**
 * 인용이 표 칸 첫머리면 같은 행 바로 앞 칸의 글, 아니면 undefined.
 * 앞 칸은 줄 끝의 "| 칸 |" 이고 마지막 "|" 뒤는 공백뿐이다(종전 정규식 /\|([^|\n]*)\|\s*$/ 와 같다). 긴 줄을 처음부터 다시 훑지 않게 뒤에서 찾는다
 */
export function tableCellBefore(text: string, at: number, index?: TextIndex): string | undefined {
  const start = index ? index.lineStart(at) : text.lastIndexOf("\n", at - 1) + 1
  if (!TABLE_ROW_RE.test(text.slice(start, at))) return undefined
  let q = at - 1
  while (q >= start && WHITESPACE_RE.test(text[q])) q--
  if (q < start || text[q] !== "|") return undefined
  const p = q > start ? text.lastIndexOf("|", q - 1) : -1
  return p >= start ? text.slice(p + 1, q) : undefined
}

/** 인용 바로 앞이 정의 괄호("(이하 …이라 함)")면 그 괄호 앞 자리, 아니면 at. floor(앞 인용 끝) 앞으로는 가지 않는다 */
export function beforeDefinitionParen(text: string, at: number, floor: number): number {
  const m = text.slice(Math.max(floor, at - 60), at).match(DEFINITION_TAIL_RE)
  return m ? at - m[0].length : at
}

// 인용 바로 앞에서 낫표(「」)·겹낫표(『』)·겹꺾쇠(【】)로 닫은 법령명(짝이 맞는 괄호만)
const QUOTED_CORE_TAIL_RE = /(?:「([^「」\n]{2,130})」|『([^『』\n]{2,130})』|【([^【】\n]{2,130})】)$/
const QUOTED_IN_NAME_RE = /(?:「([^「」\n]{2,130})」|『([^『』\n]{2,130})』|【([^【】\n]{2,130})】)(?=\s*(?:에서|의|상)?[\s*]*[\[(<〔]?\s*(?:제\s*\d+\s*조|별[표지]))/g
// 서식 머리글("■ 의료법 시행규칙 [별지 제1호서식]"). 기호와 여는 괄호 사이가 통째로 법령명이다
const FORM_HEADING_RE = /^[\s>*#|]*■\s*([^■「」\[\]<>〔〕［］【】]{2,130}?)\s*[\[<〔［【]?\s*$/
const NAME_CHAR_RE = /[가-힣·ㆍ‧•・]/
// 낫표·머리글로 감싼 이름의 끝말. 현행 법령 5,655개 가운데 직제 80개, "임용령"·"사령부령" 같은 령 118개와 행정규칙 이름까지 읽는다.
// "대통령령"·"총리령" 처럼 종류만 적은 말은 이름이 아니다
const NAME_END_RE = /(?:법률|법|령|규칙|규정|조례|직제|준칙|세칙|통칙|규범|기준|지침|고시|훈령|예규|요령|에\s*관한\s*건)$/
const NAME_KIND_ONLY_RE = /^(?:관계\s*)?(?:법령|명령|대통령령|총리령|[가-힣]*부령|훈령|예규|고시|지침|기준|요령|직제)$|명령$/
const ARTICLE_IN_NAME_RE = /제\s*\d+\s*조/

export const wholeLawName = (raw: string | undefined): string | undefined => {
  const name = raw?.replace(/\s+/g, " ").trim()
  return name && NAME_END_RE.test(name) && !/\s법$/.test(name) && !(NAME_KIND_ONLY_RE.test(name) && !/(?:사령|본)부령$/.test(name)) ? name : undefined
}

/** lookback 끝의 낫표·겹낫표·겹꺾쇠 법령명(뒤쪽 조사·강조·공백은 선형으로 벗긴다) */
function matchQuotedTail(lookback: string): { inner: string; startOffset: number } | undefined {
  let end = lookback.length
  while (end > 0 && (WHITESPACE_RE.test(lookback[end - 1]) || lookback[end - 1] === "*")) end--
  const head = lookback.slice(0, end)
  const stripped = head.replace(/(?:에서|의|상)$/, "")
  let probeEnd = stripped.length
  if (probeEnd < head.length) {
    while (probeEnd > 0 && (WHITESPACE_RE.test(stripped[probeEnd - 1]) || stripped[probeEnd - 1] === "*")) probeEnd--
  }
  const probe = stripped.slice(0, probeEnd)
  const m = probe.match(QUOTED_CORE_TAIL_RE)
  if (!m) return undefined
  return { inner: m[1] ?? m[2] ?? m[3], startOffset: probe.length - m[0].length }
}

/**
 * 조 번호가 든 법령명("「관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙」 제3조")이 놓인 자리. 그 안의 "제68조" 는 인용이 아니라 이름의 일부다.
 * 낫표·겹낫표·겹꺾쇠 바로 뒤에 조·별표 인용이 올 때만 그렇게 본다
 */
export function articleInNameRanges(text: string): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (const m of text.matchAll(QUOTED_IN_NAME_RE)) {
    const inner = m[1] ?? m[2] ?? m[3]
    if (ARTICLE_IN_NAME_RE.test(inner) && wholeLawName(inner)) out.push([m.index, m.index + m[0].length])
  }
  return out
}

/** 인용 바로 앞 낫표·겹낫표·겹꺾쇠 안의 이름이 법령명 꼴이면 그 이름 전체. 숫자·쉼표·한자가 든 이름도 자르지 않는다 */
export function quotedLawName(lookback: string): string | undefined {
  return wholeLawName(matchQuotedTail(lookback)?.inner)
}

/** 글에 법령명이 낫표·겹낫표·겹꺾쇠로 감싸져 적혔는가 */
export function isQuotedInText(text: string, lawName: string): boolean {
  const norm = text.replace(/\s+/g, " ")
  return norm.includes(`「${lawName}」`) || norm.includes(`『${lawName}』`) || norm.includes(`【${lawName}】`)
}

/** 서식 머리글 줄에서 별표·별지 앞의 법령명. 조 번호가 든 이름("지방자치법 제156조제1항 단서에 따른 … 규정")도 자르지 않는다 */
export function formHeadingLawName(text: string, at: number, index: TextIndex): string | undefined {
  const start = index.lineStart(at)
  return at - start > 150 ? undefined : wholeLawName(text.slice(start, at).match(FORM_HEADING_RE)?.[1])
}

/**
 * at 앞에서 법령명을 찾을 글의 시작. 30자 앞이되 낫표·겹낫표·겹꺾쇠로 닫은 이름이면 여는 괄호, 낱말 가운데면 그 낱말 첫머리까지 넓힌다. 30자에서 그냥
 * 자르면 긴 이름이 "패방지 및 국민권익위원회의 설치와 운영에 관한 법률" 처럼 되어 맞는 인용이 ⚠ 로 나왔다
 */
export function nameWindowStart(text: string, at: number): number {
  let start = Math.max(0, at - 30)
  const sliceBase = Math.max(0, at - 150)
  const quoted = matchQuotedTail(text.slice(sliceBase, at))
  if (quoted && sliceBase + quoted.startOffset < start) return sliceBase + quoted.startOffset
  while (start > 0 && at - start < 45 && NAME_CHAR_RE.test(text[start]) && NAME_CHAR_RE.test(text[start - 1])) start--
  return start
}

/**
 * 역추적으로 잡은 이름이 글에 적힌 정식 법령명의 뒷부분인가. 낫표 없이 적은 긴 이름이나 숫자·쉼표가 든 이름은 앞이 잘려("공익기능 증진
 * 직접지불제도 운영에 관한 법률") 검색 1위와 글자가 어긋난다. 잡은 이름이 인용 앞에 나온 자리가 모두 정식 이름의 끝일 때만 그렇다
 */
export function capturedTailOf(text: string, captured: string, official: string): boolean {
  const bare = (s: string) => s.replace(/[\s·ㆍ‧•・]/g, "")
  const c = bare(captured), o = bare(official)
  if (c.length < 4 || o.length <= c.length || !o.endsWith(c)) return false
  const flex = (s: string) => [...s].map((ch) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s·ㆍ‧•・]*")
  const count = (head: string, name: string) =>
    text.match(new RegExp(`${head}${flex(name)}[\\s」』\\])>*]*(?:에서|의|상)?[\\s*(\\[<〔［【]*(?=제\\s*\\d|별표|별지)`, "g"))?.length ?? 0
  const full = count("(?<![가-힣])", o)
  return full > 0 && full === count("", c)
}
