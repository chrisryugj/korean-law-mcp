/** verify_citations. 삭제된 조문·인용문 수량 대조 (법제처 law-mcp 대조에서 실측: 형법 제241조 ✓ 실존, 제250조 "3년 이상" 통과) */
import { beforeEach, describe, expect, it, vi } from "vitest"
import { quantitiesOf, verifyCitations } from "./verify-citations.js"
import { lawCache } from "../lib/cache.js"
import type { LawApiClient } from "../lib/api-client.js"

const lawSearch = `<LawSearch><totalCnt>1</totalCnt><law><법령일련번호>200</법령일련번호><법령명한글>형법</법령명한글><법령ID>001692</법령ID></law></LawSearch>`
const units = [
  { 조문여부: "조문", 조문번호: "241", 조문내용: "제241조 삭제 <2016. 1. 6.>" },
  { 조문여부: "조문", 조문번호: "250", 조문제목: "살인, 존속살해", 조문내용: "제250조(살인, 존속살해)",
    항: [{ 항번호: "①", 항내용: "① 사람을 살해한 자는 사형, 무기 또는 5년 이상의 징역에 처한다." }, { 항번호: "②", 항내용: "② 자기 또는 배우자의 직계존속을 살해한 자는 사형, 무기 또는 7년 이상의 징역에 처한다." }] },
]
function client() {
  return {
    searchLaw: vi.fn(async () => lawSearch),
    getLawText: vi.fn(async ({ jo }: { jo: string }) => JSON.stringify({ 법령: { 조문: { 조문단위: units.filter(u => jo.startsWith(u.조문번호.padStart(4, "0"))) } } })),
    fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
  }
}

