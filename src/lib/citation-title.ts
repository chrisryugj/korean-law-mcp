/**
 * 인용 뒤 죄명 괄호("「형법」 제270조제1항(의사낙태죄)")를 조 제목과 대조한다(#244 평가 d063).
 * 죄명은 조 제목에서 "등"·띄어쓰기·문장부호를 뺀 꼴이 많다: 제270조 "의사 등의 낙태, 부동의낙태" → 의사낙태죄,
 * 제250조 "살인, 존속살해" → 살인죄. 글자 유사도로는 이 둘이 어긋남으로 나왔다.
 * 조 제목 자체가 죄명인 법령도 있어(상법 "비밀누설죄"·"부실보고죄") 죄명 괄호를 제목 대조에서 빼지 않고, 맞는 경우만 더 받는다
 */
const CRIME_RE = /^(.{2,})죄$/
const FILLER_RE = /(^|[\s,])등의?(?=[\s,]|$)/g
const SEPARATOR_RE = /[\s,，·ㆍ‧•・]/g

/**
 * 죄명 괄호가 조 제목의 "등"·띄어쓰기·문장부호를 뺀 글에 들어 있는가. 거꾸로 그 글 전체가 죄명에 들어 있어도 같다:
 * 제269조 "낙태" → 자기낙태죄(#244 4.15.60 재평가 b d063). 제목이 여럿을 든 조("살인, 존속살해")는 전체가 죄명에 들지 않는다
 */
export function crimeNameMatchesTitle(claim: string, title: string): boolean {
  const crime = claim.replace(/\s+/g, "").match(CRIME_RE)?.[1]
  if (!crime) return false
  const compact = title.replace(FILLER_RE, "$1").replace(SEPARATOR_RE, "")
  return compact.includes(crime) || (compact.length >= 2 && crime.includes(compact))
}

/** 항·호 뒤 괄호가 조 제목 전체를 품는가("변상금의 산정" ← 제목 "변상금"). 조 제목을 그 항·호에 맞게 좁혀 쓴 풀이다 */
export function narrowsTitle(claim: string, title: string): boolean {
  const t = title.replace(TITLE_NOISE_RE, "")
  return t.length >= 2 && claim.replace(TITLE_NOISE_RE, "").includes(t)
}

/**
 * 인용한 조 제목과 실제 조 제목(#244 4.15.60 평가). 글자 유사도(bigram 0.25)로 견주면 "의사 등의 신고 및 보고" 와
 * "의사 등의 감염병 발생신고", "청문의 공개" 와 "청문의 종결" 이 같다고 나왔다.
 * - same: 띄어쓰기·가운뎃점·쉼표·낫표만 다르다
 * - partial: 실제 제목의 두 글자 이상 조각들을 차례대로 이은 것이다. 줄이거나 조사를 뺀 표기("의견 수렴" ← "고정형 영상정보처리기기
 *   설치 시 의견 수렴", "성실 의무" ← "성실의 의무"). 평가 세트 세 묶음에서 맞는 인용(정답 ok)의 제목 가운데 이런 것은 없었고
 *   띄어쓰기만 다른 것 1건, 가운뎃점만 다른 것 2건이 있었다
 * - different: 실제 제목에 없는 글이 있다
 * 조사 "의" 만 더한 표기("행정처분의 기준" ← "행정처분 기준", "성실의 의무" ← "성실 의무")도 partial 이다. 조사를 뺀 표기와 같은 축이고,
 * 별표 제목 대조(평가 세트 test d060, 정답 맞음)에서 ✗ 로 나왔다
 */
export function compareCitedTitle(claim: string, title: string): "same" | "partial" | "different" {
  const c = claim.replace(TITLE_NOISE_RE, "")
  const t = title.replace(TITLE_NOISE_RE, "")
  if (!c || !t) return "different"
  if (c === t) return "same"
  if (piecesInOrder(c, t)) return "partial"
  const bare = claim.replace(PARTICLE_UI_RE, "").replace(TITLE_NOISE_RE, "")
  return bare !== c && bare && (bare === t || piecesInOrder(bare, t)) ? "partial" : "different"
}

// 낱말 끝 조사 "의"(뒤에 띄어쓰기). "의사"·"의료" 의 "의" 는 낱말 앞머리라 남는다
const PARTICLE_UI_RE = /의(?=\s)/g

const TITLE_NOISE_RE = /[\s,，·ㆍ‧•・「」『』]/g

/** c 를 두 글자 이상 조각으로 나눠 t 에서 차례대로 찾을 수 있는가 */
function piecesInOrder(c: string, t: string): boolean {
  const failed = new Set<string>()
  const go = (i: number, j: number): boolean => {
    if (i === c.length) return true
    const key = `${i}:${j}`
    if (failed.has(key)) return false
    for (let k = j; k < t.length; k++) {
      let n = 0
      while (i + n < c.length && k + n < t.length && c[i + n] === t[k + n]) n++
      for (let len = n; len >= 2; len--) if (go(i + len, k + len)) return true
    }
    failed.add(key)
    return false
  }
  return go(0, 0)
}
