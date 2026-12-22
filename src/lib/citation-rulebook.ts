/**
 * 법령 검색(target=law)에 없는 규정의 인용: 자치법규(조례·규칙)와 행정규칙(훈령·예규·고시).
 * 법령 검색만 보고 실제로 있는 "서울특별시 광진구 주차장 설치 및 관리 조례 제3조" 를 지어낸 인용(✗)이라고 하던 것.
 * 이름이 같은 규정을 찾아 조·항·호를 본다. 두 자료 모두 본문이 글로 와서 항·호는 글에서 가려낸다
 */
import type { LawApiClient } from "./api-client.js"
import { adminRuleParsed, loadAdminRuleDoc } from "./admin-rule-doc.js"
import { findArticle } from "./admin-rule-jo.js"
import { CIRCLED_DIGITS } from "./article-parser.js"
import { hoMarkRe } from "./citation-ho.js"
import { rethrowIfFatal } from "./fatal-errors.js"
import { nameKey } from "./law-search.js"
import { extractTag, parseSearchXML, toArray } from "./xml-parser.js"

const ORDINANCE_RE = /조례(?:\s*시행\s*규칙)?$/
// 법령에는 없고 행정규칙에만 있는 이름 끝(현행 법령 5,655개 가운데 이렇게 끝나는 이름 0개, 2026-12-22)
const RULE_ONLY_RE = /(?:지침|고시|훈령|예규|요령)$/
// "○○법 시행규칙" 은 법령이다. 없으면 없는 법령이라고 한다
const RULE_RE = /(?:(?<!시행\s*)규칙|규정|기준|강령|준칙|세칙|통칙|규범)$/
// 시·도 이름은 다음 낱말과 붙여 쓴 이름도 있다("부산광역시동래구 사무위임 규칙", "강원특별자치도교육비특별회계 …")
const PROVINCE_RE = /^(?:[가-힣]{2,6}?(?:특별시|광역시|특별자치시|특별자치도)|(?:경기|강원|충청[남북]|전라[남북]|경상[남북]|제주)도)/
const CITY_RE = /^[가-힣]{1,4}[시군구](?:의회)?$/
// 줄여 적는 시·도 이름. 자치법규 이름은 정식 이름으로 시작해 "서울시 도시계획 조례" 는 검색 0건이다. 광주시는 경기도에도 있어 넣지 않는다
const REGION_ALIAS: Record<string, string> = {
  서울시: "서울특별시", 부산시: "부산광역시", 대구시: "대구광역시", 인천시: "인천광역시", 대전시: "대전광역시", 울산시: "울산광역시",
  세종시: "세종특별자치시", 강원도: "강원특별자치도", 전라북도: "전북특별자치도", 제주도: "제주특별자치도",
}
// 이름이 아니라 문장이 섞였다는 표시. 낫표 없이 적은 이름은 어디서 시작하는지 몰라 없는 이름이라고 단정할 때만 본다
const SENTENCE_WORD_RE = /[가-힣](?:[은는을를]|에게|에서|으로|까지|부터|하며|하고|따라)(?=\s)/

/** 법령 검색에 없는 이름(조례·지침·고시) */
export const isRuleOnlyName = (name: string): boolean => ORDINANCE_RE.test(name) || RULE_ONLY_RE.test(name)
/** 자치법규·행정규칙일 수 있는 이름 */
export const isRuleName = (name: string): boolean => isRuleOnlyName(name) || RULE_RE.test(name)
/**
 * 법령보다 자치법규·행정규칙을 먼저 볼 이름. 시·도로 시작하는 규칙은 거의 자치법규고(그렇게 시작하는 현행 규칙·규정 법령은 17개), "…기준"·"…세칙" 은 거의
 * 행정규칙이다(그렇게 끝나는 현행 법령은 9개). 거기 없으면 법령에서 찾는다
 */
export const isRuleFirstName = (name: string): boolean =>
  isRuleOnlyName(name) || /(?:기준|준칙|세칙|통칙|규범)$/.test(name) || (PROVINCE_RE.test(name.split(" ")[0]) && RULE_RE.test(name))

export interface RuleBook {
  /** "자치법규" · "행정규칙(개인정보보호위원회)" */
  label: string
  name: string
  /** 법령 본문의 조문단위와 같은 모양. 없는 조면 undefined */
  article(jo: number, joBranch?: number): any | undefined
  /** 조 번호 가운데 가장 큰 것. 조로 나뉘지 않은 규정은 0 */
  lastJo: number
  /** 그 조가 없다고 말할 수 있는가. 행정규칙은 본문 글에서 조를 가려낸 것이라 번호가 글에 보이면 단정하지 않는다 */
  lacks(jo: number, joBranch?: number): boolean
  /** 자치법규의 별표·서식 제목("[별표 1] 공영주차장 주차요금표"). 행정규칙 별표는 번호가 오지 않아 비워 둔다 */
  annexTitles?: string[]
}

