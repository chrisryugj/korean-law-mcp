import { describe, expect, it } from "vitest"
import { pickHangHo } from "./applicable-law.js"
import { splitJo } from "../lib/jo-filter.js"

describe("applicable_law 항·호 자르기", () => {
  it("jo 의 항·호를 가르고, 그 항(호)만 조 머리와 함께 낸다", () => {
    expect(splitJo("제44조 제1항 제2호")).toEqual({ article: "제44조", hang: 1, ho: 2 })
    expect(splitJo("제10조의2")).toEqual({ article: "제10조의2", hang: undefined, ho: undefined })
    const unit = { 조문내용: "제44조(술에 취한 상태에서의 운전 금지)", 항: [
      { 항번호: "①", 항내용: "① 누구든지 술에 취한 상태에서 운전하여서는 아니 된다.", 호: [{ 호번호: "1.", 호내용: "1. 가" }, { 호번호: "2.", 호내용: "2. 나" }] },
      { 항번호: "②", 항내용: "② 경찰공무원은 측정할 수 있다." },
    ] }
    expect(pickHangHo(unit, 1, 2)).toBe("제44조(술에 취한 상태에서의 운전 금지)\n① 누구든지 술에 취한 상태에서 운전하여서는 아니 된다.\n2. 나")
    expect(pickHangHo(unit, 2)).toContain("② 경찰공무원은")
    expect(pickHangHo(unit)).toBeUndefined()
  })

  it("띄어 쓴 항·호(\"1항\")도 공백을 지우기 전에 갈라 가지번호와 항을 지킨다", () => {
    expect(splitJo("제10조의2 1항")).toEqual({ article: "제10조의2", hang: 1, ho: undefined })
    expect(splitJo("제44조 1항 2호")).toEqual({ article: "제44조", hang: 1, ho: 2 })
    expect(splitJo("제44조제1항제2호")).toEqual({ article: "제44조", hang: 1, ho: 2 })
  })

  it("제15호를 고르면 가지 호(제15호의2)는 빼고 낸다", () => {
    // 법제처는 가지 호를 호번호 "15." + 호가지번호 "2" 로 준다(2026-12-20 실측, 건축법 시행령 제2조)
    const unit = { 조문내용: "제9조(시험)", 항: [{ 항번호: "①", 항내용: "① 다음 각 호와 같다.", 호: [
      { 호번호: "15.", 호내용: "15. 본 호" },
      { 호번호: "15.", 호가지번호: "2", 호내용: "15의2. 가지 호" },
    ] }] }
    expect(pickHangHo(unit, 1, 15)).toBe("제9조(시험)\n① 다음 각 호와 같다.\n15. 본 호")
  })

  it("20 을 넘는 항(㉑)도 고른다", () => {
    const unit = { 조문내용: "제116조(과태료)", 항: [
      { 항번호: "①", 항내용: "① 첫째 항." },
      { 항번호: "㉑", 항내용: "㉑ 스물한째 항." },
    ] }
    expect(pickHangHo(unit, 21)).toBe("제116조(과태료)\n㉑ 스물한째 항.")
  })
})
