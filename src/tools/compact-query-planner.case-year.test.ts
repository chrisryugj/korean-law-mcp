/**
 * 판례 검색 보정의 사건번호 인식: 2자리 연도와 경계 (#226 후속)
 * 보정 검색은 4자리 연도 전용 패턴을 써서 "96누4671"처럼 2000년 이전 판례의 2자리 연도 인용을 놓쳤고,
 * 앞뒤 경계가 없어 "2030도3000명"·"12023다1" 같은 산문 안의 숫자도 사건번호로 읽었다.
 * 이제 lib/case-citation 의 extractCaseNumbers 규칙 하나를 쓴다.
 */
import { describe, expect, it } from "vitest"
import { buildCompactLegalQueries } from "./compact-query-planner.js"

const candidatesOf = (query: string) => buildCompactLegalQueries({ originalQuery: query, max: 8 })
const caseNumberOf = (query: string) => candidatesOf(query).find(c => c.source === "case_number")?.query

describe("보정 검색 사건번호: 2자리 연도", () => {
  it.each([
    ["96누4671 판결 요지", "96누4671"],
    ["대법원 80다7 판결", "80다7"],
    ["대법원 1995. 3. 10. 선고 94다51543 판결", "94다51543"],
    ["대법원 96 누 4671 판결의 취지", "96누4671"],
    ["86도1234 사건 판례", "86도1234"],
    ["2013다61381 판결 알려줘", "2013다61381"],
    ["대법원 4287민상77 판결 요지", "4287민상77"],
  ])("%s 에서 %s 를 사건번호 후보로 잡는다", (query, caseNo) => {
    expect(caseNumberOf(query)).toBe(caseNo)
  })

  it("띄어 쓴 2자리 연도 사건번호를 원 질의 후보에서 한 낱말로 붙인다", () => {
    const original = buildCompactLegalQueries({ originalQuery: "대법원 96 누 4671 판결 요지", includeOriginal: true, max: 8 })
      .find(c => c.source === "original_query")?.query
    expect(original).toContain("96누4671")
  })
})

describe("보정 검색 사건번호: 오탐 방지", () => {
  it.each([
    "12다리 공사 하자 판례",
    "제3호 5다 판례",
    "제12다3 판례",
    "2030도3000명 증가 관련 판례",
    "2030 도 3000 명이 증가한 판례",
    "12023다1 판례",
    "2024.12.31 손해배상 판례",
    "50억원 손해배상 판례",
    "제3조 제2항 판례",
    "민법 제750조 손해배상 판례",
    "2020년 근로계약 해지 판례",
    "2019 임금체불 손해배상",
    "87민 판례",
  ])("%s 에서는 사건번호 후보를 만들지 않는다", query => {
    expect(caseNumberOf(query)).toBeUndefined()
  })
})
