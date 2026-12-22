/**
 * 별표·서식 목록 대조(#244). 목록은 법령 본문(target=law, MST)의 별표단위다. 별표 검색 색인(licbyl)은 개정으로 생긴 별표를 늦게 싣는다(#77, annex-canonical).
 * 인용 읽기는 citation-annex
 */
import { cleanHtml } from "./article-parser.js"
import { annexDisplay, type AnnexCitation, type AnnexKind } from "./citation-annex.js"
import { compareCitedTitle } from "./citation-title.js"
import { toArray } from "./xml-parser.js"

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
// 종류를 가리키는 끝말("위임장 서식", "과태료 부과기준표"). 실제 제목에는 없는 일이 많아 떼고 한 번 더 견준다
const KIND_TAIL: Record<AnnexKind, RegExp> = { 별표: /표$/, 서식: /\s*(?:서식|양식)$/ }

function rangeOf(index: AnnexEntry[], kind: AnnexKind): string | undefined {
  const nums = index.filter((e) => e.kind === kind).map((e) => e.main)
  if (nums.length === 0) return undefined
  const lo = Math.min(...nums), hi = Math.max(...nums)
  if (kind === "서식") return `별지 제${lo}호~제${hi}호서식`
  return hi === 0 ? "번호 없는 별표" : `별표 ${lo || 1}~${hi}`
}

/** 법령명에 이미 있는 말로 시작하는 앞 낱말을 뺀 제목("초ㆍ중등교육법 별표 1(초중등학교 교장자격기준)" → "교장자격기준"). 뺄 것이 없으면 undefined */
function withoutLawWords(claim: string, lawName: string): string | undefined {
  const bare = (s: string) => s.replace(/[\s·ㆍ‧•・]/g, "")
  const words = claim.split(/\s+/), law = bare(lawName)
  let k = 0
  while (k < words.length - 1 && bare(words[k]).length >= 2 && law.includes(bare(words[k]).slice(0, 2))) k++
  const rest = words.slice(k).join(" ")
  return k > 0 && bare(rest).length >= 4 ? rest : undefined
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
  if (entry.deleted !== undefined && cite.saysDeleted) {
    return `✓ ${label}. 삭제된 ${noun}${entry.deleted ? ` (${entry.deleted})` : ""}이라는 표기와 같음`
  }
  if (entry.deleted !== undefined) {
    return `✗ ${label}. [DELETED] 삭제된 ${noun}${entry.deleted ? ` (${entry.deleted})` : ""}. 현행 법령에 없는 ${noun}이므로 인용에서 빼거나 옛 ${noun}임을 밝힐 것`
  }
  const shown = `${lawName} ${annexDisplay(cite.kind, entry.main, entry.sub)}(${entry.title})`
  const innerNote = cite.inner ? ` · 별표 안 ${cite.inner}은(는) 내용을 보지 않아 확인하지 않음 (get_annexes 로 별표 본문 확인)` : ""
  const bareTitle = cite.claimTitle?.replace(KIND_TAIL[cite.kind], "")
  if (!cite.claimTitle || !bareTitle) return `✓ ${shown} 실존${innerNote}`
  // 실제 제목 끝의 위임 조문 표기("(제57조 관련)")는 떼고 조 제목과 같은 기준으로 견준다
  const title = entry.title.replace(/\s*\([^()]*관련\)\s*$/, "")
  const match = compareCitedTitle(cite.claimTitle, title)
  const tailed = bareTitle !== cite.claimTitle
  if (match === "same") return `✓ ${shown} 실존 · 제목 일치${innerNote}`
  const scoped = withoutLawWords(bareTitle, lawName)
  if (match === "partial" || (tailed && compareCitedTitle(bareTitle, title) !== "different") || (scoped && compareCitedTitle(scoped, title) !== "different")) {
    return `⚠ ${shown} 실존, [TITLE_PARTIAL] 인용 제목 '${cite.claimTitle}'은(는) 실제 ${noun} 제목의 일부만 같음 (줄이거나 조사가 다른 표기. 정식 제목으로 고칠 것)${innerNote}`
  }
  // "제9호(위임장 서식)" 처럼 "서식"·"양식" 으로 끝난 괄호는 정식 제목이 아니라 설명일 때가 많다
  if (cite.kind === "서식" && tailed) {
    return `⚠ ${shown} 실존. 괄호 말 '${cite.claimTitle}'은(는) 실제 서식 제목과 다름 (설명이면 그대로 두고, 제목이면 정식 제목으로 고칠 것)${innerNote}`
  }
  return `✗ ${label}. [CONTENT_MISMATCH] 인용 제목 '${cite.claimTitle}' ≠ 실제 ${noun} 제목 '${entry.title}' (단순 표기차이 아니면 인용 오류)`
}
