/**
 * ordinance_radar — 조례 정비 레이더 (v4.7.0 killer feature)
 *
 * 조례 본문이 「」로 인용한 근거 상위법령을 추출하고, 각 상위법의 현행 시행일과
 * 조례 시행일을 대조해 "상위법이 조례 시행 이후 개정됨 → 정비 검토 대상"을 자동 플래그.
 * 조례 담당 공무원의 최대 반복업무(상위법 개정 추적 → 조례 정비)를 한 번에 답한다.
 *
 * 데이터: 조례 본문(getOrdinance) + 법령 검색(searchLaw)만 사용.
 * lnkOrd(자치법규→상위법령 연계) API는 커버리지가 낮아 미사용 — 조례 본문의 「」
 * 인용이 한국 법령 표준 표기라 훨씬 안정적.
 */

import { toolHint } from "../lib/tool-hint.js"
import { z } from "zod"
import type { LawApiClient } from "../lib/api-client.js"
import { dateSchema, truncateResponse } from "../lib/schemas.js"
import { formatToolError } from "../lib/errors.js"
import { toArray, responseXmlParser } from "../lib/xml-parser.js"
import { normalizeAliasKey, resolveLawAlias } from "../lib/search-normalizer.js"
import { resolvedLawMatches } from "../lib/law-search.js"
import { nameKey, pickOrdinance } from "../lib/ordinance-pick.js"
import { rethrowIfFatal } from "../lib/fatal-errors.js"
import { extractOrdinanceCites, compareOrdinanceCites, type OrdinanceCite } from "../lib/ordinance-cite-check.js"
import { findFormerName } from "../lib/law-lineage.js"
import type { AbolishedLaw } from "../lib/abolished-laws.js"

export const OrdinanceRadarSchema = z.object({
  ordinSeq: z.string().optional().describe("자치법규 일련번호 (ordinSeq)"),
  id: z.string().optional().describe("ordinSeq 별칭 — 힌트가 id=로 안내하는 경우 대응"),
  ordinanceName: z.string().optional().describe("자치법규명 — 이름이 같은 조례를 먼저 고르고, 없으면 비슷한 것을 고른 뒤 알림 (예: '서울특별시 광진구 주차장 설치 및 관리 조례')"),
  query: z.string().optional().describe("ordinanceName 별칭 — 자연어 조례명으로 검색"),
  bodyCites: z.boolean().optional().describe("true 면 제1조에 없고 본문만 인용한 법령도 확인 (삭제·이동된 조, 옛 이름·폐지 법령만 알림). 제1조에 근거법이 없으면 자동으로 확인"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
}).refine(d => d.ordinSeq || d.id || d.ordinanceName || d.query, {
  message: "ordinSeq(또는 별칭 id)·ordinanceName·query 중 하나는 필수입니다",
})

export type OrdinanceRadarInput = z.infer<typeof OrdinanceRadarSchema>

interface ParentLaw {
  name: string
  effDate: string
  promDate: string
  mst: string
  lawId: string
  /** 법령약칭명 ("옥외광고물법"). 없으면 빈 문자열 */
  abbr: string
}


// 조례의 근거 상위법령은 제1조(목적)에 명시된다
// ("이 조례는 「주차장법」, 같은 법 시행령 및 시행규칙에서 위임한 사항과…").
// 본문 전체를 스캔하면 별표의 감면대상 정의 등에서 인용된 무관한 법률(공직선거법 등)이
// 대량 섞여 과잉경보가 나므로, 목적 조문의 인용만 근거법으로 취급한다.
export function findPurposeArticle(articles: Array<Record<string, unknown>>): string {
  const byTitle = articles.find(a => /목적/.test(String(a.조제목 || "")))
  const target = byTitle || articles[0]
  return String(target?.조내용 || "")
}

// 목적 조문에서 근거 상위법령 추출.
// - 「」로 명시 인용된 법령(법/법률/시행령/시행규칙)
// - "같은 법 시행령/시행규칙" 축약 표현은 직전 base 법률에서 파생
export function extractBasisLaws(purposeText: string, selfName: string): string[] {
  const selfKey = normalizeAliasKey(selfName)
  const result: string[] = []
  const seen = new Set<string>()
  const push = (name: string) => {
    const key = normalizeAliasKey(name)
    if (key === selfKey || seen.has(key)) return
    seen.add(key)
    result.push(name)
  }

  let baseLaw = ""
  const re = /「([^「」]+)」|같은\s*법\s*(시행령|시행규칙)(?:\s*(?:및|[·ㆍ,])\s*(시행령|시행규칙))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(purposeText)) !== null) {
    if (!m[1]) {
      if (baseLaw) {
        push(`${baseLaw} ${m[2]}`)
        if (m[3]) push(`${baseLaw} ${m[3]}`)
      }
      continue
    }
    const name = m[1].trim()
    // 「서울특별시 폐기물 관리 조례 시행규칙」 은 법령이 아니다
    if (!/(법|법률|시행령|시행규칙|규정)$/.test(name) || /조례/.test(name)) continue
    if (normalizeAliasKey(name) === selfKey) continue
    const base = name.replace(/\s*(시행령|시행규칙)$/, "")
    if (/(법|법률)$/.test(base)) baseLaw = base
    push(name)
  }
  return result
}

