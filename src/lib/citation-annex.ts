/**
 * 별표·서식 인용(#244 4.15.60 재평가에서 못 읽음으로 남은 꼴). `「식품위생법 시행규칙」 별표 17`, "[별표 5]", "별표 2의2",
 * "별지 제3호의2서식" 을 읽고 그 법령 본문의 별표단위 목록과 번호·가지번호·종류(별표/서식)를 견준다.
 * 목록은 본문(target=law, MST)에서 받는다. 별표 검색 색인(licbyl)은 개정으로 생긴 별표를 늦게 싣는다(#77, annex-canonical).
 * 별표 안의 호·목("별표 1 제2호가목")은 내용을 받지 않으므로 보지 않았다고 적는다
 */
import { cleanHtml } from "./article-parser.js"
import { compareCitedTitle } from "./citation-title.js"
import { toArray } from "./xml-parser.js"

export type AnnexKind = "별표" | "서식"

export interface AnnexCitation {
  lawName?: string
  kind: AnnexKind
  /** 번호. 번호 없이 든 "별표" 는 0 */
  main: number
  sub: number
  /** "별표 2의2" · "별지 제3호의2서식" · "별표" */
  display: string
  claimTitle?: string
  /** 별표 안의 호·목("제2호가목"). 내용은 보지 않는다 */
  inner?: string
}

/**
 * 별표 N(의M)·별표 제N호, 별지 제N호(의M)서식, 번호 없는 "[별표]" 와 조사로 끝나는 맨 "별표"(별표의·별표에).
 * 숫자 뒤 "의 '가'" 처럼 숫자가 아닌 말이 오면 가지번호가 아니다. 자리표시("별표 ○")와 "별표시" 같은 낱말은 읽지 않는다
 */
export const ANNEX_CITE_REGEX = new RegExp([
  String.raw`(?:\[\s*)?별표\s*(?:제\s*)?(\d{1,3})(?!\d)(?:\s*호)?(?:\s*의\s*(\d{1,2})(?!\d))?(?:\s*\])?`,
  String.raw`(?:\[\s*)?별지\s*(?:제\s*)?(\d{1,3})\s*호(?:\s*의\s*(\d{1,2}))?\s*서식(?:\s*\])?`,
  String.raw`\[\s*별표\s*\]`,
  String.raw`별표(?![\s\]]*(?:제\s*)?[\d○◯□△])(?=(?:에서|에|의|를|은|는|이|가|와|과|로|상)?(?:[^가-힣\d]|$))`,
].join("|"), "g")

/** ANNEX_CITE_REGEX 맞춤 하나 → 종류·번호 */
export function readAnnexMatch(m: RegExpExecArray): { kind: AnnexKind; main: number; sub: number } {
  if (m[1]) return { kind: "별표", main: Number(m[1]), sub: m[2] ? Number(m[2]) : 0 }
  if (m[3]) return { kind: "서식", main: Number(m[3]), sub: m[4] ? Number(m[4]) : 0 }
  return { kind: "별표", main: 0, sub: 0 }
}

// 앞 조 인용 바로 뒤의 별표는 그 조의 법령이다: "제57조 [별표 17]", "제89조 관련 별표 23", "제53조에 따른 별표 1", "제57조(…) 별표 17"
export const ANNEX_LINK_GAP_REGEX = /^\s*(?:\([^()\n]{1,40}\)\s*)?(?:관련|에\s*따른)?\s*$/
// 별표 안의 호·목: "[별표 8] 제2호", "별표 1 제2호가목", "별표 17(…) 제7호 타목"
const ANNEX_INNER_REGEX = /^\s*(?:\([^()\n]{1,40}\)\s*)?(제\s*\d+\s*호(?:\s*의\s*\d+)?(?:\s*[가-하]\s*목)?)/

/** 별표 인용 바로 뒤의 호·목 */
export function annexInnerAfter(after: string): string | undefined {
  return after.match(ANNEX_INNER_REGEX)?.[1].replace(/\s+/g, "")
}

export function annexDisplay(kind: AnnexKind, main: number, sub: number): string {
  if (kind === "서식") return `별지 제${main}호${sub ? `의${sub}` : ""}서식`
  return main ? `별표 ${main}${sub ? `의${sub}` : ""}` : "별표"
}

export interface AnnexEntry {
  kind: string
  main: number
  sub: number
  title: string
  /** 삭제된 별표·서식이면 삭제 날짜(없으면 빈 문자열) */
  deleted?: string
}

/** 응답이 법령 본문이 아니다(조문이 없다). 별표가 없는 법령은 본문에 별표 블록만 없다(행정소송법 실측) */
export class AnnexIndexShapeError extends Error {
  constructor() {
    super("API 응답 형식 이상")
    this.name = "AnnexIndexShapeError"
  }
}

const DELETED_TITLE_RE = /^삭제\s*(?:<([^>]*)>)?\s*$/

