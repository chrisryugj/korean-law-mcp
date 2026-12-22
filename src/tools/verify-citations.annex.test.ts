/**
 * 별표·서식 인용 대조(#244 4.15.60 재평가에서 못 읽음으로 남은 별표 인용). 별표 목록은 법령 본문(target=law, MST)의 별표단위다.
 * 고정값은 2026-12-22 법제처 응답(식품위생법 시행규칙 MST 289161, 의료관계 행정처분 규칙 MST 285311, 행정소송법 MST 285913)에서 줄였다
 */
import { beforeEach, describe, expect, it } from "vitest"
import { parseAnnexCitations, parseCitations, verifyCitations } from "./verify-citations.js"
import { lawCache } from "../lib/cache.js"
import type { LawApiClient } from "../lib/api-client.js"

const annexOf = (text: string) => parseAnnexCitations(text).map((c) => [c.lawName, c.display, c.claimTitle ?? null, c.inner ?? null])

describe("별표·서식 인용 읽기", () => {
  it("별표 번호·가지번호·괄호·붙여 쓴 꼴과 별지 서식을 읽는다", () => {
    expect(annexOf("「의료법 시행규칙」 별표 2의2에서 정한 서류")).toEqual([["의료법 시행규칙", "별표 2의2", null, null]])
    expect(annexOf("「국민건강증진법 시행령」 [별표 5]에 따라 감면한다")).toEqual([["국민건강증진법 시행령", "별표 5", null, null]])
    expect(annexOf("「도로교통법 시행규칙」 별표1 의 기준")).toEqual([["도로교통법 시행규칙", "별표 1", null, null]])
    expect(annexOf("처분 사전통지서(「행정절차법 시행규칙」 별지 제1호서식), 「행정절차법 시행규칙」 [별지 제3호의2 서식]")).toEqual([
      ["행정절차법 시행규칙", "별지 제1호서식", null, null],
      ["행정절차법 시행규칙", "별지 제3호의2서식", null, null],
    ])
  })

  it("법령명은 조 인용과 같은 규칙(같은 법·줄임말·나열)으로 정한다", () => {
    expect(annexOf("「식품위생법」 제44조, 같은 법 시행규칙 별표 3")).toEqual([["식품위생법 시행규칙", "별표 3", null, null]])
    expect(annexOf(" 나. 「개인정보 보호법」 및 같은 법 시행령\n - 위탁 기준은 영 별표 1을 따른다.")).toEqual([["개인정보 보호법 시행령", "별표 1", null, null]])
    expect(annexOf("「소음·진동관리법 시행규칙」 별표 1 및 별표 3")).toEqual([
      ["소음·진동관리법 시행규칙", "별표 1", null, null],
      ["소음·진동관리법 시행규칙", "별표 3", null, null],
    ])
    // 앞 조 인용의 법령: 나열("및 별표 5"), 바로 뒤("제57조 [별표 17]"), "관련"("제89조 관련 별표 23")
    expect(annexOf("「국민건강증진법」 제34조제3항 및 같은 법 시행령 제33조제1항 및 별표 5")).toEqual([["국민건강증진법 시행령", "별표 5", null, null]])
    expect(annexOf("「식품위생법 시행규칙」 제57조 [별표 17] 식품접객영업자 등의 준수사항")).toEqual([["식품위생법 시행규칙", "별표 17", null, null]])
    expect(annexOf("「식품위생법」 제75조 제1항 및 같은 법 시행규칙 제89조 관련 별표 23")).toEqual([["식품위생법 시행규칙", "별표 23", null, null]])
    // 평가 세트 test d038: 표 칸 첫머리 조 인용 뒤의 나열
    expect(annexOf("| 국민건강증진법 시행령 | 제33조제1항 및 별표 5 | 과태료 부과기준 |")).toEqual([["국민건강증진법 시행령", "별표 5", null, null]])
    // 법령명을 모르면 미상으로 남긴다(조 인용과 같다)
    expect(annexOf("2. 처분 기준: 별표 23에서 해당 위반 유형을 확인합니다.")).toEqual([[undefined, "별표 23", null, null]])
  })

  it("괄호 제목·별표 안의 호·목을 따로 적는다. '별표 8의' 는 가지번호가 아니다", () => {
    expect(annexOf("「식품위생법 시행규칙」 제57조 및 별표 17(식품접객업영업자 등의 준수사항)")).toEqual([["식품위생법 시행규칙", "별표 17", "식품접객업영업자 등의 준수사항", null]])
    expect(annexOf("「폐기물관리법 시행령」 제38조의4 및 [별표 8] 제2호")).toEqual([["폐기물관리법 시행령", "별표 8", null, "제2호"]])
    expect(annexOf("「도로교통법 시행규칙」 별표 28 제3호가목")).toEqual([["도로교통법 시행규칙", "별표 28", null, "제3호가목"]])
    expect(annexOf("「소음·진동관리법 시행규칙」 별표 8의 '가' 지역")).toEqual([["소음·진동관리법 시행규칙", "별표 8", null, null]])
  })

  it("번호 없는 '별표' 는 법령명에 바로 붙을 때만 인용이다. 맨 낱말·자리표시(별표 ○)·번호 없는 별지 서식은 읽지 않는다", () => {
    // 평가 세트 test d033·c d071
    expect(annexOf("「의료관계 행정처분 규칙」 제4조 및 [별표] 행정처분기준")).toEqual([["의료관계 행정처분 규칙", "별표", null, null]])
    expect(annexOf("「의료관계 행정처분 규칙」 별표의 일반기준에 따라")).toEqual([["의료관계 행정처분 규칙", "별표", null, null]])
    expect(annexOf("1차 처분은 경고로 알고 있으나, 별표를 확인한 뒤 채워 주세요.")).toEqual([])
    expect(annexOf("「마약류 관리에 관한 법률」 제69조, 같은 법 시행령 [별표 ○] 과태료의 부과기준")).toEqual([])
    expect(annexOf("동의서(「의료법 시행규칙」 별지 서식)")).toEqual([])
  })

  it("별표가 끼어도 조 인용의 판독은 그대로다", () => {
    const text = "「건축법 시행규칙」 제3조 및 별표 2, 제5조"
    expect(parseCitations(text, Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([["건축법 시행규칙", "제3조"], [undefined, "제5조"]])
    expect(annexOf(text)).toEqual([["건축법 시행규칙", "별표 2", null, null]])
  })
})

// ─── 대조 ───────────────────────────────────────────

const annex = (번호: string, 가지: string, 구분: string, 제목: string) => ({ 별표번호: 번호, 별표가지번호: 가지, 별표구분: 구분, 별표제목: 제목 })
const FOOD_ANNEXES = [
  annex("0001", "00", "별표", "식품등의 위생적인 취급에 관한 기준(제2조 관련)"),
  annex("0002", "00", "별표", "삭제 &lt;2011.8.19&gt;"),
  annex("0015", "00", "별표", "즉석판매제조ㆍ가공 대상식품(제37조 관련)"),
  annex("0015", "02", "별표", "음식판매자동차를 사용하는 영업의 신고 시 첨부서류(제42조제1항제14호 관련)"),
  annex("0017", "00", "별표", "식품접객업영업자 등의 준수사항(제57조 관련)"),
  annex("0023", "00", "별표", "행정처분 기준(제89조 관련)"),
  annex("0027", "00", "별표", "법 제3조 및 제88조제2항제11호를 위반한 자에 대한 과태료 금액(제100조 관련)"),
  annex("0001", "00", "서식", "국내식품 중 (농약, 동물용 의약품) 잔류허용기준 (설정, 변경, 설정면제) 신청서"),
  annex("0003", "02", "서식", "삭제 &lt;2016.2.4.&gt;"),
  annex("0016", "00", "서식", "수거(압류)증"),
]
interface FakeLaw { mst: string; articles?: Record<string, unknown>[]; annexes?: ReturnType<typeof annex>[]; broken?: boolean }
const LAWS: Record<string, FakeLaw> = {
  "식품위생법 시행규칙": { mst: "289161", articles: [{ 조문여부: "조문", 조문번호: "57", 조문제목: "식품접객영업자 등의 준수사항 등" }], annexes: FOOD_ANNEXES },
  "의료관계 행정처분 규칙": { mst: "285311", articles: [{ 조문여부: "조문", 조문번호: "4", 조문제목: "행정처분의 기준" }], annexes: [annex("0000", "00", "별표", "행정처분기준(제4조 관련)")] },
  // 별표가 없는 법령은 본문에 별표 블록이 없다(행정소송법 실측)
  "행정소송법": { mst: "285913", articles: [{ 조문여부: "조문", 조문번호: "20", 조문제목: "제소기간" }] },
  "응답이상법": { mst: "1", broken: true },
}

function fakeClient() {
  const calls = { full: 0, order: [] as string[] }
  const row = (name: string, law: FakeLaw) =>
    `<law id="1"><법령일련번호>${law.mst}</법령일련번호><법령명한글><![CDATA[${name}]]></법령명한글><법령ID>${law.mst}</법령ID><법령구분명>법률</법령구분명></law>`
  const client = {
    searchLaw: async (query: string) => {
      const hits = Object.entries(LAWS).filter(([name]) => name === query.replace(/\s+/g, " ").trim())
      return `<LawSearch><totalCnt>${hits.length}</totalCnt>${hits.map(([n, l]) => row(n, l)).join("")}</LawSearch>`
    },
    getLawText: async ({ mst, jo }: { mst: string; jo?: string }) => {
      const law = Object.values(LAWS).find((l) => l.mst === mst)!
      if (!jo) calls.full++
      calls.order.push(jo ? "조" : "목록")
      if (law.broken) return JSON.stringify({ 오류: "형식 이상" })
      const units = (law.articles ?? []).filter((u) => !jo || String(u.조문번호).padStart(4, "0") === jo.slice(0, 4))
      return JSON.stringify({ 법령: { 기본정보: {}, 조문: { 조문단위: units }, ...(law.annexes && !jo ? { 별표: { 별표단위: law.annexes } } : {}) } })
    },
    fetchApi: async () => `<LawSearch><totalCnt>0</totalCnt></LawSearch>`,
  } as unknown as LawApiClient
  return { client, calls }
}
const verify = async (text: string, maxCitations = 15) => {
  const { client, calls } = fakeClient()
  const out = (await verifyCitations(client, { text, maxCitations })).content[0].text
  const section = (head: string) => out.split(`${head}\n`)[1]?.split("\n\n")[0].split("\n").filter(Boolean) ?? []
  return { out, calls, articles: section("▶ 법령 인용"), annexes: section("▶ 별표·서식 인용") }
}

describe("별표·서식 인용 대조", () => {
  beforeEach(() => lawCache.clear())

  it("있는 별표는 실제 제목과 ✓, 괄호 제목은 '(제N조 관련)' 을 떼고 조 제목과 같은 기준으로 견준다", async () => {
    const { annexes } = await verify([
      "「식품위생법 시행규칙」 제57조 및 별표 17(식품접객업영업자 등의 준수사항)에 따라,",
      "「식품위생법 시행규칙」 별표 1에 따라, 「식품위생법 시행규칙」 별표 15의2에 따라,",
      "「식품위생법 시행규칙」 별표 23(행정처분의 기준)에 따라, 「식품위생법 시행규칙」 별표 27(과징금 부과기준)에 따라",
    ].join("\n"))
    expect(annexes).toEqual([
      "✓ 식품위생법 시행규칙 별표 17(식품접객업영업자 등의 준수사항(제57조 관련)) 실존 · 제목 일치",
      "✓ 식품위생법 시행규칙 별표 1(식품등의 위생적인 취급에 관한 기준(제2조 관련)) 실존",
      "✓ 식품위생법 시행규칙 별표 15의2(음식판매자동차를 사용하는 영업의 신고 시 첨부서류(제42조제1항제14호 관련)) 실존",
      // 조사 "의" 만 더한 제목은 ✗ 가 아니다(평가 세트 test d060, 정답 맞음)
      "⚠ 식품위생법 시행규칙 별표 23(행정처분 기준(제89조 관련)) 실존, [TITLE_PARTIAL] 인용 제목 '행정처분의 기준'은(는) 실제 별표 제목의 일부만 같음 (줄이거나 조사가 다른 표기. 정식 제목으로 고칠 것)",
      "✗ 식품위생법 시행규칙 별표 27. [CONTENT_MISMATCH] 인용 제목 '과징금 부과기준' ≠ 실제 별표 제목 '법 제3조 및 제88조제2항제11호를 위반한 자에 대한 과태료 금액(제100조 관련)' (단순 표기차이 아니면 인용 오류)",
    ])
  })

  it("없는 번호·가지번호·종류는 ✗ 와 범위, 삭제된 별표·서식은 ✗ [DELETED]", async () => {
    const { annexes, out } = await verify([
      "「식품위생법 시행규칙」 별표 99, 「식품위생법 시행규칙」 별표 15의3, 「식품위생법 시행규칙」 별지 제17호서식,",
      "「식품위생법 시행규칙」 별표 2, 「식품위생법 시행규칙」 별지 제3호의2서식",
    ].join("\n"))
    expect(annexes).toEqual([
      "✗ 식품위생법 시행규칙 별표 99. [NOT_FOUND] 해당 별표 없음 (이 법령의 별표: 별표 1~27)",
      "✗ 식품위생법 시행규칙 별표 15의3. [NOT_FOUND] 해당 별표 없음 (이 법령의 별표: 별표 1~27)",
      "✗ 식품위생법 시행규칙 별지 제17호서식. [NOT_FOUND] 해당 서식 없음 (이 법령의 서식: 별지 제1호~제16호서식)",
      "✗ 식품위생법 시행규칙 별표 2. [DELETED] 삭제된 별표 (2011.8.19). 현행 법령에 없는 별표이므로 인용에서 빼거나 옛 별표임을 밝힐 것",
      "✗ 식품위생법 시행규칙 별지 제3호의2서식. [DELETED] 삭제된 서식 (2016.2.4.). 현행 법령에 없는 서식이므로 인용에서 빼거나 옛 서식임을 밝힐 것",
    ])
    expect(out).toMatch(/^\[HALLUCINATION_DETECTED\]/)
    expect(out).toContain("별표·서식 인용 5건 | ✓ 0 실존 | ✗ 5 오류 | ⌛ 0 폐지 | ⚠ 0 확인필요")
  })

  it("별표 안의 호·목은 보지 않았다고 적고 get_annexes 를 안내한다", async () => {
    const { annexes } = await verify("「식품위생법 시행규칙」 제57조 [별표 17] 제7호타목")
    expect(annexes).toEqual([
      "✓ 식품위생법 시행규칙 별표 17(식품접객업영업자 등의 준수사항(제57조 관련)) 실존 · 별표 안 제7호타목은(는) 내용을 보지 않아 확인하지 않음 (get_annexes 로 별표 본문 확인)",
    ])
  })

  it("번호 없는 별표: 별표가 하나뿐인 법령이면 ✓, 번호를 붙여 든 인용·별표가 여럿인 법령은 ⚠, 별표가 없는 법령은 ✗", async () => {
    const { annexes } = await verify([
      "「의료관계 행정처분 규칙」 제4조 및 [별표] 행정처분기준에 따라,",
      "「의료관계 행정처분 규칙」 별표 1에 따라,",
      "「식품위생법 시행규칙」 별표의 기준에 따라,",
      "「행정소송법」 제20조 및 별표 2에 따라",
    ].join("\n"))
    expect(annexes).toEqual([
      "✓ 의료관계 행정처분 규칙 별표(행정처분기준(제4조 관련)) 실존",
      "⚠ 의료관계 행정처분 규칙 별표 1. 이 법령의 별표는 번호 없는 별표 하나뿐(행정처분기준(제4조 관련))이라 번호 없이 '별표'로 인용",
      "⚠ 식품위생법 시행규칙 별표. 번호 없이 든 별표라 어느 것인지 확인하지 못함 (이 법령의 별표: 별표 1~27)",
      "✗ 행정소송법 별표 2. [NOT_FOUND] 이 법령에는 별표가 없음",
    ])
  })

  it("법령을 못 정하거나 목록을 못 받으면 ⚠ 이고 ✗ 로 내지 않는다", async () => {
    const { annexes, out } = await verify([
      "2. 처분 기준: 별표 23에서 해당 위반 유형을 확인합니다.",
      "「없는법령 시행규칙」 별표 3에 따라, 「응답이상법」 별표 2에 따라",
    ].join("\n"))
    expect(annexes).toEqual([
      "⚠ (법령명 미지정) 별표 23. 법령명 추출 실패 (앞 문맥에 법령명 명시 필요)",
      "⚠ 없는법령 시행규칙 별표 3. 법제처 검색으로 법령을 특정하지 못해 별표를 확인하지 않음 (법령명 확인 필요)",
      "⚠ 응답이상법 별표 2. 별표 목록 확인 실패 (API 응답 형식 이상)",
    ])
    expect(out).not.toMatch(/^✗/m)
  })

  it("별표 목록은 법령마다 한 번만 받고, 다음 호출은 캐시에서 쓴다", async () => {
    const text = "「식품위생법 시행규칙」 별표 1, 별표 17 및 별표 23, 별지 제16호서식"
    const first = await verify(text)
    expect(first.annexes).toHaveLength(4)
    expect(first.calls.full).toBe(1)
    const again = await verify(text)
    expect(again.annexes).toEqual(first.annexes)
    expect(again.calls.full).toBe(0)
  })

  it("별표 목록(큰 본문)은 조 인용 조회를 마친 뒤에 받는다", async () => {
    const { calls } = await verify("「식품위생법 시행규칙」 제57조 및 별표 17, 「의료관계 행정처분 규칙」 제4조 및 [별표]")
    expect(calls.order).toEqual(["조", "조", "목록", "목록"])
  })

  it("조 인용 결과와 순서는 그대로이고, 확인 상한(maxCitations)은 조 인용 다음에 별표가 나눠 쓴다", async () => {
    const plain = await verify("「식품위생법 시행규칙」 제57조, 「행정소송법」 제20조에 따른다.", 2)
    const mixed = await verify("「식품위생법 시행규칙」 제57조 [별표 17], 「행정소송법」 제20조에 따른다.", 2)
    expect(mixed.articles).toEqual(plain.articles)
    expect(mixed.annexes).toEqual(["⚠ 별표·서식 인용 1건은 확인 상한(2건)을 넘어 검증하지 않았습니다. 미검증입니다."])
    expect(mixed.out).toContain("별표·서식 인용 1건 | ✓ 0 실존 | ✗ 0 오류 | ⌛ 0 폐지 | ⚠ 0 확인필요 | ⊘ 1 미검증")
    // 별표가 없는 글은 종전과 한 글자도 다르지 않다
    expect(plain.out).not.toContain("별표")
  })
})
