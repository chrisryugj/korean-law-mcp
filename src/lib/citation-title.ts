/**
 * 인용 뒤 죄명 괄호("「형법」 제270조제1항(의사낙태죄)")를 조 제목과 대조한다(#244 평가 d063).
 * 죄명은 조 제목에서 "등"·띄어쓰기·문장부호를 뺀 꼴이 많다: 제270조 "의사 등의 낙태, 부동의낙태" → 의사낙태죄,
 * 제250조 "살인, 존속살해" → 살인죄. 글자 유사도로는 이 둘이 어긋남으로 나왔다.
 * 조 제목 자체가 죄명인 법령도 있어(상법 "비밀누설죄"·"부실보고죄") 죄명 괄호를 제목 대조에서 빼지 않고, 맞는 경우만 더 받는다
 */
const CRIME_RE = /^(.{2,})죄$/
const FILLER_RE = /(^|[\s,])등의?(?=[\s,]|$)/g
const SEPARATOR_RE = /[\s,，·ㆍ‧•・]/g

/** 죄명 괄호가 조 제목의 "등"·띄어쓰기·문장부호를 뺀 글에 들어 있는가 */
export function crimeNameMatchesTitle(claim: string, title: string): boolean {
  const crime = claim.replace(/\s+/g, "").match(CRIME_RE)?.[1]
  if (!crime) return false
  return title.replace(FILLER_RE, "$1").replace(SEPARATOR_RE, "").includes(crime)
}
