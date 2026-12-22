/** 인용문과 조문 원문의 수량(형량·기간·금액·비율)을 견준다 */

/** 수량 단위. 형량·기간·금액·비율. 같은 단위끼리 값으로 견준다. "1억 5천만원" 처럼 자릿수 말이 붙은 덩어리 여럿도 한 수량 */
const QUANTITY_REGEX = /((?:\d[\d,]*(?:\.\d+)?\s*[억만천백십]+\s*)*\d[\d,]*(?:\.\d+)?\s*[억만천백십]*)\s*(원|년|개월|월|일|시간|퍼센트|%|배)/g
const NUMBER_PART = /(\d[\d,]*(?:\.\d+)?)\s*([억만천백십]*)/g
const SMALL_PLACE: Record<string, number> = { 천: 1000, 백: 100, 십: 10 }
const BIG_PLACE: Record<string, number> = { 억: 1e8, 만: 1e4 }
const UNIT_CLASS: Record<string, string> = { 원: "원", 년: "년", 개월: "월", 월: "월", 일: "일", 시간: "시간", 퍼센트: "%", "%": "%", 배: "배" }
/** 날짜. 네 자리 연도("2025년"·"2025년도")와 그 뒤에 붙은 월·일("2025년 3월 2일"). 네 자리 "N년"은 형량·기간으로 쓰지 않는다.
 *  연도 없는 "3월"은 옛 법령의 기간(3개월)일 수 있어 남긴다 */
const DATE_REGEX = /(?<!\d)\d{4}\s*년(?:도)?(?:\s*\d{1,2}\s*월(?:\s*\d{1,2}\s*일)?)?/g
/** 분수. "3분의 2"·"1천분의 15"·"삼분의 이". 비율이라 백분율로 바꿔 "%" 와 견준다("100분의 50" = "50퍼센트").
 *  한글 수사는 앞뒤가 다른 글자에 붙지 않을 때만 읽는다("구분의 일부"·"삼분의 이상"은 분수가 아니다).
 *  분자도 분모처럼 자릿수 말이 붙은 꼴("1천분의 1백")을 통째로 읽는다. 숫자만 읽으면 "1백"이 1이 된다(#195).
 *  분자의 "만"은 읽지 않는다. "2분의 1만 인정" 의 "만"은 조사다 */
const FRACTION_REGEX = /(\d+(?:,\d{3})*\s*[만천백십]*|(?<![가-힣])[일이삼사오육륙칠팔구십백천]+)\s*분의\s*(\d+(?:,\d{3})*(?:\.\d+)?[천백십]*|[일이삼사오육륙칠팔구십백천]+(?![가-힣]))/g
const SINO_DIGIT: Record<string, number> = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 }
/** 옛 이율 표기 "연 5푼"(민법 제379조)·"연 5분"은 연 5퍼센트다. "5분의 1" 은 분수라 뺀다(#244) */
const ANNUAL_RATE_REGEX = /(?<![가-힣])연\s*(\d+(?:\.\d+)?)\s*[분푼](?!\s*의\s*[\d일이삼사오육륙칠팔구십백천])/g

/** "1억 5천만" → 150000000, "3천500만" → 35000000 */
function koreanNumber(s: string): number {
  let total = 0, group = 0
  for (const [, digits, places] of s.matchAll(NUMBER_PART)) {
    let n = parseFloat(digits.replace(/,/g, ""))
    let flushed = false
    for (const ch of places) {
      if (SMALL_PLACE[ch]) n *= SMALL_PLACE[ch]
      else { total += (group + n) * BIG_PLACE[ch]; group = 0; n = 0; flushed = true }
    }
    if (!flushed) group += n
  }
  return total + group
}

/** 분수의 분모·분자. "3"·"1천"은 아라비아 숫자, "이십오"·"백"은 한글 수사. 수사 숫자가 겹치면("이이") 수가 아니다 */
function fractionPart(s: string): number {
  if (/\d/.test(s)) return koreanNumber(s)
  let total = 0, digit = 0
  for (const ch of s) {
    if (SINO_DIGIT[ch]) {
      if (digit) return NaN
      digit = SINO_DIGIT[ch]
    } else {
      total += (digit || 1) * SMALL_PLACE[ch]
      digit = 0
    }
  }
  return total + digit
}

/** 글 속 수량(값·단위). "5천만원" 과 "5,000만 원", "1억 5천만원" 과 "150,000,000원", "100분의 50" 과 "50퍼센트" 는 같은 값 */
export function quantitiesOf(text: string): Array<{ raw: string; key: string }> {
  const out: Array<{ raw: string; key: string }> = []
  // 날짜("2025년"·"2025년 3월 2일")는 같은 길이의 공백으로 지우고 읽는다
  const scan = text.replace(DATE_REGEX, d => " ".repeat(d.length))
  QUANTITY_REGEX.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = QUANTITY_REGEX.exec(scan)) !== null) {
    // 조문 번호·날짜("제3조"·"2016. 1. 6.")에 붙은 수는 수량이 아니다
    const before = scan[m.index - 1] ?? ""
    if (before === "제") continue
    out.push({ raw: m[0].replace(/\s+/g, ""), key: `${koreanNumber(m[1])}${UNIT_CLASS[m[2]]}` })
  }
  FRACTION_REGEX.lastIndex = 0
  while ((m = FRACTION_REGEX.exec(text)) !== null) {
    const percent = fractionPart(m[2]) / fractionPart(m[1]) * 100
    if (!Number.isFinite(percent)) continue
    // 3분의 2 와 6분의 4 처럼 나누어 떨어지지 않는 같은 값이 부동소수 끝자리로 갈리지 않게 반올림
    out.push({ raw: m[0].replace(/\s+/g, ""), key: `${Math.round(percent * 1e6) / 1e6}%` })
  }
  for (const r of text.matchAll(ANNUAL_RATE_REGEX)) out.push({ raw: r[0].replace(/\s+/g, ""), key: `${Number(r[1])}%` })
  return out
}
