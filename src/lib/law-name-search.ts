/**
 * 법령명 후보 검색 순서(#244 평가 b d069). verify_citations 는 인용 앞 글에서 뽑은 이름의 앞 낱말을 하나씩 떼며
 * 후보를 만든다("단서의 규정은 균형의 원칙을 규정한 공유재산법" → … → "규정한 공유재산법" → "공유재산법").
 * 후보마다 현행·연혁 검색을 하면 문장 낱말이 길게 붙은 이름 하나가 조회 십여 번을 써서 한 호출의 조회 한도를 넘겼다.
 *
 * 법제처 이름 검색은 부분 일치다(약칭은 따로 맞춘다). 짧은 후보 s 의 검색 결과에 s 를 품은 이름이 하나도 없으면
 * s 를 품은 법령이 없고, s 로 끝나는 더 긴 후보를 품은 법령도 없다. 그래서 짧은 후보부터 보고, 그런 후보가 나오면
 * 더 긴 후보는 검색하지 않는다. 검색 실패(undefined)는 아무것도 알려 주지 않으므로 다음 후보로 넘어간다
 */
import { INTERPUNCT_CHARS } from "./law-search.js"

const NORMALIZE_RE = new RegExp(`[\\s${INTERPUNCT_CHARS}]`, "g")
const normalize = (s: string) => s.replace(NORMALIZE_RE, "")

/**
 * candidates(긴 것부터) 가운데 from 번 이후를 짧은 것부터 검색한다. 결과는 후보 번호 자리에 둔다.
 * 건너뛴 자리는 비어 있다(sparse)
 */
export async function searchShortFirst<T extends { lawName: string }>(
  candidates: string[],
  from: number,
  search: (query: string) => Promise<T[] | undefined>,
): Promise<Array<T[] | undefined>> {
  const found: Array<T[] | undefined> = []
  for (let i = candidates.length - 1; i >= from; i--) {
    const rows = await search(candidates[i])
    found[i] = rows
    const needle = normalize(candidates[i])
    if (rows && !rows.some((r) => normalize(r.lawName).includes(needle))) break
  }
  return found
}
