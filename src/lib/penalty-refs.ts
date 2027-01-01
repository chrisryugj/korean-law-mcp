/**
 * 벌칙·과태료 본문과 부과기준 별표 셀에서 이 법의 조 번호("48", "44의2")만 추출한다.
 *
 * 「다른 법」 바로 뒤 조문뿐 아니라 이어지는 나열(「형법」 제247조(도박장소 등 개설), 제347조(사기) 및 제347조의2),
 * 혼합 범위(「형법」 제127조 및 제129조부터 제132조까지), 조응(「행정기본법」 제29조 및 같은 법 시행령 제7조),
 * 따옴표 치환문("제37조"를 "제24조"로), 괄호 안 제외 조항(제16조는 제외한다)을 걸러낸다.
 */

const REF_RE = /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/g
// 범위 사이 괄호도 받는다: 「제32조(제6호는 제외한다)부터 제34조까지」(도로교통법 시행령 별표 6). 양 끝의 가지번호와 "내지"도 읽는다(#247)
const RANGE_RE =
  /제\s*(\d+)\s*조(?:\s*의\s*(\d+))?(?:\s*\(([^()\n]{0,60})\))?\s*(?:부터\s*제\s*(\d+)\s*조(?:\s*의\s*(\d+))?\s*까지|내지\s*제\s*(\d+)\s*조(?:\s*의\s*(\d+))?)/g
const QUOTE_RE = /"[^"\n]{1,400}"|\u201c[^\u201d\n]{1,400}\u201d/g
const PAREN_RE = /\(([^()\n]{1,200})\)/g
const EXCL_END_RE = /제외(?:한다|하며|하고|되는|된|한)/g
const CLAUSE_SEP_RE = /[.;]|포함(?:한다|하며|하고)\s*,?/g
const TRAILING_PAREN_RE = /^\s*(?:의\s*규정)?\s*\(([^()\n]{1,120})\)/
const WHOLE_EXCL_AFTER_RE =
  /^\s*(?:(?:의\s*(?:규정|경우))?\s*[은는을를]?\s*제외|(?:[,ㆍ·]|및|또는|와|과)\s*제\s*\d+\s*조)/

