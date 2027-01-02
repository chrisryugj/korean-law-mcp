import { describe, expect, it } from "vitest"
import { indexText } from "./citation-lookback.js"
import { createLawAliasResolver, extractLawAliases } from "./law-alias.js"

describe("문서 내 명시 약칭 정의 추출·해소", () => {
  it("괄호 법령명·같은 법 시행령·법 시행규칙에 붙은 약칭을 순서대로 모은다", () => {
    const text = [
      '「개인정보 보호법」(이하 "법"이라 한다) 제15조,',
      '같은 법 시행령(이하 "영"이라 한다) 제16조,',
      '법 시행규칙(이하 "규칙"이라 한다) 제3조',
    ].join(" ")
    const defs = extractLawAliases(text, indexText(text))
    expect(defs.map((d) => [d.alias, d.lawName])).toEqual([
      ["법", "개인정보 보호법"],
      ["영", "개인정보 보호법 시행령"],
      ["규칙", "개인정보 보호법 시행규칙"],
    ])
  })

  it("법령이 아닌 일반 용어 정의·생략 괄호는 약칭 표에 넣지 않는다", () => {
    const text = '개인정보처리자(이하 "처리자"라 한다)는 처리방법(이하 "방법"이라 한다)을 따른다(이하 생략).'
    expect(extractLawAliases(text, indexText(text))).toEqual([])
  })

  it("무괄호 약칭 정의에서도 앞 산문을 법령명에 끌어들이지 않는다", () => {
    const text = [
      "통계업무 시 개인정보 보호법(이하 '보호법') 적용을 배제한다.",
      "행사 운영 관련 개인정보 처리 시 준수해야 할 개인정보 보호법(이하 '개보법')에 따른다.",
    ].join("\n")
    expect(extractLawAliases(text, indexText(text)).map((d) => [d.alias, d.lawName])).toEqual([
      ["보호법", "개인정보 보호법"],
      ["개보법", "개인정보 보호법"],
    ])
  })

  it("정의 이후 인용만 치환하고, 다른 정식 법령명이나 지시어 앞에는 끼어들지 않는다", () => {
    const text = '법 제1조. 「개인정보 보호법」(이하 "법"이라 한다) 제15조, 「민법」 제750조, 다른 법 제2조, 법 제29조, 법 시행령 제30조'
    const resolver = createLawAliasResolver(text, indexText(text))
    // 정의 이전
    expect(resolver.resolve(text.indexOf("제1조"), "법 ", undefined)).toBeUndefined()
    const after = text.indexOf("제29조")
    expect(resolver.resolve(after, "법 ", undefined)).toBe("개인정보 보호법")
    expect(resolver.resolve(after, "법 시행령 ", undefined)).toBe("개인정보 보호법 시행령")
    expect(resolver.resolve(after, "민법 ", undefined)).toBeUndefined()
    expect(resolver.resolve(after, "다른 법 ", undefined)).toBeUndefined()
    // 괄호로 감싼 다른 정식 법령명을 덮어쓰지 않는다
    expect(resolver.resolve(after, "「민법」 ", "민법")).toBeUndefined()
  })

  it("종류 이름 약칭은 앞말이 다른 규정의 이름이면 쓰지 않는다", () => {
    const text = '「서울특별시 주차장 조례」(이하 "조례"라 한다) 제3조, 「안전성 확보조치 기준」(이하 "기준"이라 한다) 제2조를 본다.'
    const resolver = createLawAliasResolver(text, indexText(text))
    const at = text.length
    for (const own of ["조례 ", "이에 따라 조례 ", "및 조례 ", "시장은 조례 ", "다음에서 조례 "]) {
      expect(resolver.resolve(at, own, undefined)).toBe("서울특별시 주차장 조례")
    }
    for (const other of ["건축 조례 ", "도로 조례 ", "평가 기준 ", "화재안전 기준 "]) {
      expect(resolver.resolve(at, other, undefined)).toBeUndefined()
    }
  })

  it("약칭 정의가 많은 긴 문서에서도 선형 시간 안에 끝난다", { retry: 2 }, () => {
    const chunk = '「개인정보 보호법」(이하 "법"이라 한다) 제15조, 같은 법 시행령(이하 "영"이라 한다) 제16조, 법 제29조, 영 제30조. '
    const huge = chunk.repeat(1000)
    const t0 = performance.now()
    const idx = indexText(huge)
    const resolver = createLawAliasResolver(huge, idx)
    for (let pos = 0; pos < huge.length; pos += 50) {
      resolver.resolve(pos, "법 ", undefined)
    }
    expect(performance.now() - t0).toBeLessThan(1000)
  })
})
