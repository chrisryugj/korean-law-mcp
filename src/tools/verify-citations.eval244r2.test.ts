/**
 * 법령 맞춤 평가(#244, 4.15.60 재실행)에서 놓친 어긋남: 조 제목 뒤에 바로 항을 든 인용의 제목, 조 제목 일치 기준,
 * 폐지 법령(예산회계법), 법령명 줄임말(법·영·시행령)과 낱말 뒤 괄호의 조, 삭제된 호.
 * 문장은 평가 세트 문서에서 줄였고 조문 글은 2026-12-22 법제처 응답이다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { verifyCitations } from "./verify-citations.js"
import { lawCache } from "../lib/cache.js"
import { LawApiClient } from "../lib/api-client.js"

const search = (name: string) =>
  `<LawSearch><totalCnt>1</totalCnt><law id="1"><법령일련번호>1</법령일련번호><법령명한글><![CDATA[${name}]]></법령명한글><법령ID>1</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`
const run = async (lawName: string, unit: Record<string, unknown>, text: string) => {
  const client = {
    searchLaw: async () => search(lawName),
    getLawText: async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", ...unit }] } } }),
    fetchApi: async () => `<LawSearch></LawSearch>`,
  } as unknown as LawApiClient
  return (await verifyCitations(client, { text, maxCitations: 5 })).content[0].text
}
/** "▶ 법령 인용" 아래 인용마다 한 줄 */
const lawLines = (out: string) => out.split("▶ 법령 인용\n")[1]?.split("\n\n")[0].split("\n").filter(Boolean) ?? []

describe("폐지 법령: 연혁 검색 앞쪽 행이 이름이 비슷한 다른 법령으로 차면(예산회계법)", () => {
  beforeEach(() => lawCache.clear())
  afterEach(() => vi.unstubAllGlobals())

  it("연혁 검색을 100행까지 보고 폐지로 답한다", async () => {
    // 실측(2026-12-22): eflaw "예산회계법" 은 228행이고 첫 쪽 58번째 행부터 예산회계법이다. 그 앞은 기업예산회계법 연혁
    const row = (name: string, status: string, i: number, ef: string) =>
      `<law id="${i}"><법령일련번호>${i + 1}</법령일련번호><현행연혁코드>${status}</현행연혁코드><법령명한글><![CDATA[${name}]]></법령명한글>` +
      `<법령ID>${name === "예산회계법" ? "000777" : "001601"}</법령ID><법령구분명>법률</법령구분명><시행일자>${ef}</시행일자></law>`
    const history = [
      ...Array.from({ length: 58 }, (_, i) => row("기업예산회계법", "연혁", i, "20080229")),
      row("예산회계법", "연혁", 58, "20070101"),
      row("예산회계법", "연혁", 59, "20050701"),
    ]
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const url = new URL(String(input))
      if (url.searchParams.get("LID")) return new Response(`<LawSearch><totalCnt>0</totalCnt></LawSearch>`)
      if (url.pathname.endsWith("lawSearch.do") && url.searchParams.get("target") === "eflaw") {
        const rows = history.slice(0, Number(url.searchParams.get("display") ?? "20"))
        return new Response(`<LawSearch><totalCnt>228</totalCnt>${rows.join("")}</LawSearch>`)
      }
      if (url.pathname.endsWith("lawSearch.do")) {
        return new Response(`<LawSearch><totalCnt>1</totalCnt>${row("국고금관리법 등의 위임사항 등에 관한 규칙", "현행", 0, "20250901")}</LawSearch>`)
      }
      return new Response(`<PrecSearch><totalCnt>0</totalCnt></PrecSearch>`)
    })
    const out = (await verifyCitations(new LawApiClient({ apiKey: "test" }), { text: "「예산회계법」 제96조에 따라 시효가 완성된다.", maxCitations: 5 })).content[0].text
    expect(lawLines(out)).toEqual([expect.stringMatching(/^⌛ 예산회계법 제96조 — \[REPEALED\] 「예산회계법」은\(는\) 폐지된 법령입니다\(연혁, 최종시행 2007-01-01\)/)])
  })
})

describe("삭제된 호·항", () => {
  beforeEach(() => lawCache.clear())
  // 의료법 제66조(2026-12-22 법제처 응답에서 줄임)
  const ART66 = {
    조문번호: "66",
    조문제목: "자격정지 등",
    항: [
      { 항번호: "①", 항내용: "①보건복지부장관은 의료인이 다음 각 호의 어느 하나에 해당하면 1년의 범위에서 면허자격을 정지시킬 수 있다.",
        호: [
          { 호번호: "4.", 호내용: "4. 제20조를 위반한 경우" },
          { 호번호: "5.", 호내용: "5. 삭제<2020.12.29>" },
          { 호번호: "6.", 호내용: "6. 의료기사가 아닌 자에게 의료기사의 업무를 하게 하거나 의료기사에게 그 업무 범위를 벗어나게 한 때" },
        ] },
      { 항번호: "②", 항내용: "② 삭제 <2016.5.29>" },
    ],
  }

  it("본문이 \"삭제 <날짜>\" 뿐인 호는 실존이 아니라 삭제로 판정한다", async () => {
    // 평가 세트 c d071
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제1항제5호에 따라"))).toEqual([
      "✗ 의료법 제66조(자격정지 등) 제1항 제5호. [DELETED] 삭제된 호 (2020.12.29). 현행 법령에 없는 호이므로 인용에서 빼거나 옛 조문임을 밝힐 것",
    ])
    lawCache.clear()
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제1항제6호에 따라"))).toEqual(["✓ 의료법 제66조(자격정지 등) 제1항 제6호 실존"])
  })

  it("삭제된 항도 같다", async () => {
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제2항에 따라"))).toEqual([
      "✗ 의료법 제66조(자격정지 등) 제2항. [DELETED] 삭제된 항 (2016.5.29). 현행 법령에 없는 항이므로 인용에서 빼거나 옛 조문임을 밝힐 것",
    ])
  })
})