/** 찾은 규정, 또는 못 정한 사유. absent 는 그 이름의 규정이 없다고 말할 수 있을 때다 */
export type RuleLookup = { kind: "rule"; rule: RuleBook } | { kind: "rule_miss"; reason: string; absent?: boolean }
const miss = (reason: string, absent = false): RuleLookup => ({ kind: "rule_miss", reason, ...(absent ? { absent } : {}) })

interface Row { id: string; name: string; org: string }

/**
 * names 는 인용한 이름과 앞 낱말을 떼어 본 이름들(긴 것부터), quoted 는 그 이름을 낫표로 감쌌는가.
 * 이름 끝이 자치법규·행정규칙 꼴이 아니면 undefined
 */
export async function findRule(apiClient: LawApiClient, names: string[], quoted: boolean, apiKey?: string): Promise<RuleLookup | undefined> {
  const regional = names.filter((n) => isRegion(n.split(" ")[0]))
  if (ORDINANCE_RE.test(names[0]) || (regional.length && RULE_RE.test(names[0]))) {
    return findOrdinance(apiClient, names[0], regional, (n) => quoted || (n === names[0] && !SENTENCE_WORD_RE.test(n)), apiKey)
  }
  return RULE_ONLY_RE.test(names[0]) || RULE_RE.test(names[0]) ? findAdminRule(apiClient, names, apiKey) : undefined
}

const isRegion = (word: string): boolean => PROVINCE_RE.test(word) || CITY_RE.test(word)

const ordinanceRows = (xml: string): Row[] => parseSearchXML(xml, "OrdinSearch", "law",
  (c) => ({ id: extractTag(c, "자치법규일련번호"), name: extractTag(c, "자치법규명"), org: extractTag(c, "지자체기관명") })).items

const severalOrgs = (orgs: Set<string>): RuleLookup =>
  miss(`같은 이름의 자치법규가 ${orgs.size}곳에 있어 정하지 못함 (${[...orgs].slice(0, 3).join(", ")}). 시·도 이름까지 적을 것`)

/** regional: whole 에서 앞 낱말을 떼어 지자체 이름으로 시작하는 후보(긴 것부터). 자치법규 검색은 낱말을 모두 품은 이름을 준다 */
async function findOrdinance(apiClient: LawApiClient, whole: string, regional: string[], certain: (name: string) => boolean, apiKey?: string): Promise<RuleLookup> {
  const search = async (query: string, nw?: "2") => ordinanceRows(await apiClient.searchOrdinance({ query, display: 100, nw, apiKey }))
  if (!regional.length) {
    // "양구군계약심의위원회의 …" 처럼 시·군 이름을 붙여 쓴 이름은 글자가 같을 때만 받는다
    const same = (await search(whole)).filter((r) => nameKey(r.name) === nameKey(whole))
    const orgs = new Set(same.map((r) => r.org))
    if (orgs.size > 1) return severalOrgs(orgs)
    if (same.length) return { kind: "rule", rule: await loadOrdinance(apiClient, same[0], apiKey) }
  }
  for (const cited of regional.slice(0, 3)) {
    let [first, ...rest] = cited.split(" ")
    let name = [REGION_ALIAS[first] ?? first, ...rest].join(" ")
    let org: string | undefined
    if (/도$/.test(first) && CITY_RE.test(rest[0] ?? "")) {
      // 시·군 자치법규 이름에는 도가 없다("경기도 수원시 주차장 조례" → "수원시 주차장 조례")
      org = `${REGION_ALIAS[first] ?? first} ${rest[0]}`
      ;[first, ...rest] = rest
      name = [first, ...rest].join(" ")
    }
    const city = CITY_RE.test(first) && !(first in REGION_ALIAS)
    const here = (r: Row) => org ? r.org === org : !city || r.org.split(" ").includes(first.replace(/의회$/, ""))
    // 이름 없이 "광진구 조례 제3조" 라고만 적었다
    if (rest.filter((w) => !CITY_RE.test(w)).every((w) => /^(?:조례|시행규칙|규칙|규정)$/.test(w))) break
    const key = nameKey(name)
    // "광진구 … 조례" 처럼 시·도를 뺀 이름은 정식 이름의 뒷부분이다. "중구"·"고성군" 처럼 여러 곳이면 정하지 않는다
    const named = (rows: Row[]) => {
      const same = rows.filter((r) => nameKey(r.name) === key && here(r))
      return same.length ? same : rows.filter((r) => city && nameKey(r.name).endsWith(key) && here(r))
    }
    const rows = await search(name)
    const hits = named(rows)
    const orgs = new Set(hits.map((r) => r.org))
    if (orgs.size > 1) return severalOrgs(orgs)
    if (hits.length) return { kind: "rule", rule: await loadOrdinance(apiClient, hits[0], apiKey) }
    // 인용한 낱말이 낱말째 든 이름, 그다음 짧은 이름("주차장 조례" → "주차장 설치 및 관리 조례", "주차장특별회계 …" 아님)
    const missing = (r: Row) => rest.filter((w) => !r.name.split(" ").includes(w)).length
    const near = rows.filter(here).sort((a, b) => missing(a) - missing(b) || a.name.length - b.name.length)[0]
    if (near) return miss(`자치법규 검색은 '${near.name}'(으)로만 매칭됨. 이름 확인 필요`)
    // "다시"·"연구" 같은 문장 낱말도 지자체 꼴이다. 그 이름의 지자체가 있을 때만 이 이름으로 본다
    if (city && !(await search(first)).some(here)) continue
    if (named(await search(name, "2")).length) return miss("현행 자치법규에는 없고 연혁에만 있음 (폐지되었거나 이름이 바뀜)")
    return miss("법제처 자치법규에 해당 이름 없음 (이름 오탈자 또는 존재하지 않는 자치법규)", certain(cited))
  }
  return miss("지방자치단체와 조례 이름을 함께 적지 않아 어느 자치법규인지 정하지 못함")
}

