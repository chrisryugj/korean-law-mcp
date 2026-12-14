/** #227 보강: 단기 연도 시절 사건부호 전체와 연도 경계, 다른 인용 경로 */
import { describe, expect, it } from "vitest"
import { compactCaseNumbers, extractCaseNumbers, isImpossibleCaseNumber } from "./case-citation.js"
import { routeQuery } from "./query-router.js"
import { buildCompactLegalQueries } from "../tools/compact-query-planner.js"

describe("단기 연도 사건부호 (#227)", () => {
  // 법제처 수록 판례에서 확인한 사건번호
  it.each([
    "4294민상1149", "4290형상57", "4294행상66", "4294민재항675", "4294형재항30", "4288민항4",
    "4294형항45", "4294행항8", "4294민특상2", "4294민준재4", "4294형재17", "4286비상13",
    "4285형비상1", "4292민공112", "4292형공704", "4291민재2", "4292민222", "4293행129", "4291형161",
  ])("%s 를 사건번호로 추출한다", caseNo => {
    expect(extractCaseNumbers(`대법원 ${caseNo} 판결`)).toEqual([caseNo])
  })

  it("띄어 쓴 단기 연도 인용도 받는다", () => {
    expect(extractCaseNumbers("대법원 4294 민재항 675 결정")).toEqual(["4294민재항675"])
  })

  it("단기 부호는 서기 연도 뒤에서 사건번호가 되지 않는다", () => {
    expect(extractCaseNumbers("2020 비상 3단계 대응")).toEqual([])
    expect(extractCaseNumbers("2024민3 사업, 1999행5 계획")).toEqual([])
    expect(extractCaseNumbers("87민상77")).toEqual([])
  })

  it("현행 부호의 인용과 수량 가드는 그대로다", () => {
    expect(extractCaseNumbers("대법원 2013다61381, 96누4671, 2024헌바107")).toEqual(["2013다61381", "96누4671", "2024헌바107"])
    expect(extractCaseNumbers("4294민상1149명 증가")).toEqual([])
    expect(extractCaseNumbers("제4294민상1149")).toEqual([])
  })
})

describe("isImpossibleCaseNumber: 단기·서기 연도 경계 (#227)", () => {
  it("단기 4359(서기 2026)까지는 미래가 아니고 4360(서기 2027)부터 미래다", () => {
    expect(isImpossibleCaseNumber("4359민상1", 2026)).toBe(false)
    expect(isImpossibleCaseNumber("4360민상1", 2026)).toBe(true)
  })

  it("4000 미만 4자리 연도는 서기로 읽고, 4000 이상은 단기로 읽는다", () => {
    expect(isImpossibleCaseNumber("3999다1", 2026)).toBe(true)
    expect(isImpossibleCaseNumber("4000다1", 2026)).toBe(false)
  })

  it("서기 연도 판정은 바뀌지 않는다", () => {
    expect(isImpossibleCaseNumber("2026다1", 2026)).toBe(false)
    expect(isImpossibleCaseNumber("2027다1", 2026)).toBe(true)
    expect(isImpossibleCaseNumber("96누4671", 2026)).toBe(false)
  })

  it("단기 부호 가운데 한 글자 부호도 실재 부호로 본다", () => {
    expect(isImpossibleCaseNumber("4400행1", 2026)).toBe(true)
    expect(isImpossibleCaseNumber("4293행129", 2026)).toBe(false)
  })
})

describe("단기 연도 사건번호의 다른 경로 (#227)", () => {
  it("판례 검색 보정이 단기 연도 사건번호를 사건번호 후보로 잡는다", () => {
    const candidates = buildCompactLegalQueries({ originalQuery: "대법원 4287민상77 판결 요지" })
    expect(candidates.find(c => c.source === "case_number")?.query).toBe("4287민상77")
  })

  it("자연어 라우팅이 단기 연도 사건번호의 생사 확인을 cite_check 로 보낸다", () => {
    const r = routeQuery("4294민상1149 아직 유효해?")
    expect(r.tool).toBe("cite_check")
    expect(r.params.caseNumber).toBe("4294민상1149")
  })
})

describe("compactCaseNumbers: 띄어 쓴 사건번호만 붙인다", () => {
  it("2자리·4자리·단기 연도 사건번호를 붙인다", () => {
    expect(compactCaseNumbers("대법원 96 누 4671 판결과 2013 다 61381, 4294 민재항 675"))
      .toBe("대법원 96누4671 판결과 2013다61381, 4294민재항675")
  })

  it("수량 산문·조문 번호·날짜는 그대로 둔다", () => {
    for (const text of ["2030 도 3000 명이 증가", "제3조 제2항 제1호", "2024. 12. 31. 기준", "12다리 공사"]) {
      expect(compactCaseNumbers(text)).toBe(text)
    }
  })
})

describe("부존재 단정 게이트: 2자리 연도는 단정하지 않는다", () => {
  it("2자리 연도 사건번호는 어떤 연도도 실존 불가로 보지 않는다", () => {
    for (const caseNo of ["96누4671", "99다1", "27다1", "80다7"]) {
      expect(isImpossibleCaseNumber(caseNo, 2026)).toBe(false)
    }
  })
})
