/**
 * verify_citations — LLM 환각 방지 인용 검증 도구
 *
 * 입력 텍스트에서 "법령명 제N조(의M)? 제K항? 제L호?" 형태 인용을 추출하고,
 * 각 인용의 실존을 법제처 API로 교차검증.
 * 별표·서식 인용("시행규칙 별표 3", "별지 제1호서식")은 조 인용 검증을 마친 뒤 그 법령 본문의 별표 목록과 대조한다(lib/citation-annex).
 *
 * 구현 방침:
 *   - 법령 검색: lib/law-search.ts의 findLaws (관련도 정렬 + 캐시 재사용)
 *   - 조문 데이터: api-client.getLawText (JSON 원본 필요)
 *   - 항 번호 파싱: article-parser.parseHangNumber (원숫자 ①②③ 처리)
 *
 * 결과:
 *   ✓ 법령·조문 실존 (가능하면 조문 제목 포함)
 *   ✗ 법령 없음 / 조문 없음 (존재 범위 힌트)
 *   ⚠ 법령명 불명확 / 부분 매칭 / API 실패
 */

import { toolHint } from "../lib/tool-hint.js"
import { z } from "zod"
import type { LawApiClient } from "../lib/api-client.js"
import { buildJO } from "../lib/law-parser.js"
import { findLaws, looseMatchLawName, nameKey, NON_LAW_BEOP_RE, pickRepealed, searchLawHistory, INTERPUNCT_CHARS, type LawInfo } from "../lib/law-search.js"
import { searchShortFirst } from "../lib/law-name-search.js"
import { truncateResponse } from "../lib/schemas.js"
import { lawCache } from "../lib/cache.js"
import { formatToolError } from "../lib/errors.js"
import { toArray } from "../lib/xml-parser.js"
export { quantitiesOf } from "../lib/citation-quantity.js"
import { hoLabel } from "../lib/citation-ho.js"
import { judgeArticle } from "../lib/citation-article-judge.js"
import { annexTitleIs, findRuleSafely, isRuleFirstName, isRuleName, isRuleOnlyName, type RuleBook, type RuleLookup } from "../lib/citation-rulebook.js"
import { enumerationTail, isEnumerationGap } from "../lib/citation-enum.js"
import { bracketedRuleInClause, bracketedStatuteInClause } from "../lib/bracketed-statute.js"
import { articleInNameRanges, beforeDefinitionParen, capturedTailOf, formHeadingLawName, indexText, isQuotedInText, nameWindowStart, quotedLawName, tableCellBefore } from "../lib/citation-lookback.js"
import { doubtfulBefore, expandAbbreviation, lawAbbreviation, soleStatute } from "../lib/law-abbreviation.js"
import { createLawAliasResolver } from "../lib/law-alias.js"
import { ANNEX_CITE_REGEX, ANNEX_LINK_GAP_REGEX, annexDisplay, annexInnerAfter, annexParenLength, isAnnexTitle, readAnnexGroup, withoutListedAnnex, type AnnexCitation } from "../lib/citation-annex.js"
import { AnnexIndexShapeError, judgeAnnexCitation, parseAnnexIndex, type AnnexEntry } from "../lib/citation-annex-index.js"
import { verifyCaseCitations } from "../lib/case-citation.js"
import { fetchLineageVersions, sameLawName, todayKst, versionInForce } from "../lib/law-lineage.js"
import { rethrowIfFatal } from "../lib/fatal-errors.js"
import { getRequestSignal, throwIfRequestCancelled } from "../lib/session-state.js"
import type { HistoricalVersion } from "../lib/historical-utils.js"

