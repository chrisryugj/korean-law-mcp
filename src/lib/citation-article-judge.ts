/**
 * 인용한 조가 있을 때 항·호·조 제목·수량을 원문과 견준 판정 한 줄. found 는 법령 본문의 조문단위다.
 * 자치법규·행정규칙은 글에서 같은 모양을 만들어 넘긴다(citation-rulebook)
 */
import { toArray } from "./xml-parser.js"
import { parseHangNumber } from "./article-parser.js"
import { matchCitationContent } from "./citation-content-matcher.js"
import { checkHo, citedUnitText, deletedUnit, hoLabel, type HoCheck, type HoCite } from "./citation-ho.js"
import { compareCitedTitle, crimeNameMatchesTitle, narrowsTitle } from "./citation-title.js"
import { quantitiesOf } from "./citation-quantity.js"

export interface JudgedCitation extends HoCite {
  hang?: number
  displayArticle: string
  claimTitle?: string
  titleBeforeUnit?: boolean
  claimText?: string
}

/** 조문 전문(조문내용·항·호·목) */
function articleFullText(unit: any): string {
  const parts: string[] = [String(unit?.조문내용 ?? "")]
  for (const h of toArray<any>(unit?.항)) {
    parts.push(String(h?.항내용 ?? ""))
    for (const ho of toArray<any>(h?.호)) {
      parts.push(String(ho?.호내용 ?? ""))
      for (const mok of toArray<any>(ho?.목)) parts.push(String(mok?.목내용 ?? ""))
    }
  }
  return parts.join("\n")
}

/** 삭제된 조문인가. 본문이 "제N조 삭제 <2016. 1. 6.>" 꼴이고 항이 없다 */
function deletedArticle(unit: any): string | undefined {
  const body = String(unit?.조문내용 ?? "").replace(/\s+/g, " ").trim()
  const m = body.match(/^(?:제\s*\d+\s*조(?:의\s*\d+)?\s*)?(?:\([^)]*\)\s*)?삭제\s*(<[^>]*>)?\s*$/)
  if (!m || toArray<any>(unit?.항).some((h: any) => String(h?.항내용 ?? "").trim())) return undefined
  return m[1] ? m[1].replace(/[<>]/g, "").trim() : ""
}

