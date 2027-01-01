/** 제1조에 없고 본문만 인용한 법령: 요청받았거나 제1조에 근거법이 없을 때만 조회하고, 그대로 두면 틀린 인용만 알린다 */
import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { ExecutionLimitError } from "../lib/execution-limits.js"
import { ordinanceRadar } from "./ordinance-radar.js"

const row = (name: string, id: string, status = "현행", revision = "일부개정") =>
  `<law><법령일련번호>${id}</법령일련번호><현행연혁코드>${status}</현행연혁코드><법령명한글>${name}</법령명한글><법령ID>${id}</법령ID>` +
  `<시행일자>20200101</시행일자><제개정구분명>${revision}</제개정구분명></law>`
const article = (no: number, text: string) => ({ 조문여부: "조문", 조문번호: String(no), 조문내용: text })

/** 현행: 주차장법(1)·도로법(2)·재생에너지법(3, 옛 이름 신에너지법). 폐지: 지역균형법(4) */
function client(articles: string[]) {
  const current: Record<string, string> = { 주차장법: "1", 도로법: "2", 재생에너지법: "3" }
  const history: Record<string, string> = { 신에너지법: row("신에너지법", "3", "연혁"), 지역균형법: row("지역균형법", "4", "연혁", "폐지") }
  const texts: Record<string, unknown> = {
    "1": { 기본정보: { 법령명_한글: "주차장법" }, 조문: { 조문단위: [article(12, "제12조(설치) 설치한다.")] } },
    "2": { 기본정보: { 법령명_한글: "도로법" }, 조문: { 조문단위: [article(5, "제5조 삭제 <2023.10.4>"), article(6, "제6조(점용) 허가한다. <개정 2024.1.1>")] } },
    "3": { 기본정보: { 법령명_한글: "재생에너지법" }, 조문: { 조문단위: [article(2, "제2조(정의) 뜻은 다음과 같다.")] } },
  }
  const searchLaw = vi.fn(async (name: string, _key?: string, _n?: number, target?: string) =>
    `<LawSearch>${target === "eflaw" ? history[name] ?? "" : current[name] ? row(name, current[name]) : ""}</LawSearch>`)
  const getLawText = vi.fn(async ({ lawId }: { lawId?: string }) => JSON.stringify({ 법령: texts[lawId!] }))
  const getOrdinance = async () => JSON.stringify({ LawService: {
    자치법규기본정보: { 자치법규명: "테스트 조례", 시행일자: "20210101" },
    조문: { 조: articles.map((조내용, i) => ({ 조제목: i ? "" : "목적", 조내용 })) },
  } })
  return { api: { searchLaw, getLawText, getOrdinance } as unknown as LawApiClient, searchLaw, getLawText }
}
const text = async (api: LawApiClient, more = {}) => (await ordinanceRadar(api, { ordinSeq: "1", ...more })).content[0].text

