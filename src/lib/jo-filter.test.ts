import { describe, expect, it } from "vitest"
import { parseJoFilter } from "./jo-filter.js"

describe("parseJoFilter: jo 조 필터 입력", () => {
  it("항·호 꼬리를 떼고 조로 읽는다 (붙여 쓴 꼴·띄어 쓴 꼴·제 없는 꼴)", () => {
    expect(parseJoFilter("제10조의2 제1항")).toEqual({ no: 10, branch: 2 })
    expect(parseJoFilter("제10조의2제1항제3호")).toEqual({ no: 10, branch: 2 })
    expect(parseJoFilter("제10조의2 1항")).toEqual({ no: 10, branch: 2 })
    expect(parseJoFilter("10 1항")).toEqual({ no: 10, branch: 0 })
    expect(parseJoFilter("10의2 제1항")).toEqual({ no: 10, branch: 2 })
  })

  it("꼬리 없는 꼴과 6자리 JO 코드는 종전처럼 읽는다", () => {
    expect(parseJoFilter("제12조")).toEqual({ no: 12, branch: 0 })
    expect(parseJoFilter("15")).toEqual({ no: 15, branch: 0 })
    expect(parseJoFilter("137의2")).toEqual({ no: 137, branch: 2 })
    expect(parseJoFilter("제 9 조 의 2")).toEqual({ no: 9, branch: 2 })
    expect(parseJoFilter("001002")).toEqual({ no: 10, branch: 2 })
  })

  it("조 번호로 읽지 못하면 undefined (호출부가 명시 오류를 낸다)", () => {
    expect(parseJoFilter("제1장")).toBeUndefined()
    expect(parseJoFilter("사용료")).toBeUndefined()
    expect(parseJoFilter("제10조의2 가목")).toBeUndefined()
    expect(parseJoFilter("")).toBeUndefined()
  })
})