async function loadOrdinance(apiClient: LawApiClient, row: Row, apiKey?: string): Promise<RuleBook> {
  const body = JSON.parse(await apiClient.getOrdinance(row.id, undefined, apiKey))?.LawService
  const units = new Map<string, any>()
  for (const a of toArray<any>(body?.조문?.조)) {
    const code = String(toArray<any>(a?.조문번호)[0] ?? "")
    // 장·절 제목 줄은 조문여부가 N 이다
    if (a?.조문여부 === "N" || !/^\d{6}$/.test(code)) continue
    units.set(`${Number(code.slice(0, 4))}:${Number(code.slice(4))}`, articleUnit(String(a.조제목 ?? ""), String(a.조내용 ?? "")))
  }
  return {
    label: "자치법규",
    name: row.name,
    article: (jo, joBranch) => units.get(`${jo}:${joBranch ?? 0}`),
    lastJo: Math.max(0, ...[...units.keys()].map((k) => parseInt(k, 10))),
    lacks: () => true,
    annexTitles: toArray<any>(body?.별표?.별표단위).map((u) => String(u?.별표제목 ?? "").trim()).filter(Boolean),
  }
}

const adminRows = (xml: string): Row[] => parseSearchXML(xml, "AdmRulSearch", "admrul",
  (c) => ({ id: extractTag(c, "행정규칙일련번호"), name: extractTag(c, "행정규칙명"), org: extractTag(c, "소관부처명") })).items

async function findAdminRule(apiClient: LawApiClient, names: string[], apiKey?: string): Promise<RuleLookup> {
  for (const name of names.slice(0, 4)) {
    const rows = adminRows(await apiClient.searchAdminRule({ query: name, display: 100, apiKey })).filter((r) => nameKey(r.name) === nameKey(name))
    if (!rows.length) continue
    const orgs = [...new Set(rows.map((r) => r.org))]
    if (orgs.length > 1) return miss(`같은 이름의 행정규칙이 ${orgs.length}개 기관에 있어 정하지 못함 (${orgs.slice(0, 3).join(", ")})`)
    // "인사규정"·"복무규정" 은 회사·공단의 내부 규정일 때가 많다
    if (/^[가-힣]{2,6}$/.test(rows[0].name)) return miss(`${orgs[0]}에 같은 이름의 행정규칙이 있으나 기관 내부 규정일 수 있어 확인하지 않음`)
    const doc = await loadAdminRuleDoc(apiClient, rows[0].id, apiKey)
    const parsed = adminRuleParsed(doc)
    const joText = (jo: number, joBranch?: number) => `제${jo}조${joBranch ? `의${joBranch}` : ""}`
    return {
      kind: "rule",
      rule: {
        label: `행정규칙(${orgs[0]})`,
        name: rows[0].name,
        article: (jo, joBranch) => {
          const a = findArticle(parsed, joText(jo, joBranch))
          if (!a) return undefined
          // 조 앞의 절 제목 줄은 조 글이 아니다
          const text = a.lines.slice(Math.max(0, a.lines.indexOf(a.label))).join("\n")
          return articleUnit(a.label.match(/^제[\d-]+조(?:의\d+)?\s*[(（]([^)）]+)[)）]/)?.[1] ?? "", text)
        },
        lastJo: Math.max(0, ...parsed.articles.map((a) => a.ord[0])),
        lacks: (jo, joBranch) => !doc.articlesText.replace(/\s+/g, "").includes(joText(jo, joBranch)),
      },
    }
  }
  return miss("법령·행정규칙 검색에서 같은 이름을 찾지 못함 (기관 내부 규정은 법제처에 없음)")
}

