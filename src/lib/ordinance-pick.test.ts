/** 조례명으로 고르기: 검색이 가나다순이라 이름이 같은 조례가 첫 결과가 아닐 수 있다 */
import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "./api-client.js"
import { pickOrdinance } from "./ordinance-pick.js"
import { ordinanceRadar } from "../tools/ordinance-radar.js"

const api = (names: string[]) => ({
  searchOrdinance: vi.fn(async () => `<OrdinSearch><totalCnt>${names.length}</totalCnt>${names.map((n, i) => `<law id="${i + 1}"><자치법규일련번호>${i + 1}</자치법규일련번호><자치법규명><![CDATA[${n}]]></자치법규명></law>`).join("")}</OrdinSearch>`),
  getOrdinance: vi.fn(async (seq: string) => JSON.stringify({ LawService: {
    자치법규기본정보: { 자치법규명: names[Number(seq) - 1], 시행일자: "20210101" },
    조문: { 조: [{ 조제목: "목적", 조내용: "제1조(목적) 이 조례는 「주차장법」에서 위임한 사항을 정한다." }] },
  } })),
  searchLaw: async () => "<LawSearch></LawSearch>",
}) as unknown as LawApiClient
const NAMES = ["가상구 기금관리 조례", "가상구 옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 조례", "가상구 옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 조례 시행규칙"]

describe("조례명으로 고르기", () => {
  it("띄어쓰기·가운뎃점이 달라도 이름이 같은 것, 없으면 찾은 말이 든 것, 그래도 없으면 첫 결과", async () => {
    expect(await pickOrdinance(api(NAMES), "가상구 옥외광고물 등의 관리와 옥외광고산업 진흥에 관한 조례")).toMatchObject({ seq: "2", exact: true })
    expect(await pickOrdinance(api(["가상구 수집·운반 평가 조례", "가상구 폐기물관리 조례"]), "가상구 폐기물 관리 조례")).toMatchObject({ seq: "2", exact: true })
    expect(await pickOrdinance(api(NAMES), "옥외광고물 등의 관리")).toMatchObject({ seq: "2", exact: false })
    expect(await pickOrdinance(api(NAMES), "가상구 광고 조례")).toMatchObject({ seq: "1", exact: false, others: NAMES.slice(1) })
    expect(await pickOrdinance(api([]), "없는 조례")).toBeUndefined()
  })

  it("ordinance_radar 는 이름이 같은 조례를 대조하고, 없으면 무엇을 대조했는지 알린다", async () => {
    const run = async (ordinanceName: string) => (await ordinanceRadar(api(NAMES), { ordinanceName })).content[0].text
    const same = await run(NAMES[1])
    expect(same).toContain(`조례: ${NAMES[1]}\n`)
    expect(same).not.toContain("인 자치법규가 없어")
    const other = await run("가상구 광고 조례")
    expect(other).toContain("이름이 '가상구 광고 조례'인 자치법규가 없어 아래 조례를 대조했습니다. 다른 후보: 가상구 옥외광고물")
  })
})
