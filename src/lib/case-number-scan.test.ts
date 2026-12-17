/** #226: 사건번호 전방 일치 후보가 첫 쪽을 채우고 정확 일치가 다음 쪽에 있을 때 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "./api-client.js"
import { verifyCaseCitations } from "./case-citation.js"
import { scanConstitutionalCase } from "./case-number-scan.js"

const precRow = (id: number, no: string) =>
  `<prec><판례일련번호>${id}</판례일련번호><사건명>시험</사건명><사건번호>${no}</사건번호>` +
  `<법원명>대법원</법원명><선고일자>19800909</선고일자></prec>`

/** 이슈 재현과 같은 모의 응답: display·page 를 지키고, emptyFrom 쪽부터는 빈 응답 */
function prefixApi(nums: string[], opts: { emptyFrom?: number; total?: number; detc?: boolean; reportedPage?: (page: number) => number; omitPage?: boolean } = {}) {
  const asked: Array<Record<string, string>> = []
  const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
    asked.push(q)
    const n = Number(q.display), page = Number(q.page || 1), start = (page - 1) * n
    const slice = opts.emptyFrom && page >= opts.emptyFrom ? [] : nums.slice(start, start + n)
    const total = opts.total ?? nums.length
    const pageTag = opts.omitPage ? "" : `<page>${opts.reportedPage?.(page) ?? page}</page>`
    if (opts.detc) {
      const rows = slice.map((s, i) => `<Detc><헌재결정례일련번호>${start + i + 1}</헌재결정례일련번호>` +
        `<사건명>x</사건명><사건번호>${s}</사건번호><종국일자>20000101</종국일자></Detc>`)
      return `<DetcSearch><totalCnt>${total}</totalCnt>${pageTag}${rows.join("")}</DetcSearch>`
    }
    return `<PrecSearch><totalCnt>${total}</totalCnt>${pageTag}` +
      slice.map((s, i) => precRow(start + i + 1, s)).join("") + `</PrecSearch>`
  }
  return { api: { fetchApi } as unknown as LawApiClient, asked }
}

const issueNums = () => [...Array.from({ length: 100 }, (_, i) => `80다7${100 + i}`), "80다7"]

describe("verifyCaseCitations: 전방 일치 후보 뒤쪽의 정확 일치 (#226)", () => {
  it("첫 쪽이 접두어 후보로 차도 다음 쪽을 확인해 실존으로 본다", async () => {
    const { api, asked } = prefixApi(issueNums())
    const r = await verifyCaseCitations(api, "대법원 80다7")
    expect(r.ok).toBe(1)
    expect(r.unknown).toBe(0)
    expect(r.lines[0]).toContain("✓ 80다7 실존")
    expect(asked.map(q => q.page)).toEqual(["1", "2"])
  })

  it("쪽 한도에 걸리면 미확인 사유에 한도와 확인한 후보 수를 밝힌다", async () => {
    const nums = Array.from({ length: 1000 }, (_, i) => `80다7${1000 + i}`)
    const { api, asked } = prefixApi(nums)
    const r = await verifyCaseCitations(api, "대법원 80다7")
    expect(r.ok).toBe(0)
    expect(r.fail).toBe(0)
    expect(r.unknown).toBe(1)
    expect(asked).toHaveLength(3)
    expect(r.lines[0]).toContain("조회 한도")
    expect(r.lines[0]).toContain("후보 1000건 중 300건만 확인")
    expect(r.lines[0]).not.toContain("검색되지 않음")
  })

  it("후보가 남았는데 응답이 중간에 비면 그 사실을 미확인 사유에 남긴다", async () => {
    const { api } = prefixApi(issueNums(), { emptyFrom: 2 })
    const r = await verifyCaseCitations(api, "대법원 80다7")
    expect(r.unknown).toBe(1)
    expect(r.lines[0]).toContain("2페이지 응답이 비어")
    expect(r.lines[0]).toContain("후보 101건 중 100건만 확인")
  })

  it("후보를 다 보고도 없으면 종전처럼 검색되지 않음으로 남긴다", async () => {
    const { api, asked } = prefixApi(issueNums().slice(0, 100))
    const r = await verifyCaseCitations(api, "대법원 80다7")
    expect(r.unknown).toBe(1)
    expect(asked).toHaveLength(1)
    expect(r.lines[0]).toContain("법제처 수록 판례에서 검색되지 않음")
  })

  it("헌재 결정례도 후보가 남았는데 응답이 비면 검색되지 않음으로 단정하지 않는다", async () => {
    const nums = Array.from({ length: 130 }, (_, i) => `2019헌바1${i}`)
    const { api } = prefixApi(nums, { emptyFrom: 2, detc: true })
    const r = await verifyCaseCitations(api, "헌재 2019헌바1 결정")
    expect(r.unknown).toBe(1)
    expect(r.lines[0]).toContain("헌재결정례 2페이지 응답이 비어")
    expect(r.lines[0]).not.toContain("검색되지 않음")
  })
})

/**
 * detc 의 nb= 결과는 기본이 사건명순이라 정확 일치가 수백 번째로 밀린다
 * (실측: 2017헌마1 430건 중 181번째, 2022헌마1 788건 중 711번째). 사건번호순이면 첫 쪽에 온다 (#229)
 */
