import { describe, expect, it } from "vitest"
import { DOMParser } from "@xmldom/xmldom"
import { loadAdminRuleDoc } from "./admin-rule-doc.js"
import { collapseCdataRuns } from "./xml-parser.js"

// 2026-11-30 운영 hang: 별표의 상자 그림 표를 줄마다 CDATA 로 싼 행정규칙(CDATA 8만 7천 개). xmldom 파싱 끝 정리가 O(n²) 이라
// 이벤트 루프를 1분 넘게 막고, 파싱이 안 끝나 캐시에도 못 들어가 재시도마다 다시 멈췄다
const boxLines = (n: number) => Array.from({ length: n }, (_, i) => `<![CDATA[│ ${i} │ 품목 &amp; 구성품 │]]>`).join("\n<![CDATA[]]>\n")
const ruleXml = (n: number) => `<?xml version="1.0" encoding="UTF-8"?><AdmRulService><행정규칙기본정보><행정규칙명><![CDATA[시험 규정]]></행정규칙명>` +
  `<발령일자>20261130</발령일자><소관부처명>시험부</소관부처명></행정규칙기본정보><조문내용><![CDATA[제1조(목적) 이 규정은 &lt;시험&gt; 을 정한다.]]></조문내용>` +
  `<조문내용>제2조(정의) A &amp; B &#xAC00; &#44032;</조문내용><별표><별표단위><별표제목><![CDATA[별표 1]]></별표제목><별표내용>${boxLines(n)}</별표내용></별표단위></별표></AdmRulService>`

describe("행정규칙 XML 큰 별표", () => {
  it("줄마다 CDATA 로 싼 별표 6만 줄도 바로 읽는다", async () => {
    const xml = ruleXml(60000)
    const t0 = Date.now()
    const doc = await loadAdminRuleDoc({ getAdminRule: async () => xml } as never, "perf-60000")
    expect(Date.now() - t0).toBeLessThan(2000)
    expect(doc.ruleName).toBe("시험 규정")
    expect(doc.annexes?.[0].title).toBe("별표 1")
    expect(doc.annexes?.[0].content.split("\n").length).toBe(2 * 60000 - 1)
    // CDATA 안 개체는 그대로, 바깥 개체·문자 참조는 푼다(DOM textContent 와 같다)
    expect(doc.articlesText).toBe("제1조(목적) 이 규정은 &lt;시험&gt; 을 정한다.\n\n제2조(정의) A & B 가 가")
  })

  it("DOM 으로 읽은 값과 같다", async () => {
    const xml = ruleXml(30)
    const dom = new DOMParser().parseFromString(xml, "text/xml")
    const doc = await loadAdminRuleDoc({ getAdminRule: async () => xml } as never, "eq-30")
    expect(doc.annexes?.[0].content).toBe(dom.getElementsByTagName("별표내용")[0].textContent?.trim())
  })
})

describe("collapseCdataRuns", () => {
  it("이웃 CDATA 를 합쳐도 글은 같고, 큰 문서도 DOM 파싱이 빨라진다", () => {
    const xml = `<a><b>${boxLines(40000)}</b></a>`
    const merged = collapseCdataRuns(xml)
    expect(merged.match(/<!\[CDATA\[/g)?.length).toBe(1)
    const t0 = Date.now()
    const text = new DOMParser().parseFromString(merged, "text/xml").getElementsByTagName("b")[0].textContent
    expect(Date.now() - t0).toBeLessThan(2000)
    const small = `<a><b>${boxLines(50)}</b></a>`
    expect(new DOMParser().parseFromString(collapseCdataRuns(small), "text/xml").getElementsByTagName("b")[0].textContent)
      .toBe(new DOMParser().parseFromString(small, "text/xml").getElementsByTagName("b")[0].textContent)
    expect(text?.startsWith("│ 0 │")).toBe(true)
  })
})
