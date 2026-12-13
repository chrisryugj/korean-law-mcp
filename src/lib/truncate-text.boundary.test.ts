import { describe, expect, it } from "vitest"
import { cutAtSafeBoundary } from "./truncate-text.js"

describe("cutAtSafeBoundary — 문장 경계는 원문 기준으로 판정", () => {
  it("컷 직전의 마침표 뒤에 숫자가 이어지면 문장 끝이 아니다", () => {
    const text = "첫 문장이다. 금액은 3.5억원이다"
    const budget = text.indexOf("3.") + 2 // 하드컷이 "…3." 에서 끝난다
    expect(cutAtSafeBoundary(text, budget)).toBe("첫 문장이다.")
  })

  it("컷 직전의 마침표 뒤에 원문 공백이 오면 그 자리가 경계다 (회귀)", () => {
    const text = "가다. 나다. 다음 문장"
    const budget = text.indexOf("나다.") + 3
    expect(cutAtSafeBoundary(text, budget)).toBe("가다. 나다.")
  })

  it("원문 끝의 마침표도 경계다 (회귀)", () => {
    const text = "가다. 나다."
    expect(cutAtSafeBoundary(text + " 꼬리", text.length)).toBe(text)
  })
})