describe("scanConstitutionalCase: 헌재결정례는 사건번호순으로 받는다", () => {
  it("사건번호순(nasc)으로 100건씩 3쪽까지 본다", async () => {
    const nums = Array.from({ length: 400 }, (_, i) => `2017헌마1${i}`)
    const { api, asked } = prefixApi(nums, { detc: true })
    const scan = await scanConstitutionalCase(api, "2017헌마1", i => i.사건번호 === "2017헌마1")
    expect(asked.map(q => [q.nb, q.sort, q.display, q.page])).toEqual([
      ["2017헌마1", "nasc", "100", "1"],
      ["2017헌마1", "nasc", "100", "2"],
      ["2017헌마1", "nasc", "100", "3"],
    ])
    expect(scan.stop).toBe("limit")
    expect(scan.checked).toBe(300)
  })
})

describe("verifyCaseCitations: 응답 쪽 번호가 요청과 다르면 확정하지 않는다", () => {
  // 1쪽에 2019헌바11, 2쪽에 2019헌바1이 오되 응답 쪽 번호가 둘 다 1인 합성 응답.
  // 2쪽 응답이 실제로 어느 쪽인지 알 수 없어, 그 안의 정확 일치로 실존을 확정하면 안 된다.
  const nums = [...Array.from({ length: 100 }, () => "2019헌바11"), "2019헌바1"]

  it("쪽 번호가 깨진 응답에서는 unknown으로 남긴다", async () => {
    const { api } = prefixApi(nums, { detc: true, reportedPage: () => 1 })
    const r = await verifyCaseCitations(api, "헌재 2019헌바1 결정")
    expect(r.ok).toBe(0)
    expect(r.unknown).toBe(1)
    expect(r.lines[0]).toContain("쪽 번호가 요청과 달라")
  })

  it("쪽 번호가 정상이면 종전대로 실존으로 본다", async () => {
    const { api } = prefixApi(nums, { detc: true })
    const r = await verifyCaseCitations(api, "헌재 2019헌바1 결정")
    expect(r.ok).toBe(1)
    expect(r.unknown).toBe(0)
  })

  it("2쪽 응답에 쪽 번호 태그가 아예 없으면 확정하지 않는다", async () => {
    // 파서는 <page> 가 없으면 1쪽으로 읽는다. 2쪽을 물었는데 1쪽으로 읽히면 미확인이 맞다
    const { api } = prefixApi(nums, { detc: true, omitPage: true })
    const r = await verifyCaseCitations(api, "헌재 2019헌바1 결정")
    expect(r.ok).toBe(0)
    expect(r.unknown).toBe(1)
    expect(r.lines[0]).toContain("쪽 번호가 요청과 달라")
  })

  /** 2026-12-17 실측 응답의 머리 형식: 루트에 질의 사건번호 메아리·numOfRows·resultCode 가 붙고 page 는 요청한 쪽을 돌려준다 */
  it("실제 응답 형식(헌재결정례 2쪽)에서는 실존으로 본다", async () => {
    const realHead = (page: number, total: number) =>
      `<?xml version="1.0" encoding="UTF-8"?><DetcSearch><target>detc</target><사건번호>2019헌바1</사건번호>` +
      `<section>evtNm</section><totalCnt>${total}</totalCnt><page>${page}</page><numOfRows>5</numOfRows>` +
      `<resultCode>00</resultCode><resultMsg>success</resultMsg>`
    const row = (id: number, no: string) =>
      `<Detc id="${id}"><헌재결정례일련번호>${id}</헌재결정례일련번호><종국일자>2019.06.25</종국일자>` +
      `<사건번호>${no}</사건번호><사건명><![CDATA[위헌소원]]></사건명></Detc>`
    const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
      const page = Number(q.page)
      if (page === 1) return realHead(1, 101) + Array.from({ length: 100 }, (_, i) => row(i + 1, `2019헌바1${i}`)).join("") + `</DetcSearch>`
      return realHead(page, 101) + row(101, "2019헌바1") + `</DetcSearch>`
    }
    const r = await verifyCaseCitations({ fetchApi } as unknown as LawApiClient, "헌재 2019헌바1 결정")
    expect(r.ok).toBe(1)
    expect(r.unknown).toBe(0)
  })

  it("실제 응답 형식(판례 1쪽)에서 루트의 공포번호 메아리는 일치로 읽지 않는다", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?><PrecSearch><target>prec</target><키워드>*</키워드>` +
      `<공포번호>2013다6138</공포번호><section>evtNm</section><totalCnt>1</totalCnt><page>1</page>` +
      `<prec id="1"><판례일련번호>204201</판례일련번호><사건명><![CDATA[손해배상(기)]]></사건명>` +
      `<사건번호>2013다61381</사건번호><선고일자>2018.10.30</선고일자><법원명>대법원</법원명></prec></PrecSearch>`
    const r = await verifyCaseCitations({ fetchApi: async () => xml } as unknown as LawApiClient, "2013다6138")
    expect(r.ok).toBe(0)
    expect(r.lines[0]).toContain("검색되지 않음")
  })
})