export const VerifyCitationsSchema = z.object({
  text: z.string().min(1).describe("검증할 법률 텍스트 (LLM 답변/계약서/판결문 등). 조문·별표 인용이 포함된 문자열"),
  maxCitations: z.number().min(1).max(30).optional().default(15).describe("검증할 최대 인용 개수 (기본 15, 많을수록 느림)"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
})

export type VerifyCitationsInput = z.infer<typeof VerifyCitationsSchema>

interface ParsedCitation {
  raw: string
  lawName?: string
  jo: number
  joBranch?: number
  hang?: number
  ho?: number
  /** 호 가지번호. "제1호의2" 의 2 */
  hoBranch?: number
  joCode: string
  displayArticle: string
  claimTitle?: string
  /** 제목 괄호가 조 번호와 항·호 사이에 있다("제21조(처분의 사전 통지) 제1항"). 항·호의 풀이가 아니라 조 제목이다 */
  titleBeforeUnit?: boolean
  /** 인용 바로 뒤 같은 문장(숫자 대조용) */
  claimText?: string
  /** 줄임말("법"·"영")이나 지시어("이 조례"·"본 기준")가 가리키는 법령을 글에서 추정했다 */
  guessed?: boolean
}

// 조문 인용 패턴 — "제N조", "제N조의M", "제N조 제K항 제L호", "제L호의P".
// "같은 조 제K항"·"같은 항 제L호" 는 앞 인용의 조·항이다(#244, 법제처 해석례가 즐겨 쓴다)
const ARTICLE_REGEX = /(?:제\s*(\d+)\s*조(?:\s*의\s*(\d+))?|같은\s*(조|항)(?=\s*제\s*\d+\s*[항호]))(?:\s*제\s*(\d+)\s*항)?(?:\s*제\s*(\d+)\s*호(?:\s*의\s*(\d+))?)?/g
// 조 제목 괄호 뒤의 항·호. "제21조(처분의 사전 통지) 제1항" (#244)
const TITLE_THEN_UNIT_REGEX = /^\s*\([^()\n]{1,40}\)\s*(?:제\s*(\d+)\s*항)?(?:\s*제\s*(\d+)\s*호(?:\s*의\s*(\d+))?)?/
// "같은 영"·"동 영" 은 앞의 시행령이다(#244)
const DECREE_ANAPHORA_TAIL_REGEX = /(?:^|[^가-힣])(?:같은|동)\s*영\s*$/
// "같은 규칙"·"이 기준"·"본 고시"·"같은 조례 시행규칙" 은 앞에 든 그 종류의 규정이다. 법령명으로 검색하면 없는 법령(✗)이 됐다
const RULE_ANAPHORA_TAIL_REGEX = /(?:^|[^가-힣])(?:같은|동|이|본)\s*(조례|규칙|규정|직제|지침|기준|고시|훈령|예규|요령)(\s*시행규칙)?\s*$/
const RULE_KIND_REGEX = /(조례|규칙|규정|직제|지침|기준|고시|훈령|예규|요령)$/

// 조문 인용 앞 창(citation-lookback 의 nameWindowStart)에서 법령명 스캔: "XX법/법률/시행령/시행규칙/규칙/규정/조례"와 "○○ 직제"·"○○강령"·"○○통칙"·"공무원임용령"으로
// 끝나는 것. "법령 제3조"·"대통령령 제3조" 처럼 종류만 적은 말은 뺀다.
// 가운뎃점은 INTERPUNCT_CHARS 전체를 허용 — 일부만 넣으면 '표시‧광고에 관한 법률'이
// '광고에 관한 법률'로 절단 추출돼 매칭에 실패한다(정규화는 추출 뒤라 못 살린다).
const LAW_NAME_REGEX = new RegExp(
  `([가-힣][가-힣${INTERPUNCT_CHARS}\\s]{0,45}?(?:법률|법|시행령|시행규칙|규칙|규정|조례|직제|강령|통칙|준칙|(?:사령|본)부령|(?<![명법훈요강부령리사발수연점행])령))$`
)

const NAME_OUTSIDE_RE = new RegExp(`[^가-힣${INTERPUNCT_CHARS}\\s]`)

// 법령명 앞에 붙는 한국어 접속사·부사·수식어 제거 — "또한 상법"·"및 본 조례" → "상법"·"조례"
const LAW_NAME_STOPWORDS = /^(?:(?:또한|그리고|하며|따라서|따라|위해|위하여|의한|의하여|따른|해당|관련|이에|아울러|본|이|저|그|또|및|또는|혹은|한편|더불어|이어|이는|즉|결국|결과적으로|실제로|특히|와|과|내지)\s+)+/u

// 그 자체로는 법령명이 될 수 없는 접미사 어절. 후보 축약이 앞 어절을 다 떼고 나면
// 이런 토큰만 남는데("같은 법 시행규칙" → "시행규칙"), 검색에 넣으면 어떤 문서에서든
// 무관한 법령을 물어온다(#70: "시행규칙" → '119긴급신고의 관리 및 운영에 관한 법률 시행규칙').
const LAW_NAME_SUFFIX_TOKENS = new Set(["법", "법률", "시행령", "시행규칙", "규칙", "규정", "조례", "직제", "강령", "통칙", "준칙", "령"])

// 법령명 앞머리가 될 수 없는 어절 — 관형 표현("관한")·접속어("및")로 시작하는 후보.
// 조사로 끝나는 첫 어절은 거르지 않는다: 「독립유공자예우에 관한 법률」·「공공기관의 운영에 관한 법률」·「국가를 당사자로 하는
// 소송에 관한 법률」처럼 실존 법령의 첫 어절이다("~에"까지 거르자 "구 독립유공자예우에 관한 법률 제4조"가 환각 판정됐다, 리뷰 실측).
const FRAGMENT_HEAD_RE = /^(?:관한|대한|관하여|대하여|위한|의한|따른|및|또는|등)\s/

// 캡처된 법령명 앞에 내용어 수식어가 남을 수 있음(예: "절도죄는 형법", "이혼시 재산분할은 민법").
// 앞 어절을 하나씩 떼며 검색 후보를 만든다. 전체(full)를 먼저 두어 다어절 법령명
// ("전자상거래 등에서의 소비자보호에 관한 법률")은 그대로 매칭되고, 수식어만 붙은 경우는
// 뒤쪽 후보에서 실제 법령명("형법"·"민법")이 매칭된다. 붙어쓴 법령명은 어절 분리되지 않아 보존.
//
// 모든 어절이 접미사뿐인 후보는 버린다(#70). 후보가 하나도 남지 않으면 빈 배열을 반환하며,
// 이는 "법령명을 특정할 수 없음" 신호다 — 호출자는 검색을 시도하지 말고 ⚠로 보고해야 한다.
export function lawNameCandidates(lawName: string): string[] {
  // 숫자·쉼표·한자가 든 이름은 낫표나 서식 머리글에서 통째로 읽은 것(quotedLawName·formHeadingLawName)이라 앞에 문장 낱말이 없다. 그 글자들을 뺀 뒷부분만 한 번 더 본다
  if (NAME_OUTSIDE_RE.test(lawName)) {
    const tail = lawName.match(LAW_NAME_REGEX)?.[1].trim()
    return tail && !LAW_NAME_SUFFIX_TOKENS.has(tail) ? [lawName, tail] : [lawName]
  }
  const tokens = lawName.split(/\s+/).filter(Boolean)
  const candidates: string[] = []
  for (let i = 0; i < tokens.length; i++) {
    const slice = tokens.slice(i)
    if (slice.every((t) => LAW_NAME_SUFFIX_TOKENS.has(t))) continue
    const cand = slice.join(" ")
    if (cand.length >= 2) candidates.push(cand)
  }
  if (candidates.length > 0) return candidates
  // 어절 분해가 무의미한 경우(공백 없는 단일 토큰 등)는 원본을 그대로 후보로 쓴다.
  // 단, 원본 자체가 접미사뿐이면 후보 없음 — 무관 법령을 물어오는 것보다 모른다고 하는 게 맞다.
  const whole = lawName.trim()
  const wholeIsSuffixOnly = whole
    .split(/\s+/)
    .filter(Boolean)
    .every((t) => LAW_NAME_SUFFIX_TOKENS.has(t))
  return whole.length >= 2 && !wholeIsSuffixOnly ? [whole] : []
}

// 인용 직전 문맥에서 법령명을 추출.
// 「법령명」 제8조 는 법제처·판결문·실무 문서의 표준 인용 표기인데, 닫는 낫표가
// LAW_NAME_REGEX의 $ 앵커를 막아 법령명이 **전혀** 추출되지 않았다(→ "법령명 추출 실패").
// 이 경우 조문 실존 검증에 진입하지 못해 없는 조문·없는 항도 ✗로 잡히지 않는다.
// = 환각 탐지가 조용히 미가동. 따라서 닫는 인용기호를 먼저 벗긴다.
export function lawNameFromCitationContext(lookbackRaw: string): string | undefined {
  const quoted = quotedLawName(lookbackRaw)
  if (quoted) return quoted
  // 낫표·겹낫표·겹꺾쇠 뒤 조사("「행정사법」에서 제2조")와 마크다운 강조 표시("공원녹지법 **제49조")도 벗긴다(#244)
  const lookback = lookbackRaw.replace(/([」』】])\s*(?:에서|의|상)\s*$/, "$1").replace(/[\s」』】〕>*]+$/, "")
  const m = lookback.match(LAW_NAME_REGEX)
  if (!m) return undefined
  const name = m[1].replace(/\s+/g, " ").trim().replace(LAW_NAME_STOPWORDS, "").trim()
  const lastWord = name.split(/\s+/).pop() ?? ""
  // 문장 낱말 뒤의 맨 "법"("상태에 따라 법 제25조")이나 법령명이 아닌 "…방법"·"위법"·"본법" 낱말은 어느 법인지 모른다
  return name.length >= 2 && !/\s법$/.test(name) && !BARE_RULE_TAIL_REGEX.test(name) && !NON_LAW_BEOP_RE.test(lastWord) ? name : undefined
}
// "인증수수료는 규칙 제90조"·"이 경우 조례 제5조" 의 규칙·조례도 어느 것인지 모른다. 현행 법령 5,655개에 이렇게 끝나는 이름은 없다
const BARE_RULE_TAIL_REGEX = /(?:[은는를]|(?<!마)을|[회자사부처]가|[인관장단원청]이|경우)\s(?:규칙|규정|조례)$/

// "같은 법"·"동법" 조응(anaphora). 「A법」 제N조 및 같은 법 시행규칙 제M조 는 법제처 조문·
// 행정규칙·관공서 서식의 표준 표기다. 조응을 해소하지 않으면 법령명이 "같은 법 시행규칙"으로
// 남아 조문 검증에 진입하지 못한다(#70).
const LAW_ANAPHORA_REGEX = /^(?:같은|동)\s*법(?:률)?(?=\s|$)/
// 조응 판별은 **추출된 법령명이 아니라 인용 직전 문맥의 꼬리**를 본다. LAW_NAME_REGEX의 문자
// 클래스가 공백·개행을 포함해서 앞 인용의 잔재를 삼키는 경우가 있고("제250조\n\n같은 법 시행령"
// → "조 같은 법 시행령"), 그러면 조응인데도 조응으로 안 보인다.
// 선행 `(?:^|[^가-힣])`은 "노동법"의 '동법'을 조응으로 오인하지 않기 위한 경계다.
const LAW_ANAPHORA_TAIL_REGEX =
  /(?:^|[^가-힣])((?:같은|동)\s*법(?:률)?(?:\s*(?:시행령|시행규칙))?)\s*$/
// 조응이 가리키는 것은 모법이므로, 선행 법령명이 시행령·시행규칙이면 모법으로 되돌린 뒤
// 이번 인용의 접미사를 붙인다. ("A법 시행령" + "같은 법 시행규칙" → "A법 시행규칙")
const SUBORDINATE_SUFFIX_REGEX = /\s*(?:시행령|시행규칙)$/
const STATUTE_NAME_REGEX = /(법|법률)$/

/**
 * "같은 법 시행규칙" 류의 조응을 선행 법령명으로 해소한다.
 * @param antecedent 같은 문서에서 직전에 추출된 법령명. 없으면 해소 불가.
 * @returns 해소된 법령명. 조응이 아니면 입력 그대로, 해소 불가면 undefined
 *   (선행 법령명 없이 "같은 법"만 있는 텍스트는 법령명을 특정할 수 없다는 게 정직한 답이다).
 */
export function resolveLawAnaphora(lawName: string, antecedent?: string): string | undefined {
  if (!LAW_ANAPHORA_REGEX.test(lawName)) return lawName
  if (!antecedent) return undefined
  const suffix = lawName.replace(LAW_ANAPHORA_REGEX, "").trim()
  const base = antecedent.replace(SUBORDINATE_SUFFIX_REGEX, "").trim()
  if (!base) return undefined
  return suffix ? `${base} ${suffix}` : base
}

// 인용 바로 뒤 "(제목)"에서 조문 제목 claim 추출 — 내용검증용.
// 개정이력·날짜·항호 참조 괄호는 조문 제목이 아니므로 제외.
function extractClaimTitle(after: string): string | undefined {
  // 조 번호와 괄호 사이의 강조 표시도 건넌다("「지방공무원법」 제48조**(성실 의무)", #244 c d075)
  const m = after.match(/^\s*(?:\*\*\s*)?\(([^)]{1,40})\)/)
  if (!m) return undefined
  const t = m[1].trim()
  if (!/[가-힣]/.test(t)) return undefined                    // 한글 없으면 제목 아님
  if (/(개정|신설|삭제|전문개정|본조신설)/.test(t)) return undefined  // 개정이력 괄호
  if (/\d{4}\s*\.\s*\d/.test(t)) return undefined             // 날짜(2020. 1. …)
  if (/^제?\s*\d+\s*(항|호|목|조)/.test(t)) return undefined    // 항/호/목 참조
  if (/^(?:국가법령정보센터|법제처|출처|원문|링크|바로가기)$/.test(t)) return undefined  // 출처 표시("[의료법 제21조(국가법령정보센터)](…)", #244)
  // 조건·범위를 적은 작성자 메모("(해당하는 경우에만)", "(공무원에 한함)", #244). 법령 30개의 현행 조 제목 7,914개 가운데
  // "만"으로 끝나거나 "해당하·해당되·해당할"이 들었거나 "에 한함·한정"으로 끝나는 제목은 없다(2026-12-21 실측). "경우"·"때"로 끝나는 제목은 있어 쓰지 않는다
  if (/만$|해당(?:하|되|할)|에\s*한(?:함|한다|정|정한다|하여)$/.test(t)) return undefined
  return t
}

