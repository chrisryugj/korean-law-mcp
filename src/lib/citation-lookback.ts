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
