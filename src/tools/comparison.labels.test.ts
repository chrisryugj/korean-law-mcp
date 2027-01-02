/** compare_old_new. 조 라벨은 조 머리에서만, 항·호 줄은 앞 조에 딸린다 (법제처 law-mcp 대조 실측: 도로교통법 호 줄이 "제43조"·"조문 2" 로 찍힘) */
import { describe, expect, it } from "vitest"
import { compareOldNew } from "./comparison.js"
import type { LawApiClient } from "../lib/api-client.js"

const pair = (o: string, n: string) => [o, n]
const rows = [
  pair("<P>제2조(정의) 이 법에서 사용하는 용어의 뜻은 다음과 같다.</P>", "<P>제2조(정의) 이 법에서 사용하는 용어의 뜻은 다음과 같다.</P>"),
  pair("<P>  23. 운전이란 제43조에 따른 …</P>", "<P>  23. 운전이란 제43조·제44조에 따른 …</P>"),
  pair("", "<P>제137조의2(신설 조) 새 조문</P>"),
]
const xml = `<OldAndNewService><법령명>도로교통법</법령명><구조문_기본정보><공포일자>20250101</공포일자></구조문_기본정보><신조문_기본정보><공포일자>20260101</공포일자></신조문_기본정보>`
  + `<구조문목록>${rows.map(r => `<조문>${r[0]}</조문>`).join("")}</구조문목록><신조문목록>${rows.map(r => `<조문>${r[1]}</조문>`).join("")}</신조문목록></OldAndNewService>`
const client = { compareOldNew: async () => xml } as unknown as LawApiClient

describe("compare_old_new 조 라벨", () => {
  it("호 줄은 앞 조(제2조)에 붙고, 본문 속 인용 조(제43조)를 라벨로 쓰지 않으며 <P> 를 걷는다", async () => {
    const t = (await compareOldNew(client, { mst: "1" })).content[0].text
    expect(t).toMatch(/---\n제2조\n---/)
    expect(t).not.toMatch(/---\n제43조\n---/)
    expect(t).not.toContain("조문 2")
    expect(t).not.toContain("<P>")
    expect(t).toMatch(/---\n제137조의2\n---\n\n\[개정 전\] \(신설\)/)
  })
  it("jo 로 한 조만, 없는 조면 바뀐 조 목록", async () => {
    const t = (await compareOldNew(client, { mst: "1", jo: "137의2" })).content[0].text
    expect(t).toContain("제137조의2")
    expect(t).not.toContain("제2조")
    const none = (await compareOldNew(client, { mst: "1", jo: "제5조" })).content[0].text
    expect(none).toContain("바뀐 조: 제2조, 제137조의2")
  })
  it("jo 에 항 꼬리가 붙어도 그 조만 거르고, 조로 못 읽는 jo 는 조회 전에 오류로 낸다", async () => {
    const t = (await compareOldNew(client, { mst: "1", jo: "제137조의2 제1항" })).content[0].text
    expect(t).toContain("제137조의2")
    expect(t).not.toMatch(/---\n제2조\n---/)
    let calls = 0
    const counting = { compareOldNew: async () => { calls++; return xml } } as unknown as LawApiClient
    const bad = await compareOldNew(counting, { mst: "1", jo: "정의" })
    expect(bad.isError).toBe(true)
    expect(bad.content[0].text).toContain("[INVALID_INPUT] jo '정의'")
    expect(calls).toBe(0)
  })
})