/** 조회 실패는 못 정한 것으로 둔다. 예산 소진·취소는 올린다 */
export async function findRuleSafely(apiClient: LawApiClient, names: string[], quoted: boolean, apiKey?: string): Promise<RuleLookup | undefined> {
  try {
    return await findRule(apiClient, names, quoted, apiKey)
  } catch (e) {
    rethrowIfFatal(e)
    return miss(`자치법규·행정규칙 조회 실패: ${e instanceof Error ? e.message : String(e)}`)
  }
}

/** 자치법규 별표 제목("[별표 1] 공영주차장 주차요금표", "[별지 제3호의2서식] …", "별지제1호서식", "별표")이 인용한 별표인가. 별표번호 필드는 순번이라 쓰지 않는다 */
export function annexTitleIs(title: string, cite: { kind: "별표" | "서식"; main: number; sub: number }): boolean {
  const m = title.match(/^[\s[(<〔［【]*별(표|지)\s*(?:제\s*)?(\d+)?\s*호?(?:\s*의\s*(\d+))?/)
  return !!m && (m[1] === "표") === (cite.kind === "별표") && Number(m[2] ?? 0) === cite.main && Number(m[3] ?? 0) === cite.sub
}

const NOTE_RE = /<[^<>]*>/g
const DATE_RE = /\d{4}\s*\.\s*\d{1,2}\s*\.(?:\s*\d{1,2}\s*\.?)?/g

/**
 * 조 글 하나를 법령 조문단위와 같은 모양(항·호)으로. 자치법규 글은 줄바꿈 없이 "…한다.1. 가2. 나② …" 로 오므로 번호가 1씩 느는 자리로 가른다.
 * 호는 놓칠 수 있어 textual 로 표시한다(없는 호를 ✗ 로 단정하지 않는다)
 */
export function articleUnit(title: string, text: string): any {
  const body = text.replace(/<\s*삭제\s*([^<>]*)>/, "삭제 <$1>")
  // 개정 표시와 날짜의 점은 호 번호가 아니다
  const scan = body.replace(NOTE_RE, (m) => " ".repeat(m.length)).replace(DATE_RE, (m) => " ".repeat(m.length))
  const marks: number[] = []
  for (let n = 0, at = 0; n < CIRCLED_DIGITS.length; n++) {
    const p = scan.indexOf(CIRCLED_DIGITS[n], at)
    if (p < 0) break
    marks.push(p)
    at = p + 1
  }
  const head = body.slice(0, marks[0] ?? body.length)
  const hangs = marks.length
    ? marks.map((p, i) => ({ 항번호: CIRCLED_DIGITS[i], 항내용: body.slice(p, marks[i + 1] ?? body.length), 호: hoUnits(body, scan, p, marks[i + 1] ?? body.length), textual: true }))
    : [{ 호: hoUnits(body, scan, 0, body.length), textual: true }]
  return { 조문여부: "조문", 조문제목: title.trim() || undefined, 조문내용: head, 항: hangs.some((h) => "항번호" in h || h.호.length) ? hangs : undefined }
}

/** [from, to) 에서 "1. " → "1의2. " → "2. " 처럼 차례로 이어지는 호 */
function hoUnits(body: string, scan: string, from: number, to: number): any[] {
  const found: Array<{ n: number; b: number; at: number }> = []
  for (let at = from, n = 0, b = 0; ;) {
    const next = [[n + 1, 0], ...(n ? [[n, b ? b + 1 : 2]] : [])].map(([m, k]) => {
      const re = hoMarkRe(m, k)
      re.lastIndex = at
      const hit = re.exec(scan)
      return hit && hit.index < to ? { n: m, b: k, at: hit.index } : undefined
    }).filter((x) => x !== undefined).sort((x, y) => x.at - y.at)[0]
    if (!next) break
    found.push(next)
    ;({ n, b } = next)
    at = next.at + 1
  }
  return found.map((h, i) => ({ 호번호: `${h.n}.`, ...(h.b ? { 호가지번호: String(h.b) } : {}), 호내용: body.slice(h.at, found[i + 1]?.at ?? to).trim() }))
}