/** 인용 뒤 같은 문장의 끝. 마침표·줄바꿈·다음 조문 인용·다음 낫표/겹낫표 이름(#244). 숫자 사이 점("1.5배")은 소수점이라 끊지 않는다 */
const SENTENCE_END_REGEX = /(?<!\d)\.|\.(?!\d)|[。!?\n「『]|제\s*\d+\s*조/
/** 인용 바로 뒤에 삭제라고 적었다("제13조 삭제 <2020. 6. 9.>", "[별지 제13호서식] 삭제", "제5조를 삭제하고"). 삭제된 조문·서식이면 맞는 말이다 */
const SAYS_DELETED_REGEX = /^\s*(?:[을를은는이가]\s*)?[<〈(\[]?\s*삭제/
/** 점 찍은 날짜("2024. 3. 1."·"2024.3.1."·"2024. 3."). 문장 끝을 찾기 전에 같은 길이의 공백으로 가린다 */
const DOTTED_DATE_REGEX = /(?<!\d)\d{4}\.[ \t]*\d{1,2}\.(?:[ \t]*\d{1,2}\.)?/g

// 같은 문장 앞 인용에 이어 낱말 뒤 괄호에 조만 든 인용("…징수할 수 없도록 규정하고 있으며, 이를 위반하면 시정명령(제63조제1항)의 대상")은
// 앞 인용의 법령이다(#244 b d062). 사이에 문장 끝·줄바꿈·낫표나 법령 낱말("질서위반행위규제법상")이 있으면 잇지 않는다
const PAREN_ARTICLE_GAP_REGEX = /^[^.!?。\n「」『』【】]*[가-힣]\(\s*$/
const LAW_WORD_REGEX = /[가-힣](?:법률?|시행령|시행규칙|규칙|조례)[은는이가을를의에상과와도]?(?![가-힣])/

/** "법"·"영" 줄임말이 가리킬 법률. 줄임말을 읽지 않은 판독의 법령명과 낫표 안 법령명으로 정한다 */
function statuteOf(text: string): string | null {
  return soleStatute(parseCitations(text, Infinity, null).map((c) => c.lawName), text) ?? null
}

// export: 조응 해소·법령명 역추적이 순회 상태에 의존하므로 단위 테스트로 고정한다.
// statute: "법"·"영" 줄임말이 가리킬 법률. null 이면 줄임말을 글에 하나뿐인 법률로 풀지 않는다(그 법률을 정하는 판독)
export function parseCitations(text: string, maxCitations: number, statute: string | null = statuteOf(text)): ParsedCitation[] {
  return scanCitations(text, maxCitations, statute, false).articles
}

/**
 * 별표·서식 인용(#244). 법령명은 조 인용과 같은 규칙(역추적·같은 법·줄임말·나열)으로 정하려고 조 인용과 함께 문서 순서로 순회한다.
 * 조 인용의 판독은 parseCitations 가 별표 없이 따로 한다. 별표가 끼어도 조 인용의 법령명·순서가 바뀌지 않게
 */
export function parseAnnexCitations(text: string, statute: string | null = statuteOf(text)): AnnexCitation[] {
  return scanCitations(text, Infinity, statute, true).annexes
}

function scanCitations(
  text: string,
  maxCitations: number,
  statute: string | null,
  withAnnexes: boolean,
): { articles: ParsedCitation[]; annexes: AnnexCitation[] } {
  const citations: ParsedCitation[] = []
  const annexes: AnnexCitation[] = []
  const seen = new Set<string>()
  const annexSeen = new Set<string>()
  // 줄 시작·빈 줄 자리. 인용마다 앞 글을 다시 훑지 않는다(긴 글에서 시간이 글 길이의 제곱으로 늘었다, #244)
  const textIndex = indexText(text)
  // 문서 내 명시 약칭 정의("(이하 "법"이라 한다)" 등) — 법률이 여럿인 글에서도 정의 이후 인용을 해소한다
  const aliases = createLawAliasResolver(text, textIndex)
  // "같은 법"·"동법" 조응 해소용 — 문서 순서대로 순회하므로 직전에 추출된 법령명을 들고 간다.
  let antecedent: string | undefined
  let antecedentEnd = 0
  // 직전 인용의 끝. 역추적 창이 그 앞으로 넘어가면 앞 인용의 꼬리를 법령명으로 삼킨다
  // ("민법 제751조와 민법 제756조" → "조와 민법", 2026-09-28 성능 감사: 무의미한 검색 1회 + 캐시 우회)
  let prevCitationEnd = 0
  // 직전 인용의 법령명. "민법 제393조 및 제394조" 처럼 접속어만 사이에 두고 나열하면 잇는다(#244)
  let prevLawName: string | undefined
  // 직전 인용의 조·항. "같은 조 제2항"·"같은 항 제5호" 가 가리킨다. 법령명을 모르는 인용 뒤에는 없다(#244)
  let lastArticle: { lawName: string; jo: number; joBranch?: number; hang?: number; end: number; guess: boolean } | undefined
  // "같은 영" 이 가리키는 앞의 시행령(#244)
  let decree: string | undefined
  let decreeEnd = 0
  // "같은 규칙"·"같은 조례" 가 가리키는 앞의 규정(종류마다 마지막 것)
  const lastOfKind = new Map<string, { name: string; end: number }>()
  const noteName = (name: string | undefined, end: number): void => {
    if (!name) return
    if (/(?<![강요훈])령$/.test(name)) [decree, decreeEnd] = [name, end]
    const kind = name.match(RULE_KIND_REGEX)?.[1]
    if (kind) lastOfKind.set(kind, { name, end })
  }
  // 별표 뒤 괄호("별표 1(제3조 관련)")가 끝나는 자리
  let annexParenEnd = 0
  // 줄임말이 그 법률보다 먼저 나온 글이면 글에 적지 않은 다른 법의 줄임말일 수 있다. 그 법률로 읽되 추정으로 표시한다
  const doubtful = statute ? doubtfulBefore(text, statute) : -1
  let orphanAbbr = false
  // 지금 읽는 인용, 직전 인용, "같은 법" 이 가리키는 법률이 추정인지
  let guess = false, prevGuess = false, antecedentGuess = false
  const add = (c: ParsedCitation) => {
    const key = `${(c.lawName || "_").toLowerCase()}::${c.joCode}::${c.hang ?? ""}::${c.ho ?? ""}::${c.hoBranch ?? ""}`
    if (seen.has(key) || citations.length >= maxCitations) return
    seen.add(key)
    citations.push(c)
  }

  // 인용 앞 글에서 법령명을 정한다. 조 인용과 별표 인용이 같은 규칙을 쓴다.
  // annex: 별표 인용은 앞 인용 바로 뒤("제57조 [별표 17]"·"제89조 관련 별표 23")도 그 인용의 법령으로 본다.
  // openParen: 표기가 여는 소괄호로 시작한다("시정명령(별표 2)"). 낱말 뒤 괄호 규칙에는 그 괄호까지 넣어 본다
  const lawNameAt = (at: number, prevEnd: number, annex: boolean, openParen = false): string | undefined => {
    guess = false
    // 앞 30자 안팎(nameWindowStart)에서 법령명 역추적 (직전 인용 뒤로만). 표 칸 첫머리 인용은 같은 행 바로 앞 칸을, 정의 괄호("(이하 …이라 함)")는 건너뛰고 본다(#244)
    const cell = tableCellBefore(text, at, textIndex)
    const nameEnd = cell === undefined ? beforeDefinitionParen(text, at, prevEnd) : at
    const lookbackStart = Math.max(nameWindowStart(text, nameEnd), prevEnd)
    const lookback = cell ?? text.slice(lookbackStart, nameEnd)
    const heading = annex ? formHeadingLawName(text, at, textIndex) : undefined
    if (heading) {
      if (STATUTE_NAME_REGEX.test(heading.replace(SUBORDINATE_SUFFIX_REGEX, "").trim())) {
        antecedent = heading
        antecedentEnd = at
        antecedentGuess = false
      }
      return heading
    }
    const anaphora = lookback.match(LAW_ANAPHORA_TAIL_REGEX)
    if (DECREE_ANAPHORA_TAIL_REGEX.test(lookback)) {
      // "같은 영": 같은 문단 앞의 시행령
      if (textIndex.paragraphBreak(decreeEnd, at)) decree = undefined
      return decree
    }
    const sameKind = lookback.match(RULE_ANAPHORA_TAIL_REGEX)
    if (sameKind) {
      const existing = lastOfKind.get(sameKind[1])
      const hasFresh = !!existing && !textIndex.paragraphBreak(existing.end, at)
      const bracketed = bracketedRuleInClause(text.slice(prevEnd, at), sameKind[1], !hasFresh)
      if (bracketed) lastOfKind.set(sameKind[1], { name: bracketed.name, end: prevEnd + bracketed.index })
      const before = lastOfKind.get(sameKind[1])
      if (before && !textIndex.paragraphBreak(before.end, at)) {
        // "이 조례"·"본 기준" 은 확인할 글 자신을 가리킬 수도 있어, 앞에 든 규정으로 본 것은 짐작으로 적는다
        if (/(?:이|본)\s*[가-힣]+(?:\s*시행규칙)?\s*$/.test(sameKind[0])) guess = true
        return sameKind[2] ? `${before.name} 시행규칙` : before.name
      }
      // 같은 문단에 앞 규정이 없더라도 "(이하 "이 기준"이라 한다)"·"(이하 "고시"라 한다)" 로 명시 정의돼 있으면 그 규정을 쓴다
      const aliased = aliases.resolve(nameEnd, lookback, undefined) ?? aliases.resolve(nameEnd, sameKind[1], sameKind[1])
      if (aliased) return sameKind[2] ? `${aliased} 시행규칙` : aliased
      return undefined
    }
    if (anaphora) {
      // 앞 인용 뒤 같은 절 안에서 조 번호 없이 낫표로만 든 법률을 가리킨다(#246, `「건축법」에 따른 건축물로서 같은 법 제11조`)
      const bracketed = bracketedStatuteInClause(text.slice(prevEnd, at))
      if (bracketed) {
        antecedent = bracketed.name
        antecedentEnd = prevEnd + bracketed.index
        antecedentGuess = false
      }
      // 문단이 바뀌면 승계하지 않는다. 빈 줄 뒤는 다른 법령을 다루는 단락일 수 있어
      // 잘못 승계하면 무관한 법령을 근거로 ✓/✗를 내는 더 나쁜 오답이 된다.
      const paragraphBroke = textIndex.paragraphBreak(antecedentEnd, at)
      // 경계를 넘은 선행 법령명은 완전히 버린다. antecedentEnd만 갱신하고 남겨두면
      // 같은 단락의 두 번째 조응부터는 구간에 빈 줄이 없어 stale 법령명을 승계한다.
      if (paragraphBroke) antecedent = undefined
      const resolved = resolveLawAnaphora(anaphora[1].trim(), antecedent)
      antecedentEnd = at
      guess = antecedentGuess
      return resolved
    }
    if (cell === undefined && prevEnd > 0 && lookbackStart === prevEnd && (isEnumerationGap(lookback) || (annex && ANNEX_LINK_GAP_REGEX.test(lookback)))) {
      guess = prevGuess
      return prevLawName
    }
    const gap = openParen ? `${text.slice(prevEnd, at)}(` : text.slice(prevEnd, at)
    if (cell === undefined && prevLawName && PAREN_ARTICLE_GAP_REGEX.test(gap) && !LAW_WORD_REGEX.test(gap)) {
      guess = prevGuess
      return prevLawName
    }
    // "「주차장법 시행규칙」 별표 1 및 제6조": 사이에 나열한 별표를 빼고 본다
    const listedAnnex = annex || cell !== undefined ? undefined : withoutListedAnnex(lookback)
    if (listedAnnex !== undefined && prevEnd > 0 && lookbackStart === prevEnd && isEnumerationGap(listedAnnex)) {
      guess = prevGuess
      return prevLawName
    }
    const contextSlice = listedAnnex ?? lookback
    let lawName = lawNameFromCitationContext(contextSlice)
    const aliased = aliases.resolve(nameEnd, contextSlice, quotedLawName(contextSlice))
    if (aliased) {
      lawName = aliased
    } else {
      const abbr = lawAbbreviation(lookback, lawName)
      if (abbr) {
        // 법령명 바로 뒤 나열(`「폐기물관리법」 제68조제3항제1호, 시행령 제38조의4`)이면 그 법령, 아니면 글에 하나뿐인 법률(#244)
        const listed = cell === undefined && prevEnd > 0 && lookbackStart === prevEnd && !!prevLawName &&
          isEnumerationGap(lookback.replace(/[\s*]+$/, "").slice(0, -abbr.length))
        if (!listed && at < doubtful) orphanAbbr = true
        const base = listed ? prevLawName : statute ?? undefined
        if (base) {
          lawName = expandAbbreviation(abbr, base)
          guess = listed ? prevGuess : orphanAbbr
        }
        // 별표 인용은 줄임말을 못 푼 앞 글("의 해당 항·호와 시행령")을 법령명으로 검색하지 않는다. 조 인용은 종전대로 둔다
        else if (annex) lawName = undefined
      }
    }
    // "같은 법" 은 법률만 가리킨다(ordinance-cite-check 와 같이): 조례·규칙·규정 인용은 선행 법령명을 바꾸지 않는다
    if (lawName && STATUTE_NAME_REGEX.test(lawName.replace(SUBORDINATE_SUFFIX_REGEX, "").trim())) {
      antecedent = lawName
      antecedentEnd = at
      antecedentGuess = guess
    }
    return lawName
  }

  const readArticle = (m: RegExpExecArray): void => {
    let [matched, joStr, branchStr, same, hangStr, hoStr, hoBranchStr] = m
    // "제82조의 5년 규정": 띄어 쓴 "의" 뒤 수량은 가지번호가 아니다(#244, 지방재정법 제82조를 "제82조의5 없음" ✗ 로 냈다)
    if (branchStr && /의\s+\d+$/.test(matched) && /^\s*(?:년|개월|일|시간|원|퍼센트|%|배|명|회)/.test(text.slice(m.index + matched.length))) {
      matched = matched.replace(/\s*의\s+\d+$/, "")
      branchStr = ""
    }
    // "제21조(처분의 사전 통지) 제1항": 조 제목 괄호 뒤의 항·호도 이 인용이다(#244)
    const afterIdx = m.index + matched.length
    const titled = joStr && !hangStr && !hoStr ? text.slice(afterIdx, afterIdx + 60).match(TITLE_THEN_UNIT_REGEX) : null
    const titledUnit = !!titled && !!(titled[1] || titled[2])
    if (titledUnit) [hangStr, hoStr, hoBranchStr] = [titled![1], titled![2], titled![3]]
    const end = titledUnit ? afterIdx + titled![0].length : afterIdx
    const raw = text.slice(m.index, end)

    const prevEnd = prevCitationEnd
    prevCitationEnd = end

    let lawName: string | undefined
    let jo = parseInt(joStr, 10)
    let joBranch = branchStr ? parseInt(branchStr, 10) : undefined
    if (same) {
      // "같은 조 제2항"·"같은 항 제5호": 같은 문단 앞 인용의 조(같은 항이면 그 항까지). 그 인용의 법령명을 모르면 읽지 않는다
      const prev = lastArticle
      if (!prev || textIndex.paragraphBreak(prev.end, m.index) || (same === "항" && (hangStr || prev.hang === undefined))) return
      ;({ lawName, jo, joBranch, guess } = prev)
      if (same === "항") hangStr = String(prev.hang)
    } else {
      lawName = lawNameAt(m.index, prevEnd, false)
    }

    prevLawName = lawName
    prevGuess = guess
    const guessed = guess ? { guessed: true } : {}
    noteName(lawName, m.index)

    const displayArticle = joBranch ? `제${jo}조의${joBranch}` : `제${jo}조`

    let joCode: string
    try {
      joCode = buildJO(displayArticle)
    } catch {
      return
    }

    // 조문 번호 바로 뒤 "(제목)" 캡처 — 내용검증(matchCitationContent)용. "같은 조 제4항(…)" 의 괄호는 조 제목이 아니다
    const claimTitle = same ? undefined : extractClaimTitle(text.slice(afterIdx, afterIdx + 45))
    // 같은 문장. 마침표·줄바꿈·다음 조문 인용 앞까지(150자 안). 점 찍은 날짜("2024. 3. 1.")의 점에서는 끊지 않는다
    const tail = text.slice(end, end + 150)
    const stop = tail.replace(DOTTED_DATE_REGEX, d => " ".repeat(d.length)).search(SENTENCE_END_REGEX)
    const claimText = stop >= 0 ? tail.slice(0, stop) : tail

    let hang = hangStr ? parseInt(hangStr, 10) : undefined
    const ho = hoStr ? parseInt(hoStr, 10) : undefined
    add({
      raw: raw.trim(),
      lawName,
      jo,
      joBranch,
      hang,
      ho,
      hoBranch: hoStr && hoBranchStr ? parseInt(hoBranchStr, 10) : undefined,
      joCode,
      displayArticle,
      claimTitle,
      titleBeforeUnit: titledUnit || undefined,
      claimText,
      ...guessed,
    })
    // 같은 조의 항·호 나열("제1항 및 제2항", "제1호, 제2호"). 다음 인용의 역추적은 나열 끝 뒤부터
    for (const t of enumerationTail(text, end, { hang, ho })) {
      add({ raw: text.slice(end, t.end).trim(), lawName, jo, joBranch, hang: t.hang, ho: t.ho, hoBranch: t.hoBranch, joCode, displayArticle, ...guessed })
      prevCitationEnd = t.end
      hang = t.hang
    }
    lastArticle = lawName ? { lawName, jo, joBranch, hang, end: prevCitationEnd, guess } : undefined
  }

  const readAnnex = (m: RegExpExecArray): void => {
    // 앞 조 인용(조 제목 괄호·항호 나열 포함) 안에 든 별표 표기는 따로 읽지 않는다
    if (m.index < prevCitationEnd) return
    // 표기와 그 뒤 나열("별표 1 및 3", "별지 제1호·제2호서식")
    const group = readAnnexGroup(text, m)
    const lawName = lawNameAt(m.index, prevCitationEnd, true, group.openParen)
    // 번호 없는 "별표"·"서식" 없는 "별지 제9호" 는 법령명을 알 때만 인용이다("별표를 확인한 뒤 채워 주세요" 는 인용이 아니다)
    if (group.needsLaw && !lawName) return
    prevCitationEnd = group.end
    prevLawName = lawName
    prevGuess = guess
    noteName(lawName, m.index)
    // 괄호 제목·별표 안의 호·목은 마지막 번호의 것이다
    const after = text.slice(group.end, group.end + 60)
    const claim = extractClaimTitle(after)
    const claimTitle = claim && isAnnexTitle(claim) ? claim : undefined
    const inner = annexInnerAfter(after)
    const flags = { ...(guess ? { guessed: true } : {}), ...(SAYS_DELETED_REGEX.test(after) ? { saysDeleted: true } : {}) }
    annexParenEnd = group.end + annexParenLength(after)
    group.items.forEach((item, i) => {
      const key = `${(lawName || "_").toLowerCase()}::${group.kind}::${item.display}`
      if (annexSeen.has(key)) return
      annexSeen.add(key)
      const last = i === group.items.length - 1
      annexes.push({ lawName, kind: group.kind, ...item, ...(last && claimTitle ? { claimTitle } : {}), ...(last && inner ? { inner } : {}), ...flags })
    })
  }

  // 조 인용 맞춤은 순회 상태와 무관하다. 별표를 함께 읽을 때만 두 맞춤을 문서 순서로 섞는다
  const events: Array<{ m: RegExpExecArray; annex: boolean }> = []
  const inNames = articleInNameRanges(text)
  let m: RegExpExecArray | null
  ARTICLE_REGEX.lastIndex = 0
  while ((m = ARTICLE_REGEX.exec(text)) !== null) {
    const at = m.index
    if (!inNames.some(([from, to]) => at >= from && at < to)) events.push({ m, annex: false })
  }
  if (withAnnexes) {
    ANNEX_CITE_REGEX.lastIndex = 0
    while ((m = ANNEX_CITE_REGEX.exec(text)) !== null) events.push({ m, annex: true })
    events.sort((a, b) => a.m.index - b.m.index)
  }
  for (const e of events) {
    if (citations.length >= maxCitations) break
    if (e.annex) readAnnex(e.m)
    // 별표 뒤 괄호 안의 조는 그 별표의 근거 조문이다. 따로 읽으면 뒤에 나열한 별표가 법령명을 잃는다
    else if (e.m.index >= annexParenEnd) readArticle(e.m)
  }
  return { articles: citations, annexes }
}

// "20220325" → "2022-03-25". 형식 이상이면 원본 그대로.
function formatYmd(ymd?: string): string {
  if (!ymd || !/^\d{8}$/.test(ymd)) return ymd || ""
  return `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`
}

function formatCitationLabel(c: ParsedCitation, officialName?: string): string {
  const name = officialName || c.lawName || "(법령명 미지정)"
  let label = `${name} ${c.displayArticle}`
  if (c.hang) label += ` 제${c.hang}항`
  if (c.ho) label += ` ${hoLabel(c)}`
  return label
}

/** 인용된 법령명 하나를 법제처 법령으로 특정한 결과. 같은 법령명의 인용들이 이 결과를 공유한다. */
type LawResolution =
  | { kind: "no_candidates" }
  | { kind: "chosen"; law: LawInfo }
  | { kind: "repealed"; law: LawInfo }
  | { kind: "renamed"; old: LawInfo; current: HistoricalVersion; lastOld?: HistoricalVersion }
  | { kind: "not_found" }
  | { kind: "loose_only"; fallback: LawInfo }
  | { kind: "error"; message: string }
  // 법령이 아닌 규정(자치법규·행정규칙)
  | RuleLookup

async function resolveCitedLaw(
  apiClient: LawApiClient,
  lawName: string,
  history: (query: string) => Promise<LawInfo[] | undefined>,
  apiKey?: string,
  // 글에 적힌 이름이 이 정식 이름이고 lawName 은 그 뒷부분인가
  writtenAs?: (official: string) => boolean
): Promise<LawResolution> {
  // 1단계: 법령 검색 — findLaws가 관련도 정렬까지 처리 (민법→난민법 오매칭 방지)
  // 앞 수식어가 남은 캡처("절도죄는 형법")도 후보를 순차 축약하며 실제 법령명을 찾는다.
  // 후보가 하나도 없으면(접미사뿐인 캡처, #70) 검색을 시도하지 않는다 — 시도하면 무관 법령이
  // 물려오고, 검색 결과가 0이면 ✗ NOT_FOUND 로 낙인돼 '법령명 미상'이 '환각'으로 오보된다.
  // 꼬리 후보 중 첫 어절이 "관한·대한·및" 류면 법령명의 앞머리가 될 수 없다("관한 법률"·"및 안전관리에 관한 법률").
  // 이런 후보는 어떤 검색에도 무언가를 물어와 지어낸 법령 한 건에 업스트림 12회를 태웠다(2026-09-28 성능 감사).
  // 원문 전체 후보(첫 번째)는 거르지 않는다 — 「국가를 당사자로 하는 소송에 관한 법률」처럼 첫 어절이 조사로 끝나는 법령이 있다.
  const candidates = lawNameCandidates(lawName).filter((c, i) => i === 0 || !FRAGMENT_HEAD_RE.test(c))
  if (candidates.length === 0) return { kind: "no_candidates" }
  try {
    // searchDisplay=100: "상법"처럼 짧은 법령명이 부분매칭에 밀려 기본 20건에 안 들어올 때 대비
    const search = (cand: string) => findLaws(apiClient, cand, apiKey, 5, 100)
    // 원문 그대로(첫 후보)부터. 깨끗한 법령명은 여기서 끝난다
    const first = await search(candidates[0])
    // 잡은 이름이 글에 적힌 더 긴 법령명의 뒷부분이면 그 법령이다. "과학기술분야 정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률" 은 앞이 잘려도 다른 법령의
    // 온전한 이름이 되고, "임업ㆍ산림 공익기능 증진을 위한 …" 의 뒷부분은 "수산업ㆍ어촌 공익기능 …" 과도 같다. 위 검색의 나머지 결과까지 본다
    const longer = writtenAs && first.length > 0 ? (await findLaws(apiClient, candidates[0], apiKey, 100, 100)).find((l) => writtenAs(l.lawName)) : undefined
    if (longer) return { kind: "chosen", law: longer }
    if (first.length > 0 && looseMatchLawName(candidates[0], first[0].lawName)) return { kind: "chosen", law: first[0] }
    // 나머지는 짧은 후보부터 보고 법령명을 품을 수 없는 더 긴 후보는 건너뛴다(#244 b d069, lib/law-name-search).
    // 고르는 순서는 종전과 같다: 긴 후보부터 처음 맞는 것. 아무것도 맞지 않으면 결과가 있는 가장 긴 후보의 1위를 ⚠ 안내에 쓴다
    const found = await searchShortFirst(candidates, 1, search)
    found[0] = first
    const hit = found.findIndex((r, i) => !!r?.length && looseMatchLawName(candidates[i], r[0].lawName))
    if (hit >= 0) return { kind: "chosen", law: found[hit]![0] }
    // 현행(target=law)에서 이 법령을 특정하지 못함 → 폐지된 법령인지 연혁(eflaw)에서 확인.
    // '지어낸 인용(환각)'과 '실존했으나 폐지된 법령'을 구분(존재≠생존).
    //
    // 가까운 이름(fallback) 유무와 무관하게 확인한다. 후보 축약이 만드는 꼬리 후보('기본법',
    // '관한 법률')는 어떤 문서에서든 무언가를 물어와 fallback을 세우므로, fallback을
    // 조건으로 걸면 다어절 폐지 법령이 ⌛ 대신 ⚠로 강등된다(pickRepealed가 완전일치·
    // 접두만 허용해 꼬리 후보가 엉뚱한 폐지본을 물어올 여지는 없다).
    // 현행 검색과 같이 짧은 후보부터 보고 더 긴 후보를 건너뛴다. 같은 후보의 연혁 검색은 호출 안에서 한 번만 한다(history). 앞 후보를 우선한다.
    const histories = await searchShortFirst(candidates, 0, history)
    const repealed = histories.map((rows, i) => rows && pickRepealed(rows, candidates[i])).find(Boolean)
    if (repealed) return (await renamedLineage(apiClient, repealed, apiKey)) ?? { kind: "repealed", law: repealed }
    // ⚠ 안내에 쓸 법령. 검색 1위는 가나다순이라 "체육시설의 설치 및 이용에 관한 법률" 에 "가축분뇨의 …" 를 들었다. 글의 이름과 낱말이 가장 많이 같은 것을 고른다
    const near = (await Promise.all(candidates.filter((_, i) => found[i]?.length).map((c) => findLaws(apiClient, c, apiKey, 100, 100)))).flat()
    const fallback = closestLaw(near, candidates[0])
    return fallback ? { kind: "loose_only", fallback } : { kind: "not_found" }
  } catch (e) {
    throwIfRequestCancelled()
    return { kind: "error", message: e instanceof Error ? e.message : String(e) }
  }
}

/** 이름의 낱말을 가장 많이 품은 법령. 같으면 앞의 것 */
function closestLaw(laws: LawInfo[], name: string): LawInfo | undefined {
  const words = name.split(/[\s·ㆍ‧•・,]+/).filter(Boolean)
  const score = (l: LawInfo) => words.filter((w) => nameKey(l.lawName).includes(w)).length
  let best: LawInfo | undefined
  let top = -1
  for (const l of laws) {
    const n = score(l)
    if (n > top) [best, top] = [l, n]
  }
  return best
}

/** 인용한 이름을 법령, 자치법규, 행정규칙 차례로 찾는다 */
async function resolveCitedName(
  apiClient: LawApiClient,
  text: string,
  lawName: string,
  history: (query: string) => Promise<LawInfo[] | undefined>,
  apiKey?: string
): Promise<LawResolution> {
  // 낫표·겹낫표·겹꺾쇠로 감싼 이름은 그 자체가 전부라 앞 낱말을 떼어 보지 않는다
  const quoted = isQuotedInText(text, lawName)
  const names = quoted ? [lawName] : lawNameCandidates(lawName).filter((c, i) => i === 0 || !FRAGMENT_HEAD_RE.test(c))
  const findRule = () => findRuleSafely(apiClient, names, quoted, apiKey)
  // 법령 이름 하나로 정해지지 않으면, 낱말을 떼며 법령을 더 찾기 전에 본다
  const ruleFirst = names.length > 0 && (isRuleFirstName(names[0]) || (quoted && isRuleName(lawName) && !(await identifiedByFirstCandidate(apiClient, lawName, apiKey))))
  const early = ruleFirst ? await findRule() : undefined
  if (early && (early.kind === "rule" || isRuleOnlyName(lawName))) return early
  const r = await resolveCitedLaw(apiClient, lawName, history, apiKey, quoted ? undefined : (official) => capturedTailOf(text, lawName, official))
  if (r.kind !== "loose_only" && r.kind !== "not_found") return r
  const rule = early ?? await findRule()
  if (rule?.kind === "rule") return rule
  if (!rule) return r
  // 낱말이 흩어져 맞은 법령("취업규칙" → "유해ㆍ위험작업의 취업 제한에 관한 규칙")은 가까운 이름이 아니다
  if (r.kind === "loose_only") return nameKey(r.fallback.lawName).includes(nameKey(names[names.length - 1])) ? r : rule
  // "…에 관한 규칙" 처럼 부령·대통령령 꼴 이름이 어디에도 없으면 없는 법령이다. "취업규칙"·"○○공단 인사규정" 은 기관 내부 규정이라 단정하지 않는다
  return /에\s*관한\s*(?:규칙|규정)$/.test(lawName) ? r : rule
}

/**
 * 연혁으로만 잡힌 법령이 폐지가 아니라 제명 변경인지 — 같은 법령ID 계보에 이름이 다른 현행이 있으면 개명이다.
 * 옛 이름 인용(「화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률」)을 "폐지된 법령"으로 답하면 후속 법령을 찾아 헤매게 된다.
 * 계보 조회 실패는 종전 "폐지" 판정으로 둔다.
 */
async function renamedLineage(apiClient: LawApiClient, old: LawInfo, apiKey?: string): Promise<LawResolution | undefined> {
  if (!old.lawId) return undefined
  try {
    const { versions } = await fetchLineageVersions(apiClient, old.lawId, apiKey)
    const today = todayKst()
    const current = versionInForce(versions, today)   // 폐지됐으면 undefined — 그때는 종전대로 "폐지"
    if (!current || sameLawName(current.lawNm, old.lawName)) return undefined
    const lastOld = versions.find(v => sameLawName(v.lawNm, old.lawName) && v.efYd <= today)
    return { kind: "renamed", old, current, lastOld }
  } catch (error) {
    rethrowIfFatal(error)
    return undefined
  }
}

/** 조문 범위 힌트 " (존재 범위: 제N조~제M조)". 장식 정보라 실패는 빈 문자열로 둔다(판정을 바꾸지 않는다). */
async function articleRangeHint(apiClient: LawApiClient, mst: string, apiKey?: string): Promise<string> {
  try {
    const fullJson = JSON.parse(await apiClient.getLawText({ mst, apiKey }))
    const fullRaw = fullJson?.법령?.조문?.조문단위
    const fullUnits = toArray<any>(fullRaw)
    const nums = fullUnits
      .filter((u: any) => u.조문여부 === "조문" && u.조문번호)
      .map((u: any) => parseInt(u.조문번호, 10))
      .filter((n: number) => !isNaN(n))
    if (nums.length > 0) {
      return ` (존재 범위: 제${Math.min(...nums)}조~제${Math.max(...nums)}조)`
    }
  } catch { throwIfRequestCancelled() }
  return ""
}

/**
 * 한 번의 verify_citations 호출 안에서 공유하는 조회 메모 (2026-09-23 리뷰 B#3).
 * 같은 법령을 여러 번 인용한 문서가 흔하다("민법 제750조, 민법 제751조 …"). 인용마다 법령 확인과
 * 전문 조회(범위 힌트)를 따로 하면 같은 업스트림 요청이 인용 수만큼 반복돼 요청 예산이 먼저 바닥난다.
 */
interface VerifyMemo {
  resolveLaw(lawName: string): Promise<LawResolution>
  rangeHint(mst: string): Promise<string>
  /** 별표·서식 목록. 법령마다 한 번만 받는다(#244) */
  annexIndex(mst: string): Promise<AnnexEntry[]>
}

/**
 * 별표·서식 목록은 법령 본문(target=law, MST)의 별표단위다. 별표 검색 색인(licbyl)은 개정으로 생긴 별표를 늦게 싣는다(#77).
 * 본문에 별표 내용까지 들어 있어 크다(의료법 시행규칙 1.3 MB, 식품위생법 시행규칙 1.8 MB). 목록만 6시간 둔다(annex-canonical 의 별표단위와 같다)
 */
async function loadAnnexIndex(apiClient: LawApiClient, mst: string, apiKey?: string): Promise<AnnexEntry[]> {
  const cacheKey = `annexindex:${mst}`
  const cached = lawCache.get<AnnexEntry[]>(cacheKey)
  if (cached) return cached
  const index = parseAnnexIndex(await apiClient.getLawText({ mst, apiKey }))
  lawCache.set(cacheKey, index, 6 * 60 * 60 * 1000)
  return index
}

function createVerifyMemo(apiClient: LawApiClient, text: string, apiKey?: string): VerifyMemo {
  const laws = new Map<string, Promise<LawResolution>>()
  const ranges = new Map<string, Promise<string>>()
  const annexIndexes = new Map<string, Promise<AnnexEntry[]>>()
  // 연혁 검색은 법령명 사이에 같은 꼬리 후보("공유재산법 시행령")가 겹친다
  const histories = new Map<string, Promise<LawInfo[] | undefined>>()
  const history = (query: string) => {
    let p = histories.get(query)
    if (!p) {
      p = searchLawHistory(apiClient, query, apiKey)
      histories.set(query, p)
    }
    return p
  }
  return {
    resolveLaw(lawName) {
      let p = laws.get(lawName)
      if (!p) {
        p = resolveCitedName(apiClient, text, lawName, history, apiKey)
        laws.set(lawName, p)
      }
      return p
    },
    rangeHint(mst) {
      let p = ranges.get(mst)
      if (!p) {
        p = articleRangeHint(apiClient, mst, apiKey)
        ranges.set(mst, p)
      }
      return p
    },
    annexIndex(mst) {
      let p = annexIndexes.get(mst)
      if (!p) {
        p = loadAnnexIndex(apiClient, mst, apiKey)
        annexIndexes.set(mst, p)
      }
      return p
    },
  }
}

/**
 * 인용 검증 동시 실행 상한 (2026-09-23 리뷰 B#3).
 * 전건을 Promise.all 로 한꺼번에 띄우면 모든 인용의 재시도 사다리가 나란히 진행하다가 요청 예산이
 * 바닥나는 순간 전부가 함께 실패한다(실측 재현: 같은 법령 인용 12건 이상이면 ✓ 0건). 풀로 돌리면
 * 앞선 인용은 끝까지 검증되고 예산 초과는 뒤쪽 일부에만 남는다. 업스트림 예의도 같은 방향이다.
 */
// 4 로 두면 업스트림이 느릴 때(왕복 2초) 인용 30건이 20초가 걸렸다. 법령명 메모로 중복 검색은 이미 없으므로
// 8 이면 호출 수는 같고 대기만 절반이다(2026-09-23 독립 리뷰).
const VERIFY_CONCURRENCY = 8

async function mapWithConcurrency<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      throwIfRequestCancelled()
      const index = next++
      results[index] = await fn(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

/**
 * 원문 그대로의 법령명(첫 후보) 현행 검색 한 번으로 특정되는가. 검증 순서만 정한다 — 판정은 resolveCitedLaw 가
 * 같은 검색으로 다시 내리고, 요청 안에서는 findLaws 메모가 그 검색을 공유해 업스트림을 다시 치지 않는다.
 * 그래서 실패(예산 소진 포함)도 여기서는 "특정 안 됨"으로만 두고, 실패 문구는 판정 단계가 붙인다.
 */
async function identifiedByFirstCandidate(apiClient: LawApiClient, lawName: string, apiKey?: string): Promise<boolean> {
  const first = lawNameCandidates(lawName)[0]
  if (!first || isRuleFirstName(first)) return false
  try {
    const results = await findLaws(apiClient, first, apiKey, 5, 100)
    return results.length > 0 && looseMatchLawName(first, results[0].lawName)
  } catch {
    throwIfRequestCancelled()
    return false
  }
}

/**
 * 현행 검색 첫 후보로 바로 특정되는 법령의 인용부터 검증한다. 결과는 문서 순서 그대로 돌려준다.
 * 지어낸 다어절 법령명은 후보 축약·연혁 탐색으로 법령명당 업스트림을 8회 안팎 쓴다. 문서 순서대로 돌리면 그 탐색이
 * 요청 예산(48회)을 먼저 태워 뒤의 실재 인용이 "조문 조회 실패"로 남았다(2026-10-01 감사 재현: 지어낸 법령 8건 + 민법 2건 → ✓0).
 * 후보 수 상한은 쓰지 않았다: 2개로 묶으면 실재 법령이 셋째 후보인 "이혼시 재산분할은 민법"이 ⚠로 떨어지고, 3개로는 감사 재현을 못 막는다.
 */
async function verifyInPriorityOrder(
  apiClient: LawApiClient,
  citations: ParsedCitation[],
  memo: VerifyMemo,
  apiKey?: string
): Promise<string[]> {
  const names = [...new Set(citations.flatMap((c) => (c.lawName ? [c.lawName] : [])))]
  const hits = await mapWithConcurrency(names, VERIFY_CONCURRENCY, (name) => identifiedByFirstCandidate(apiClient, name, apiKey))
  const identified = new Set(names.filter((_, i) => hits[i]))
  const rank = (c: ParsedCitation) => (c.lawName && identified.has(c.lawName) ? 0 : 1)
  const order = citations.map((_, i) => i).sort((a, b) => rank(citations[a]) - rank(citations[b]))
  const results = new Array<string>(citations.length)
  await mapWithConcurrency(order, VERIFY_CONCURRENCY, async (i) => {
    results[i] = weighAgainstText(citations[i], await verifyOne(apiClient, citations[i], memo, apiKey))
  })
  return results
}

/**
 * 원문 표기를 보고 ✗ 를 고친다. 가리키는 법령을 추정한 인용은 없다고 단정하지 않고(⚠), 원문이 스스로 삭제라고 적은 조·항·호는 맞는 말이다(✓).
 * ✗ 한 줄이면 답 전체가 [HALLUCINATION_DETECTED] 가 된다
 */
function weighAgainstText(cite: { guessed?: boolean; claimText?: string }, line: string): string {
  if (!line.startsWith("✗")) return line
  if (line.includes("[DELETED]") && SAYS_DELETED_REGEX.test(cite.claimText ?? "")) {
    return `✓${line.slice(1).replace("[DELETED] ", "").replace(/ 현행 법령에 없는 .*$/, "")} 원문의 삭제 표기와 같음`
  }
  if (!cite.guessed) return line
  return `⚠${line.slice(1).replace(/\[[A-Z_]+\] /, "")}. 줄임말이나 '이 조례' 같은 말이 가리키는 법령을 글에서 추정한 결과임 (다른 법령이면 그 이름을 적을 것)`
}

async function verifyOne(
  apiClient: LawApiClient,
  cite: ParsedCitation,
  memo: VerifyMemo,
  apiKey?: string
): Promise<string> {
  const inputLabel = formatCitationLabel(cite)

  if (!cite.lawName) {
    return `⚠ ${inputLabel} — 법령명 추출 실패 (앞 문맥에 법령명 명시 필요)`
  }

  const resolution = await memo.resolveLaw(cite.lawName)
  if (resolution.kind === "no_candidates") {
    return `⚠ ${inputLabel} — 법령명 불명확 ('${cite.lawName}'은(는) 법령명으로 특정할 수 없음. 앞 문맥에 법령명 명시 필요)`
  }
  if (resolution.kind === "error") {
    return `⚠ ${inputLabel} — 법령 검색 실패: ${resolution.message}`
  }
  if (resolution.kind === "repealed") {
    const repealed = resolution.law
    const d = formatYmd(repealed.effectiveDate)
    return `⌛ ${formatCitationLabel(cite, repealed.lawName)} — [REPEALED] 「${repealed.lawName}」은(는) 폐지된 법령입니다(연혁${d ? `, 최종시행 ${d}` : ""}). 실존했으나 현행 법령이 아님 — 후속·대체 법령 확인 필요`
  }
  if (resolution.kind === "renamed") {
    return verifyRenamed(apiClient, cite, resolution, apiKey)
  }
  if (resolution.kind === "not_found") {
    return `✗ ${inputLabel} — [NOT_FOUND] 법제처 DB에 해당 법령 없음 (법령명 오탈자 또는 존재하지 않는 법령)`
  }
  if (resolution.kind === "rule_miss") return `${resolution.absent ? "✗" : "⚠"} ${inputLabel}. ${resolution.absent ? "[NOT_FOUND] " : ""}${resolution.reason}`
  if (resolution.kind === "rule") return judgeRule(cite, resolution.rule)
  if (resolution.kind === "loose_only") {
    return `⚠ ${inputLabel} — 법제처 검색은 '${resolution.fallback.lawName}'(으)로만 매칭됨. 법령명 정확성 재확인 필요`
  }
  const chosen = resolution.law

  if (!chosen?.mst) return `⚠ ${inputLabel} — MST 추출 실패`

  // 2단계: 해당 조문 조회 (raw JSON 필요 — getLawText tool 대신 apiClient 직접)
  try {
    const jsonText = await apiClient.getLawText({ mst: chosen.mst, jo: cite.joCode, apiKey })
    const json = JSON.parse(jsonText)
    const rawUnits = json?.법령?.조문?.조문단위
    const units = toArray<any>(rawUnits)
    // JO 파라미터가 무시된 열화 응답(#64)에서 첫 조문(제1조 등)을 요청 조문으로 오인하면
    // 없는 조문 인용이 ✓ 실존으로 통과한다 — applicable-law.extractJoText와 같은 가드
    const found = units.find((u: any) => {
      if (u.조문여부 !== "조문") return false
      const num = parseInt(String(u.조문번호 ?? ""), 10)
      const branch = parseInt(String(u.조문가지번호 ?? "0"), 10) || 0
      return num === cite.jo && branch === (cite.joBranch || 0)
    })

    if (!found) {
      // 전체 조회로 범위 힌트 (같은 법령의 없는 조문이 여럿이어도 전문은 한 번만 받는다)
      const rangeHint = await memo.rangeHint(chosen.mst)
      return `✗ ${formatCitationLabel(cite, chosen.lawName)} — [NOT_FOUND] 해당 조문 없음${rangeHint}`
    }

    return judgeArticle(cite, chosen.lawName, found)
  } catch (e) {
    return `⚠ ${formatCitationLabel(cite, chosen.lawName)} — 조문 조회 실패: ${e instanceof Error ? e.message : String(e)}`
  }
}

/** 자치법규·행정규칙의 조 인용 */
function judgeRule(cite: ParsedCitation, rule: RuleBook): string {
  const found = rule.article(cite.jo, cite.joBranch)
  const label = `${rule.name} ${cite.displayArticle}`
  const moved = String(found?.조문제목 ?? "").match(/^제\s*\d+\s*조(?:\s*의\s*\d+)?(?=(?:으)?로\s*이동$)/)?.[0]
  if (moved) return `⚠ ${label}. ${moved}로 옮긴 조문. 번호를 고칠 것 · ${rule.label}`
  if (found) return `${judgeArticle(cite, rule.name, found)} · ${rule.label}`
  if (!rule.lastJo) return `⚠ ${label}. 조로 나뉘지 않은 규정이라 확인하지 못함 · ${rule.label}`
  return rule.lacks(cite.jo, cite.joBranch)
    ? `✗ ${label}. [NOT_FOUND] 해당 조문 없음 (마지막 조: 제${rule.lastJo}조) · ${rule.label}`
    : `⚠ ${label}. 본문에서 해당 조를 가려내지 못함 · ${rule.label}`
}

/** 옛 법령명 인용 — 그 이름 시절 마지막 버전에서 조문을 확인하고 현행 명칭을 알린다. 번호 체계가 바뀌었을 수 있어 ✓ 대신 ⚠ */
async function verifyRenamed(
  apiClient: LawApiClient,
  cite: ParsedCitation,
  r: Extract<LawResolution, { kind: "renamed" }>,
  apiKey?: string,
): Promise<string> {
  const label = formatCitationLabel(cite, r.old.lawName)
  const head = `⚠ ${label} — [RENAMED] 옛 법령명입니다. 제명이 바뀌어 현행은 「${r.current.lawNm}」(법령ID ${r.old.lawId})`
  if (!r.lastOld) return `${head}. 옛 이름 시절 조문은 확인하지 못했습니다`
  const when = formatYmd(r.lastOld.efYd)
  try {
    const json = JSON.parse(await apiClient.getLawText({ mst: r.lastOld.mst, jo: cite.joCode, efYd: r.lastOld.efYd, apiKey }))
    const found = toArray<any>(json?.법령?.조문?.조문단위).find((u: any) =>
      u.조문여부 === "조문" && parseInt(String(u.조문번호 ?? ""), 10) === cite.jo &&
      (parseInt(String(u.조문가지번호 ?? "0"), 10) || 0) === (cite.joBranch || 0))
    const status = found
      ? `옛 이름 시절 마지막 버전(시행 ${when})에 ${cite.displayArticle}${found.조문제목 ? `(${found.조문제목})` : ""} 실존`
      : `옛 이름 시절 마지막 버전(시행 ${when})에 ${cite.displayArticle} 없음 — 그보다 이전 버전의 조문일 수 있음`
    return `${head}. ${status}. 조문 번호는 그 뒤 개정으로 바뀌었을 수 있어 현행 인용은 「${r.current.lawNm}」 기준으로 다시 확인`
  } catch (error) {
    // 취소만 올린다. 예산 소진은 이 인용만의 실패다 — 올리면 이미 검증한 인용까지 응답 전체가 예산 오류 하나로 바뀌었다
    // (2026-10-01 감사 재현). 일반 인용의 "조문 조회 실패"와 같은 취급
    if (getRequestSignal()?.aborted) throw error
    return `${head}. 옛 이름 시절(시행 ${when}) 조문 조회 실패: ${error instanceof Error ? error.message : String(error)}`
  }
}

/**
 * 별표·서식 인용 한 건(#244). 법령을 못 정하거나 목록을 못 받으면 ⚠ 로만 낸다: 별표가 없다고 단정할 근거가 없다.
 * 법령 특정은 조 인용과 같은 메모를 쓴다(같은 법령명이면 다시 검색하지 않는다)
 */
async function verifyAnnexOne(cite: AnnexCitation, memo: VerifyMemo): Promise<string> {
  const line = await annexVerdict(cite, memo)
  // 범위("별표 1부터 3까지")는 적힌 두 끝만 읽는다. 가운데 번호를 본 것처럼 쓰지 않는다
  return cite.range ? `${line} · ${cite.range} 가운데 번호는 보지 않음` : line
}

async function annexVerdict(cite: AnnexCitation, memo: VerifyMemo): Promise<string> {
  const label = `${cite.lawName ?? "(법령명 미지정)"} ${cite.display}`
  if (cite.hyphen !== undefined) {
    return `⚠ ${label}. 가지번호인지 범위인지 알 수 없는 표기라 확인하지 않음 (가지번호면 '${annexDisplay(cite.kind, cite.main, cite.hyphen)}'처럼 적을 것)`
  }
  if (!cite.lawName) return `⚠ ${label}. 법령명 추출 실패 (앞 문맥에 법령명 명시 필요)`
  const r = await memo.resolveLaw(cite.lawName)
  switch (r.kind) {
    case "no_candidates":
      return `⚠ ${label}. 법령명 불명확 ('${cite.lawName}'은(는) 법령명으로 특정할 수 없음. 앞 문맥에 법령명 명시 필요)`
    case "error":
      return `⚠ ${label}. 법령 검색 실패: ${r.message}`
    case "not_found":
      return `⚠ ${label}. 법제처 검색으로 법령을 특정하지 못해 별표를 확인하지 않음 (법령명 확인 필요)`
    case "rule_miss":
      return `⚠ ${label}. ${r.reason}`
    case "rule": {
      const name = `${r.rule.name} ${cite.display}`
      if (!r.rule.annexTitles) return `⚠ ${name}. 행정규칙 자료에는 별표 번호가 없어 확인하지 못함 · ${r.rule.label}`
      const hit = r.rule.annexTitles.find((t) => annexTitleIs(t, cite))
      return hit ? `✓ ${name} 실존 (${hit}) · ${r.rule.label}` : `⚠ ${name}. 별표·서식 목록에서 찾지 못함 · ${r.rule.label}`
    }
    case "loose_only":
      return `⚠ ${label}. 법제처 검색은 '${r.fallback.lawName}'(으)로만 매칭됨. 법령명을 확인한 뒤 다시 볼 것`
    case "repealed": {
      const d = formatYmd(r.law.effectiveDate)
      return `⌛ ${r.law.lawName} ${cite.display}. [REPEALED] ${r.law.lawName}은(는) 폐지된 법령입니다(연혁${d ? `, 최종시행 ${d}` : ""}). 실존했으나 현행 법령이 아님. 후속·대체 법령의 별표를 확인할 것`
    }
    case "renamed":
      return `⚠ ${r.old.lawName} ${cite.display}. [RENAMED] 옛 법령명입니다. 제명이 바뀌어 현행은 ${r.current.lawNm}. 별표 번호는 현행 법령 기준으로 다시 확인할 것`
  }
  const law = r.law
  if (!law.mst) return `⚠ ${label}. MST 추출 실패`
  try {
    return judgeAnnexCitation(cite, law.lawName, await memo.annexIndex(law.mst))
  } catch (e) {
    throwIfRequestCancelled()
    if (e instanceof AnnexIndexShapeError) return `⚠ ${law.lawName} ${cite.display}. 별표 목록 확인 실패 (API 응답 형식 이상)`
    return `⚠ ${law.lawName} ${cite.display}. 별표 목록 조회 실패: ${e instanceof Error ? e.message : String(e)}`
  }
}

export async function verifyCitations(
  apiClient: LawApiClient,
  input: VerifyCitationsInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    throwIfRequestCancelled()
    const maxCitations = input.maxCitations ?? 15
    const statute = statuteOf(input.text)
    const allCitations = parseCitations(input.text, Infinity, statute)
    const citations = allCitations.slice(0, maxCitations)
    const skipped = allCitations.length - citations.length
    // 별표·서식 인용은 조 인용 다음 차례로 확인 상한의 남은 몫을 쓴다. 조 인용의 검증·순서는 별표가 있어도 그대로다(#244)
    const allAnnexes = parseAnnexCitations(input.text, statute)
    const annexes = allAnnexes.slice(0, Math.max(0, maxCitations - citations.length))
    const annexSkipped = allAnnexes.length - annexes.length
    // 판례 인용은 법령 인용과 독립 축이다 — 사건번호를 추출조차 않으면 [HALLUCINATION_DETECTED]
    // 배너가 "전체 인용이 검증됐다"로 오독된다(#93).
    // 같은 법령명은 한 번만 특정하고, 인용은 상한 동시 실행으로 검증한다 (2026-09-23 리뷰 B#3)
    const memo = createVerifyMemo(apiClient, input.text, input.apiKey)
    const [[results, annexResults], cases] = await Promise.all([
      // 별표 목록(법령 본문)은 크다. 조 인용 검증을 마친 뒤에 받아 조 인용이 쓰던 조회 예산을 먼저 쓰지 않는다
      verifyInPriorityOrder(apiClient, citations, memo, input.apiKey).then(async (r) =>
        [r, await mapWithConcurrency(annexes, VERIFY_CONCURRENCY, async (c) => weighAgainstText(c, await verifyAnnexOne(c, memo)))] as const),
      verifyCaseCitations(apiClient, input.text, input.apiKey),
    ])
    throwIfRequestCancelled()

    if (citations.length === 0 && allAnnexes.length === 0 && cases.total === 0) {
      return {
        content: [{
          type: "text",
          text: "[NO_CITATIONS_FOUND] 입력 텍스트에서 조문·판례 인용이 발견되지 않았습니다.\n\n지원 패턴: '민법 제750조', '상법 제401조의2 제2항 제3호', 사건번호 '2013다61381'. 법령명이 빠진 단독 '제N조' 인용은 앞 문맥에서 법령명을 추출하려고 시도합니다.\n\n⚠️ 이 결과는 '검증 성공'이 아니라 '검증할 인용이 없음'입니다. 인용을 포함한 텍스트로 재요청하세요.",
        }],
      }
    }

    const okCount = results.filter((r) => r.startsWith("✓")).length
    const failCount = results.filter((r) => r.startsWith("✗")).length
    const warnCount = results.filter((r) => r.startsWith("⚠")).length
    const repealedCount = results.filter((r) => r.startsWith("⌛")).length
    const annexCount = (mark: string) => annexResults.filter((r) => r.startsWith(mark)).length
    const annexFail = annexCount("✗")
    const annexWarn = annexCount("⚠")
    const annexRepealed = annexCount("⌛")

    // 환각을 찾으면 isError=true: CLI 종료 코드가 이 값을 쓴다. MCP 응답에서는 registerTools 가 빼고 라벨로 알린다.
    // 폐지 법령(⌛)은 실존했으므로 환각이 아님 — failCount에 포함되지 않는다.
    const hasHallucination = failCount > 0 || annexFail > 0 || cases.fail > 0

    const headerMarker = hasHallucination
      ? "[HALLUCINATION_DETECTED] "
      : repealedCount + annexRepealed > 0 ? "[REPEALED_REFERENCE] "
        : (warnCount > 0 || annexWarn > 0 || cases.unknown > 0 || skipped > 0 || annexSkipped > 0 || cases.skipped > 0) ? "[PARTIAL_VERIFIED] " : "[VERIFIED] "
    let output = `${headerMarker}== 인용 검증 결과 ==\n`
    output += `법령 인용 ${allCitations.length}건 | ✓ ${okCount} 실존 | ✗ ${failCount} 오류 | ⌛ ${repealedCount} 폐지 | ⚠ ${warnCount} 확인필요${skipped > 0 ? ` | ⊘ ${skipped} 미검증` : ""}\n`
    if (allAnnexes.length > 0) {
      output += `별표·서식 인용 ${allAnnexes.length}건 | ✓ ${annexCount("✓")} 실존 | ✗ ${annexFail} 오류 | ⌛ ${annexRepealed} 폐지 | ⚠ ${annexWarn} 확인필요${annexSkipped > 0 ? ` | ⊘ ${annexSkipped} 미검증` : ""}\n`
    }
    output += `판례 인용 ${cases.total + cases.skipped}건 | ✓ ${cases.ok} 실존 | ✗ ${cases.fail} 실존불가 | ⚠ ${cases.unknown} 미확인${cases.skipped > 0 ? ` | ⊘ ${cases.skipped} 미검증` : ""}\n\n`
    if (results.length > 0) output += `▶ 법령 인용\n`
    for (const line of results) {
      output += `${line}\n`
    }
    if (skipped > 0) {
      output += `⚠ 법령 인용 ${skipped}건은 확인 상한(${maxCitations}건)을 넘어 검증하지 않았습니다 — 미검증입니다.\n`
    }
    if (allAnnexes.length > 0) {
      output += `${results.length > 0 || skipped > 0 ? "\n" : ""}▶ 별표·서식 인용\n`
      for (const line of annexResults) output += `${line}\n`
      if (annexSkipped > 0) {
        output += `⚠ 별표·서식 인용 ${annexSkipped}건은 확인 상한(${maxCitations}건)을 넘어 검증하지 않았습니다. 미검증입니다.\n`
      }
    }
    if (cases.lines.length > 0) {
      output += `${results.length > 0 || allAnnexes.length > 0 ? "\n" : ""}▶ 판례 인용\n`
      for (const line of cases.lines) {
        output += `${line}\n`
      }
    }
    if (repealedCount + annexRepealed > 0) {
      output += `\n⌛ [REPEALED_REFERENCE] ${repealedCount + annexRepealed}건은 폐지된 법령(연혁) 인용입니다. 실존했던 법령이라 '환각'은 아니지만 현행이 아니므로, 후속·대체 법령으로 갱신이 필요한지 확인하세요.\n`
    }
    if (hasHallucination) {
      output += `\n⚠️ [HALLUCINATION_DETECTED] ${failCount + annexFail + cases.fail}건 인용이 법제처 DB에 실존하지 않거나 인용 내용(조문 제목)이 실제와 불일치합니다.\n`
      output += `   LLM이 지어낸 인용일 가능성이 높습니다. 원문을 수정하거나 사용자에게 '인용 오류'를 명시 보고하세요.\n`
      output += `   절대로 "검증 완료"로 답변하지 마세요.\n`
    }
    const renamedCount = results.filter((r) => r.includes("[RENAMED]")).length
    if (renamedCount > 0) {
      output += `\n⟳ [RENAMED_REFERENCE] ${renamedCount}건은 제명이 바뀐 법령의 옛 이름 인용입니다. 폐지가 아니라 같은 법령이 이름을 바꿨으니 현행 명칭으로 고치고, 조문 번호는 ${toolHint("applicable_law", "lawName, date")}로 시점별로 확인하세요.\n`
    }
    if (warnCount + annexWarn > renamedCount + annexResults.filter((r) => r.includes("[RENAMED]")).length) {
      output += `\n💡 ⚠ 항목은 법령명 불명확/부분 매칭/API 일시 실패 등. 법령명을 명시하거나 재시도하세요.\n`
    }
    if (cases.unknown > 0) {
      output += `\n💡 판례 '미확인'은 부존재가 아닙니다 — 법제처 수록 판례는 대법원 중심이라 하급심·미수록 판례는 검색되지 않습니다. 부존재로 단정하지 말고 search_decisions로 교차 확인하세요.\n`
    }

    return {
      content: [{ type: "text", text: truncateResponse(output) }],
      ...(hasHallucination ? { isError: true } : {}),
    }
  } catch (error) {
    return formatToolError(error, "verify_citations")
  }
}
