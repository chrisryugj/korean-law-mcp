/**
 * search_decisions(domain="constitutional", options={caseNumber}) (#229 리뷰)
 * detc 의 nb= 결과는 기본이 사건명순이라 정확 일치가 수백 번째로 밀린다(2022헌마1 788건 중 711번째).
 * 사건번호를 주면 사건번호순(nasc)을 기본으로 하고, 이 쪽에 정확 일치가 없으면 이어 볼 쪽을 알린다.
 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { searchConstitutionalDecisions } from "./constitutional-decisions.js"

const row = (id: number, no: string) => `<Detc><헌재결정례일련번호>${id}</헌재결정례일련번호><사건명>x</사건명>` +
  `<사건번호>${no}</사건번호><종국일자>20200101</종국일자></Detc>`

function api(nums: string[]) {
  const asked: Array<Record<string, string>> = []
  const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
    asked.push(q)
    const n = Number(q.display), page = Number(q.page), start = (page - 1) * n
    const rows = nums.slice(start, start + n).map((s, i) => row(start + i + 1, s)).join("")
    return `<DetcSearch><totalCnt>${nums.length}</totalCnt><page>${page}</page>${rows}</DetcSearch>`
  }
  return { client: { fetchApi } as unknown as LawApiClient, asked }
}

describe("헌재결정례 사건번호 검색", () => {
  it("사건번호를 주면 사건번호순으로 묻고 띄어쓰기를 지운다", async () => {
    const { client, asked } = api(["90헌마1"])
    await searchConstitutionalDecisions(client, { caseNumber: "90헌마 1", display: 20, page: 1 })
    expect(asked[0].nb).toBe("90헌마1")
    expect(asked[0].sort).toBe("nasc")
  })

  it("정렬을 직접 주면 그대로 쓴다", async () => {
    const { client, asked } = api(["90헌마1"])
    await searchConstitutionalDecisions(client, { caseNumber: "90헌마1", display: 20, page: 1, sort: "ddes" })
    expect(asked[0].sort).toBe("ddes")
  })

  it("이 쪽에 정확 일치가 없고 후보가 남으면 다음 쪽을 알리고 부존재로 단정하지 말라고 한다", async () => {
    const nums = [...Array.from({ length: 82 }, (_, i) => `2002헌마${1900 + i}`), "90헌마1"]
    const { client } = api(nums)
    const r = await searchConstitutionalDecisions(client, { caseNumber: "90헌마1", display: 20, page: 1 })
    const text = r.content[0].text
    expect(text).toContain("page=2")
    expect(text).toContain("부존재로 단정하지 마세요")
  })

  it("1쪽에서 후보를 다 봤는데 정확 일치가 없으면 그렇게 적는다", async () => {
    const { client } = api(["2019헌바26", "2020헌바126"])
    const r = await searchConstitutionalDecisions(client, { caseNumber: "97헌바26", display: 20, page: 1 })
    expect(r.content[0].text).toContain("정확히 같은 사건번호 '97헌바26'은 후보 2건에 없습니다")
  })

  it("정확 일치가 이 쪽에 있으면 안내를 붙이지 않는다", async () => {
    const { client } = api(["2019헌바26", "97헌바26"])
    const r = await searchConstitutionalDecisions(client, { caseNumber: "97헌바26", display: 20, page: 1 })
    expect(r.content[0].text).not.toContain("정확히 같은 사건번호")
  })
})