/** 대조표 자료에는 조문만 있다. 별표·서식을 고친 문장은 개정문에만 온다(2027-01-01 실측) */
describe("compare_old_new 별표·서식 개정", () => {
  const info = (kind: string, table = xml, newEff = "20261229") => table.replace(/<구조문_기본정보>/, "<구조문_기본정보><시행일자>20260918</시행일자>")
    .replace(/<신조문_기본정보>/, `<신조문_기본정보><법령일련번호>293497</법령일련번호><시행일자>${newEff}</시행일자><제개정구분명>${kind}</제개정구분명>`)
  const run = async (kind: string, lines: string[] | Error, input: { jo?: string } = {}, table?: string, newEff?: string) => {
    const asked: unknown[] = []
    const r = await compareOldNew({
      compareOldNew: async () => info(kind, table, newEff),
      getLawText: async (p: unknown) => { asked.push(p); if (lines instanceof Error) throw lines; return JSON.stringify({ 법령: { 개정문: { 개정문내용: [lines] } } }) },
    } as unknown as LawApiClient, { lawId: "1", ...input })
    return { text: r.content[0].text, isError: r.isError, asked }
  }
  const amended = [
    "환경영향평가법 시행령 일부를 다음과 같이 개정한다.", "제12조제1항 중 \"별표 1\"을 \"별표 2\"로 한다.", "별표 4 비고 제4호에 카목을 다음과 같이 신설한다.",
    "  별표 7에 따른 사업", "별표 1 <제1종> 제244호를 제245호로 한다.", "별지 제90호서식을 별지와 같이 한다.", "          부칙", "별표 9의 개정규정은 공포한 날부터 시행한다.",
  ]

  it("고친 별표·서식을 대조표 앞에 적고 개정 전 판을 보는 법을 알린다", async () => {
    const { text, asked } = await run("일부개정", amended)
    expect(asked).toEqual([{ mst: "293497", apiKey: undefined }])
    expect(text).toContain("- 별표 4 비고 제4호에 카목을 다음과 같이 신설한다.\n- 별표 1 <제1종> 제244호를 제245호로 한다.\n- 별지 제90호서식을 별지와 같이 한다.\n내용은")
    expect(text).toContain('get_annexes({ lawName: "도로교통법 별표 4" }) 처럼 확인하고, 개정 전 내용은 date: "20260918" 를')
    // 개정 전 공포본의 마지막 시행일이 개정 뒤와 같으면 그 날짜로는 개정 뒤 판이 나온다
    expect((await run("일부개정", amended, {}, undefined, "20260918")).text).toContain("date 에 개정 전 날짜를")
    expect(text.indexOf("별표 4")).toBeLessThan(text.indexOf("신구법 대조"))
    expect(text).not.toMatch(/별표 7|별표 9/)
  })
  it("다른 법령 때문에 바뀐 개정은 부칙에서 찾고, 조문 대조표가 없어도 0건으로 끝내지 않는다", async () => {
    const table = xml.replace(/<구조문목록>.*<\/신조문목록>/, "<신구법존재여부>N</신구법존재여부>")
    const other = ["[본문 생략]", "        부칙", "제8조(다른 법령의 개정) ①부터 <23>까지 생략", "  <24> 환경영향평가법 시행령 일부를 다음과 같이 개정한다.", "  별표 9 비고 중 \"가\"를 \"나\"로 한다."]
    const { text, isError } = await run("타법개정", other, {}, table)
    expect(text).toContain("- 별표 9 비고 중")
    expect(text).not.toContain("[NOT_FOUND]")
    expect(isError).toBeFalsy()
    const none = await run("타법개정", other.slice(0, 3), {}, table)
    expect(none.text).toContain("[NOT_FOUND]")
    expect(none.isError).toBe(true)
  })
  it("고친 별표가 없으면 없다고, 개정문을 못 받으면 확인하지 못했다고 적는다", async () => {
    expect((await run("일부개정", amended.slice(0, 2))).text).toContain("개정문에 고친 내용이 없습니다")
    const failed = await run("일부개정", new Error("timeout"))
    expect(failed.text).toContain("확인하지 못했습니다")
    expect(failed.text).toContain("제137조의2")
  })
  it("한 조만 묻거나 전부개정이면 개정문을 받지 않는다", async () => {
    expect((await run("일부개정", amended, { jo: "제2조" })).asked).toEqual([])
    expect((await run("전부개정", amended)).asked).toEqual([])
  })
})