export function judgeArticle(cite: JudgedCitation, officialName: string, found: any): string {
  // 3단계: 항 검증 (명시된 경우)
  const joTitle = found.조문제목 ? `(${found.조문제목})` : ""
  const officialLabel = `${officialName} ${cite.displayArticle}`

  // 삭제된 조문. 번호는 남아 있어도 현행 조문이 아니다(형법 제241조 간통죄 <2016. 1. 6.>)
  const deleted = deletedArticle(found)
  if (deleted !== undefined) {
    return `✗ ${officialLabel}. [DELETED] 삭제된 조문${deleted ? ` (${deleted})` : ""}. 현행 법령에 없는 조문이므로 인용에서 빼거나 옛 조문임을 밝힐 것`
  }
  // 인용문의 수량(형량·기간·금액·비율)이 조문 원문에 있는가. 인용 바로 뒤 같은 문장만 본다
  const claimed = quantitiesOf(cite.claimText ?? "")
  const actualKeys = new Set(quantitiesOf(articleFullText(found)).map(q => q.key))
  const missing = claimed.filter(q => !actualKeys.has(q.key)).map(q => q.raw)

  // 내용검증: 인용한 조문 제목이 실제 조문제목과 같은지(compareCitedTitle, #244 4.15.60 평가 전에는 글자 유사도였다).
  // "존재하는 조문에 엉뚱한 제목 붙인 환각"(예: 제750조(계약해제) ← 실제 불법행위) 탐지.
  // 항·호를 든 인용 뒤 괄호는 그 항·호의 풀이일 수 있어 그 글과도 견준다(#244, "제56조제2항제3호(거짓된 내용을 표시하는 광고)").
  // 조 번호 바로 뒤 괄호("제21조(처분의 통지)제1항")는 항을 들었어도 조 제목이라 풀이로 넘기지 않는다
  let titleMatched = false
  let titleShort = false
  if (cite.claimTitle && found.조문제목) {
    const title = String(found.조문제목)
    // 죄명 괄호("(의사낙태죄)")는 조 제목의 "등"·띄어쓰기를 빼고도 대조한다(#244)
    const kind = crimeNameMatchesTitle(cite.claimTitle, title) ? "same" : compareCitedTitle(cite.claimTitle, title)
    const unitText = kind === "same" || cite.titleBeforeUnit ? undefined : citedUnitText(found, cite)
    const um = unitText ? matchCitationContent(cite.claimTitle, unitText) : undefined
    // 풀이는 호 글을 줄여 쓰기도 한다("심의를 받지 아니한 광고" ← "심의를 받지 아니하거나 … 광고"). 괄호 글의 6할 이상이 이어서 있으면 같다고 본다.
    // 조 제목을 그 항에 맞게 좁혀 쓴 풀이("제81조 제1항(변상금의 산정)" ← 제목 "변상금")도 같다(#244 4.15.60 재평가 c d079)
    const fromUnit = !!unitText && (!!um?.matched || (um?.score ?? 0) >= 0.6 || narrowsTitle(cite.claimTitle, title))
    titleMatched = kind === "same"
    titleShort = kind === "partial" && !fromUnit
    if (kind === "different" && !fromUnit) {
      return `✗ ${officialLabel} — [CONTENT_MISMATCH] 인용 제목 '${cite.claimTitle}' ≠ 실제 조문제목 '${found.조문제목}' (단순 표기차이 아니면 인용 오류)`
    }
  }
  const titleNote = titleMatched ? " · 제목 일치" : ""
  // 줄이거나 조사를 뺀 제목은 지어낸 인용(✗)도 맞는 인용(✓)도 아니다. 항·호가 없으면 그 ✗ 가 먼저다
  const numberCheck = (ok: string): string => missing.length
    ? `⚠ ${officialLabel}${joTitle} 실존, [NUMBER_MISMATCH] 인용문의 수량 ${[...new Set(missing)].map(x => `'${x}'`).join(", ")} 이(가) 조문 원문에 없음. 원문과 대조해 고칠 것`
    : titleShort
      ? `⚠ ${ok.slice(2)}, [TITLE_PARTIAL] 인용 제목 '${cite.claimTitle}'은(는) 실제 조문제목의 일부만 같음 (줄이거나 조사를 뺀 표기. 정식 제목으로 고칠 것)`
      : ok

  // 호 검사 결과를 판정 문구로. where = "제2항 제3호"·"제3호", whole = 호가 없을 때 무엇이 호로 나뉘지 않았는지
  const hoVerdict = (r: HoCheck, where: string, whole: string): string | undefined => {
    // 자치법규·행정규칙의 호는 글에서 가려낸 것이라(textual) 못 가려낸 것이 응답 이상은 아니다
    const why = toArray<any>(found.항).some((h: any) => h?.textual) ? "본문 글에서 가려내지 못함" : "API 응답 형식 이상"
    if (r.kind === "unsure") return `⚠ ${officialLabel}${joTitle} 실존, ${where} 확인 실패 (${why})`
    if (r.kind === "deleted") return `✗ ${officialLabel}${joTitle} ${where}. [DELETED] 삭제된 호${r.date ? ` (${r.date})` : ""}. 현행 법령에 없는 호이므로 인용에서 빼거나 옛 조문임을 밝힐 것`
    if (r.kind === "absent") return `✗ ${officialLabel}${joTitle} — [NOT_FOUND] ${where} 없음 (${r.max ? `최대 제${r.max}호` : `호로 나뉘지 않은 ${whole}`})`
    return undefined
  }
  const articleBody = (hangs: any[]) => [found.조문내용, ...hangs.map((h: any) => h?.항내용)].map(x => String(x ?? "")).join("\n")

  if (cite.hang) {
    const rawHang = found.항
    const hangs = toArray<any>(rawHang)
    const hangNumbers = hangs
      .map((h: any) => parseHangNumber(h.항번호))
      .filter((n: number) => !isNaN(n))

    if (hangNumbers.includes(cite.hang)) {
      const hang = hangs.find((h: any) => parseHangNumber(h.항번호) === cite.hang)
      const gone = deletedUnit(String(hang?.항내용 ?? ""))
      if (gone !== undefined) {
        return `✗ ${officialLabel}${joTitle} 제${cite.hang}항. [DELETED] 삭제된 항${gone ? ` (${gone})` : ""}. 현행 법령에 없는 항이므로 인용에서 빼거나 옛 조문임을 밝힐 것`
      }
      if (cite.ho) {
        const where = `제${cite.hang}항 ${hoLabel(cite)}`
        return hoVerdict(checkHo(cite, [hang], String(hang?.항내용 ?? "")), where, "항")
          ?? numberCheck(`✓ ${officialLabel}${joTitle} ${where} 실존${titleNote}`)
      }
      return numberCheck(`✓ ${officialLabel}${joTitle} 제${cite.hang}항 실존${titleNote}`)
    }
    // 항번호가 하나도 없으면 항으로 나뉘지 않은 조문이다(실측: 한 문장 조문은 항 필드가 없고,
    // 호만 있는 조문은 항번호 없는 항 객체에 호만 담긴다). 응답 이상이 아니다
    // 조문내용에 ①이 보이면 항이 있는데 응답에서 빠진 것이므로 종전 ⚠로 둔다
    if (!hangs.some((h: any) => h?.항번호 != null && String(h.항번호).trim() !== "") && !/①/.test(String(found.조문내용 ?? ""))) {
      if (cite.hang === 1) {
        // "제1항 제9호" 처럼 지어낸 호가 표기 안내(⚠)로 묻히지 않게 호부터 본다
        const bad = cite.ho ? hoVerdict(checkHo(cite, hangs, articleBody(hangs)), hoLabel(cite), "조문") : undefined
        if (bad?.startsWith("✗")) return bad
        return `⚠ ${officialLabel}${joTitle} 실존, 항으로 나뉘지 않은 조문이라 '제1항' 없이 '${cite.displayArticle}${cite.ho ? ` ${hoLabel(cite)}` : ""}'로 인용`
      }
      return `✗ ${officialLabel}${joTitle} — [NOT_FOUND] 제${cite.hang}항 없음 (항으로 나뉘지 않은 조문)`
    }
    const maxHang = hangNumbers.length > 0 ? Math.max(...hangNumbers) : 0
    // maxHang=0이면 파싱 실패 가능성 높음 — 조문 자체는 실존이므로 ⚠로 보고
    if (maxHang === 0) {
      return `⚠ ${officialLabel}${joTitle} 실존, 제${cite.hang}항 확인 실패 (API 응답 형식 이상)`
    }
    return `✗ ${officialLabel}${joTitle} — [NOT_FOUND] 제${cite.hang}항 없음 (최대 제${maxHang}항)`
  }

  if (cite.ho) {
    const hangs = toArray<any>(found.항)
    const bad = hoVerdict(checkHo(cite, hangs, articleBody(hangs)), hoLabel(cite), "조문")
    if (bad) return bad
    return numberCheck(`✓ ${officialLabel}${joTitle} ${hoLabel(cite)} 실존${titleNote}`)
  }

  return numberCheck(`✓ ${officialLabel}${joTitle} 실존${titleNote}`)
}