// YYYYMMDD 두 값의 개월 차 (일 무시, 근사). from → to가 미래면 양수.
function monthsBetween(fromYmd: string, toYmd: string): number {
  if (!/^\d{8}$/.test(fromYmd) || !/^\d{8}$/.test(toYmd)) return NaN
  const fromM = parseInt(fromYmd.slice(0, 4), 10) * 12 + parseInt(fromYmd.slice(4, 6), 10)
  const toM = parseInt(toYmd.slice(0, 4), 10) * 12 + parseInt(toYmd.slice(4, 6), 10)
  return toM - fromM
}

// 법령명 → 현행 시행일/공포일/식별자. 정확매칭 우선(가나다순 오매칭 방지).
export async function fetchLawStatus(apiClient: LawApiClient, lawName: string, apiKey?: string): Promise<ParentLaw | null> {
  const xml = await apiClient.searchLaw(lawName, apiKey, 50)
  const nodes = responseXmlParser().parseFromString(xml, "text/xml").getElementsByTagName("law")
  const queryKey = normalizeAliasKey(lawName)
  const canonicalKey = normalizeAliasKey(resolveLawAlias(lawName).canonical)
  let first: ParentLaw | null = null
  let exact: ParentLaw | null = null
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]
    const info: ParentLaw = {
      name: n.getElementsByTagName("법령명한글")[0]?.textContent || lawName,
      effDate: n.getElementsByTagName("시행일자")[0]?.textContent || "",
      promDate: n.getElementsByTagName("공포일자")[0]?.textContent || "",
      mst: n.getElementsByTagName("법령일련번호")[0]?.textContent || "",
      lawId: n.getElementsByTagName("법령ID")[0]?.textContent || "",
      abbr: n.getElementsByTagName("법령약칭명")[0]?.textContent?.trim() || "",
    }
    if (!first) first = info
    const nameKey = normalizeAliasKey(info.name)
    const abbrKey = normalizeAliasKey(info.abbr)
    if (nameKey === queryKey || nameKey === canonicalKey || (abbrKey && (abbrKey === queryKey || abbrKey === canonicalKey))) {
      exact = info
      break
    }
  }
  // 정확매칭이 없으면 LIKE 1위를 그대로 쓰지 않는다 — 조례 원문의 근거법명이 구명칭이거나
  // 가운뎃점 표기가 다르면 무관 법령의 시행일로 정비 플래그가 계산된다.
  // (#66에서 applicable_law·impact_map에 넣은 가드와 같은 기준)
  if (exact) return exact
  return first && resolvedLawMatches(lawName, first.name) ? first : null
}