describe("본문만 인용한 법령", () => {
  const withBasis = [
    "제1조(목적) 이 조례는 「주차장법」에서 위임한 사항을 정한다.",
    "제3조(점용) 「도로법」 제5조에 따른다.",
    "제4조(허가) 「도로법」 제6조에 따른다.",
  ]
  const noBasis = [
    "제1조(목적) 이 조례는 보급에 필요한 사항을 정한다.",
    "제2조(정의) 설비란 「신에너지법」 제2조에 따른 것을 말한다.",
    "제5조(점용) 「도로법」 제5조 및 「도로법」 제9조에 따른다.",
    "제6조(지원) 「지역균형법」 제3조에 따른다.",
  ]

  it("제1조에 근거법이 있으면 있다는 것만 알리고 업스트림은 더 부르지 않는다", async () => {
    const { api, searchLaw, getLawText } = client(withBasis)
    const out = await text(api)
    expect(out).toContain("본문은 제1조에 없는 법령 1건도 인용합니다: 도로법")
    expect(searchLaw.mock.calls.map(([name]) => name)).toEqual(["주차장법"])
    expect(getLawText).not.toHaveBeenCalled()
  })

  it("bodyCites 를 주면 삭제된 조만 알리고 개정된 조는 알리지 않는다", async () => {
    const out = await text(client(withBasis).api, { bodyCites: true })
    expect(out).toContain("조례 제3조 → 도로법 제5조: 2023.10.04 삭제")
    expect(out).not.toContain("도로법 제6조")
  })

  it("제1조에 근거법이 없으면 NO_PARENT 대신 본문이 인용한 법령을 확인한다", async () => {
    const out = await text(client(noBasis).api)
    expect(out).not.toContain("[NO_PARENT]")
    expect(out).toContain("조례 제2조 → 「신에너지법」: 옛 법령명, 현행은 「재생에너지법」")
    expect(out).toContain("조례 제5조 → 도로법 제5조: 2023.10.04 삭제")
    expect(out).toContain("조례 제5조 → 도로법 제9조: 현행 판에 없음")
    expect(out).toContain("조례 제6조 → 「지역균형법」: 폐지된 법령")
    expect(out).not.toContain("반영된 것으로")
  })

  it("조례보다 먼저 삭제된 조를 인용한 것도 알린다", async () => {
    const { api } = client(["제1조(목적) 필요한 사항을 정한다.", "제3조(점용) 「도로법」 제5조에 따른다. <개정 2024. 5. 1.>"])
    expect(await text(api)).toContain("조례 제3조 → 도로법 제5조: 2023.10.04 삭제")
  })

  it("줄임말 '영' 을 제1조 근거법의 시행령으로 풀어 본문 인용 법령이라고 알리지 않는다", async () => {
    const out = await text(client(["제1조(목적) 「주차장법」에서 위임한 사항을 정한다.", "제2조(정의) 「주차 운영규정」(이하 “영”이라 한다)에 따른다.", "제4조(심의) 영 제10조에 따른다."]).api)
    expect(out).not.toContain("주차장법 시행령")
  })

  it("본문에도 법령 조 인용이 없으면 종전대로 NO_PARENT", async () => {
    const { api } = client(["제1조(목적) 필요한 사항을 정한다.", "제2조(준용) 「테스트 조례」 제3조를 준용한다."])
    expect(await text(api)).toContain("[NO_PARENT]")
  })

  it("찾지 못했거나 조회에 실패한 법령은 문제없음으로 답하지 않는다", async () => {
    const { api } = client(["제1조(목적) 필요한 사항을 정한다.", "제2조(적용) 「없는법」 제3조에 따른다."])
    const out = await text(api)
    expect(out).toContain("인용 1건은 확인하지 못했습니다")
    expect(out).not.toContain("알릴 것이 없습니다")
    const failing = client(["제1조(목적) 필요한 사항을 정한다.", "제3조(점용) 「도로법」 제5조에 따른다."])
    failing.getLawText.mockRejectedValue(new Error("법제처 서버 오류 (502)"))
    const failed = await text(failing.api)
    expect(failed).toContain("인용 1건은 확인하지 못했습니다")
    expect(failed).not.toContain("알릴 것이 없습니다")
  })

  it("많이 인용하면 앞 8개 법령만 조회하고 보지 않은 법령을 밝힌다", async () => {
    const { api, searchLaw } = client(["제1조(목적) 필요한 사항을 정한다.", `제2조(적용) ${Array.from({ length: 10 }, (_, i) => `「가상${i}법」 제1조`).join(", ")}에 따른다.`])
    const out = await text(api)
    expect(new Set(searchLaw.mock.calls.map(([name]) => name)).size).toBe(8)
    expect(out).toContain("법령 2건은 보지 않았습니다: 가상8법, 가상9법")
  })

  it("띄어쓰기·가운뎃점만 다른 이름은 한 법령으로 세고, 근거법 표기만 다른 인용은 근거법으로 대조한다", async () => {
    const { api, searchLaw } = client(["제1조(목적) 이 조례는 「주차장법」에서 위임한 사항을 정한다.",
      "제2조(설치) 「주차장 법」 제12조에 따른다.", "제3조(점용) 「도로법」 제5조 및 「도로 법」 제6조에 따른다."])
    const out = await text(api)
    expect(out).toContain("본문은 제1조에 없는 법령 1건도 인용합니다: 도로법.")
    expect(out).toContain("근거법 조 1건")
    expect(searchLaw).toHaveBeenCalledTimes(1)
  })

  it("근거법을 약칭으로 적은 인용을 제1조에 없는 법령이라고 하지 않는다", async () => {
    const { api, searchLaw } = client(["제1조(목적) 이 조례는 「도로법」에서 위임한 사항을 정한다.", "제3조(점용) 「도로약칭법」 제5조에 따른다."])
    searchLaw.mockResolvedValue(`<LawSearch>${row("도로법", "2").replace("<법령ID>", "<법령약칭명>도로약칭법</법령약칭명><법령ID>")}</LawSearch>`)
    const out = await text(api)
    expect(out).not.toContain("제1조에 없는 법령")
    expect(out).toContain("조례 제3조 → 도로법 제5조: 2023.10.04 삭제")
  })

  it("조례의 시행규칙은 근거 상위법령으로 세지 않는다", async () => {
    const { api, searchLaw } = client(["제1조(목적) 이 조례는 「주차장법」 및 「가상시 주차장 조례 시행규칙」에서 위임한 사항을 정한다."])
    expect(await text(api)).toContain("근거 상위법령 1건 대조")
    expect(searchLaw).toHaveBeenCalledTimes(1)
  })

  it("예산 소진을 성공 결과로 삼키지 않는다", async () => {
    const { api, searchLaw } = client(noBasis)
    searchLaw.mockRejectedValue(new ExecutionLimitError("Request upstream work budget exceeded"))
    expect((await ordinanceRadar(api, { ordinSeq: "1" })).isError).toBe(true)
  })
})
