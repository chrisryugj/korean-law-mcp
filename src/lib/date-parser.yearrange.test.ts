import { describe, expect, it } from "vitest"
import { parseDateRange } from "./date-parser.js"

describe("explicit year ranges", () => {
  it.each([
    ["2020년부터 2023년까지 관세법 개정", "20200101", "20231231"],
    ["관세법 2020~2023", "20200101", "20231231"],
    ["2023~2020 관세법 개정", "20200101", "20231231"],
    ["2023년부터 2020년까지 관세법 개정", "20200101", "20231231"],
    ["2021-2021 판례", "20210101", "20211231"],
  ])("%s", (query, from, to) => {
    expect(parseDateRange(query).range).toEqual({ from, to })
  })

  it.each([
    "개인정보 2023-1234 판례",
    "공고 제2023-0045호",
    "12020-2023 판례",
    "공고 제2023-20245호",
    "공고 제2023-2024호",
  ])("does not read %s as a year range", (query) => {
    expect(parseDateRange(query).range).toBeUndefined()
  })
})
