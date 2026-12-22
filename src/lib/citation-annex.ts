/**
 * 별표·서식 인용 읽기(#244 4.15.60 재평가에서 못 읽음으로 남은 꼴). `「식품위생법 시행규칙」 별표 17`, "[별표 5]", "별표 2의2",
 * "별지 제3호의2서식" 과 그 나열("별표 1 및 3", "별표 1부터 3까지", "별지 제1호·제2호서식")을 읽는다.
 * 목록 대조는 citation-annex-index. 별표 안의 호·목("별표 1 제2호가목")은 내용을 받지 않으므로 보지 않았다고 적는다
 */

export type AnnexKind = "별표" | "서식"

export interface AnnexCitation {
  lawName?: string
  kind: AnnexKind
  /** 번호. 번호 없이 든 "별표" 는 0 */
  main: number
  sub: number
  /** "별표 2의2" · "별지 제3호의2서식" · "별표" · "별표 1-2" */
  display: string
  claimTitle?: string
  /** 별표 안의 호·목("제2호가목"). 내용은 보지 않는다 */
  inner?: string
  /** 범위의 끝 번호면 그 범위("별표 1~3"). 가운데 번호는 읽지 않는다 */
  range?: string
  /** "별표 1-2"·"별지 제6-12호서식": 가지번호(1의2)인지 범위(1~2)인지 모르는 표기의 뒤 숫자 */
  hyphen?: number
  /** 바로 뒤에 "삭제" 라고 적었다("■ 종합부동산세법 시행규칙 [별지 제13호서식] 삭제") */
  saysDeleted?: boolean
  /** 줄임말("영")이 가리키는 법을 글에서 추정했다 */
  guessed?: boolean
}

const OPEN = String.raw`[\[(<〔［【]`
const CLOSE = String.raw`[\])>〕］】]`
// 숫자에 바로 붙은 셈말("별표 1개", "별표 5점")은 별표 번호가 아니다. 긴 말을 앞에 둔다
const COUNTER = "개월|퍼센트|시간|단계|가지|종|층|급|개|점|장|건|명|배|회|년|원|%|월|일|세|번|쪽|매|곳|차|분|만|천|억"
// 띄어 쓴 "의" 뒤 숫자("별표 1의 2호 가목", "별표 28의 2배", "별표 23의 3회")나 나열 번호("별표 1, 3년")에 이 말이 붙으면 별표 번호가 아니다
const NOT_ANNEX_NUMBER = `(?:호|항|목|조|${COUNTER}|이상|이하|미만|초과)`

/**
 * 별표 N(의M)·별표 제N호, 별지 제N호(의M)서식(나열 끝에만 "서식" 이 붙거나 "별지 서식 제N호" 로 적기도 한다), 번호 없는 "[별표]" 와 조사로 끝나는 맨 "별표"(별표의·별표에).
 * 여는 괄호("(별표 4)", "<별표 4>", "〔별표 4〕")도 표기에 넣는다. 그래야 괄호 앞 법령명을 읽는다. 자리표시("별표 ○")와 "별표시" 같은 낱말은 읽지 않는다
 */
export const ANNEX_CITE_REGEX = new RegExp([
  String.raw`(?:${OPEN}\s*)?별표\s*(?:제\s*)?(\d{1,3})(?!\d)(?!(?:${COUNTER}))(?:\s*호)?(\s*의\s*(\d{1,2})(?!\d))?(?:\s*${CLOSE})?`,
  String.raw`(?:${OPEN}\s*)?별지\s*(서식\s*)?(?:제\s*)?(\d{1,3})(?:\s*[-‐–]\s*(\d{1,2}))?\s*호(?:\s*의\s*(\d{1,2}))?(\s*서식)?(?:\s*${CLOSE})?`,
  String.raw`${OPEN}\s*별표\s*${CLOSE}`,
  String.raw`별표(?![\s\]]*(?:제\s*)?[\d○◯□△])(?=(?:에서|에|의|를|은|는|이|가|와|과|로|상)?(?:[^가-힣\d]|$))`,
].join("|"), "g")

