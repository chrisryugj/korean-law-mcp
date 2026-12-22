/**
 * verify_citations 법령명 후보 검색 수 (#244 평가 b d069).
 * 법령명 앞에 문장 낱말이 길게 붙으면("단서의 규정은 균형의 원칙을 규정한 공유재산법") 앞 낱말을 하나씩 뗀 후보마다
 * 현행 검색과 연혁(폐지) 검색을 해서 한 호출의 조회 한도(48)를 넘겼다. 법제처 이름 검색(부분 일치 + 약칭)을 흉내 낸다
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { verifyCitations } from "./verify-citations.js"
import { LawApiClient } from "../lib/api-client.js"
import { lawCache } from "../lib/cache.js"
import { requestContext } from "../lib/session-state.js"
import { RequestExecutionBudget, DEFAULT_EXECUTION_LIMITS } from "../lib/execution-limits.js"

const CURRENT = [
  "공유재산 및 물품 관리법", "공유재산 및 물품 관리법 시행령", "민법", "난민법", "공공기관의 정보공개에 관한 법률",
  "공공기관의 정보공개에 관한 법률 시행령", "국토의 계획 및 이용에 관한 법률",
]
const REPEALED = ["공중위생법"]
const ALIAS: Record<string, string> = { 공유재산법: "공유재산 및 물품 관리법" }

const row = (name: string, status: string, i: number) =>
  `<law id="${i}"><법령일련번호>${i + 1}</법령일련번호><현행연혁코드>${status}</현행연혁코드><법령명한글><![CDATA[${name}]]></법령명한글>` +
  `<법령ID>${i + 1}</법령ID><법령구분명>법률</법령구분명><시행일자>20200101</시행일자></law>`

/** 이름 검색: 약칭이 맞으면 그 법령(꼬리 시행령 포함), 아니면 이름에 검색어가 든 법령 */
function search(q: string, names: string[]): string[] {
  const query = q.trim()
  for (const [alias, full] of Object.entries(ALIAS)) {
    const m = query.match(new RegExp(`^${alias}(\\s*(?:시행령|시행규칙))?$`))
    if (m) return names.filter((n) => n.startsWith(full) && (m[1] ? n.endsWith(m[1].trim()) : !/시행/.test(n)))
  }
  return names.filter((n) => n.includes(query))
}

function installFetch(log: string[]): void {
  vi.stubGlobal("fetch", async (input: string | URL) => {
    const url = new URL(String(input))
    const target = url.searchParams.get("target")
    const q = url.searchParams.get("query") ?? ""
    // 법령ID 계보 조회(LID)는 비운다: 연혁에만 있는 법령은 제명 변경이 아니라 폐지로 본다
    if (url.searchParams.get("LID")) return new Response(`<LawSearch><totalCnt>0</totalCnt></LawSearch>`)
    if (url.pathname.endsWith("lawSearch.do") && (target === "law" || target === "eflaw")) {
      log.push(`${target}:${q}`)
      const hits = search(q, target === "law" ? CURRENT : [...CURRENT, ...REPEALED])
      const xml = hits.map((n, i) => row(n, REPEALED.includes(n) ? "연혁" : "현행", i)).join("")
      return new Response(`<LawSearch><totalCnt>${hits.length}</totalCnt>${xml}</LawSearch>`)
    }
    if (url.pathname.endsWith("lawService.do")) {
      const jo = url.searchParams.get("JO") ?? "000100"
      const unit = { 조문여부: "조문", 조문번호: String(parseInt(jo.slice(0, 4), 10)), 조문가지번호: String(parseInt(jo.slice(4), 10)), 조문제목: "제목" }
      return new Response(JSON.stringify({ 법령: { 조문: { 조문단위: [unit] } } }))
    }
    return new Response(`<PrecSearch><totalCnt>0</totalCnt></PrecSearch>`)
  })
}

