/**
 * 줄 시작·빈 줄 색인(#244 긴 글 성능)은 종전 계산(lastIndexOf, /\n\s*\n/ 을 잘라 낸 글에 맞추기)과 같은 답을 내야 한다.
 * 모든 자리·모든 구간을 견준다
 */
import { describe, expect, it } from "vitest"
import { indexText, tableCellBefore } from "./citation-lookback.js"

const SAMPLES = [
  "",
  "제1조",
  "\n\n제2조\n \n제3조",
  "가\r\n\r\n나\n\t\n다\n\u3000\n라\n\u00a0x\n마",
  "| 법령 | 조항 |\n| --- | --- |\n| 「의료법」 | 제21조제1항 |\n> | 의료법 | 제21조 |\n   | 칸 |  \n|\n| |",
  "앞 문단\n\n\n뒤 문단 | 끝 |   \n|칸|제3조",
]

describe("줄 시작·빈 줄 색인", () => {
  it("빈 줄 찾기는 /\\n\\s*\\n/.test(text.slice(from, to)) 와 같다", () => {
    for (const t of SAMPLES) {
      const index = indexText(t)
      for (let from = 0; from <= t.length + 1; from++) {
        for (let to = 0; to <= t.length + 1; to++) {
          expect(index.paragraphBreak(from, to), `${JSON.stringify(t)} ${from}..${to}`).toBe(/\n\s*\n/.test(t.slice(from, to)))
        }
      }
    }
  })

  it("줄 시작은 lastIndexOf 와 같고, 표 칸은 색인을 줘도 안 줘도 같다", () => {
    for (const t of SAMPLES) {
      const index = indexText(t)
      for (let at = 1; at <= t.length; at++) {
        expect(index.lineStart(at), `${JSON.stringify(t)} ${at}`).toBe(t.lastIndexOf("\n", at - 1) + 1)
        expect(tableCellBefore(t, at, index), `${JSON.stringify(t)} ${at}`).toBe(tableCellBefore(t, at))
      }
    }
    // 종전 정규식(/\|([^|\n]*)\|\s*$/)이 고르던 칸
    expect(tableCellBefore("| 「의료법」 | 제21조", "| 「의료법」 | ".length)).toBe(" 「의료법」 ")
    expect(tableCellBefore("|   제3조", 4)).toBeUndefined()
    expect(tableCellBefore("> | 의료법 |  제21조", "> | 의료법 |  ".length)).toBe(" 의료법 ")
    expect(tableCellBefore("의료법 | 제21조", "의료법 | ".length)).toBeUndefined()
  })
})
