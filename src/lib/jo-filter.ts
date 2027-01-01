/**
 * jo(조 고르기) 입력 해석. 사용자는 jo 에 항·호를 붙여 주곤 한다("제10조의2 제1항").
 * 조 번호만 보는 정규식에 그대로 넣으면 맞지 않아 조 필터가 조용히 빠지고 전체가 나갔다.
 * 항·호 꼬리는 splitJo 로 떼고, 조 번호는 parseArticleNo 로 읽는다.
 */
import { parseArticleNo } from "./penalty-map.js"
import type { ToolResponse } from "./types.js"

/** "제44조제1항제2호" → 조 부분과 항·호 번호 */
export function splitJo(jo: string): { article: string; hang?: number; ho?: number } {
  // 띄어 쓴 "1항"·"2호"는 공백을 지우기 전에 "제"를 붙인다. 그냥 지우면 "제10조의2 1항"이 "제10조의21항"이 되어 항을 못 읽는다
  const m = jo.replace(/\s+/g, " ").replace(/ (\d+) ?([항호])/g, "제$1$2").replace(/ /g, "")
    .match(/^(제?\d+조?(?:의\d+)?)(?:제(\d+)항)?(?:제(\d+)호)?$/)
  return m ? { article: m[1], hang: m[2] ? Number(m[2]) : undefined, ho: m[3] ? Number(m[3]) : undefined } : { article: jo }
}

/** jo 입력 → 조·가지 번호. 항·호 꼬리는 뗀다. 조 번호로 읽지 못하면 undefined (호출부가 invalidJoResponse 로 알린다) */
export function parseJoFilter(jo: string): { no: number; branch: number } | undefined {
  const key = parseArticleNo(splitJo(jo).article)
  if (!key) return undefined
  const [no, branch] = key.split("의").map(Number)
  return { no, branch: branch || 0 }
}

/** 문장에 적힌 조 번호 모두 ("근로기준법 제74조의2, 제75조" → 74의2, 75). 같은 조는 한 번만.
 *  "제74조의 2024년 개정"·"제74조의 2항"처럼 뒤따르는 연도·날짜·항은 가지번호로 읽지 않는다 */
export function joInText(text: string): Array<{ no: number; branch: number }> {
  const found = new Map<string, { no: number; branch: number }>()
  for (const m of text.matchAll(/제\s*(\d{1,4})\s*조(?:\s*의\s*(\d{1,3})(?!\d|[년월일항호차번]))?/g)) {
    const jo = { no: Number(m[1]), branch: Number(m[2] ?? 0) }
    found.set(`${jo.no}-${jo.branch}`, jo)
  }
  return [...found.values()]
}

/** 조로 읽지 못한 jo. 전체를 보여주면 사용자가 지목한 조 대신 다른 조가 답이 된다 */
export function invalidJoResponse(jo: string): ToolResponse {
  return {
    content: [{ type: "text", text: `[INVALID_INPUT] jo '${jo}' 를 조 번호로 읽지 못했습니다 (예: '제12조', '제12조의2', '제12조 제1항')` }],
    isError: true,
  }
}
