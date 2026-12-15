/**
 * CLI 자연어 라우터: 판례 생사 질의에 사건번호가 여럿이면 (#229 리뷰)
 * cite_check 는 사건번호 하나만 받는다. 첫 번호만 골라 보내면 나머지는 말없이 빠진다.
 * 서로 다른 사건번호가 둘 이상이면 여러 인용을 한 번에 보는 verify_citations 로 문장 전체를 보낸다.
 */
import { describe, expect, it } from "vitest"
import { routeQuery } from "./query-router.js"

describe("판례 생사 질의의 사건번호 수", () => {
  it("서로 다른 사건번호가 둘이면 verify_citations 로 문장 전체를 보낸다", () => {
    const q = "2013다61381 이랑 97헌바26 아직 유효해?"
    const r = routeQuery(q)
    expect(r.tool).toBe("verify_citations")
    expect(r.params).toEqual({ text: q })
    expect(r.matchedPattern).toBe("cite_check")
  })

  it("키워드가 앞에 오는 어순도 같다", () => {
    const r = routeQuery("아직 유효한지 봐줘: 대법원 2013다61381, 대법원 2018다1234")
    expect(r.tool).toBe("verify_citations")
  })

  it("사건번호가 하나면 지금처럼 cite_check 로 그 번호를 보낸다", () => {
    const r = routeQuery("2013다61381 아직 유효해?")
    expect(r.tool).toBe("cite_check")
    expect(r.params).toEqual({ caseNumber: "2013다61381" })
  })

  it("같은 번호를 띄어 쓰거나 되풀이해도 하나로 본다", () => {
    const r = routeQuery("2013다61381(2013다 61381) 판례 아직 유효해?")
    expect(r.tool).toBe("cite_check")
    expect(r.params).toEqual({ caseNumber: "2013다61381" })
  })
})
