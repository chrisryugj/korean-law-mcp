import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"

// 파일 글은 주소의 flSeq 로 정한다. 없는 번호는 글을 꺼내지 못한 파일(그림 PDF 등)이다
const files: Record<string, string> = {}
vi.mock("kordoc", () => ({
  parse: async (buffer: ArrayBuffer) => {
    const markdown = files[new TextDecoder().decode(buffer)]
    return markdown ? { success: true, fileType: "pdf", markdown } : { success: false, fileType: "pdf", isImageBased: true, error: "그림 PDF" }
  },
}))

import { getAdminRule } from "./admin-rule.js"

/** 2027년 적용 최저임금 고시(일련번호 2100000283564)의 모양: 조문내용 태그가 없고 첨부파일만 있다 */
const rule = (name: string, attachments: Array<[string, string]>) =>
  `<?xml version="1.0" encoding="UTF-8"?><AdmRulService><행정규칙기본정보><행정규칙명><![CDATA[${name}]]></행정규칙명><행정규칙종류>고시</행정규칙종류>` +
  `<발령일자>20260805</발령일자><발령번호>2026-60</발령번호><조문형식여부>N</조문형식여부></행정규칙기본정보>` +
  attachments.map(([n, seq]) => `<첨부파일><첨부파일명><![CDATA[${n}]]></첨부파일명><첨부파일링크>http://law.go.kr/flDownload.do?flSeq=${seq}\n</첨부파일링크></첨부파일>`).join("") +
  `</AdmRulService>`

let serial = 0
const downloads: string[] = []
const read = async (xml: string, params: Record<string, unknown> = {}) => {
  const r = await getAdminRule({ getAdminRule: async () => xml } as unknown as LawApiClient, { id: `attach-${++serial}`, ...params })
  return { text: r.content[0].text, isError: r.isError }
}

beforeEach(() => {
  downloads.length = 0
  for (const k of Object.keys(files)) delete files[k]
  vi.stubGlobal("fetch", vi.fn(async (url: string | URL) => {
    downloads.push(String(url))
    return new Response(new URL(String(url)).searchParams.get("flSeq"), { headers: { "content-type": "application/pdf" } })
  }))
})
afterEach(() => vi.unstubAllGlobals())

describe("첨부파일로만 제공되는 행정규칙의 본문", () => {
  it("파일에서 읽은 글을 본문으로 보여 주고 링크도 남긴다", async () => {
    files["1"] = "2027년 적용 최저임금 고시\n| 모든산업 | 10,700 원 |"
    const { text, isError } = await read(rule("2027년 적용 최저임금 고시", [["2027년 적용 최저임금 고시.pdf", "1"]]))
    expect(isError).toBeFalsy()
    expect(text).toContain("10,700 원")
    expect(text).toContain("첨부파일로 제공됩니다")
    expect(text).toContain("http://law.go.kr/flDownload.do?flSeq=1")
    expect(downloads).toEqual(["https://www.law.go.kr/flDownload.do?flSeq=1"])
  })

  it("이유서·규제심사 파일보다 고시 이름이 든 파일을 먼저 읽는다", async () => {
    files["1"] = "이유서 글"; files["2"] = "규제심사 글"; files["3"] = "분류표 글"
    const { text } = await read(rule("한국표준산업분류", [
      ["한국표준산업분류 조문별제개정이유서.hwpx", "1"], ["규제심사대상 확인.hwp", "2"], ["한국표준산업분류 제11차 개정 해설서.hwp", "3"],
    ]))
    expect(text).toContain("분류표 글")
    expect(text).not.toMatch(/이유서 글|규제심사 글/)
    expect(text).toContain("한국표준산업분류 제11차 개정 해설서.hwp")
    expect(downloads).toHaveLength(1)
  })

  it("글을 꺼내지 못한 파일은 건너뛰고, 모두 실패하면 추측하지 말라고 적고 링크를 준다", async () => {
    files["2"] = "두 번째 파일 글"
    expect((await read(rule("고시", [["고시.pdf", "1"], ["고시.hwp", "2"]]))).text).toContain("두 번째 파일 글")
    const none = await read(rule("고시", [["고시.pdf", "1"]]))
    expect(none.isError).toBeFalsy()
    expect(none.text).toContain("flSeq=1")
    expect(none.text).toMatch(/읽지 못했습니다[\s\S]*추측/)
  })

  it("긴 파일도 keyword 와 page 로 나눠 볼 수 있다", async () => {
    files["1"] = `머리글\n${"가나다라마바사\n".repeat(9000)}복구비 산정기준 금액은 57,600천원이다.`
    const xml = rule("품셈", [["품셈.hwpx", "1"]])
    expect((await read(xml, { keyword: "복구비" })).text).toContain("57,600천원")
    const first = await read(xml)
    expect(first.text).toContain("page")
    expect((await read(xml, { page: 2 })).text).toContain("57,600천원")
  })

  it("법제처가 아닌 주소는 받지 않는다", async () => {
    const xml = rule("고시", [["고시.pdf", "1"]]).replace("http://law.go.kr/", "http://example.com/")
    expect((await read(xml)).text).toContain("http://example.com/flDownload.do")
    expect(downloads).toEqual([])
  })
})
