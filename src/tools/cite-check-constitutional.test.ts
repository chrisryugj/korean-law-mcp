/**
 * cite_check: 헌재 사건번호 (#229)
 *
 * 헌재 결정은 판례(prec)에 없어 실존 결정도 "[NOT_FOUND] … '해당 데이터 없음'을 사용자에게 명시하세요"로
 * 끝났다. 후속 인용 역추적·변경 감지는 판례 기준이라 헌재 결정에는 하지 않고, 실존만 헌재결정례(detc)에서
 * 확인해 그 사실과 한계를 함께 알린다.
 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { citeCheck } from "./cite-check.js"

const detcRow = (id: string, no: string, name: string) =>
  `<Detc><헌재결정례일련번호>${id}</헌재결정례일련번호><사건명>${name}</사건명>` +
  `<사건번호>${no}</사건번호><종국일자>1999.10.21</종국일자></Detc>`
const detcSearch = (...rows: string[]) =>
  `<DetcSearch><totalCnt>${rows.length}</totalCnt><page>1</page>${rows.join("")}</DetcSearch>`

function client(search: string) {
  const calls: Array<{ endpoint: string; target: string; extraParams: Record<string, string> }> = []
  const fetchApi = async (opts: { endpoint: string; target: string; extraParams: Record<string, string> }) => {
    calls.push(opts)
    // 응답 쪽 번호는 요청한 쪽을 되돌려준다 — 고정하면 쪽 번호 불일치로 읽힌다
    return opts.target === "detc"
      ? search.replace("<page>1</page>", `<page>${opts.extraParams.page || 1}</page>`)
      : `<PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>`
  }
  return { api: { fetchApi } as unknown as LawApiClient, calls }
}

describe("cite_check: 헌재 사건번호", () => {
  it("헌재결정례에 있으면 '데이터 없음' 대신 실존과 후속 추적 미지원을 알린다", async () => {
    const { api, calls } = client(detcSearch(
      detcRow("1", "2019헌바26", "다른 사건"),
      detcRow("137343", "97헌바26", "도시계획법 제6조 위헌소원"),
    ))
    const r = await citeCheck(api, { caseNumber: "헌법재판소 1999. 10. 21. 97헌바26 결정", display: 20, deepScan: true })
    const text = r.content[0].text
    expect(r.isError).toBeFalsy()
    expect(text).not.toContain("[NOT_FOUND]")
    expect(text).not.toContain("해당 데이터 없음")
    expect(text).toContain("97헌바26")
    expect(text).toContain("도시계획법 제6조 위헌소원")
    expect(text).toContain("헌법재판소 1999.10.21 결정 97헌바26")
    expect(text).toContain("후속 인용")
    expect(text).toContain('get_decision_text(domain="constitutional", id="137343")')
    // 판례 기준의 역추적(prec 본문 검색)을 돌려 헌재 결정에 판례 판정을 붙이지 않는다
    expect(calls.map(c => c.target)).toEqual(["detc"])
    expect(calls[0].extraParams.nb).toBe("97헌바26")
  })

  it("조회 한도에 걸리면 부존재로 단정하지 말라고만 하고 '해당 데이터 없음'을 말하게 하지 않는다", async () => {
    const rows = Array.from({ length: 100 }, (_, i) => detcRow(String(i + 2), `2017헌마1${i}`, "다른 사건")).join("")
    const { api, calls } = client(`<DetcSearch><totalCnt>430</totalCnt><page>1</page>${rows}</DetcSearch>`)
    const r = await citeCheck(api, { caseNumber: "2017헌마1", display: 20, deepScan: false })
    const text = r.content[0].text
    expect(r.isError).toBe(true)
    expect(text).toContain("조회 한도")
    expect(text).toContain("부존재로 단정하지 마세요")
    expect(text).not.toContain("해당 데이터 없음")
    expect(calls).toHaveLength(3)
  })

  it("헌재결정례에도 정확히 같은 사건번호가 없으면 NOT_FOUND", async () => {
    const { api, calls } = client(detcSearch(detcRow("1", "2019헌바26", "다른 사건")))
    const r = await citeCheck(api, { caseNumber: "97헌바26", display: 20, deepScan: false })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("[NOT_FOUND]")
    expect(r.content[0].text).toContain("헌재결정례")
    expect(calls.map(c => c.target)).toEqual(["detc"])
  })
})
