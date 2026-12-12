import { describe, expect, it } from "vitest"
import { extractSummary } from "./truncate-text.js"

describe("extractSummary — 헤더 바로 뒤의 다음 섹션 헤더를 건너뛰지 않는다", () => {
  it("섹션 앞 2줄 직후에 오는 헤더도 모은다", () => {
    const text = ["제목", "▶ 판시사항", "가1", "가2", "▶ 판결요지", "나1", "나2", "▶ 참조조문", "다1"].join("\n")
    const out = extractSummary(text, 10_000)
    expect(out).toContain("▶ 판시사항")
    expect(out).toContain("▶ 판결요지")
    expect(out).toContain("▶ 참조조문")
  })

  it("헤더 바로 다음 줄이 또 헤더이면(본문이 비어 있으면) 그 헤더도 모은다", () => {
    const text = ["제목", "▶ 판시사항", "▶ 판결요지", "나1", "▶ 참조조문", "다1"].join("\n")
    const out = extractSummary(text, 10_000)
    expect(out).toContain("▶ 판결요지")
    expect(out).toContain("▶ 참조조문")
  })

  it("헤더 다음 줄이 하나뿐일 때도 뒤따르는 헤더를 모은다", () => {
    const text = ["제목", "▶ 판시사항", "가1", "▶ 판결요지", "나1", "나2", "나3"].join("\n")
    const out = extractSummary(text, 10_000)
    expect(out).toContain("▶ 판결요지")
    expect(out).toContain("나1")
  })

  it("각 섹션은 헤더 뒤 2줄까지만 싣는다", () => {
    const text = ["제목", "▶ A", "a1", "a2", "a3", "a4", "▶ B", "b1", "b2", "b3"].join("\n")
    const out = extractSummary(text, 10_000)
    expect(out).toContain("a2")
    expect(out).not.toContain("a3")
    expect(out).toContain("▶ B")
    expect(out).toContain("b2")
    expect(out).not.toContain("b3")
  })
})