/** 본문만 인용한 법령은 이만큼만 조회한다 (법령당 검색 1 + 전문 1, 옛 이름이면 연혁 검색 1 더) */
const MAX_BODY_LAWS = 8

const fmtYmd = (y: string) => `${y.slice(0, 4)}.${y.slice(4, 6)}.${y.slice(6, 8)}`
const citeLabel = (c: OrdinanceCite) => `${c.lawName} 제${c.jo}조${c.branch ? `의${c.branch}` : ""}${c.hang ? `제${c.hang}항` : ""}`

/**
 * 제1조에는 없고 다른 조가 「」로 조까지 인용한 법령 대조. 무관한 인용(별표 감면대상 등)이 섞이므로 개정 여부는 알리지 않고,
 * 그대로 두면 틀린 인용만 알린다: 삭제된 조, 현행 판에 없는 조, 이름이 바뀌었거나 폐지된 법령
 */
async function checkBodyCites(apiClient: LawApiClient, cites: OrdinanceCite[], apiKey?: string): Promise<{ lines: string[]; laws: number; checkedLaws: number; unchecked: number }> {
  const names = [...new Set(cites.map(c => c.lawName))]
  const targets = names.slice(0, MAX_BODY_LAWS)
  const laws = new Map<string, { lawId: string; mst: string }>()
  const renamed = new Set<string>()
  const abolished = new Map<string, AbolishedLaw>()
  await Promise.all(targets.map(async name => {
    try {
      const status = await fetchLawStatus(apiClient, name, apiKey)
      if (status?.lawId) { laws.set(name, { lawId: status.lawId, mst: status.mst }); return }
      const former = await findFormerName(apiClient, name, apiKey)
      if (former?.abolished) abolished.set(name, former.abolished)
      else if (former) { renamed.add(name); laws.set(name, { lawId: former.lawId, mst: "" }) }
    } catch (error) { rethrowIfFatal(error) }
  }))
  // 조례보다 먼저 삭제된 조를 인용한 것도 틀린 인용이라, 기준일을 비워 날짜와 상관없이 삭제를 찾는다
  const inScope = cites.filter(c => targets.includes(c.lawName) && !abolished.has(c.lawName)).map(c => ({ ...c, refDate: "" }))
  const r = await compareOrdinanceCites(apiClient, inScope, laws, apiKey)
  const where = (name: string) => [...new Set(cites.filter(c => c.lawName === name).map(c => c.ordArticle))].join("·")
  const lines: string[] = []
  for (const name of targets) {
    const gone = abolished.get(name)
    if (gone) lines.push(`조례 ${where(name)} → 「${name}」: 폐지된 법령 (${gone.revisionType}, 최종 시행 ${fmtYmd(gone.effDate)})`)
    const now = r.currentNames.get(name)
    if (renamed.has(name)) lines.push(`조례 ${where(name)} → 「${name}」: 옛 법령명${now ? `, 현행은 「${now}」` : " (현행 이름은 확인하지 못함)"}`)
  }
  for (const f of r.findings) {
    if (f.kind === "deleted") lines.push(`조례 ${f.cite.ordArticle} → ${citeLabel(f.cite)}: ${fmtYmd(f.when)} 삭제`)
    else if (f.kind === "missing") lines.push(`조례 ${f.cite.ordArticle} → ${citeLabel(f.cite)}: 현행 판에 없음(조 번호 이동·삭제)`)
  }
  return { lines, laws: names.length, checkedLaws: targets.length, unchecked: r.unchecked }
}

function notFound(text: string): { content: Array<{ type: string, text: string }>, isError?: boolean } {
  return { content: [{ type: "text", text }], isError: true }
}

