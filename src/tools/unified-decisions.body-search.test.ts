import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { noResultHint } from "../lib/errors.js"
import { searchDecisions, SearchDecisionsSchema } from "./unified-decisions.js"

type Call = { target: string; extraParams: Record<string, string> }

/** 제목 검색(search 없음)과 본문 검색(search=2)에 다른 응답을 주는 가짜 API. 값이 Error 면 던진다 */
function api(byTitle: string | Error, byBody: string | Error) {
  const calls: Call[] = []
  const fetchApi = vi.fn(async (p: Call) => {
    calls.push(p)
    const r = p.extraParams.search === "2" ? byBody : byTitle
    if (r instanceof Error) throw r
    return r
  })
  return { client: { fetchApi } as unknown as LawApiClient, calls }
}

const detc = (total: number, items = "") =>
  `<?xml version="1.0" encoding="UTF-8"?><DetcSearch><target>detc</target><키워드>낙태</키워드><section>evtNm</section><totalCnt>${total}</totalCnt><page>1</page>${items}</DetcSearch>`
const ITEM = `<Detc id="1"><헌재결정례일련번호>151101</헌재결정례일련번호><사건명><![CDATA[형법 제269조 제1항 등 위헌소원]]></사건명><사건번호>2017헌바127</사건번호><종국일자>2019.04.11</종국일자></Detc>`

describe("search_decisions: 제목 0건이면 본문에서 찾는다", () => {
  it("헌재 '낙태': 제목 0건 → 본문을 최근 순으로 찾고, 본문에서 찾았다고 밝힌다", async () => {
    const { client, calls } = api(detc(0), detc(15, ITEM))
    const r = await searchDecisions(client, { domain: "constitutional", query: "낙태" })
    expect(r.isError).toBeUndefined()
    expect(r.content[0].text).toMatch(/^※ 제목 검색이 0건이라 본문에서 찾았습니다\(검색어: 낙태, 최근 순\)/)
    expect(r.content[0].text).toContain("2017헌바127")
    expect(calls.map(c => [c.extraParams.search, c.extraParams.sort])).toEqual([[undefined, undefined], ["2", "ddes"]])
  })

  it("제목에서 찾으면 본문은 찾지 않는다", async () => {
    const { client, calls } = api(detc(1, ITEM), new Error("불리면 안 됨"))
    const r = await searchDecisions(client, { domain: "constitutional", query: "형법 제269조" })
    expect(r.content[0].text).not.toContain("본문에서 찾았습니다")
    expect(calls).toHaveLength(1)
  })

  it("본문에도 없으면 0건 안내를 그대로 낸다", async () => {
    const { client, calls } = api(detc(0), detc(0))
    const r = await searchDecisions(client, { domain: "constitutional", query: "낙태" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toMatch(/^\[NOT_FOUND\]/)
    expect(calls).toHaveLength(2)
  })

  it("본문 검색이 실패하면 없다고 하지 않고 그 오류를 낸다", async () => {
    const { client } = api(detc(0), new Error("Request timeout after 30000ms"))
    const r = await searchDecisions(client, { domain: "constitutional", query: "낙태" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).not.toContain("[NOT_FOUND]")
  })

  it("사건번호 검색, 검색어 없는 목록, 범위를 직접 고른 검색은 다시 찾지 않는다", async () => {
    for (const input of [{ options: { caseNumber: "2017헌바999" } }, {}, { query: "낙태", options: { search: 1 } }]) {
      const { client, calls } = api(detc(0), detc(15, ITEM))
      await searchDecisions(client, { domain: "constitutional", ...input })
      expect(calls).toHaveLength(1)
    }
  })

  it("정렬을 주면 본문 검색도 그 순서를 쓴다", async () => {
    const { client, calls } = api(detc(0), detc(15, ITEM))
    await searchDecisions(client, { domain: "constitutional", query: "낙태", sort: "dasc" })
    expect(calls[1].extraParams.sort).toBe("dasc")
  })

  it.each(SearchDecisionsSchema.shape.domain.options.filter(d => d !== "precedent"))("%s 도 본문 범위를 법제처에 넘긴다", async domain => {
    const { client, calls } = api("<x/>", "<x/>")
    await searchDecisions(client, { domain, query: "육아휴직", ...(domain === "ministry" ? { options: { ministry: "molit" } } : {}) })
    expect(calls.map(c => c.extraParams.search)).toEqual([undefined, "2"])
  })
})

it("0건 안내의 재시도 제안은 방금 찾은 검색어를 다시 권하지 않는다", () => {
  expect(noResultHint("표현의 자유").content[0].text).toContain(`재시도 제안: "표현의" 또는 "자유"`)
  expect(noResultHint("건축 허가 취소").content[0].text).toContain(`재시도 제안: "건축" 또는 "건축 허가"`)
})
