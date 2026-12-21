/**
 * 조문 인용 앞에서 법령명을 찾을 글을 고른다(#244 법령 맞춤 평가). 인용 바로 앞 30자만 보면 놓치는 두 꼴:
 * - 표 칸 첫머리 인용("| 「의료법」 | 제21조제1항 |"): 법령명은 같은 행 바로 앞 칸에 있고 사이에 칸 경계("|")가 있다
 * - 정의 괄호("「공공기관의 정보공개에 관한 법률」(이하 “정보공개법”이라 함) 제10조"): 괄호가 30자를 먹어 법령명이 창 밖으로 밀린다
 */
const TABLE_ROW_RE = /^\s*(?:>\s*)?\|/
const CELL_HEAD_RE = /\|([^|\n]*)\|\s*$/
const DEFINITION_TAIL_RE = /\((?:이하|다음부터)[^()\n]{0,40}\)\s*$/

/** 인용이 표 칸 첫머리면 같은 행 바로 앞 칸의 글, 아니면 undefined */
export function tableCellBefore(text: string, at: number): string | undefined {
  const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at)
  return TABLE_ROW_RE.test(line) ? line.match(CELL_HEAD_RE)?.[1] : undefined
}

/** 인용 바로 앞이 정의 괄호("(이하 …이라 함)")면 그 괄호 앞 자리, 아니면 at. floor(앞 인용 끝) 앞으로는 가지 않는다 */
export function beforeDefinitionParen(text: string, at: number, floor: number): number {
  const m = text.slice(Math.max(floor, at - 60), at).match(DEFINITION_TAIL_RE)
  return m ? at - m[0].length : at
}
