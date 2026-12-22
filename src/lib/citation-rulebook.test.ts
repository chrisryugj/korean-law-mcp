/** 자치법규·행정규칙 글을 항·호로 가르기와 별표 제목 번호 읽기. 글은 2026-12-22~23 법제처 응답의 모양(줄바꿈 없이 "…한다.1. 가2. 나")이다 */
import { describe, expect, it } from "vitest"
import { annexTitleIs, articleUnit, isRuleFirstName, isRuleName, isRuleOnlyName } from "./citation-rulebook.js"

const shape = (text: string) => (articleUnit("", text).항 ?? []).map((h: any) => [h.항번호 ?? null, h.호.map((x: any) => x.호번호 + (x.호가지번호 ? `의${x.호가지번호}` : ""))])

describe("조 글을 항·호로 가르기", () => {
  it("①②와 1. 2. 를 차례로 이어지는 번호만 가른다", () => {
    expect(shape("제3조(지정)① 다음 각 호와 같다.1. 가2. 나② 관리한다.")).toEqual([["①", ["1.", "2."]], ["②", []]])
    expect(shape("제3조(지정) 다음 각 호와 같다.1. 가1의2. 나2. 다2의2. 라2의3. 마3. 바")).toEqual([[null, ["1.", "1.의2", "2.", "2.의2", "2.의3", "3."]]])
    expect(articleUnit("목적", "제1조(목적) 정한다.").항).toBeUndefined()
  })

  it("날짜·개정 표시·소수·다른 조의 호 번호는 호가 아니다", () => {
    expect(shape("제3조 2024. 1. 2. 이후 1.5배로 한다. <개정 2020. 1. 1., 2021. 2. 2.> 제1. 항")).toEqual([])
    expect(shape("제3조 다음과 같다.1. 2024. 2. 3. 이전 2. 그 밖")).toEqual([[null, ["1.", "2."]]])
    // 건너뛴 번호는 잇지 않는다
    expect(shape("제3조 다음과 같다.1. 가3. 다")).toEqual([[null, ["1."]]])
  })

  it("호의 글은 다음 호 앞까지, 조 글은 첫 항 앞까지다", () => {
    const u = articleUnit("지정", "제3조(지정)① 다음 각 호와 같다.1. 주택가2. 상가② 관리한다.")
    expect(u.조문제목).toBe("지정")
    expect(u.조문내용).toBe("제3조(지정)")
    expect(u.항[0].호.map((h: any) => h.호내용)).toEqual(["1. 주택가", "2. 상가"])
    expect(u.항[1].항내용).toBe("② 관리한다.")
  })
})

describe("별표 제목의 번호", () => {
  const is = (title: string, kind: "별표" | "서식", main: number, sub = 0) => annexTitleIs(title, { kind, main, sub })

  it("표기가 달라도 종류·번호·가지번호로 견준다", () => {
    expect(is("[별표 1] 공영주차장 주차요금표", "별표", 1)).toBe(true)
    expect(is("[별지 제3호의2서식] 신청서", "서식", 3, 2)).toBe(true)
    expect(is("별지제1호서식", "서식", 1)).toBe(true)
    expect(is("【별표 제2호】 기준", "별표", 2)).toBe(true)
    expect(is("별표", "별표", 0)).toBe(true)
  })

  it("종류나 번호가 다르면 아니다", () => {
    expect(is("[별표 1] 요금표", "서식", 1)).toBe(false)
    expect(is("[별표 1의2] 요금표", "별표", 1)).toBe(false)
    expect(is("[별표 12] 요금표", "별표", 1)).toBe(false)
    expect(is("주차요금표(별표 1)", "별표", 1)).toBe(false)
  })
})

describe("이름의 종류", () => {
  it("조례·지침은 법령에 없고, 시·도로 시작하는 규칙과 …기준은 자치법규·행정규칙부터 본다", () => {
    for (const n of ["광진구 주차장 조례", "서울특별시 광진구 주차장 조례 시행 규칙", "표준 개인정보 보호지침"]) expect(isRuleOnlyName(n), n).toBe(true)
    for (const n of ["부산광역시동래구 사무위임 규칙", "경기도 사무전결처리 규칙", "개인정보의 안전성 확보조치 기준"]) expect([isRuleOnlyName(n), isRuleFirstName(n)], n).toEqual([false, true])
    // 부령·대통령령 꼴은 법령부터. "○○법 시행규칙" 은 자치법규·행정규칙이 아니다
    expect([isRuleFirstName("도로의 구조·시설 기준에 관한 규칙"), isRuleName("도로의 구조·시설 기준에 관한 규칙")]).toEqual([false, true])
    expect([isRuleName("주차장법 시행규칙"), isRuleName("주차장법"), isRuleName("주차장법 시행령")]).toEqual([false, false, false])
  })
})