describe("삭제 조문·수량 대조", () => {
  beforeEach(() => lawCache.clear())

  it("본문이 \"삭제 <날짜>\" 뿐인 조문은 실존이 아니라 삭제로 판정한다", async () => {
    const r = await verifyCitations(client() as unknown as LawApiClient, { text: "형법 제241조에 따라 처벌된다", maxCitations: 15 })
    expect(r.content[0].text).toContain("[DELETED] 삭제된 조문 (2016. 1. 6.)")
    expect(r.content[0].text).not.toMatch(/✓ 형법 제241조/)
  })

  it("인용문의 형량이 원문에 없으면 경고, 원문과 같으면 통과", async () => {
    const bad = await verifyCitations(client() as unknown as LawApiClient, { text: "형법 제250조는 살인죄를 3년 이상의 징역으로 처벌한다.", maxCitations: 15 })
    expect(bad.content[0].text).toContain("[NUMBER_MISMATCH] 인용문의 수량 '3년'")
    lawCache.clear()
    const ok = await verifyCitations(client() as unknown as LawApiClient, { text: "형법 제250조는 5년 이상의 징역에 처한다.", maxCitations: 15 })
    expect(ok.content[0].text).not.toContain("NUMBER_MISMATCH")
  })

  it("인용문의 소수(\"1.5배\")는 소수점에서 문장을 끊지 않고 대조한다", async () => {
    for (const [source, quote, mismatch] of [
      ["과태료를 2배로 가중한다", "과태료를 1.5배로 가중한다", true],
      ["과태료를 1.5배로 가중한다", "과태료를 1.5배로 가중한다", false],
      ["세율은 100분의 10으로 한다", "세율을 12.5퍼센트로 정한다", true],
      ["세율은 100분의 12.5로 한다", "세율을 12.5퍼센트로 정한다", false],
      // 문장 끝 마침표에서는 여전히 끊는다. 다음 문장의 "3배"는 대조하지 않는다
      ["과태료를 2배로 가중한다", "과태료를 2배로 가중한다. 다른 법은 3배다", false],
    ] as const) {
      lawCache.clear()
      const client = {
        searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
        getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "가중", 조문내용: `제3조(가중) ${source}.` }] } } })),
        fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
      } as unknown as LawApiClient
      const r = await verifyCitations(client, { text: `시험법 제3조는 ${quote}.`, maxCitations: 15 })
      expect(r.content[0].text).toContain("시험법 제3조")
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), `${source} / ${quote}`).toBe(mismatch)
    }
  })

  it("인용문의 점 찍은 날짜(\"2024. 3. 1.\")에서 문장을 끊지 않고 대조한다", async () => {
    for (const [source, quote, mismatch] of [
      ["5년 이상의 징역에 처한다", "2024. 3. 1. 시행 뒤 3년 이상의 징역이다", true],
      ["5년 이상의 징역에 처한다", "2024.\n3. 다른 조문은 3년이다", false],
      ["5년 이상의 징역에 처한다", "2024.3.1. 시행 뒤 3년 이상의 징역이다", true],
      ["5년 이상의 징역에 처한다", "2024. 3. 개정 뒤 3년 이상의 징역이다", true],
      ["5년 이상의 징역에 처한다", "2024. 3. 1. 시행 뒤 5년 이상의 징역이다", false],
      ["과태료를 2배로 가중한다", "2024. 3. 1. 시행 뒤 과태료를 1.5배로 가중한다", true],
      // 날짜 뒤 문장 끝 마침표에서는 여전히 끊는다. 다음 문장의 "3년"은 대조하지 않는다
      ["5년 이상의 징역에 처한다", "2024. 3. 1. 시행 뒤 5년 이상의 징역이다. 다른 법은 3년이다", false],
    ] as const) {
      lawCache.clear()
      const client = {
        searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
        getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "벌칙", 조문내용: `제3조(벌칙) ${source}.` }] } } })),
        fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
      } as unknown as LawApiClient
      const r = await verifyCitations(client, { text: `시험법 제3조는 ${quote}.`, maxCitations: 15 })
      expect(r.content[0].text).toContain("시험법 제3조")
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), `${source} / ${quote}`).toBe(mismatch)
    }
  })

  it("금액은 표기가 달라도 같은 값이면 같다", () => {
    expect(quantitiesOf("5천만원 이하의 벌금").map(q => q.key)).toEqual(quantitiesOf("5,000만 원 이하").map(q => q.key))
    expect(quantitiesOf("제3조 2년")).toEqual([{ raw: "2년", key: "2년" }])
  })

  it("자릿수 말이 여러 번 붙은 금액도 같은 값이면 같다 (#191)", () => {
    const key = (s: string) => quantitiesOf(s).map(q => q.key)
    expect(key("한도는 1억 5천만원이다")).toEqual(["150000000원"])
    expect(key("150,000,000원")).toEqual(["150000000원"])
    expect(key("1억5천만 원")).toEqual(["150000000원"])
    expect(key("3천500만원")).toEqual(["35000000원"])
    expect(key("1만 2천원")).toEqual(["12000원"])
    expect(key("200,000,000원")).toEqual(["200000000원"])
  })

  it("원문 \"1억 5천만원\" 을 \"150,000,000원\" 으로 인용하면 통과, 다른 금액은 경고 (#191)", async () => {
    const amountClient = {
      searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
      getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "금액", 조문내용: "제3조(금액) 한도는 1억 5천만원이다." }] } } })),
      fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
    } as unknown as LawApiClient
    for (const [amount, mismatch] of [["1억 5천만원", false], ["150,000,000원", false], ["200,000,000원", true]] as const) {
      lawCache.clear()
      const r = await verifyCitations(amountClient, { text: `시험법 제3조의 한도는 ${amount}이다.`, maxCitations: 15 })
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), amount).toBe(mismatch)
    }
  })

  it("분수(\"N분의 M\")는 비율로 읽어 같은 값이면 같다", () => {
    const key = (s: string) => quantitiesOf(s).map(q => q.key)
    expect(key("재적의원 3분의 2 이상의 찬성")).toEqual(key("재적의원 삼분의 이 이상의 찬성"))
    expect(key("3분의 2")).toEqual(key("6분의 4"))
    expect(key("100분의 50")).toEqual(["50%"])
    expect(key("2분의 1")).toEqual(key("50퍼센트"))
    expect(key("1천분의 15")).toEqual(key("1.5%"))
    expect(key("3분의 2")).not.toEqual(key("2분의 1"))
    expect(quantitiesOf("3분의2 이상")).toEqual([{ raw: "3분의2", key: key("3분의 2")[0] }])
    // 분수가 아닌 "분의"
    expect(key("30분의 휴게시간")).toEqual([])
    expect(key("각 호 구분의 일부")).toEqual([])
    expect(key("삼분의 이상")).toEqual([])
  })

  it("원문 \"3분의 2 이상\" 을 다른 분수로 인용하면 경고, 같은 값이면 통과", async () => {
    const fractionClient = {
      searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
      getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "의결", 조문내용: "제3조(의결) 재적의원 3분의 2 이상의 찬성으로 의결한다." }] } } })),
      fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
    } as unknown as LawApiClient
    for (const [ratio, mismatch] of [["3분의 2", false], ["삼분의 이", false], ["2분의 1", true], ["이분의 일", true]] as const) {
      lawCache.clear()
      const r = await verifyCitations(fractionClient, { text: `시험법 제3조는 재적의원 ${ratio} 이상의 찬성으로 의결한다.`, maxCitations: 15 })
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), ratio).toBe(mismatch)
    }
  })

  it("원문 \"100분의 50\" 을 \"50퍼센트\" 로 인용하면 통과", async () => {
    const percentClient = {
      searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
      getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "감경", 조문내용: "제3조(감경) 과태료를 100분의 50 범위에서 줄일 수 있다." }] } } })),
      fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
    } as unknown as LawApiClient
    const r = await verifyCitations(percentClient, { text: "시험법 제3조는 과태료를 50퍼센트 범위에서 줄일 수 있게 한다.", maxCitations: 15 })
    expect(r.content[0].text).toContain("✓ 시험법 제3조(감경) 실존")
    expect(r.content[0].text).not.toContain("NUMBER_MISMATCH")
  })

  it("분자에 자릿수 말이 붙은 \"1천분의 1백\" 은 \"1천분의 100\" 과 같은 값으로 읽는다 (#195)", async () => {
    const key = (s: string) => quantitiesOf(s).map(q => q.key)
    expect(key("1천분의 1백")).toEqual(key("1천분의 100"))
    expect(key("1천분의 1백")).toEqual(["10%"])
    expect(key("100분의 1십")).toEqual(key("100분의 10"))
    // 분자 뒤 "만"은 조사("~만")라 자릿수로 읽지 않는다
    expect(key("손해의 2분의 1만 인정한다")).toEqual(["50%"])
    for (const [source, quote, mismatch] of [
      ["10퍼센트", "1천분의 1백", false],
      ["1천분의 1", "1천분의 1백", true],
      ["10퍼센트", "1천분의 100", false],
      ["1천분의 1", "1천분의 100", true],
    ] as const) {
      lawCache.clear()
      const client = {
        searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
        getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "비율", 조문내용: `제3조(비율) 한도는 ${source}이다.` }] } } })),
        fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
      } as unknown as LawApiClient
      const r = await verifyCitations(client, { text: `시험법 제3조에 따른 한도는 ${quote}이다.`, maxCitations: 15 })
      expect(r.content[0].text).toContain("시험법 제3조")
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), `${source} / ${quote}`).toBe(mismatch)
    }
  })

  it("날짜(\"2025년 3월 2일\"·\"2025년 3월\")는 수량이 아니다. 기간 \"3월\"·\"1년 6월\"은 그대로 읽는다", async () => {
    const key = (s: string) => quantitiesOf(s).map(q => q.key)
    expect(key("2025년 3월 2일 기소된 피고인")).toEqual([])
    expect(key("2025년 3월부터 3년 이하의 징역")).toEqual(["3년"])
    expect(key("3월 이내에 신고")).toEqual(["3월"])
    expect(key("1년 6월 이하의 징역")).toEqual(["1년", "6월"])
    for (const [source, quote, mismatch] of [
      ["3년 이하의 징역에 처한다", "2025년 3월 2일 기소된 피고인은 3년 이하의 징역에 처해진다", false],
      ["3년 이하의 징역에 처한다", "2025년 3월 2일 기소된 피고인은 5년 이하의 징역에 처해진다", true],
      ["3월 이내에 신고하여야 한다", "6월 이내에 신고하게 한다", true],
    ] as const) {
      lawCache.clear()
      const client = {
        searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
        getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "벌칙", 조문내용: `제3조(벌칙) ${source}.` }] } } })),
        fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
      } as unknown as LawApiClient
      const r = await verifyCitations(client, { text: `시험법 제3조에 따라 ${quote}.`, maxCitations: 15 })
      expect(r.content[0].text).toContain("시험법 제3조")
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), `${source} / ${quote}`).toBe(mismatch)
    }
  })

  it("연도만 쓴 \"2024년\"·\"2024년도\"도 날짜라 수량이 아니다. 형량 \"3월\"·\"1년 6월\"은 그대로 읽는다", async () => {
    const key = (s: string) => quantitiesOf(s).map(q => q.key)
    expect(key("2024년 개정 뒤에도 5년 이상의 징역")).toEqual(["5년"])
    expect(key("2024년도 예산")).toEqual([])
    expect(key("2020~2024년 사이 5년")).toEqual(["5년"])
    expect(key("2024년도 3월부터 3년")).toEqual(["3년"])
    // 연도가 네 자리가 아닌 형량·기간, "년"이 아닌 단위는 그대로
    expect(key("1년 6월 이하의 징역")).toEqual(["1년", "6월"])
    expect(key("징역 10년")).toEqual(["10년"])
    expect(key("1000일 이내")).toEqual(["1000일"])
    for (const [source, quote, mismatch] of [
      ["5년 이상의 징역에 처한다", "2024년 개정 뒤에도 5년 이상의 징역에 처한다", false],
      ["5년 이상의 징역에 처한다", "2024년도에도 5년 이상의 징역이다", false],
      ["1년 6월 이하의 징역에 처한다", "2024년 개정 뒤에도 1년 6월 이하의 징역이다", false],
      ["5년 이상의 징역에 처한다", "2024년 개정 뒤에도 3년 이상의 징역에 처한다", true],
    ] as const) {
      lawCache.clear()
      const client = {
        searchLaw: vi.fn(async () => lawSearch.replace("형법", "시험법")),
        getLawText: vi.fn(async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "3", 조문제목: "벌칙", 조문내용: `제3조(벌칙) ${source}.` }] } } })),
        fetchApi: vi.fn(async () => "<PrecSearch><totalCnt>0</totalCnt></PrecSearch>"),
      } as unknown as LawApiClient
      const r = await verifyCitations(client, { text: `시험법 제3조는 ${quote}.`, maxCitations: 15 })
      expect(r.content[0].text).toContain("시험법 제3조")
      expect(r.content[0].text.includes("NUMBER_MISMATCH"), `${source} / ${quote}`).toBe(mismatch)
      // 틀린 형량만 짚는다. 연도는 경고에 섞이지 않는다
      expect(r.content[0].text).not.toContain("'2024년'")
    }
  })
})
