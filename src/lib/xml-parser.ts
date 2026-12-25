/**
 * 공통 XML 파싱 유틸리티
 * 법제처 API 응답 XML 파싱용
 */

import { DOMParser } from "@xmldom/xmldom"

/**
 * 응답 XML 에는 검색어가 실려 온다. onError 를 주지 않으면 xmldom 이 원문 조각을 console.error 로 찍으므로
 * 오류 등급만 남긴다. 해석 결과와 예외는 기본 동작과 같다.
 */
export const responseXmlParser = () => new DOMParser({ onError: level => console.error(`[xml] 응답 XML ${level}`) })

/** 기존 파싱 결과는 유지하되, 명시적 첫 쪽 0건만 기계 판독용으로 확인한다. */
function confirmsEmptySearch(xml: string, rootTag: string, itemTag: string, totalTag: string, pageTag: string): boolean {
  if (!rootTag) return false
  try {
    const doc = new DOMParser({ onError: () => { throw new Error("Invalid search XML") } })
      .parseFromString(xml, "application/xml")
    const root = doc.documentElement
    if (!root || root.tagName !== rootTag || doc.doctype) return false
    const fields = Array.from(root.childNodes).filter(node => node.nodeType === 1)
    const hasValue = (tag: string, value: string) => {
      const matches = fields.filter(node => node.nodeName === tag)
      return matches.length === 1 && matches[0].textContent?.trim() === value &&
        Array.from(matches[0].childNodes).every(node => node.nodeType === 3 || node.nodeType === 4)
    }
    return hasValue(totalTag, "0") && hasValue(pageTag, "1") &&
      root.getElementsByTagName(itemTag).length === 0
  } catch {
    return false
  }
}

/**
 * HTML 태그 제거 (검색 결과의 하이라이트 태그 등)
 * 예: <strong class="tbl_tx_type">지방</strong>자치법 → 지방자치법
 */
export function stripHtml(text: string): string {
  return text.replace(/<[^>]+>/g, "")
}

/**
 * 단일 객체 정규화 (Critical Rule 6) — API 응답의 배열 필드가 단일 객체로 올 수 있음.
 * 기존 수동 패턴 `Array.isArray(x) ? x : x ? [x] : []`과 의미 동일 (falsy → []).
 */
/**
 * 줄마다 따로 감싼 CDATA("]]>\n<![CDATA[")를 하나로 합친다. 사이 공백은 CDATA 안으로 옮겨 글은 그대로다.
 * xmldom DOMParser 는 파싱 끝 정리(normalize)에서 한 요소의 자식이 많으면 O(n²) 으로 돈다 — 상자 그림 표를 줄마다 CDATA 로 싼
 * 행정규칙 별표(CDATA 8만 7천 개)가 운영 서버 이벤트 루프를 1분 넘게 막아 hang 재시작을 되풀이했다(2026-11-30). 큰 본문을 DOM 으로
 * 읽는 곳(신구대조·조문 연혁)은 이걸 거친 뒤 파싱한다
 */
export function collapseCdataRuns(xml: string): string {
  return xml.replace(/\]\]>([ \t\r\n]*)<!\[CDATA\[/g, "$1")
}

export function toArray<T>(x: T | T[] | null | undefined): T[] {
  return Array.isArray(x) ? x : x ? [x] : []
}

/**
 * XML 태그에서 텍스트 추출 (CDATA 지원)
 */
