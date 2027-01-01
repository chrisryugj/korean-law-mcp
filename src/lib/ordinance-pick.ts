/** 조례명으로 자치법규 하나 고르기 (get_ordinance·ordinance_radar·compare_ordinance_with_law 공용) */
import type { LawApiClient } from "./api-client.js"
import { parseSearchXML, extractTag } from "./xml-parser.js"
import { INTERPUNCT_CHARS } from "./law-search.js"

const INTERPUNCT_RE = new RegExp(`[${INTERPUNCT_CHARS}]`, "g")
/** 띄어쓰기·가운뎃점을 뺀 이름 비교 키 */
export const nameKey = (s: string) => s.replace(/\s+/g, "").replace(INTERPUNCT_RE, "")

export interface PickedOrdinance {
  seq: string
  name: string
  /** 찾은 이름과 같은 조례인가 */
  exact: boolean
  /** 고르지 않은 다른 후보 이름 */
  others: string[]
}

/**
 * 이름이 같은 것 → 찾은 말이 이름에 들어 있는 것 → 첫 결과. 검색은 본문에 든 말도 찾고 가나다순으로 주어, 첫 결과만 쓰면
 * "광진구 옥외광고물 등의 관리와 … 조례" 로 "광진구 기금관리 조례" 를 고른다
 */
export async function pickOrdinance(apiClient: LawApiClient, query: string, apiKey?: string): Promise<PickedOrdinance | undefined> {
  const xml = await apiClient.searchOrdinance({ query: query.replace(/\s+/g, " ").trim(), display: 100, apiKey })
  const rows = parseSearchXML(xml, "OrdinSearch", "law", c => ({ seq: extractTag(c, "자치법규일련번호"), name: extractTag(c, "자치법규명") })).items
  const key = nameKey(query)
  const same = rows.find(r => nameKey(r.name) === key)
  const pick = same ?? rows.find(r => nameKey(r.name).includes(key)) ?? rows[0]
  if (!pick?.seq) return undefined
  return { seq: pick.seq, name: pick.name, exact: !!same, others: rows.filter(r => r !== pick && r.name).map(r => r.name) }
}
