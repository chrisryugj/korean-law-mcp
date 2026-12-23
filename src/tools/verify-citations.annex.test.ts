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

  it("나열 사이에 별표가 끼어도 뒤의 조는 같은 법령이고, 앞의 조는 그대로다", () => {
    const text = "「건축법 시행규칙」 제3조 및 별표 2, 제5조"
    expect(parseCitations(text, Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([["건축법 시행규칙", "제3조"], ["건축법 시행규칙", "제5조"]])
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
  "초ㆍ중등교육법": { mst: "2", annexes: [annex("0001", "00", "별표", "교장ㆍ교감 자격기준(제21조제1항 관련)")] },
  "주차장법": { mst: "3", articles: [{ 조문여부: "조문", 조문번호: "12", 조문내용: "제12조 삭제 <2020. 6. 9.>" }], annexes: [annex("0001", "00", "별표", "과태료의 부과기준(제30조 관련)")] },
  "주차장법 시행령": { mst: "4", articles: [{ 조문여부: "조문", 조문번호: "6", 조문제목: "부설주차장의 설치기준" }], annexes: [annex("0001", "00", "별표", "부설주차장의 설치기준(제6조제1항 관련)")] },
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

// ─── 검토에서 나온 꼴(가지번호와 셈말, 나열·범위, 괄호, 셈말 낱말, 긴 글) ───

const shown = (text: string) => parseAnnexCitations(text).map((c) => c.display)

describe("띄어 쓴 '의' 뒤 숫자", () => {
  it("숫자에 호·항·목·셈말이 붙으면 가지번호가 아니다. '1의 2호 가목' 은 별표 1 안의 제2호가목이다", () => {
    expect(annexOf("「식품위생법 시행규칙」 별표 1의 2호 가목에 따른 기준")).toEqual([["식품위생법 시행규칙", "별표 1", null, "제2호가목"]])
    expect(shown("「도로교통법 시행규칙」 별표 28의 2배를 초과하는 경우")).toEqual(["별표 28"])
    expect(shown("「식품위생법 시행규칙」 별표 23의 3회 이상 위반")).toEqual(["별표 23"])
  })

  it("붙여 쓴 가지번호와 셈말 없는 띄어 쓴 가지번호는 그대로다", () => {
    expect(shown("「식품위생법 시행규칙」 별표 2의2")).toEqual(["별표 2의2"])
    expect(shown("「식품위생법 시행규칙」 별표 2의 2에 따라")).toEqual(["별표 2의2"])
  })
})

describe("나열·범위", () => {
  it("적힌 번호를 모두 읽고, 범위는 두 끝을 읽어 끝 번호에 범위를 적는다", () => {
    expect(shown("「식품위생법 시행규칙」 별표 1 및 3에 따라")).toEqual(["별표 1", "별표 3"])
    expect(shown("「식품위생법 시행규칙」 별표 1·2를 본다")).toEqual(["별표 1", "별표 2"])
    expect(shown("「식품위생법 시행규칙」 별표 1, 2 및 3")).toEqual(["별표 1", "별표 2", "별표 3"])
    for (const t of ["「식품위생법 시행규칙」 별표 1부터 3까지", "「식품위생법 시행규칙」 별표 1~3", "「식품위생법 시행규칙」 별표 1 내지 3"]) {
      expect(parseAnnexCitations(t).map((c) => [c.display, c.range ?? null])).toEqual([["별표 1", null], ["별표 3", "별표 1~3"]])
    }
    expect(parseAnnexCitations("「의료법 시행규칙」 별표 28의9부터 28의11까지").map((c) => [c.display, c.range ?? null])).toEqual([
      ["별표 28의9", null], ["별표 28의11", "별표 28의9~28의11"],
    ])
    // 사이에 다른 번호가 들 수 없으면 범위를 적지 않는다
    expect(parseAnnexCitations("「의료법 시행규칙」 별표 1부터 2까지").map((c) => c.range ?? null)).toEqual([null, null])
  })

  it("별지 서식 나열: 서식이 끝에만 붙어도 앞 번호도 서식이다", () => {
    expect(shown("「행정절차법 시행규칙」 별지 제1호서식 및 제2호서식")).toEqual(["별지 제1호서식", "별지 제2호서식"])
    expect(shown("「행정절차법 시행규칙」 별지 제1호·제2호서식")).toEqual(["별지 제1호서식", "별지 제2호서식"])
    expect(parseAnnexCitations("「행정절차법 시행규칙」 별지 제3호서식부터 제5호서식까지").map((c) => [c.display, c.range ?? null])).toEqual([
      ["별지 제3호서식", null], ["별지 제5호서식", "별지 제3호~제5호서식"],
    ])
    // 끝 번호에 서식이 없으면 그 번호는 서식이 아니다
    expect(shown("「행정절차법 시행규칙」 별지 제1호서식 및 제2호에 따른")).toEqual(["별지 제1호서식"])
  })

  it("수량·날짜·소수·조·줄바꿈 뒤 번호와 하이픈은 나열이 아니다", () => {
    for (const t of ["별표 1, 3년 이하", "별표 1 및 2회 위반", "별표 1, 3.5%", "별표 1, 3 이상", "별표 1 및 제3조", "별표 1\n2. 신청서", "별표 1,\n2. 신청서", "별표 1\n및 3"]) {
      expect(shown(`「식품위생법 시행규칙」 ${t}`), t).toEqual(["별표 1"])
    }
    expect(shown("「의료법 시행규칙」 별표 4, 2024. 1. 1. 시행")).toEqual(["별표 4"])
    expect(parseAnnexCitations("「의료법 시행규칙」 별표 1-2").map((c) => [c.display, c.hyphen])).toEqual([["별표 1-2", 2]])
  })
})

describe("나열 번호 바로 뒤의 말", () => {
  it("다른 낱말이 이어지면 별표 번호가 아니다", () => {
    for (const t of ["별표 1 및 제2종 근린생활시설", "별표 1, 2종 근린생활시설", "별표 1 및 5층 이상 건축물", "별표 1, 5톤 이상 차량", "별표 1·5급 공무원", "별표 1 및 2단계 심사",
      "별표 1과 5인 이상 사업장", "별표 1, 10kg 이상", "별표 1, 3가지", "별표 1~5등급", "별표 1 및 1,000만원", "별표 1 및 5번째"]) {
      expect(shown(`「건축법 시행령」 ${t}`), t).toEqual(["별표 1"])
    }
  })

  it("조사·부호·글 끝이면 별표 번호다", () => {
    for (const t of ["별표 4 및 5에서 정한", "별표 4 및 5의 기준", "별표 4 및 5상의", "별표 4 및 5(제35조 관련)", "별표 4 및 5.", "별표 4 및 5 중", "별표 4 또는 5를", "별표 4 및 별표 5는", "별표 4 및 5”에", "별표 4 및 5"]) {
      expect(shown(`「의료법 시행규칙」 ${t}`), t).toEqual(["별표 4", "별표 5"])
    }
    expect(shown("「의료법 시행규칙」 별표 4,5,6으로")).toEqual(["별표 4", "별표 5", "별표 6"])
  })

  it("별표 뒤 괄호에 든 근거 조문은 나열을 끊지 않는다", () => {
    expect(annexOf("「의료법 시행규칙」 별표 1(제3조 관련) 및 별표 2(제4조 관련)")).toEqual([
      ["의료법 시행규칙", "별표 1", null, null], ["의료법 시행규칙", "별표 2", null, null],
    ])
    // 괄호 밖의 조는 종전대로 읽는다
    expect(annexOf("「의료법 시행규칙」 별표 1(제3조 관련), 「약사법」 제4조 및 별표 2")).toEqual([
      ["의료법 시행규칙", "별표 1", null, null], ["약사법", "별표 2", null, null],
    ])
  })
})

describe("실제 공공문서에서 나온 표기", () => {
  beforeEach(() => lawCache.clear())

  it("닫는 괄호가 붙은 숫자는 짝이 되는 여는 괄호가 없으면 목 번호다", () => {
    expect(shown("「농어업법 시행규칙」 별표 10 및 1)부터 3)까지에서 정한 지정기준")).toEqual(["별표 10"])
    expect(shown("1) 「도로교통법 시행규칙」 별표 3 및 2) 신청서")).toEqual(["별표 3"])
    expect(shown("(신청) 「도로교통법 시행규칙」 별표 3 및 2)의 서류")).toEqual(["별표 3"])
    expect(shown("「도로교통법 시행규칙」(별표 1 및 2)")).toEqual(["별표 1", "별표 2"])
    expect(shown("면허 기준(「도로교통법 시행규칙」(전문) 별표 1 및 2)에 따라")).toEqual(["별표 1", "별표 2"])
  })

  it("'서식' 이 없는 별지 번호와 '별지 서식 제N호' 는 법령명이 있을 때만 읽는다. 그 밖에는 문서 자체의 붙임이다", () => {
    expect(annexOf("※ 「주민등록법 시행규칙」 별지 제9호(위임장 서식)에서는")).toEqual([["주민등록법 시행규칙", "별지 제9호서식", "위임장 서식", null]])
    expect(annexOf("「주민등록법 시행규칙」 별지 서식 제15호의2")).toEqual([["주민등록법 시행규칙", "별지 제15호의2서식", null, null]])
    expect(annexOf("「주민등록법 시행규칙」 별지 제7호서식, 별지 서식 제8호")).toEqual([
      ["주민등록법 시행규칙", "별지 제7호서식", null, null], ["주민등록법 시행규칙", "별지 제8호서식", null, null],
    ])
    for (const t of ["[별지 제3호] 상속으로 인한 소유권이전등기 기록", "직무수행계획서 1부 별지 서식 제4호", "이력서 1부 별지 서식 제2-1호, 제2-2호"]) expect(annexOf(t), t).toEqual([])
  })

  it("별지 하이픈 번호는 가지번호인지 몰라 ⚠ 로 둔다", async () => {
    const { annexes } = await verify("「식품위생법 시행규칙」 별지 제16-2호 서식")
    expect(annexes).toEqual([
      "⚠ 식품위생법 시행규칙 별지 제16-2호서식. 가지번호인지 범위인지 알 수 없는 표기라 확인하지 않음 (가지번호면 '별지 제16호의2서식'처럼 적을 것)",
    ])
  })

  it("괄호 제목 끝의 '서식'·'표' 는 실제 제목에 없어도 어긋남이 아니다", async () => {
    const { annexes } = await verify([
      "「식품위생법 시행규칙」 별지 제1호서식(잔류허용기준 신청서 서식), 「식품위생법 시행규칙」 별표 23(행정처분 기준표),",
      "「식품위생법 시행규칙」 별지 제16호(서식), 「식품위생법 시행규칙」 별표 15의2(과징금 산정표)",
    ].join("\n"))
    expect(annexes.map((l) => l.replace(/ \(줄이거나.*$/, "").replace(/ \(단순.*$/, ""))).toEqual([
      "⚠ 식품위생법 시행규칙 별지 제1호서식(국내식품 중 (농약, 동물용 의약품) 잔류허용기준 (설정, 변경, 설정면제) 신청서) 실존, [TITLE_PARTIAL] 인용 제목 '잔류허용기준 신청서 서식'은(는) 실제 서식 제목의 일부만 같음",
      "⚠ 식품위생법 시행규칙 별표 23(행정처분 기준(제89조 관련)) 실존, [TITLE_PARTIAL] 인용 제목 '행정처분 기준표'은(는) 실제 별표 제목의 일부만 같음",
      "✓ 식품위생법 시행규칙 별지 제16호서식(수거(압류)증) 실존",
      "✗ 식품위생법 시행규칙 별표 15의2. [CONTENT_MISMATCH] 인용 제목 '과징금 산정표' ≠ 실제 별표 제목 '음식판매자동차를 사용하는 영업의 신고 시 첨부서류(제42조제1항제14호 관련)'",
    ])
  })
})

describe("괄호로 감싼 표기와 셈말 낱말", () => {
  it("여는 괄호를 표기에 넣어 괄호 앞 법령명을 읽는다. 조 바로 뒤 괄호는 그 조의 법령이다", () => {
    for (const t of ["의료법 시행규칙(별표 4)", "의료법 시행규칙 <별표 4>", "의료법 시행규칙 〔별표 4〕"]) {
      expect(annexOf(t), t).toEqual([["의료법 시행규칙", "별표 4", null, null]])
    }
    expect(annexOf("「의료법 시행규칙」(별지 제1호서식)")).toEqual([["의료법 시행규칙", "별지 제1호서식", null, null]])
    expect(annexOf("「식품위생법 시행규칙」 제57조(별표 17)")).toEqual([["식품위생법 시행규칙", "별표 17", null, null]])
    // 같은 문장 앞 인용에 이어 낱말 뒤 괄호에 든 별표는 그 인용의 법령이다(조 인용과 같은 규칙)
    expect(annexOf("「의료법」 제63조에 따른 시정명령 기준(별표 2)을 본다")).toEqual([["의료법", "별표 2", null, null]])
    // 조 인용 판독은 그대로다
    expect(parseCitations("의료법(제4조)", Infinity).map((c) => c.lawName)).toEqual([undefined])
  })

  it("숫자에 바로 붙은 셈말(개·점 등)은 별표 번호가 아니다. 띄어 쓴 낱말은 상관없다", () => {
    expect(shown("이 표에서 별표 1개를 붙인다")).toEqual([])
    expect(shown("별표 5점 만점")).toEqual([])
    expect(shown("별표 5종과 서식")).toEqual([])
    expect(shown("「의료법 시행규칙」 별표 4 개정 사항")).toEqual(["별표 4"])
  })
})

describe("나열·범위·하이픈 판정 줄", () => {
  beforeEach(() => lawCache.clear())

  it("범위 끝 줄에 가운데 번호를 보지 않았다고 적고, 하이픈 번호는 ⚠ 로 둔다", async () => {
    const { annexes } = await verify("「식품위생법 시행규칙」 별표 1부터 17까지, 「식품위생법 시행규칙」 별표 15-2")
    expect(annexes).toEqual([
      "✓ 식품위생법 시행규칙 별표 1(식품등의 위생적인 취급에 관한 기준(제2조 관련)) 실존",
      "✓ 식품위생법 시행규칙 별표 17(식품접객업영업자 등의 준수사항(제57조 관련)) 실존 · 별표 1~17 가운데 번호는 보지 않음",
      "⚠ 식품위생법 시행규칙 별표 15-2. 가지번호인지 범위인지 알 수 없는 표기라 확인하지 않음 (가지번호면 '별표 15의2'처럼 적을 것)",
    ])
  })
})

describe("긴 글", () => {
  // 인용마다 줄 시작을 처음부터 되짚으면 시간이 글 길이의 제곱으로 늘었다(줄바꿈 없는 16만 자, 조 인용 2만 개 1.8초).
  // CI 가 느려 절대 시간 대신 네 배 길이에서 걸린 시간의 비를 본다(선형이면 4, 제곱이면 16 안팎).
  // 두 배 비교는 기준과 잡음이 가까워 Node 20 CI 에서 3.03 으로 실패했다(2026-12-23).
  // 바쁜 기계에서는 9 까지 튀므로 다시 잰다. 제곱이면 다시 재도 매번 넘는다
  const best = (f: () => void) => Math.min(...[0, 1, 2, 3, 4].map(() => { const t0 = performance.now(); f(); return performance.now() - t0 }))
  it("인용이 많아도 읽는 시간이 글 길이에 비례한다", { retry: 3, timeout: 30_000 }, () => {
    for (const unit of ["의료법 제4조 ", "제1조 별표 4 [별표] "]) {
      const read = (n: number) => () => { const t = unit.repeat(n); parseCitations(t, Infinity); parseAnnexCitations(t) }
      read(2000)()
      const ratio = best(read(8000)) / best(read(2000))
      expect(ratio, unit).toBeLessThan(8)
    }
  })
})

describe("별표·서식 번호 뒤 괄호의 말", () => {
  beforeEach(() => lawCache.clear())
  const one = async (text: string) => (await verify(text)).annexes[0]

  it("쪽 표시·근거 조문·참고 표시·고시 번호는 제목이 아니다", async () => {
    for (const t of ["앞쪽", "뒤 쪽", "3쪽 중 2쪽", "갑", "규칙 제57조 관련", "붙임2 참조", "보건복지부고시 제2024-1호"]) {
      expect(await one(`「식품위생법 시행규칙」 별표 17(${t})`), t).toBe("✓ 식품위생법 시행규칙 별표 17(식품접객업영업자 등의 준수사항(제57조 관련)) 실존")
    }
  })

  it("'서식'·'양식' 으로 끝난 말은 제목과 달라도 설명일 수 있어 ⚠. 다른 별표 제목은 ✗", async () => {
    expect(await one("「식품위생법 시행규칙」 별지 제16호서식(위임장 서식)")).toBe(
      "⚠ 식품위생법 시행규칙 별지 제16호서식(수거(압류)증) 실존. 괄호 말 '위임장 서식'은(는) 실제 서식 제목과 다름 (설명이면 그대로 두고, 제목이면 정식 제목으로 고칠 것)")
    expect(await one("「식품위생법 시행규칙」 별지 제16호서식(위임장)")).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
    expect(await one("「주차장법」 별표 1(과징금 부과기준)")).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
    expect(await one("「주차장법」 별표 1(과태료 부과기준표)")).toMatch(/^⚠ .*\[TITLE_PARTIAL\]/)
  })

  it("법령명에 있는 말로 시작하면 그 말을 빼고 한 번 더 견준다", async () => {
    expect(await one("「초ㆍ중등교육법」 별표 1(초중등학교 교장자격기준)")).toMatch(/^⚠ .*\[TITLE_PARTIAL\]/)
    expect(await one("「초ㆍ중등교육법」 별표 1(초중등학교 수업료)")).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
  })
})

describe("원문이 스스로 삭제라고 적은 인용", () => {
  beforeEach(() => lawCache.clear())

  it("실제로 삭제된 서식·조문이면 맞는 말이다(✓). 삭제라고 적지 않았으면 ✗", async () => {
    const r = await verify("■ 식품위생법 시행규칙 [별지 제3호의2서식] 삭제\n주차장법 제12조 삭제 <2020. 6. 9.>")
    expect(r.annexes).toEqual(["✓ 식품위생법 시행규칙 별지 제3호의2서식. 삭제된 서식 (2016.2.4.)이라는 표기와 같음"])
    expect(r.articles[0]).toMatch(/^✓ 주차장법 제12조.*원문의 삭제 표기와 같음$/)
    const without = await verify("「식품위생법 시행규칙」 별지 제3호의2서식에 따라 주차장법 제12조에 따른다")
    expect(without.annexes[0]).toMatch(/^✗ .*\[DELETED\]/)
    expect(without.articles[0]).toMatch(/^✗ .*\[DELETED\]/)
  })

  it("삭제라고 적었어도 실제로 있는 별표면 그대로 ✓ 실존이다", async () => {
    expect((await verify("「식품위생법 시행규칙」 [별표 17] 삭제")).annexes).toEqual(["✓ 식품위생법 시행규칙 별표 17(식품접객업영업자 등의 준수사항(제57조 관련)) 실존"])
  })
})

describe("법률 이름보다 먼저 나온 줄임말", () => {
  beforeEach(() => lawCache.clear())

  it("그 법률을 조로 인용한 적이 없으면 추정이라 없는 번호도 ⚠ 다", async () => {
    // 법무부 서식 실례: "영 별표 1의2" 는 출입국관리법 시행령인데 글에 이름이 나온 법률은 낱말 풀이의 다른 법뿐이었다
    const r = await verify("체류자격은 영 별표 9에 따른다. 영 제99조도 같다.\n※ 「주차장법」에 따른 주차장을 말한다")
    expect(r.annexes[0]).toMatch(/^⚠ 주차장법 시행령 별표 9\. 해당 별표 없음 .*추정한 결과임/)
    expect(r.articles[0]).toMatch(/^⚠ 주차장법 시행령 제99조.*추정한 결과임/)
  })

  it("그 법률을 조로 인용한 글이거나 이름이 먼저 나왔으면 ✗ 다", async () => {
    expect((await verify("영 별표 9에 따른다. 「주차장법」 제12조를 본다")).annexes[0]).toMatch(/^✗ 주차장법 시행령 별표 9/)
    expect((await verify("「주차장법」에 따른 주차장은 영 별표 9에 따른다")).annexes[0]).toMatch(/^✗ 주차장법 시행령 별표 9/)
  })
})

describe("뒷부분만 읽힌 긴 이름", () => {
  beforeEach(() => lawCache.clear())

  it("낫표 없이 적은 긴 이름도 글자 가운데서 자르지 않는다", () => {
    const name = "부패방지 및 국민권익위원회의 설치와 운영에 관한 법률"
    expect(parseCitations(`${name} 제56조, ${name} 제62조`, Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([[name, "제56조"], [name, "제62조"]])
    expect(annexOf(`■ 10ㆍ27법난 피해자의 명예회복 등에 관한 법률 시행령 [별지 제1호서식]`)).toEqual([["10ㆍ27법난 피해자의 명예회복 등에 관한 법률 시행령", "별지 제1호서식", null, null]])
    expect(annexOf(`■ 행정안전부와 그 소속기관 직제 [별표 1]`)).toEqual([["행정안전부와 그 소속기관 직제", "별표 1", null, null]])
  })
})