export async function ordinanceRadar(
  apiClient: LawApiClient,
  input: OrdinanceRadarInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    // 1. ordinSeq 확보 (직접 지정 우선, 없으면 조례명 검색: 이름이 같은 것 먼저)
    let ordinSeq = input.ordinSeq || input.id
    const searchName = input.ordinanceName || input.query
    let pickNote = ""
    if (!ordinSeq && searchName) {
      const pick = await pickOrdinance(apiClient, searchName, input.apiKey)
      ordinSeq = pick?.seq
      if (pick && !pick.exact && pick.name) {
        pickNote = `ℹ️ 이름이 '${searchName}'인 자치법규가 없어 아래 조례를 대조했습니다.${pick.others.length ? ` 다른 후보: ${pick.others.slice(0, 5).join(", ")}${pick.others.length > 5 ? ` 외 ${pick.others.length - 5}건` : ""}` : ""}\n`
      }
      if (!ordinSeq) {
        return notFound(`[NOT_FOUND] 자치법규 '${searchName}'을(를) 찾을 수 없습니다.\n⚠️ search_ordinance로 유효한 조례명·ordinSeq를 먼저 확인하세요.`)
      }
    }
    if (!ordinSeq) return notFound("[NOT_FOUND] ordinSeq 또는 ordinanceName이 필요합니다.")

    // 2. 조례 전문 조회 (jo 없이 → 전체 조문)
    const json = JSON.parse(await apiClient.getOrdinance(ordinSeq, undefined, input.apiKey))
    const svc = json?.LawService
    if (!svc) {
      return notFound("[NOT_FOUND] 자치법규 데이터를 찾을 수 없습니다.\n⚠️ search_ordinance로 유효한 ordinSeq를 먼저 확인하세요.")
    }
    const base = svc.자치법규기본정보 || {}
    const ordName: string = base.자치법규명 || "알 수 없음"
    const ordEff: string = base.시행일자 || ""
    const dept: string = base.담당부서명 || ""
    const govt: string = base.지자체기관명 || ""

    const articles = toArray(svc.조문?.조) as Array<Record<string, unknown>>

    // 3. 근거 상위법령 추출 (제1조 목적 기준 — 별표 등 무관 인용 배제)
    const purposeText = findPurposeArticle(articles)
    const parentNames = extractBasisLaws(purposeText, ordName)
    // 띄어쓰기·가운뎃점만 다른 이름("재난 및 안전관리기본법")은 제1조나 먼저 나온 표기 하나로 모은다
    const spelling = new Map(parentNames.map(n => [nameKey(n), n]))
    const allCites = extractOrdinanceCites(articles, parentNames.find(n => /(법|법률)$/.test(n)), ordEff).map(c => {
      const key = nameKey(c.lawName)
      if (!spelling.has(key)) spelling.set(key, c.lawName)
      return { ...c, lawName: spelling.get(key)! }
    })
    // 제1조에 없는 법령을 본문이 이름을 적어 조까지 인용한 것 (조례·규칙 인용은 뺀다). 줄임말은 뺀다: 조례가 제2조에서
    // "「지방공무원 적극행정 운영규정」(이하 “영”이라 한다)" 처럼 다른 법령을 가리키게 정할 수 있어 없는 「지방공무원법 시행령」 으로 풀린다
    const isBodyCite = (c: OrdinanceCite) => !parentNames.includes(c.lawName) && !c.viaShorthand && !/조례/.test(c.lawName)
    if (parentNames.length === 0 && !allCites.some(isBodyCite)) {
      return notFound(`[NO_PARENT] '${ordName}' 제1조(목적)에서 근거 상위법령(법률/시행령/시행규칙)을 찾지 못했습니다.\n⚠️ 조례가 상위법을 명시 인용하지 않는 유형일 수 있습니다. get_ordinance로 본문을 직접 확인하세요.${pickNote && `\n${pickNote.trim()}`}`)
    }

    // 4. 각 상위법 현행 시행일 병렬 조회 (조례당 보통 1~4건)
    const statuses = await Promise.all(
      parentNames.map(async (name) => {
        try { return await fetchLawStatus(apiClient, name, input.apiKey) }
        catch (error) { rethrowIfFatal(error); return null }
      })
    )
    // 근거법을 약칭으로 적은 인용(「옥외광고물법」 제3조)도 근거법 인용이다
    statuses.forEach((s, i) => {
      if (s?.abbr) for (const c of allCites) if (nameKey(c.lawName) === nameKey(s.abbr)) c.lawName = parentNames[i]
    })
    const bodyCites = allCites.filter(isBodyCite)

    // 5. 대조 + 리포트
    let out = `📡 조례 정비 레이더\n${pickNote}`
    out += `조례: ${ordName}\n`
    out += `시행일: ${ordEff || "미상"}`
    if (govt) out += ` | 자치단체: ${govt}`
    if (dept) out += ` | 소관: ${dept}`
    out += parentNames.length
      ? `\n\n근거 상위법령 ${parentNames.length}건 대조:\n`
      : `\n\n제1조(목적)에 근거 상위법령이 없어 시행일 대조는 하지 않았습니다. 본문이 인용한 법령만 봅니다.\n`

    let needReview = 0
    let unknown = 0
    const validOrdDate = dateSchema.safeParse(ordEff).success
    for (let i = 0; i < parentNames.length; i++) {
      const s = statuses[i]
      if (!validOrdDate) {
        unknown++
        out += `  ❓ ${parentNames[i]} — 조례 시행일 확인 불가 (시행일 선후 비교 미확인)\n`
        continue
      }
      if (!s || !dateSchema.safeParse(s.effDate).success) {
        unknown++
        out += `  ❓ ${parentNames[i]} — 현행 시행일 확인 불가 (search_law로 개별 확인 권장)\n`
        continue
      }
      const gap = ordEff ? monthsBetween(ordEff, s.effDate) : NaN
      if (!Number.isNaN(gap) && s.effDate > ordEff) {
        needReview++
        const gapText = gap > 0 ? `약 ${gap}개월 뒤` : "조례 시행 이후"
        out += `  ⚠️ ${s.name} — 현행 시행 ${s.effDate} (조례보다 ${gapText} 개정 → 정비 검토 대상, MST=${s.mst})\n`
      } else {
        out += `  ✅ ${s.name} — 현행 시행 ${s.effDate} (조례 시행 시점까지 반영)\n`
      }
    }

    // 조별 대조. 조례 조가 인용한 근거법 조에 조례 조·항의 마지막 개정일보다 늦은 개정·삭제 표시가 있나(일부개정 때 손대지 않은 조의 정비 누락)
    let citeNote = ""
    if (validOrdDate) {
      const cites = allCites.filter(c => parentNames.includes(c.lawName))
      if (cites.length) {
        const laws = new Map<string, { lawId: string; mst: string }>()
        parentNames.forEach((n, i) => { const st = statuses[i]; if (st?.lawId) laws.set(n, { lawId: st.lawId, mst: st.mst }) })
        const r = await compareOrdinanceCites(apiClient, cites, laws, input.apiKey)
        out += `\n조별 대조 (조례 조가 인용한 근거법 조 ${cites.length}건: 바뀜 ${r.findings.length} · 같음 ${r.same}${r.unchecked ? ` · 못 봄 ${r.unchecked}` : ""}):\n`
        for (const f of r.findings.slice(0, 40)) {
          const what = f.kind === "deleted" ? `${fmtYmd(f.when)} 삭제` : f.kind === "missing" ? "현행 판에 없음(조 번호 이동·삭제)" : `${fmtYmd(f.when)} 개정`
          out += `  ⚠️ 조례 ${f.cite.ordArticle} → ${citeLabel(f.cite)}: ${what} (조례 쪽 기준일 ${fmtYmd(f.cite.refDate)} 뒤)\n`
        }
        if (r.findings.length > 40) out += `  … 외 ${r.findings.length - 40}건\n`
        if (r.findings.length) {
          citeNote = `조별 대조에서 조례 조가 인용한 근거법 조 ${r.findings.length}건이 바뀌었습니다. 조례 문구를 그 조의 현행 문구와 대조하세요.\n`
        }
      }
    }

    // 본문만 인용한 법령. 법령마다 업스트림 호출이 늘어 요청받았거나 제1조에 근거법이 없을 때만 조회하고, 아니면 있다는 것만 알린다
    let bodyFindings = 0
    if (bodyCites.length) {
      const names = [...new Set(bodyCites.map(c => c.lawName))]
      if (input.bodyCites || !parentNames.length) {
        const b = await checkBodyCites(apiClient, bodyCites, input.apiKey)
        bodyFindings = b.lines.length
        out += `\n본문만 인용한 법령 ${b.laws}건 (삭제·이동된 조와 옛 이름·폐지 법령만 알림, 그 밖의 개정은 알리지 않음):\n`
        for (const line of b.lines.slice(0, 40)) out += `  ⚠️ ${line}\n`
        if (b.lines.length > 40) out += `  … 외 ${b.lines.length - 40}건\n`
        if (!b.lines.length && b.unchecked < bodyCites.length) out += `  확인한 인용에서는 알릴 것이 없습니다.\n`
        if (b.unchecked) out += `  ❓ 인용 ${b.unchecked}건은 확인하지 못했습니다 (법령을 찾지 못했거나 조회 실패. search_law로 개별 확인 권장)\n`
        if (b.laws > b.checkedLaws) out += `  … 법령 ${b.laws - b.checkedLaws}건은 보지 않았습니다: ${names.slice(b.checkedLaws).join(", ")}\n`
      } else {
        out += `\n본문은 제1조에 없는 법령 ${names.length}건도 인용합니다: ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` 외 ${names.length - 5}건` : ""}. 위 대조에는 들어 있지 않으며, 삭제된 조·옛 이름은 bodyCites=true 로 확인하세요.\n`
      }
    }

    out += `\n📋 요약: `
    if (bodyFindings) out += `본문만 인용한 법령에서 삭제·이동된 조나 옛 이름·폐지 법령 인용 ${bodyFindings}건을 찾았습니다. 조례 문구를 확인하세요.\n`
    if (!parentNames.length) {
      if (!bodyFindings) out += `제1조에 근거 상위법령이 없어 시행일 대조는 하지 않았습니다.\n`
    } else if (needReview > 0 || citeNote) {
      out += citeNote
      if (needReview > 0) out += `근거 상위법 ${parentNames.length}건 중 ${needReview}건이 조례 시행 이후 개정됨 → 정비 검토 대상.\n`
      out += `개정 내용이 조례 위임사항과 관련되는지 확인 권장 — get_law_text(mst=...)로 개정 조문을, ${toolHint("compare_old_new", `mst:"…"`)}로 신구 대조를 확인하세요.\n`
    } else if (!validOrdDate) {
      out += `조례 시행일을 확인하지 못해 상위법과의 시행일 선후 비교를 할 수 없습니다. 조례 본문에서 시행일을 확인하세요.\n`
    } else if (unknown === parentNames.length) {
      out += `상위법 현행 시행일을 확인하지 못했습니다. 개별 search_law로 확인하세요.\n`
    } else if (unknown > 0) {
      out += `${unknown}건은 시행일 비교를 확인하지 못했습니다. 확인된 나머지 상위법은 조례 시행 시점까지 반영된 것으로 보입니다 (개정 시행일 기준).\n`
    } else {
      out += `근거 상위법이 조례 시행 시점까지 반영된 것으로 보입니다 (개정 시행일 기준).\n`
    }
    out += `\n⚠️ 시행일 선후 비교는 정비 '가능성' 신호이며, 실제 정비 필요 여부는 개정 조문 내용 확인이 필요합니다. LLM은 정비 필요를 단정하지 마세요.`

    return { content: [{ type: "text", text: truncateResponse(out) }] }
  } catch (error) {
    return formatToolError(error, "ordinance_radar")
  }
}