async function run(text: string) {
  const log: string[] = []
  installFetch(log)
  const budget = new RequestExecutionBudget({ ...DEFAULT_EXECUTION_LIMITS, maxUpstreamRequests: 1000 })
  const res = await requestContext.run({ budget }, () => verifyCitations(new LawApiClient({ apiKey: "test" }), { text, maxCitations: 30 }))
  const lines = res.content[0].text.split("\n").filter((l) => /^[✓✗⚠⌛]/.test(l))
  return { lines, attempts: budget.snapshot().upstreamRequests, log }
}

// 법제처 해석례 25-0236(평가 세트 b d069)의 법령명 앞에 문장 낱말이 붙은 인용
const D069 = [
  "## 이유",
  "먼저 공유재산법 제3조의2제2호에서는 균형의 원칙을 정하고, 하위법령인 공유재산법 시행령 제46조제3항에서는 양여 범위를 정합니다.",
  "또한 기부대양여의 범위 산정을 위한 공유재산법 시행령 제46조제3항 본문을 보면, 그러나 앞에서 살펴본 바와 같이 공유재산법 시행령 제46조제3항 단서는 예외입니다.",
  "단서의 규정은 균형의 원칙을 규정한 공유재산법 제3조의2제2호 및 제7조제2항제2호의 취지에 맞습니다.",
].join("\n")

describe("법령명 후보 검색 수 (#244 b d069)", () => {
  beforeEach(() => lawCache.clear())
  afterEach(() => vi.unstubAllGlobals())

  it("문장 낱말이 붙은 법령명도 같은 판정을 더 적은 조회로 낸다", async () => {
    const { lines, attempts } = await run(D069)
    // 판정은 종전(4.15.59)과 같고, 시행령 인용에는 시행령을 가까운 이름으로 든다
    expect(lines).toEqual([
      "⚠ 이유 먼저 공유재산법 제3조의2 제2호 — 법제처 검색은 '공유재산 및 물품 관리법'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
      "⚠ 하위법령인 공유재산법 시행령 제46조 제3항 — 법제처 검색은 '공유재산 및 물품 관리법 시행령'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
      "⚠ 기부대양여의 범위 산정을 위한 공유재산법 시행령 제46조 제3항 — 법제처 검색은 '공유재산 및 물품 관리법 시행령'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
      "⚠ 그러나 앞에서 살펴본 바와 같이 공유재산법 시행령 제46조 제3항 — 법제처 검색은 '공유재산 및 물품 관리법 시행령'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
      "⚠ 단서의 규정은 균형의 원칙을 규정한 공유재산법 제3조의2 제2호 — 법제처 검색은 '공유재산 및 물품 관리법'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
      "⚠ 단서의 규정은 균형의 원칙을 규정한 공유재산법 제7조 제2항 제2호 — 법제처 검색은 '공유재산 및 물품 관리법'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
    ])
    // 4.15.59 는 47번(현행 검색 24·연혁 검색 23)을 썼다
    expect(attempts).toBe(12)
  })

  it("앞 낱말을 뗀 후보로 찾는 법령·여러 낱말 법령명·폐지 법령은 종전과 같게 찾는다", async () => {
    const { lines, attempts } = await run([
      "이혼시 재산분할은 민법 제839조의2에 따른다.",
      "그러나 공공기관의 정보공개에 관한 법률 제9조에 따른다.",
      "구 공중위생법 제11조에 따른다.",
    ].join("\n"))
    expect(lines[0]).toMatch(/^✓ 민법 제839조의2/)
    expect(lines[1]).toMatch(/^✓ 공공기관의 정보공개에 관한 법률 제9조/)
    expect(lines[2]).toMatch(/^⌛ 공중위생법 제11조 .*\[REPEALED\]/)
    // 4.15.59 는 12번. "그러나 공공기관의 정보공개에 관한 법률" 은 짧은 후보("정보공개에 관한 법률")를 먼저 보느라 한 번 는다
    expect(attempts).toBe(13)
  })
})
