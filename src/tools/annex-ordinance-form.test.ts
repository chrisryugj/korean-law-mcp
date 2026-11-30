import { describe, it, expect } from "vitest"
import { findMatchingAnnex } from "./annex-select.js"

// 안성시 주차장 설치 및 관리조례: 별표4(000400)와 별지4(000800)가 모두 '서식'으로 온다
const list: any[] = [
  { 별표번호: "000100", 별표명: "[별표 1] 공영주차장 주차요금표", 별표종류: "서식" },
  { 별표번호: "000800", 별표명: "별지4", 별표종류: "서식" },
  { 별표번호: "000200", 별표명: "별표2", 별표종류: "서식" },
  { 별표번호: "000400", 별표명: "별표4", 별표종류: "서식" },
]

describe("자치법규 별표/별지 번호 충돌", () => {
  it("bylSeq 000400 → 별표4", () => expect(findMatchingAnnex(list, "000400")?.별표번호).toBe("000400"))
  it("bylSeq 000800 → 별지4", () => expect(findMatchingAnnex(list, "000800")?.별표번호).toBe("000800"))
  it("'별표4' → 별표4", () => expect(findMatchingAnnex(list, "별표4")?.별표번호).toBe("000400"))
  it("'4' knd=1 → 별표4", () => expect(findMatchingAnnex(list, "4", "1")?.별표번호).toBe("000400"))
  it("'4' knd=2 → 별지4", () => expect(findMatchingAnnex(list, "4", "2")?.별표번호).toBe("000800"))
})
