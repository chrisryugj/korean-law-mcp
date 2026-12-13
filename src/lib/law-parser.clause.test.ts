import { describe, expect, it } from "vitest"
import { buildJO, buildOrdinanceJO, normalizeArticle } from "./law-parser.js"

// 조문에 항·호·목이 붙어 오면 그 부분을 떼고 조문만 읽는다. 가지번호 바로 뒤에 항 번호가
// 붙으면("제3조의2제1항" → 공백·"제" 제거 후 "3조의21항") 가지번호까지 항 번호로 읽혀 지워졌다.
describe("an article with a branch number followed by a clause, item or sub-item", () => {
  it.each([
    ["제3조의2제1항", "000302", "제3조의2"],
    ["제3조의2 제1항", "000302", "제3조의2"],
    ["제3조의2 제1 항", "000302", "제3조의2"],
    ["제3조의2 제 1 항 제 2 호", "000302", "제3조의2"],
    ["제10조의12제3항제2호", "001012", "제10조의12"],
    ["제5조의3제4호", "000503", "제5조의3"],
    ["제7조의2제1항제1호가목", "000702", "제7조의2"],
    ["제38조제1항", "003800", "제38조"],
    ["제3조의2", "000302", "제3조의2"],
  ])("%s", (input, jo, label) => {
    expect(buildJO(input)).toBe(jo)
    expect(normalizeArticle(input)).toBe(label)
  })

  it("keeps the branch number in an ordinance JO code", () => {
    expect(buildOrdinanceJO("제3조의2제1항")).toBe("030200")
  })
})
