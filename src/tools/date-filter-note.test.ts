/**
 * 날짜 조건을 준 검색이 0건이면 기간 때문일 수 있다고 알린다 (#249).
 * 종전에는 기간 이야기 없이 결과가 없다고만 해서, 기간 밖에 있는 자료까지 없는 것으로 답할 수 있었다.
 */
import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { searchCustomsInterpretations } from "./customs-interpretations.js"
import { searchPrecedents } from "./precedents.js"
import { searchTaxTribunalDecisions } from "./tax-tribunal-decisions.js"
import { searchTreaties } from "./treaties.js"

const empty = (root: string) => `<${root}><totalCnt>0</totalCnt><page>1</page></${root}>`
const client = (root: string) => ({ fetchApi: vi.fn(async () => empty(root)) }) as unknown as LawApiClient
const base = { query: "담보", display: 20, page: 1 }

describe("날짜 조건을 준 0건 검색", () => {
  it.each([
    ["판례", () => searchPrecedents(client("PrecSearch"), { ...base, fromDate: "20140101", toDate: "20141231" }), "fromDate=20140101, toDate=20141231"],
    ["판례(시작일만)", () => searchPrecedents(client("PrecSearch"), { ...base, fromDate: "20140101" }), "fromDate=20140101"],
    ["조세심판", () => searchTaxTribunalDecisions(client("Decc"), { ...base, rslYd: "20140101~20141231" }), "rslYd=20140101~20141231"],
    ["관세 해석", () => searchCustomsInterpretations(client("CgmExpc"), { ...base, explYd: "20140101~20141231" }), "explYd=20140101~20141231"],
    ["조약", () => searchTreaties(client("TrtySearch"), { ...base, concYd: "20140101" }), "concYd=20140101"],
  ])("%s: 조건과 다시 찾는 법을 알린다", async (_, run, shown) => {
    const text = (await run()).content[0].text
    expect(text).toContain("[NOT_FOUND]")
    expect(text).toContain(`날짜 조건(${shown}) 안에서만 찾았습니다`)
    expect(text).toContain("이 날짜 조건만 빼고 같은 검색을 다시 하세요")
  })

  it("날짜 조건이 없으면 붙이지 않는다", async () => {
    expect((await searchPrecedents(client("PrecSearch"), base)).content[0].text).not.toContain("날짜 조건")
    expect((await searchTaxTribunalDecisions(client("Decc"), base)).content[0].text).not.toContain("날짜 조건")
  })
})