const SPACED_BRANCH_NOT_RE = new RegExp(`^\\s*${NOT_ANNEX_NUMBER}`)
const HYPHEN_RE = /^[ \t]*[-‐–][ \t]*(\d{1,2})(?!\d)/
// 나열·범위의 다음 번호. 1 = 나열 접속어, 2 = 범위 접속어. 줄바꿈은 건너지 않는다("별표 1\n2. 신청서")
const SEP = String.raw`[ \t]*(?:([,，·ㆍ‧•・]|및|와|과|또는)|(부터|~|∼|〜|내지))[ \t]*`
const TABLE_ITEM_RE = new RegExp(String.raw`^${SEP}(?:별표[ \t]*)?(?:제[ \t]*)?(\d{1,3})(?!\d)(?:의(\d{1,2})(?!\d))?`)
const FORM_ITEM_RE = new RegExp(String.raw`^${SEP}(?:별지[ \t]*)?(?:제[ \t]*)?(\d{1,3})[ \t]*호(?:[ \t]*의[ \t]*(\d{1,2}))?([ \t]*서식)?`)
// 나열 번호 바로 뒤에 올 수 있는 말: 조사·접속어·부호·글 끝. 다른 낱말이 이어지면 별표 번호가 아니다("별표 1 및 제2종 근린생활시설", "별표 2, 5톤 이상", "별표 4와 5인 이상")
const ITEM_END_RE = /^(?:에서|에|으로|로|까지|부터|상|중)?(?:의|은|는|도|만|을|를|이|가|와|과|로|및|또는)?(?![가-힣A-Za-z\d%])/
// 띄어 쓴 셈말·조·호, 소수점·날짜 점·천 단위 쉼표·하이픈이 와도 아니다("별표 1, 3 이상", "별표 1, 3.5%", "별표 1 및 제3조", "별표 4 및 1,000만원")
const ITEM_NOT_RE = new RegExp(String.raw`^(?:[ \t]*${NOT_ANNEX_NUMBER}|[ \t]*\.[ \t]*\d|,\d{3}(?!\d)|[ \t]*[-‐–][ \t]*\d)`)
const UNTIL_RE = /^[ \t]*까지/

/** at 에서 닫는 소괄호의 짝이 같은 줄 앞에 있는가. 없으면 "1)" 은 목 번호다("별표 10 및 1)부터 3)까지") */
function closesParen(text: string, at: number): boolean {
  let depth = 0
  for (let i = at - 1; i >= 0 && at - i <= 200 && text[i] !== "\n"; i--) {
    if (text[i] === ")") depth++
    else if (text[i] === "(" && depth-- === 0) return true
  }
  return false
}

interface AnnexItem {
  main: number
  sub: number
  range: boolean
  /** 별지 번호 뒤에 "서식" 이 붙었는가 */
  form: boolean
  end: number
}

/** 표기 바로 뒤에 이어 적은 번호들("및 3", "·2", "부터 3까지", "및 제2호서식") */
function listTail(text: string, start: number, kind: AnnexKind): AnnexItem[] {
  const items: AnnexItem[] = []
  for (let pos = start; ;) {
    const m = (kind === "서식" ? FORM_ITEM_RE : TABLE_ITEM_RE).exec(text.slice(pos, pos + 40))
    if (!m) break
    let end = pos + m[0].length
    const rest = text.slice(end, end + 8)
    if (kind === "별표" && (!ITEM_END_RE.test(rest) || ITEM_NOT_RE.test(rest) || (/^[ \t]*\)/.test(rest) && !closesParen(text, pos)))) break
    end += text.slice(end, end + 8).match(UNTIL_RE)?.[0].length ?? 0
    items.push({ main: Number(m[3]), sub: m[4] ? Number(m[4]) : 0, range: !!m[2], form: kind === "서식" && !!m[5], end })
    pos = end
  }
  return items
}

