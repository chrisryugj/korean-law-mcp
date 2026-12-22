/**
 * 인용한 호(號)가 조문에 있는지 확인한다(#242). verify_citations 가 조·항만 보고 ✓를 내서
 * 지어낸 호가 "검증됨"으로 통과하던 것을 막는다.
 */
import { toArray } from "./xml-parser.js"
import { CIRCLED_DIGITS, parseHangNumber } from "./article-parser.js"

export interface HoCite {
  ho?: number
  /** 호 가지번호. "제1호의2" 의 2 */
  hoBranch?: number
}

export type HoCheck = { kind: "ok" } | { kind: "deleted"; date: string } | { kind: "absent"; max: number } | { kind: "unsure" }

// 번호 뒤 본문이 "삭제 <날짜>" 뿐인 항·호. 법제처는 "5. 삭제<2020.12.29>"·"② 삭제 <2016.5.29>" 로 준다(2026-12-22 실측, 의료법 제66조)
const DELETED_UNIT_RE = new RegExp(`^(?:[${CIRCLED_DIGITS}]|\\d+(?:의\\d+)?\\.)?\\s*삭제\\s*(<[^>]*>)?$`)

/** 삭제된 항·호면 삭제 날짜(없으면 빈 문자열), 아니면 undefined */
export function deletedUnit(text: string): string | undefined {
  const m = text.replace(/\s+/g, " ").trim().match(DELETED_UNIT_RE)
  return m ? (m[1] ?? "").replace(/[<>]/g, "").trim() : undefined
}

/** "제1호" · "제1호의2" */
export function hoLabel(c: HoCite): string {
  return c.hoBranch ? `제${c.ho}호의${c.hoBranch}` : `제${c.ho}호`
}

/**
 * 호 객체 → "15" · "15의2". 법제처는 가지 호를 `호번호: "15."` + `호가지번호: "2"` 로 준다
 * (2026-12-20 실측, 건축법 시행령 제2조). 호번호에 "의"가 이미 들어 있으면 그대로 쓴다
 */
function hoKey(h: any): string {
  const base = String(h?.호번호 ?? "").replace(/[\s.제호]/g, "")
  const branch = String(h?.호가지번호 ?? "").trim()
  return branch && branch !== "0" && !base.includes("의") ? `${base}의${branch}` : base
}

/** 글 속의 호 번호 "3."·"4의2.". 앞에 숫자나 "제" 가 오면 다른 수의 일부다("2.3." · "제3.") */
export const hoMarkRe = (n: number, branch?: number): RegExp =>
  new RegExp(`(?<![\\d제]|\\d\\.)${n}${branch ? `\\s*의\\s*${branch}` : ""}\\s*\\.(?!\\d)`, "g")

/**
 * hangs 는 인용한 항 하나, 항 인용이 없으면 조의 항 객체 전부(호만 있는 조문은 항번호 없는 항 객체에 호가 담긴다).
 * 호 목록이 비었는데 본문에 "각 호"가 보이면 응답에서 호가 빠진 것일 수 있어 ✗로 단정하지 않는다(항 검사의 ① 규칙과 같다).
 * 호번호를 하나도 못 읽어도 같다
 */
export function checkHo(cite: HoCite, hangs: any[], body: string): HoCheck {
  const hos = hangs.flatMap((h: any) => toArray<any>(h?.호))
  if (hos.length === 0) return /각\s*호/.test(body) ? { kind: "unsure" } : { kind: "absent", max: 0 }
  const want = cite.hoBranch ? `${cite.ho}의${cite.hoBranch}` : String(cite.ho)
  const hit = hos.find((h: any) => hoKey(h) === want)
  if (hit) {
    // 번호는 남아 있어도 삭제된 호는 현행 호가 아니다(#244 c d071, 의료법 제66조제1항제5호)
    const date = deletedUnit(String(hit.호내용 ?? ""))
    return date === undefined ? { kind: "ok" } : { kind: "deleted", date }
  }
  // 자치법규·행정규칙의 호는 글에서 가려낸 것이다(textual). 그 번호가 글에 보이면 없다고 단정하지 않는다
  if (hangs.some((h: any) => h?.textual) && hoMarkRe(cite.ho!, cite.hoBranch).test(body)) return { kind: "unsure" }
  const nums = hos.map((h: any) => parseInt(hoKey(h), 10)).filter((n: number) => !isNaN(n))
  return nums.length ? { kind: "absent", max: Math.max(...nums) } : { kind: "unsure" }
}

/**
 * 인용한 항·호의 글(호를 들었으면 호, 항만 들었으면 항). 항·호를 들지 않았거나 찾지 못하면 undefined.
 * "제56조제2항제3호(거짓된 내용을 표시하는 광고)" 의 괄호는 조 제목이 아니라 그 호의 풀이일 수 있어 견줄 글이다(#244)
 */
export function citedUnitText(unit: any, cite: HoCite & { hang?: number }): string | undefined {
  if (!cite.hang && !cite.ho) return undefined
  const hangs = toArray<any>(unit?.항)
  const scope = cite.hang ? hangs.filter((h: any) => parseHangNumber(h?.항번호) === cite.hang) : hangs
  if (!cite.ho) return scope.length ? String(scope[0]?.항내용 ?? "") : undefined
  const want = cite.hoBranch ? `${cite.ho}의${cite.hoBranch}` : String(cite.ho)
  const ho = scope.flatMap((h: any) => toArray<any>(h?.호)).find((h: any) => hoKey(h) === want)
  return ho ? String(ho.호내용 ?? "") : undefined
}