export function extractTag(content: string, tag: string): string {
  // 닫는 태그 뒤 공백을 허용한다. 법제처 공정위 결정문 검색은 `<사건번호>2009협심0509</사건번호 >`처럼
  // 닫는 태그에 공백을 섞어 보내, 엄격 매칭이면 사건번호가 목록에서 통째로 빠졌다 (2026-09-23 리뷰 D9).
  // CDATA 형식 먼저 시도
  const cdataRegex = new RegExp(`<${tag}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}\\s*>`)
  const cdataMatch = content.match(cdataRegex)
  if (cdataMatch) return cdataMatch[1]

  // 일반 형식 (태그 내 중첩 태그 허용: [\s\S]*? 사용)
  const regex = new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}\\s*>`)
  const match = content.match(regex)
  if (match) return match[1].trim()

  // Self-closing 태그: <tag/>
  const selfClosingRegex = new RegExp(`<${tag}\\s*/>`)
  if (selfClosingRegex.test(content)) return ""

  return ""
}

/**
 * 검색 결과 XML 파싱
 * @param xml 전체 XML 문자열
 * @param rootTag 루트 태그 (예: PrecSearch, Expc, Decc)
 * @param itemTag 항목 태그 (예: prec, expc, decc)
 * @param fieldExtractor 필드 추출 함수
 * @param options 추가 옵션 (totalTag, pageTag 커스터마이징)
 */
export function parseSearchXML<T>(
  xml: string,
  rootTag: string,
  itemTag: string,
  fieldExtractor: (content: string) => T,
  options?: { totalTag?: string; pageTag?: string; useIndexOf?: boolean }
): { totalCnt: number; page: number; items: T[]; emptyConfirmed?: true } {
  const totalTag = options?.totalTag ?? "totalCnt"
  const pageTag = options?.pageTag ?? "page"

  let content: string

  if (rootTag === "") {
    // rootTag가 빈 문자열이면 전체 XML을 content로 사용
    content = xml
  } else if (options?.useIndexOf) {
    // indexOf/lastIndexOf 방식 (대소문자 정확 매칭 필요 시)
    const rootStartTag = `<${rootTag}>`
    const rootEndTag = `</${rootTag}>`
    const startIdx = xml.indexOf(rootStartTag)
    const endIdx = xml.lastIndexOf(rootEndTag)
    if (startIdx === -1 || endIdx === -1) {
      return { totalCnt: 0, page: 1, items: [] }
    }
    content = xml.substring(startIdx + rootStartTag.length, endIdx)
  } else {
    // 루트 태그 추출 (정규식)
    const rootRegex = new RegExp(`<${rootTag}[^>]*>([\\s\\S]*?)<\\/${rootTag}>`)
    const rootMatch = xml.match(rootRegex)
    if (!rootMatch) {
      return { totalCnt: 0, page: 1, items: [] }
    }
    content = rootMatch[1]
  }

  // totalCnt, page 추출
  const totalCnt = parseInt(extractTag(content, totalTag) || "0", 10)
  const page = parseInt(extractTag(content, pageTag) || "1", 10)

  // 항목 추출
  const itemRegex = new RegExp(`<${itemTag}[^>]*>([\\s\\S]*?)<\\/${itemTag}>`, "g")
  const items: T[] = []

  let match
  while ((match = itemRegex.exec(content)) !== null) {
    items.push(fieldExtractor(match[1]))
  }

  return {
    totalCnt, page, items,
    ...(totalCnt === 0 && confirmsEmptySearch(xml, rootTag, itemTag, totalTag, pageTag)
      ? { emptyConfirmed: true as const } : {}),
  }
}

/**
 * 판례 검색 결과 파싱
 */
export interface PrecedentItem {
  판례일련번호: string
  판례명: string
  사건번호: string
  법원명: string
  선고일자: string
  판결유형: string
  판례상세링크: string
}

export function parsePrecedentXML(xml: string) {
  return parseSearchXML<PrecedentItem>(xml, "PrecSearch", "prec", (content) => ({
    판례일련번호: extractTag(content, "판례일련번호"),
    판례명: extractTag(content, "사건명"),
    사건번호: extractTag(content, "사건번호"),
    법원명: extractTag(content, "법원명"),
    선고일자: extractTag(content, "선고일자"),
    판결유형: extractTag(content, "판결유형"),
    판례상세링크: extractTag(content, "판례상세링크")
  }))
}

/**
 * 법령해석례 검색 결과 파싱
 */
export interface InterpretationItem {
  법령해석례일련번호: string
  안건명: string
  법령해석례번호: string
  회신일자: string
  해석기관명: string
  법령해석례상세링크: string
  질의요지: string
  회답: string
  회답일자: string
  소관부처명: string
}

export function parseInterpretationXML(xml: string) {
  return parseSearchXML<InterpretationItem>(xml, "Expc", "expc", (content) => ({
    법령해석례일련번호: extractTag(content, "법령해석례일련번호"),
    법령해석례번호: extractTag(content, "안건번호"),
    회신일자: extractTag(content, "회신일자"),
    해석기관명: extractTag(content, "회신기관명"),
    법령해석례상세링크: extractTag(content, "법령해석례상세링크"),
    안건명: extractTag(content, "안건명"),
    질의요지: extractTag(content, "질의요지"),
    회답: extractTag(content, "회답"),
    회답일자: extractTag(content, "회답일자"),
    소관부처명: extractTag(content, "소관부처명")
  }))
}

/**
 * 행정심판례 검색 결과 파싱
 */
export interface AdminAppealItem {
  행정심판재결례일련번호: string
  사건명: string
  사건번호: string
  처분일자: string
  의결일자: string
  처분청: string
  재결청: string
  재결구분명: string
  재결구분코드: string
  행정심판례상세링크: string
}

export function parseAdminAppealXML(xml: string) {
  return parseSearchXML<AdminAppealItem>(xml, "Decc", "decc", (content) => ({
    행정심판재결례일련번호: extractTag(content, "행정심판재결례일련번호"),
    사건명: extractTag(content, "사건명"),
    사건번호: extractTag(content, "사건번호"),
    처분일자: extractTag(content, "처분일자"),
    의결일자: extractTag(content, "의결일자"),
    처분청: extractTag(content, "처분청"),
    재결청: extractTag(content, "재결청"),
    재결구분명: extractTag(content, "재결구분명"),
    재결구분코드: extractTag(content, "재결구분코드"),
    행정심판례상세링크: extractTag(content, "행정심판례상세링크")
  }))
}

/**
 * 헌법재판소 결정례 검색 결과 파싱
 */
export interface ConstitutionalItem {
  헌재결정례일련번호: string
  사건명: string
  사건번호: string
  종국일자: string
  헌재결정례상세링크: string
}

/** 헌재결정례는 옛 결정 일부의 종국일자를 "0" 으로 준다(90헌마1). 날짜가 아닌 0 은 빈 값으로 본다 */
export function detcDate(value: string): string {
  return /^\s*0*\s*$/.test(value || "") ? "" : value
}

export function parseConstitutionalXML(xml: string) {
  // DetcSearch 루트, Detc 항목 (대문자 주의)
  return parseSearchXML<ConstitutionalItem>(xml, "DetcSearch", "Detc", (content) => ({
    헌재결정례일련번호: extractTag(content, "헌재결정례일련번호"),
    사건명: extractTag(content, "사건명"),
    사건번호: extractTag(content, "사건번호"),
    종국일자: detcDate(extractTag(content, "종국일자")),
    헌재결정례상세링크: extractTag(content, "헌재결정례상세링크")
  }))
}

/**
 * 조세심판원 재결례 검색 결과 파싱
 */
export interface TaxTribunalItem {
  특별행정심판재결례일련번호: string
  사건명: string
  청구번호: string
  처분일자: string
  의결일자: string
  처분청: string
  재결청: string
  재결구분명: string
  재결구분코드: string
  행정심판재결례상세링크: string
}

export function parseTaxTribunalXML(xml: string) {
  // Decc 루트, decc 항목 (소문자)
  return parseSearchXML<TaxTribunalItem>(xml, "Decc", "decc", (content) => ({
    특별행정심판재결례일련번호: extractTag(content, "특별행정심판재결례일련번호"),
    사건명: extractTag(content, "사건명"),
    청구번호: extractTag(content, "청구번호"),
    처분일자: extractTag(content, "처분일자"),
    의결일자: extractTag(content, "의결일자"),
    처분청: extractTag(content, "처분청"),
    재결청: extractTag(content, "재결청"),
    재결구분명: extractTag(content, "재결구분명"),
    재결구분코드: extractTag(content, "재결구분코드"),
    행정심판재결례상세링크: extractTag(content, "행정심판재결례상세링크")
  }))
}

/**
 * 조약 검색 결과 파싱
 */
export interface TreatyItem {
  조약일련번호: string
  조약명: string
  조약번호: string
  체결일자: string
  발효일자: string
  조약구분: string
  조약상세링크: string
}

export function parseTreatyXML(xml: string) {
  return parseSearchXML<TreatyItem>(xml, "TrtySearch", "Trty", (content) => ({
    조약일련번호: extractTag(content, "조약일련번호"),
    조약명: extractTag(content, "조약명"),
    조약번호: extractTag(content, "조약번호"),
    체결일자: extractTag(content, "서명일자"),
    발효일자: extractTag(content, "발효일자"),
    조약구분: extractTag(content, "조약구분명"),
    조약상세링크: extractTag(content, "조약상세링크")
  }))
}

/**
 * 관세해석례 검색 결과 파싱
 */
export interface CustomsItem {
  관세행정해석례일련번호: string
  안건명: string
  질의내용: string
  회신일자: string
  처리부서: string
}

export function parseCustomsXML(xml: string) {
  return parseSearchXML<CustomsItem>(xml, "CustomsSearch", "customs", (content) => ({
    관세행정해석례일련번호: extractTag(content, "관세행정해석례일련번호"),
    안건명: extractTag(content, "안건명"),
    질의내용: extractTag(content, "질의내용"),
    회신일자: extractTag(content, "회신일자"),
    처리부서: extractTag(content, "처리부서")
  }))
}
