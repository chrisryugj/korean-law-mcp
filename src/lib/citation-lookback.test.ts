/**
 * 줄 시작·빈 줄 색인(#244 긴 글 성능)은 종전 계산(lastIndexOf, /\n\s*\n/ 을 잘라 낸 글에 맞추기)과 같은 답을 내야 한다.
 * 모든 자리·모든 구간을 견준다
 */
import { describe, expect, it } from "vitest"
import { articleInNameRanges, capturedTailOf, formHeadingLawName, indexText, isQuotedInText, nameWindowStart, quotedLawName, tableCellBefore } from "./citation-lookback.js"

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

describe("낫표·서식 머리글의 법령명", () => {
  it("숫자·쉼표·한자·조 번호가 든 긴 이름도 통째로 읽는다", () => {
    const names = [
      "10ㆍ27법난 피해자의 명예회복 등에 관한 법률", "화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률", "관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙",
      "행정안전부와 그 소속기관 직제", "공무원임용령", "공무원 행동강령", "개인정보의 안전성 확보조치 기준", "육군군수사령부령", "국방정보본부령", "표준 개인정보 보호지침",
    ]
    for (const n of names) {
      expect(quotedLawName(`앞 글 「${n}」 `), n).toBe(n)
      expect(quotedLawName(`앞 글 「${n}」에서 **`), n).toBe(n)
      const text = `■ ${n} [`
      expect(formHeadingLawName(text, text.length, indexText(text)), n).toBe(n)
    }
  })

  it("종류만 적은 말·다른 낱말·떨어진 낫표는 이름이 아니다", () => {
    for (const t of ["「대통령령」 ", "「관계 법령」 ", "「행정안전부령」 ", "「시정명령」 ", "「신청서」 ", "「주차장법」에 따른 ", "상태에 따라 「이 법」 "]) expect(quotedLawName(t), t).toBeUndefined()
    const plain = "의료법 시행규칙 ["
    expect(formHeadingLawName(plain, plain.length, indexText(plain))).toBeUndefined()
  })

  it("이름에 든 조 번호의 자리만 낸다", () => {
    const text = "「관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙」 제3조, 「관세법 제68조에 따른 조치」, 「관세법」 제68조"
    expect(articleInNameRanges(text).map(([a, b]) => text.slice(a, b))).toEqual(["「관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙」"])
    // 법령명 꼴이 아닌 낫표 글에 든 조는 인용이다
    expect(articleInNameRanges("「관세법 제68조에 따른 긴급 조치」 제3조")).toEqual([])
  })

  it("이름을 찾는 창은 낱말 가운데서 시작하지 않고, 낫표·겹낫표·겹꺾쇠 이름이면 여는 괄호에서 시작한다", () => {
    const long = "부패방지 및 국민권익위원회의 설치와 운영에 관한 법률 "
    expect(long.slice(nameWindowStart(long, long.length))).toBe(long)
    const quoted = `앞말 「${"가나다 ".repeat(25)}에 관한 법률」 `
    expect(quoted.slice(nameWindowStart(quoted, quoted.length))).toBe(quoted.slice(3))
    const doubleQuoted = `앞말 『화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률』 `
    expect(doubleQuoted.slice(nameWindowStart(doubleQuoted, doubleQuoted.length))).toBe(doubleQuoted.slice(3))
    const cornerQuoted = `앞말 【화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률】 `
    expect(cornerQuoted.slice(nameWindowStart(cornerQuoted, cornerQuoted.length))).toBe(cornerQuoted.slice(3))
    // 낱말이 끝없이 길어도 45자에서 멈춘다
    expect(nameWindowStart("가".repeat(200), 200)).toBe(155)
  })

  it("겹낫표(『』)와 겹꺾쇠(【】)도 낫표(「」)와 똑같이 읽고, 짝이 어긋난 괄호는 거부한다", () => {
    const longName = "화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률"
    expect(quotedLawName(`앞 글 『${longName}』 `)).toBe(longName)
    expect(quotedLawName(`앞 글 【${longName}】에서 **`)).toBe(longName)
    expect(quotedLawName("앞 글 「민법』 ")).toBeUndefined()
    expect(quotedLawName("앞 글 『민법】 ")).toBeUndefined()
    const withArt = "『관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙』 제3조, 【관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙】 제4조"
    expect(articleInNameRanges(withArt).map(([a, b]) => withArt.slice(a, b))).toEqual([
      "『관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙』",
      "【관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙】",
    ])
    expect(isQuotedInText(`『${longName}』 제1조`, longName)).toBe(true)
    expect(isQuotedInText(`【${longName}】 제1조`, longName)).toBe(true)
    expect(isQuotedInText(`${longName} 제1조`, longName)).toBe(false)
  })

  it("공백이 긴 입력에서도 선형 시간 안에 끝난다 (ReDoS 방어)", { retry: 2 }, () => {
    const s = `「민법」${" ".repeat(50_000)}x`
    const t0 = performance.now()
    expect(quotedLawName(s)).toBeUndefined()
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})

describe("뒷부분만 읽은 이름", () => {
  const official = "농업ㆍ농촌 공익기능 증진 직접지불제도 운영에 관한 법률"
  const captured = "직접지불제도 운영에 관한 법률"

  it("글에 정식 이름이 있고 잡은 이름이 모두 그 끝이면 그 법령이다", () => {
    expect(capturedTailOf("농업·농촌 공익기능 증진 직접지불제도 운영에 관한 법률 제3조와 농업ㆍ농촌 공익기능 증진 직접지불제도 운영에 관한 법률 제5조", captured, official)).toBe(true)
  })

  it("정식 이름이 글에 없거나 그 밖의 자리에도 나오면 아니다", () => {
    expect(capturedTailOf("축산 직접지불제도 운영에 관한 법률 제3조", captured, official)).toBe(false)
    expect(capturedTailOf(`${official} 제3조와 축산 ${captured} 제5조`, captured, official)).toBe(false)
    expect(capturedTailOf(`${official} 제3조`, official, official)).toBe(false)
    expect(capturedTailOf("건축물관리법 제3조", "법", "건축물관리법")).toBe(false)
  })
})
