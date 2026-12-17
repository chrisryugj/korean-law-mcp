/** get_precedent_text. 사건번호로 바로 (법제처 law-mcp get_precedent case_no 대조) */
import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { getPrecedentText } from "./precedents.js"

describe("get_precedent_text caseNumber", () => {
  it("같은 사건번호의 판례일련번호를 찾아 본문을 받는다", async () => {
    const fetchApi = vi.fn(async ({ endpoint, extraParams }: { endpoint: string; extraParams: Record<string, string> }) => {
      if (endpoint === "lawSearch.do") return `<PrecSearch><totalCnt>2</totalCnt><prec id="1"><판례일련번호>111</판례일련번호><사건번호>2013다613810</사건번호></prec><prec id="2"><판례일련번호>222</판례일련번호><사건번호>2013다61381</사건번호></prec></PrecSearch>`
      return JSON.stringify({ PrecService: { 판례정보일련번호: extraParams.ID, 사건명: "손해배상", 사건번호: "2013다61381", 법원명: "대법원", 선고일자: "20140101", 판시사항: "판시", 판결요지: "요지", 판례내용: "내용" } })
    })
    const r = await getPrecedentText({ fetchApi } as unknown as LawApiClient, { caseNumber: "2013다 61381" })
    expect(fetchApi.mock.calls[0][0].extraParams.nb).toBe("2013다61381")
    expect(fetchApi.mock.calls.some(c => c[0].extraParams?.ID === "222")).toBe(true)
    expect(r.isError).toBeFalsy()
  })
  it("없으면 NOT_FOUND", async () => {
    const fetchApi = vi.fn(async () => `<PrecSearch><totalCnt>0</totalCnt></PrecSearch>`)
    const r = await getPrecedentText({ fetchApi } as unknown as LawApiClient, { caseNumber: "2099다1" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("[NOT_FOUND]")
    // 헌재 사건번호는 이 경로로 오지 않는다. 판례 부호 예로 헌가를 들지 않는다
    expect(r.content[0].text).not.toContain("헌가")
  })
})

/** 헌재 사건번호는 판례(prec)에 없다. 헌재결정례(detc)에서 찾아 결정을 준다 (#229) */
describe("get_precedent_text caseNumber: 헌재 사건번호", () => {
  const detcRow = (id: string, no: string, name: string) =>
    `<Detc><헌재결정례일련번호>${id}</헌재결정례일련번호><사건명>${name}</사건명>` +
    `<사건번호>${no}</사건번호><종국일자>1999.10.21</종국일자></Detc>`
  const detcSearch = (...rows: string[]) => `<DetcSearch><totalCnt>${rows.length}</totalCnt><page>1</page>${rows.join("")}</DetcSearch>`
  const detcService = JSON.stringify({ DetcService: {
    헌재결정례일련번호: "137343", 사건번호: "97헌바26", 사건명: "도시계획법 제6조 위헌소원", 종국일자: "19991021",
    판시사항: "도시계획시설의 결정으로 인한 토지재산권 제한의 내용", 결정요지: "결정요지 본문", 전문: "전문 본문",
  } })
  const client = (search: string) => {
    const calls: Array<{ endpoint: string; target: string; extraParams: Record<string, string> }> = []
    const fetchApi = vi.fn(async (opts: { endpoint: string; target: string; extraParams: Record<string, string> }) => {
      calls.push(opts)
      if (opts.target !== "detc") return `<PrecSearch><totalCnt>0</totalCnt></PrecSearch>`
      // 응답 쪽 번호는 요청한 쪽을 되돌려준다 — 고정하면 쪽 번호 불일치로 읽힌다
      return opts.endpoint === "lawSearch.do"
        ? search.replace("<page>1</page>", `<page>${opts.extraParams.page || 1}</page>`)
        : detcService
    })
    return { api: { fetchApi } as unknown as LawApiClient, calls }
  }

  it("헌재결정례에서 같은 사건번호를 찾아 결정 본문을 준다", async () => {
    const { api, calls } = client(detcSearch(detcRow("1", "2019헌바26", "다른 사건"), detcRow("137343", "97헌바26", "도시계획법 제6조 위헌소원")))
    const r = await getPrecedentText(api, { caseNumber: "97헌바 26" })
    expect(r.isError).toBeFalsy()
    expect(calls.map(c => c.target)).not.toContain("prec")
    expect(calls[0].extraParams.nb).toBe("97헌바26")
    expect(calls.some(c => c.endpoint === "lawService.do" && c.extraParams.ID === "137343")).toBe(true)
    const text = r.content[0].text
    expect(text).toContain("도시계획법 제6조 위헌소원")
    expect(text).toContain("결정요지 본문")
    expect(text).toContain('get_decision_text(domain="constitutional", id="137343")')
  })

  it("조회 한도에 걸리면 확인한 범위를 밝히고 부존재로 단정하지 않는다", async () => {
    const rows = Array.from({ length: 100 }, (_, i) => detcRow(String(i + 2), `2017헌마1${i}`, "다른 사건")).join("")
    const { api, calls } = client(`<DetcSearch><totalCnt>430</totalCnt><page>1</page>${rows}</DetcSearch>`)
    const r = await getPrecedentText(api, { caseNumber: "2017헌마1" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("조회 한도")
    expect(r.content[0].text).toContain("부존재로 단정하지 마세요")
    expect(calls).toHaveLength(3)
    expect(calls.some(c => c.endpoint === "lawService.do")).toBe(false)
  })

  it("헌재결정례에도 정확히 같은 사건번호가 없으면 NOT_FOUND", async () => {
    const { api, calls } = client(detcSearch(detcRow("1", "2019헌바26", "다른 사건")))
    const r = await getPrecedentText(api, { caseNumber: "97헌바26" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("[NOT_FOUND]")
    expect(r.content[0].text).toContain("헌재결정례")
    expect(calls.map(c => c.target)).not.toContain("prec")
    expect(calls.some(c => c.endpoint === "lawService.do")).toBe(false)
  })
})