export function annexDisplay(kind: AnnexKind, main: number, sub: number): string {
  if (kind === "서식") return `별지 제${main}호${sub ? `의${sub}` : ""}서식`
  return main ? `별표 ${main}${sub ? `의${sub}` : ""}` : "별표"
}

function rangeDisplay(kind: AnnexKind, from: AnnexItem, to: AnnexItem): string {
  const no = (i: AnnexItem) => `${i.main}${i.sub ? `의${i.sub}` : ""}`
  return kind === "서식" ? `별지 제${no(from)}호~제${no(to)}호서식` : `별표 ${no(from)}~${no(to)}`
}

export interface AnnexGroup {
  kind: AnnexKind
  items: Array<Pick<AnnexCitation, "main" | "sub" | "display" | "range" | "hyphen">>
  /** 표기와 나열이 끝나는 자리 */
  end: number
  /** "(별표 4)" 처럼 여는 소괄호로 시작한다 */
  openParen: boolean
  /** 앞에서 법령명을 정할 수 있을 때만 인용이다: 번호 없는 "별표", "서식" 이 없는 "별지 제9호"(그 밖에는 문서 자체의 붙임이다) */
  needsLaw?: boolean
}

/** ANNEX_CITE_REGEX 맞춤 하나와 그 뒤 나열 → 별표·서식 번호들 */
export function readAnnexGroup(text: string, m: RegExpExecArray): AnnexGroup {
  const openParen = m[0].startsWith("(")
  let end = m.index + m[0].length
  if (m[5]) {
    const main = Number(m[5])
    // "별지 서식 제2-1호" 는 기관이 붙인 서식에도 흔한 순서라 법령명이 있을 때만 읽는다
    if (m[6]) return { kind: "서식", items: [{ main, sub: 0, display: `별지 제${main}-${m[6]}호서식`, hyphen: Number(m[6]) }], end, openParen, needsLaw: !m[8] }
    // 별지 제N호서식. "별지 제1호·제2호서식" 처럼 "서식" 이 나열 끝에만 붙으면 앞 번호도 서식이다. 끝내 "서식" 이 없으면 첫 번호만 읽는다
    const head: AnnexItem = { main, sub: m[7] ? Number(m[7]) : 0, range: false, form: !!m[8], end }
    const all = [head, ...listTail(text, end, "서식")]
    let last = all.length - 1
    while (last > 0 && !all[last].form) last--
    return { kind: "서식", items: toItems("서식", all.slice(0, last + 1)), end: all[last].end, openParen, needsLaw: !all[last].form }
  }
  if (!m[1]) return { kind: "별표", items: [{ main: 0, sub: 0, display: "별표" }], end, openParen, needsLaw: true }
  const main = Number(m[1])
  let sub = m[3] ? Number(m[3]) : 0
  if (sub && /의\s/.test(m[2])) {
    // 띄어 쓴 "의" 뒤 숫자에 호·항·목·셈말이 붙으면 가지번호가 아니다("별표 1의 2호 가목" 은 별표 1 안의 제2호가목)
    const at = m.index + m[0].lastIndexOf(m[2])
    if (SPACED_BRANCH_NOT_RE.test(text.slice(at + m[2].length, at + m[2].length + 8))) {
      sub = 0
      end = at
    }
  }
  if (!sub) {
    // "별표 1-2" 는 가지번호(1의2)인지 범위(1~2)인지 모른다
    const h = text.slice(end, end + 8).match(HYPHEN_RE)
    if (h) return { kind: "별표", items: [{ main, sub: 0, display: `별표 ${main}-${h[1]}`, hyphen: Number(h[1]) }], end: end + h[0].length, openParen }
  }
  const all = [{ main, sub, range: false, form: false, end }, ...listTail(text, end, "별표")]
  return { kind: "별표", items: toItems("별표", all), end: all[all.length - 1].end, openParen }
}