/** 법령 본문(target=law) JSON 의 별표단위 목록. 번호 없는 별표는 별표번호 "0000" 이다(의료관계 행정처분 규칙 실측) */
export function parseAnnexIndex(jsonText: string): AnnexEntry[] {
  let law: any
  try {
    law = JSON.parse(jsonText)?.법령
  } catch {
    throw new AnnexIndexShapeError()
  }
  if (!law?.조문) throw new AnnexIndexShapeError()
  return toArray<any>(law.별표?.별표단위).map((u) => {
    const title = cleanHtml(String(u?.별표제목 ?? "")).replace(/\s+/g, " ")
    const del = title.match(DELETED_TITLE_RE)
    return {
      kind: String(u?.별표구분 ?? "").trim(),
      main: parseInt(String(u?.별표번호 ?? "0"), 10) || 0,
      sub: parseInt(String(u?.별표가지번호 ?? "0"), 10) || 0,
      title,
      ...(del ? { deleted: (del[1] ?? "").trim() } : {}),
    }
  })
}

const NOUN: Record<AnnexKind, string> = { 별표: "별표", 서식: "서식" }

function rangeOf(index: AnnexEntry[], kind: AnnexKind): string | undefined {
  const nums = index.filter((e) => e.kind === kind).map((e) => e.main)
  if (nums.length === 0) return undefined
  const lo = Math.min(...nums), hi = Math.max(...nums)
  if (kind === "서식") return `별지 제${lo}호~제${hi}호서식`
  return hi === 0 ? "번호 없는 별표" : `별표 ${lo || 1}~${hi}`
}

/** 별표·서식 인용 한 건을 그 법령의 별표 목록과 견준 판정 줄 */
export function judgeAnnexCitation(cite: AnnexCitation, lawName: string, index: AnnexEntry[]): string {
  const noun = NOUN[cite.kind]
  const label = `${lawName} ${cite.display}`
  const ofKind = index.filter((e) => e.kind === cite.kind)
  const range = rangeOf(index, cite.kind)
  const none = `✗ ${label}. [NOT_FOUND] 이 법령에는 ${cite.kind === "서식" ? "별지 서식이" : "별표가"} 없음`
  let entry: AnnexEntry | undefined
  if (cite.main === 0) {
    // 번호 없이 든 별표: 이 법령의 (삭제되지 않은) 별표가 하나뿐일 때만 그 별표다
    const live = ofKind.filter((e) => e.deleted === undefined)
    if (ofKind.length === 0) return none
    if (live.length !== 1) return `⚠ ${label}. 번호 없이 든 별표라 어느 것인지 확인하지 못함 (이 법령의 별표: ${range})`
    entry = live[0]
  } else {
    entry = ofKind.find((e) => e.main === cite.main && e.sub === cite.sub)
    if (!entry) {
      if (ofKind.length === 0) return none
      const only = ofKind.length === 1 && ofKind[0].main === 0 ? ofKind[0] : undefined
      if (only) return `⚠ ${label}. 이 법령의 별표는 번호 없는 별표 하나뿐(${only.title})이라 번호 없이 '별표'로 인용`
      return `✗ ${label}. [NOT_FOUND] 해당 ${noun} 없음 (이 법령의 ${noun}: ${range})`
    }
  }
  if (entry.deleted !== undefined) {
    return `✗ ${label}. [DELETED] 삭제된 ${noun}${entry.deleted ? ` (${entry.deleted})` : ""}. 현행 법령에 없는 ${noun}이므로 인용에서 빼거나 옛 ${noun}임을 밝힐 것`
  }
  const shown = `${lawName} ${annexDisplay(cite.kind, entry.main, entry.sub)}(${entry.title})`
  const innerNote = cite.inner ? ` · 별표 안 ${cite.inner}은(는) 내용을 보지 않아 확인하지 않음 (get_annexes 로 별표 본문 확인)` : ""
  if (!cite.claimTitle) return `✓ ${shown} 실존${innerNote}`
  // 실제 제목 끝의 위임 조문 표기("(제57조 관련)")는 떼고 조 제목과 같은 기준으로 견준다
  const match = compareCitedTitle(cite.claimTitle, entry.title.replace(/\s*\([^()]*관련\)\s*$/, ""))
  if (match === "same") return `✓ ${shown} 실존 · 제목 일치${innerNote}`
  if (match === "partial") {
    return `⚠ ${shown} 실존, [TITLE_PARTIAL] 인용 제목 '${cite.claimTitle}'은(는) 실제 ${noun} 제목의 일부만 같음 (줄이거나 조사가 다른 표기. 정식 제목으로 고칠 것)${innerNote}`
  }
  return `✗ ${label}. [CONTENT_MISMATCH] 인용 제목 '${cite.claimTitle}' ≠ 실제 ${noun} 제목 '${entry.title}' (단순 표기차이 아니면 인용 오류)`
}
