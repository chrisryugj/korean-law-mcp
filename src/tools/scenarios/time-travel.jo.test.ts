/** time_travel: 질의에 적은 조만 싣는다. 종전엔 "근로기준법 제74조" 로 물어도 바뀐 조를 모두 실어 16,187자였다 */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { fetchLawVersions } from "../../lib/law-lineage.js"
import { joInText } from "../../lib/jo-filter.js"
import type { ScenarioContext } from "./types.js"
import { runTimeTravelScenario } from "./time-travel.js"

vi.mock("../../lib/law-lineage.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../lib/law-lineage.js")>(), fetchLawVersions: vi.fn(),
}))

beforeEach(() => {
  vi.mocked(fetchLawVersions).mockReset().mockResolvedValue({
    versions: [{ mst: "new", efYd: "20250101", lawNm: "테스트법", ancNo: "2", ancYd: "20240101", rrCls: "일부개정" },
      { mst: "old", efYd: "20240101", lawNm: "테스트법", ancNo: "1", ancYd: "20230101", rrCls: "일부개정" }],
    totalCount: 2, fetchedPages: 1,
  })
})

const article = (no: string, branch: string, body: string) => ({ 조문여부: "조문", 조문번호: no, 조문가지번호: branch, 조문내용: body })
const LAWS: Record<string, unknown[]> = {
  old: [article("1", "", "목적"), article("74", "", "출산 전 90일"), article("74", "2", "검진 옛글"), article("80", "", "지운 조")],
  new: [article("1", "", "목적"), article("74", "", "출산 전 100일"), article("74", "2", "검진 새글"), article("75", "", "새 조")],
}
async function run(query: string): Promise<string> {
  const ctx = { query, extras: { fromDate: "20240601", toDate: "20250601" }, apiClient: {
    fetchApi: async (p: { extraParams: { MST: string } }) => JSON.stringify({ 법령: { 조문: { 조문단위: LAWS[p.extraParams.MST] } } }),
  } } as unknown as ScenarioContext
  return (await runTimeTravelScenario(ctx)).sections.map(s => s.content).join("\n")
}

describe("time_travel 조 고르기", () => {
  it("적은 조만 싣고 요약 건수는 법령 전체로 둔다", async () => {
    const text = await run("테스트법 제74조")
    expect(text).toContain("요약: + 1 신설 | - 1 삭제 | △ 2 변경")
    expect(text).toContain("출산 전 100일")
    expect(text).not.toMatch(/검진 새글|새 조|지운 조/)
    expect(text).not.toMatch(/\[\+ 신설 조문\]|\[- 삭제 조문\]/)
  })
  it("가지번호와 여러 조", async () => {
    const text = await run("테스트법 제74조의2, 제80조")
    expect(text).toContain("검진 새글")
    expect(text).toContain("지운 조")
    expect(text).not.toContain("출산 전 100일")
  })
  it("바뀌지 않은 조와 없는 조를 가른다", async () => {
    const text = await run("테스트법 제1조와 제999조")
    expect(text).toContain("✓ 제1조: 두 시점 본문 동일")
    expect(text).toContain("[NOT_FOUND] 제999조")
  })
  it("조 번호가 없으면 종전처럼 모두 싣는다", async () => {
    const text = await run("테스트법")
    expect(text).toMatch(/출산 전 100일[\s\S]*검진 새글/)
    expect(text).toContain("새 조")
    expect(text).not.toContain("질의에 적은")
  })
  it("joInText 는 가지번호를 읽고 같은 조를 한 번만 센다", () => {
    expect(joInText("제74조의2 제1항, 제 75 조, 제74조의 2")).toEqual([{ no: 74, branch: 2 }, { no: 75, branch: 0 }])
    expect(joInText("제74조의 개정")).toEqual([{ no: 74, branch: 0 }])
  })
  it.each([
    ["근로기준법 제74조의 2024년 개정 내용", 74, 0], ["도로교통법 제44조의 5월 10일 당시 내용", 44, 0], ["근로기준법 제74조의 2항", 74, 0],
    ["제74조의2 2024년 개정", 74, 2], ["제74조의2 일부개정", 74, 2], ["제148조의2", 148, 2], ["제74조의2제1항", 74, 2], ["제10조의12", 10, 12],
  ])("뒤에 오는 연도·날짜·항은 가지번호가 아니다: %s", (text, no, branch) => {
    expect(joInText(text)).toEqual([{ no, branch }])
  })
})