function toItems(kind: AnnexKind, all: AnnexItem[]): AnnexGroup["items"] {
  return all.map((it, i) => ({
    main: it.main,
    sub: it.sub,
    display: annexDisplay(kind, it.main, it.sub),
    ...(it.range && i > 0 && !adjacent(all[i - 1], it) ? { range: rangeDisplay(kind, all[i - 1], it) } : {}),
  }))
}

/** 두 번호 사이에 다른 번호가 들 수 없다("별표 1~2", "별표 28의9~28의10") */
function adjacent(from: AnnexItem, to: AnnexItem): boolean {
  if (from.sub === 0 && to.sub === 0) return to.main - from.main <= 1
  return from.main === to.main && from.sub !== 0 && to.sub - from.sub <= 1
}

// 앞 조 인용 바로 뒤의 별표는 그 조의 법령이다: "제57조 [별표 17]", "제89조 관련 별표 23", "제53조에 따른 별표 1", "제57조(…) 별표 17"
export const ANNEX_LINK_GAP_REGEX = /^\s*(?:\([^()\n]{1,40}\)\s*)?(?:관련|에\s*따른)?\s*$/
// 별표 안의 호·목: "[별표 8] 제2호", "별표 1 제2호가목", "별표 17(…) 제7호 타목", 가지번호가 아닌 "별표 1의 2호 가목"
const ANNEX_INNER_REGEX = /^\s*(?:\([^()\n]{1,40}\)\s*)?(?:의\s*)?(제?\s*\d+\s*호(?:\s*의\s*\d+)?(?:\s*[가-하]\s*목)?)/

// 조 인용 바로 앞에 나열한 별표·서식("… 별표 1 및 제6조", "…, 별지 제3호서식, 제7조"). 접속어 앞까지
const LISTED_ANNEX_TAIL_RE =
  /(?:\[\s*)?(?:별표\s*(?:제\s*)?\d{1,3}(?:\s*의\s*\d{1,2})?|별지\s*(?:제\s*)?\d{1,3}\s*호(?:\s*의\s*\d{1,2})?\s*서식)(?:\s*\])?(?:\s*\([^()\n]{1,40}\))?(?=\s*(?:및|와|과|또는|[,，·ㆍ])\s*$)/

/** 앞 글 끝에 나열한 별표·서식을 뺀 글. 없으면 undefined */
export function withoutListedAnnex(before: string): string | undefined {
  const m = before.match(LISTED_ANNEX_TAIL_RE)
  return m ? before.slice(0, m.index) : undefined
}

/** 별표 표기 바로 뒤 괄호("(제3조 관련)")의 길이. 없으면 0 */
export function annexParenLength(after: string): number {
  return after.match(/^\s*\([^()\n]{1,40}\)/)?.[0].length ?? 0
}

// 별표·서식 번호 뒤 괄호에 적지만 제목이 아닌 말: 쪽 표시("앞쪽", "3쪽 중 2쪽", "갑"), 근거 조문("규칙 제7조 관련"), 참고 표시("붙임2 참조"),
// 고시 번호. 실제 서식 문서의 괄호 26가지에서 모았다. 제목으로 견주면 맞는 인용이 ✗ 로 나왔다
const NOT_ANNEX_TITLE_RE = /^(?:[갑을병]|[앞뒤전후양]\s*[쪽면]|[제\d○◯\s]+[쪽면장](?:\s*중\s*[제\d○◯\s]+[쪽면장])?)$|제\s*\d+\s*조.*관련$|참[고조]$|^붙임|(?:고시|훈령|예규|공고|령|법률)\s*제[\d\s-]+호/

/** 별표·서식 번호 뒤 괄호의 말을 제목으로 견줄 수 있는가 */
export function isAnnexTitle(claim: string): boolean {
  return !NOT_ANNEX_TITLE_RE.test(claim)
}

/** 별표 인용 바로 뒤의 호·목. "2호가목" 은 "제2호가목" 으로 적는다 */
export function annexInnerAfter(after: string): string | undefined {
  const inner = after.match(ANNEX_INNER_REGEX)?.[1].replace(/\s+/g, "")
  return inner && !inner.startsWith("제") ? `제${inner}` : inner
}