const EXT_LAW_MENTION_RE =
  /[「『][^「」『』\n]{1,80}[」』](?!\s*\(이하\s*["'\u201c]?법["'\u201d]?\s*(?:이?라\s*한다|라\s*함)\))/
// tail 은 trimEnd() 된 문자열이라 끝에 \s*$ 를 두지 않는다 (공백 덩어리 역추적 방지)
const DIRECT_EXT_TAIL_RE =
  /[」』](?:\s*(?:에서|의|상|\(이하\s*["'\u201c]?(?!법["'\u201d]?\s*(?:이?라\s*한다|라\s*함))[^"'\u201c\u201d()\n]{1,30}["'\u201d]?\s*(?:이?라\s*한다|라\s*함)\)))?$/
const DITTO_EXT_TAIL_RE =
  /(?:^|[^가-힣])(?:같은|동)\s*(?:법(?:률)?(?:\s*(?:시행령|시행규칙))?|영)$/
const SELF_LAW_TAIL_RE = /(?:^|[^가-힣])(?:이\s*)?법$/
const ENUM_CONNECTOR_END_RE =
  /(?:[,ㆍ·]|(?:^|\s)(?:및|또는)|(?:^|[)\s항호목지문서단])(?:와|과))$/
const UNIT_TAIL_PIECE_RE =
  /^\s*(?:제\s*\d+\s*(?:항|호(?:\s*의\s*\d+)?)|[가-힣]목|각\s*[호목](?:\s*외의\s*부분)?|본문|단서|전단|후단|부터|까지|내지|[,ㆍ·]|및|또는|와|과|\([^()\n]{1,120}\))/

type Span = readonly [number, number]
interface RefMatch {
  kind: "range" | "ref"
  start: number
  end: number
  keys: string[]
  innerParen?: string
}

const artKey = (no: number, branch: number) => (branch ? `${no}의${branch}` : String(no))
const inSpans = (pos: number, spans: Span[]) => spans.some(([s, e]) => pos >= s && pos < e)

/**
 * "제A조(의a)부터 제B조(의b)까지" 안의 조. 같은 조 안이면 가지번호로 펼친다("제44조의2부터 제44조의4까지" → 44의2·44의3·44의4).
 * 조가 다르면 가지조로 시작한 범위에 본조 A 는 넣지 않고, 가운데 조는 본조만 넣는다(그 가지조가 몇 개인지는 글만으로 알 수 없다).
 * 끝 조가 가지조면 본조 B 와 B의2…B의b 를 넣는다(B의b 가 있으면 그 앞 가지조도 범위 안이다). "의1" 가지조는 없다
 */
function rangeArticles(a: number, aBranch: number, b: number, bBranch: number): string[] {
  if (a === b) {
    if (bBranch <= aBranch) return []
    const out = aBranch ? [] : [artKey(a, 0)]
    for (let n = Math.max(aBranch, 2); n <= bBranch; n++) out.push(artKey(a, n))
    return out
  }
  if (b < a || b - a > 200) return []
  const out = [artKey(a, aBranch)]
  for (let n = a + 1; n <= b; n++) out.push(String(n))
  for (let n = 2; n <= bBranch; n++) out.push(artKey(b, n))
  return out
}

function collectMatches(text: string): RefMatch[] {
  const ranges: RefMatch[] = []
  for (const m of text.matchAll(RANGE_RE)) {
    const endNo = Number(m[4] ?? m[6]), endBr = Number(m[5] ?? m[7] ?? 0)
    ranges.push({
      kind: "range",
      start: m.index!,
      end: m.index! + m[0].length,
      keys: rangeArticles(Number(m[1]), Number(m[2] ?? 0), endNo, endBr),
      innerParen: m[3],
    })
  }
  const rangeSpans: Span[] = ranges.map(r => [r.start, r.end])
  const refs: RefMatch[] = []
  for (const m of text.matchAll(REF_RE)) {
    if (inSpans(m.index!, rangeSpans)) continue
    refs.push({
      kind: "ref",
      start: m.index!,
      end: m.index! + m[0].length,
      keys: [artKey(Number(m[1]), Number(m[2] ?? 0))],
    })
  }
  return [...ranges, ...refs].sort((a, b) => a.start - b.start)
}

/** 괄호 안 "…제외한다/하며/하고/되는/된/한" 절 구간들(inner 기준 상대 오프셋) */
function exclusionClauses(inner: string): Span[] {
  if (!inner.includes("제외")) return []
  const out: Span[] = []
  for (const em of inner.matchAll(EXCL_END_RE)) {
    let start = 0
    for (const sep of inner.slice(0, em.index!).matchAll(CLAUSE_SEP_RE)) start = sep.index! + sep[0].length
    out.push([start, em.index! + em[0].length])
  }
  return out
}

function findMaskedSpans(text: string): Span[] {
  const quotes: Span[] = [...text.matchAll(QUOTE_RE)].map(m => [m.index!, m.index! + m[0].length])
  const out: Span[] = [...quotes]
  for (const pm of text.matchAll(PAREN_RE)) {
    if (inSpans(pm.index!, quotes)) continue
    const base = pm.index! + 1
    for (const [s, e] of exclusionClauses(pm[1])) out.push([base + s, base + e])
  }
  return out
}

/** 직전 타법 조문과 이 조문 사이가 항·호 꼬리·괄호·나열 접속어뿐인가 (선형 소비, 역추적 없음) */
function isExternalEnumGap(tail: string): boolean {
  if (!ENUM_CONNECTOR_END_RE.test(tail)) return false
  const body = tail.replace(ENUM_CONNECTOR_END_RE, "")
  let pos = 0
  while (pos < body.length) {
    const m = UNIT_TAIL_PIECE_RE.exec(body.slice(pos))
    if (!m || m[0].length === 0) break
    pos += m[0].length
  }
  return body.slice(pos).trim() === ""
}

/** 타법 여부를 문맥 상태로 판정하며 조문 매치를 순회한다 */
function walkWithScope(text: string, matches: RefMatch[], masked: Span[], visit: (m: RefMatch) => void): void {
  let hasExternalLaw = false
  let inExternalEnum = false
  let prevEnd = 0
  for (const m of matches) {
    if (inSpans(m.start, masked)) continue
    const gap = text.slice(prevEnd, m.start)
    const tail = gap.trimEnd()
    if (EXT_LAW_MENTION_RE.test(gap)) hasExternalLaw = true
    const isExternal: boolean =
      DIRECT_EXT_TAIL_RE.test(tail) ||
      (hasExternalLaw && DITTO_EXT_TAIL_RE.test(tail)) ||
      (inExternalEnum && !SELF_LAW_TAIL_RE.test(tail) && isExternalEnumGap(tail))
    inExternalEnum = isExternal
    prevEnd = m.end
    if (!isExternal) visit(m)
  }
}

/** 범위에 붙은 괄호에서 조 전체를 배제한 조문("제33조는 제외한다" 등 — 항·호 부분 제외는 뺀다) */
function wholeExcludedInParen(paren: string): Set<string> {
  const excluded = new Set<string>()
  for (const [s, e] of exclusionClauses(paren)) {
    const clause = paren.slice(s, e)
    walkWithScope(clause, collectMatches(clause), [], m => {
      if (WHOLE_EXCL_AFTER_RE.test(clause.slice(m.end))) for (const k of m.keys) excluded.add(k)
    })
  }
  return excluded
}

/**
 * 글에 나온 이 법의 조 번호("48", "44의2"). 「다른 법」 조문·나열·범위·조응("같은 법")과 따옴표 치환문,
 * 괄호 안 제외 조항은 뺀다. "제78조부터 제80조까지"는 78·79·80 을 모두 넣는다
 */
export function articleRefs(text: string): Set<string> {
  const out = new Set<string>()
  const masked = findMaskedSpans(text)
  walkWithScope(text, collectMatches(text), masked, m => {
    if (m.kind === "range") {
      const excluded = new Set<string>()
      if (m.innerParen) for (const k of wholeExcludedInParen(m.innerParen)) excluded.add(k)
      const trailing = TRAILING_PAREN_RE.exec(text.slice(m.end))
      if (trailing) for (const k of wholeExcludedInParen(trailing[1])) excluded.add(k)
      for (const k of m.keys) if (!excluded.has(k)) out.add(k)
    } else {
      out.add(m.keys[0])
    }
  })
  return out
}
