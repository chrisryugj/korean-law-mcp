/**
 * get_precedent_text(caseNumber)에 "헌법재판소 1999. 10. 21. 97헌바26 결정"처럼 인용 문장을 그대로 주면
 * 공백만 지운 문자열로 판례를 찾아 실존 결정·판결도 [NOT_FOUND] 였다. cite_check 는 같은 입력을 받는다.
 * 사건번호가 하나만 들어 있으면 그것으로 찾는다 (#229 리뷰)
 */
import { beforeEach, describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { getPrecedentText, precedentCache } from "./precedents.js"

beforeEach(() => precedentCache.clear())

function client() {
  const asked: Array<{ target: string; endpoint: string; q: Record<string, string> }> = []
  const fetchApi = async ({ target, endpoint, extraParams: q }: { target: string; endpoint: string; extraParams: Record<string, string> }) => {
    asked.push({ target, endpoint, q })
    if (target === "detc") {
      if (endpoint === "lawService.do") {
        return JSON.stringify({ DetcService: { 헌재결정례일련번호: "137343", 사건번호: "97헌바26", 사건명: "도시계획법 제6조 위헌소원", 종국일자: "19991021", 전문: "결정 전문" } })
      }
      return `<DetcSearch><totalCnt>1</totalCnt><page>1</page><Detc><헌재결정례일련번호>137343</헌재결정례일련번호>` +
        `<사건명>도시계획법 제6조 위헌소원</사건명><사건번호>97헌바26</사건번호><종국일자>1999.10.21</종국일자></Detc></DetcSearch>`
    }
    if (endpoint === "lawService.do") {
      return JSON.stringify({ PrecService: { 사건명: "손해배상(기)", 사건번호: "2013다61381", 법원명: "대법원", 선고일자: "20181030", 판시사항: "판시", 판결요지: "요지", 판례내용: "내용" } })
    }
    const hit = q.nb === "2013다61381"
    return `<PrecSearch><totalCnt>${hit ? 1 : 0}</totalCnt><page>1</page>` + (hit
      ? `<prec><판례일련번호>9</판례일련번호><사건명>손해배상(기)</사건명><사건번호>2013다61381</사건번호><법원명>대법원</법원명><선고일자>2018.10.30</선고일자></prec>`
      : "") + `</PrecSearch>`
  }
  return { api: { fetchApi } as unknown as LawApiClient, asked }
}

describe("get_precedent_text caseNumber 에 인용 문장", () => {
  it("헌재 결정 인용 문장에서 사건번호를 골라 헌재결정례에서 찾는다", async () => {
    const { api, asked } = client()
    const r = await getPrecedentText(api, { caseNumber: "헌법재판소 1999. 10. 21. 97헌바26 결정" })
    expect(r.isError).toBeFalsy()
    expect(r.content[0].text).toContain("도시계획법 제6조 위헌소원")
    expect(asked[0]).toMatchObject({ target: "detc", q: { nb: "97헌바26" } })
  })

  it("판결 인용 문장에서 사건번호를 골라 판례에서 찾는다", async () => {
    const { api, asked } = client()
    const r = await getPrecedentText(api, { caseNumber: "대법원 2018. 10. 30. 선고 2013다61381 전원합의체 판결" })
    expect(r.isError).toBeFalsy()
    expect(r.content[0].text).toContain("손해배상(기)")
    expect(asked[0]).toMatchObject({ target: "prec", q: { nb: "2013다61381" } })
  })

  it("사건번호가 둘 이상이면 고르지 않고 조회하지도 않는다", async () => {
    const { api, asked } = client()
    const r = await getPrecedentText(api, { caseNumber: "2013다61381, 97헌바26" })
    expect(r.isError).toBe(true)
    expect(r.content[0].text).toContain("[INVALID_PARAMETER]")
    expect(asked).toEqual([])
  })
})
