/**
 * 법령 맞춤 평가(#244, 4.15.60 재실행)에서 놓친 어긋남: 조 제목 뒤에 바로 항을 든 인용의 제목, 조 제목 일치 기준,
 * 폐지 법령(예산회계법), 법령명 줄임말(법·영·시행령)과 낱말 뒤 괄호의 조, 삭제된 호.
 * 문장은 평가 세트 문서에서 줄였고 조문 글은 2026-12-22 법제처 응답이다
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { parseCitations, verifyCitations } from "./verify-citations.js"
import { compareCitedTitle } from "../lib/citation-title.js"
import { lawCache } from "../lib/cache.js"
import { LawApiClient } from "../lib/api-client.js"

const names = (text: string) => parseCitations(text, Infinity).map((c) => c.lawName)

const search = (name: string) =>
  `<LawSearch><totalCnt>1</totalCnt><law id="1"><법령일련번호>1</법령일련번호><법령명한글><![CDATA[${name}]]></법령명한글><법령ID>1</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`
const run = async (lawName: string, unit: Record<string, unknown>, text: string) => {
  const client = {
    searchLaw: async () => search(lawName),
    getLawText: async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", ...unit }] } } }),
    fetchApi: async () => `<LawSearch></LawSearch>`,
  } as unknown as LawApiClient
  return (await verifyCitations(client, { text, maxCitations: 5 })).content[0].text
}
/** "▶ 법령 인용" 아래 인용마다 한 줄 */
const lawLines = (out: string) => out.split("▶ 법령 인용\n")[1]?.split("\n\n")[0].split("\n").filter(Boolean) ?? []

const ART21 = {
  조문번호: "21",
  조문제목: "처분의 사전 통지",
  항: [{ 항번호: "①", 항내용: "① 행정청은 당사자에게 의무를 부과하거나 권익을 제한하는 처분을 하는 경우에는 미리 다음 각 호의 사항을 당사자등에게 통지하여야 한다." }],
}

describe("조 제목 괄호 바로 뒤에 항을 든 인용(제21조(처분의 통지)제1항)", () => {
  beforeEach(() => lawCache.clear())

  it("괄호는 조 제목이다. 항 글과 견주어 넘기지 않는다", async () => {
    // 평가 세트 c d077: 제2항 글에 "개인정보의 처리 업무를 위탁" 이 있어도 괄호는 조 제목 자리다
    const art26 = {
      조문번호: "26",
      조문제목: "업무위탁에 따른 개인정보의 처리 제한",
      항: [{ 항번호: "②", 항내용: "② 제1항에 따라 개인정보의 처리 업무를 위탁하는 개인정보처리자(이하 \"위탁자\"라 한다)는 위탁하는 업무의 내용과 개인정보 처리 업무를 위탁받아 처리하는 자를 공개하여야 한다." }],
    }
    const bad = lawLines(await run("개인정보 보호법", art26, "「개인정보 보호법」 제26조(개인정보 처리위탁) 제2항"))
    expect(bad).toEqual([expect.stringMatching(/^✗ 개인정보 보호법 제26조 — \[CONTENT_MISMATCH\] 인용 제목 '개인정보 처리위탁'/)])
    // 평가 세트 c d080: 청문의 공개 ≠ 청문의 종결
    const art35 = { 조문번호: "35", 조문제목: "청문의 종결", 항: [{ 항번호: "②", 항내용: "② 청문 주재자는 당사자등의 전부 또는 일부가 정당한 사유 없이 청문기일에 출석하지 아니한 경우에는 청문을 마칠 수 있다." }] }
    expect(lawLines(await run("행정절차법", art35, "「행정절차법」 제35조(청문의 공개) 제2항"))[0]).toMatch(/^✗ .*\[CONTENT_MISMATCH\] 인용 제목 '청문의 공개'/)
    lawCache.clear()
    // 호까지 든 인용도 같다. 괄호 글이 제13호 글에 있어도 조 제목 자리다
    const art75 = {
      조문번호: "75",
      조문제목: "허가취소 등",
      항: [{ 항번호: "①", 항내용: "① 식품의약품안전처장 또는 시장ㆍ군수ㆍ구청장은 영업자가 다음 각 호의 어느 하나에 해당하는 경우에는 영업허가 또는 등록을 취소할 수 있다.",
        호: [{ 호번호: "13.", 호내용: "13. 제44조제1항ㆍ제2항 및 제4항부터 제6항까지를 위반한 경우" }] }],
    }
    expect(lawLines(await run("식품위생법", art75, "「식품위생법」 제75조(위반한 경우)제1항제13호"))[0]).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
    lawCache.clear()
    expect(lawLines(await run("식품위생법", art75, "「식품위생법」 제75조(허가취소 등)제1항제13호"))).toEqual(["✓ 식품위생법 제75조(허가취소 등) 제1항 제13호 실존 · 제목 일치"])
  })

  it("제목이 같으면 항 인용에도 '제목 일치' 를 적는다. 다르면 ✓ 로 넘기지 않는다", async () => {
    expect(lawLines(await run("행정절차법", ART21, "「행정절차법」 제21조(처분의 사전 통지) 제1항"))).toEqual(["✓ 행정절차법 제21조(처분의 사전 통지) 제1항 실존 · 제목 일치"])
    // 평가 세트 c d071
    const [line] = lawLines(await run("행정절차법", ART21, "「행정절차법」 제21조(처분의 통지)제1항"))
    expect(line).not.toMatch(/^✓/)
    expect(line).toContain("인용 제목 '처분의 통지'")
  })

  it("조 번호와 제목 괄호 사이의 강조 표시(**)를 건너 제목을 읽는다", () => {
    // 평가 세트 c d075
    const [a, b] = parseCitations("□ **「국가공무원법」 제56조**(성실 의무) / **「지방공무원법」 제48조**(성실 의무)", Infinity)
    expect([a.lawName, a.claimTitle, b.lawName, b.claimTitle]).toEqual(["국가공무원법", "성실 의무", "지방공무원법", "성실 의무"])
  })
})

describe("조 제목 일치 기준", () => {
  beforeEach(() => lawCache.clear())

  it("띄어쓰기·가운뎃점·쉼표만 다르면 같다", () => {
    expect(compareCitedTitle("처분의 사전통지", "처분의 사전 통지")).toBe("same")
    expect(compareCitedTitle("고정형 영상정보처리기기의 설치·운영 제한", "고정형 영상정보처리기기의 설치ㆍ운영 제한")).toBe("same")
    expect(compareCitedTitle("고소 고발의 방식", "고소, 고발의 방식")).toBe("same")
  })

  it("실제 제목에 없는 낱말이 있으면 다르다", () => {
    // 평가 세트 test d036·c d076·c d078
    expect(compareCitedTitle("의사 등의 신고 및 보고", "의사 등의 감염병 발생신고")).toBe("different")
    expect(compareCitedTitle("연체료 등의 징수", "연체료의 징수")).toBe("different")
    expect(compareCitedTitle("생활소음·진동의 규제기준을 초과한 경우의 조치명령 등", "생활소음ㆍ진동의 규제기준을 초과한 자에 대한 조치명령 등")).toBe("different")
    // 두 글자 이상 이어진 조각만 센다. 글자를 하나씩 주워 맞추지 않는다
    expect(compareCitedTitle("벌칙", "벌금의 부과 원칙")).toBe("different")
  })

  it("실제 제목을 줄이거나 조사를 뺀 표기는 '일부만 같음' 이다", () => {
    // 평가 세트 test d035·d043, c d071·d073·d075·d078
    for (const [cited, actual] of [
      ["의사 등의 신고", "의사 등의 감염병 발생신고"],
      ["의견 수렴", "고정형 영상정보처리기기 설치 시 의견 수렴"],
      ["처분의 통지", "처분의 사전 통지"],
      ["청구기간", "심판청구의 기간"],
      ["고소의 방식", "고소, 고발의 방식"],
      ["성실 의무", "성실의 의무"],
      ["심판청구기간", "심판청구의 기간"],
    ]) expect(compareCitedTitle(cited, actual), `${cited} / ${actual}`).toBe("partial")
  })

  it("일부만 같은 제목은 ✓ 도 ✗ 도 아닌 따로 된 표시로 낸다. 낱말이 빠진 제목은 ✗", async () => {
    const art23 = { 조문번호: "23", 조문제목: "고정형 영상정보처리기기 설치 시 의견 수렴" }
    expect(lawLines(await run("개인정보 보호법 시행령", art23, "「개인정보 보호법 시행령」 제23조(의견 수렴)"))).toEqual([
      "⚠ 개인정보 보호법 시행령 제23조(고정형 영상정보처리기기 설치 시 의견 수렴) 실존, [TITLE_PARTIAL] 인용 제목 '의견 수렴'은(는) 실제 조문제목의 일부만 같음 (줄이거나 조사를 뺀 표기. 정식 제목으로 고칠 것)",
    ])
    lawCache.clear()
    const art6 = { 조문번호: "6", 조문제목: "의사 등의 감염병 발생신고" }
    expect(lawLines(await run("감염병의 예방 및 관리에 관한 법률 시행규칙", art6, "「감염병의 예방 및 관리에 관한 법률 시행규칙」 제6조(의사 등의 신고 및 보고)"))[0])
      .toMatch(/^✗ .*\[CONTENT_MISMATCH\] 인용 제목 '의사 등의 신고 및 보고'/)
  })

  it("일부만 같은 제목이어도 없는 항은 ✗ 다", async () => {
    const [line] = lawLines(await run("행정절차법", ART21, "「행정절차법」 제21조(처분의 통지) 제5항"))
    expect(line).toMatch(/^✗ .*제5항 없음/)
  })

  it("죄명 괄호가 조 제목 전체에 수식어를 단 꼴이면 맞다(제269조 '낙태' → 자기낙태죄)", async () => {
    // 평가 세트 b d063. 글자 유사도로는 0.25 로 겨우 넘던 것이 글자 대조로 ✗ 가 됐다(재실행 실측)
    const art269 = { 조문번호: "269", 조문제목: "낙태", 항: [{ 항번호: "①", 항내용: "①부녀가 약물 기타 방법으로 낙태한 때에는 1년 이하의 징역 또는 200만원 이하의 벌금에 처한다." }] }
    expect(lawLines(await run("형법", art269, "「형법」 제269조제1항(자기낙태죄)"))).toEqual(["✓ 형법 제269조(낙태) 제1항 실존 · 제목 일치"])
    lawCache.clear()
    // 제목이 여럿을 든 조("살인, 존속살해")는 제목 전체가 죄명에 들어가지 않는다
    expect(lawLines(await run("형법", { 조문번호: "250", 조문제목: "살인, 존속살해" }, "「형법」 제250조(강도살인죄)"))[0]).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
  })

  it("항 뒤 괄호가 조 제목을 좁혀 쓴 풀이면 맞다. 조 제목 자리의 같은 괄호는 ✗", async () => {
    // 평가 세트 c d079: 정답표는 항 뒤 괄호를 항 풀이로 본다. 제1항 글은 "…계산한 사용료 … 100분의 120" 이라 글자로는 이어지지 않는다
    const art81 = { 조문번호: "81", 조문제목: "변상금", 항: [{ 항번호: "①", 항내용: "① 법 제81조에 따른 변상금은 무단으로 사용ㆍ수익한 기간에 대하여 계산한 사용료 합계액의 100분의 120에 해당하는 금액으로 한다." }] }
    expect(lawLines(await run("공유재산 및 물품 관리법 시행령", art81, "「공유재산 및 물품 관리법 시행령」 제81조 제1항(변상금의 산정)"))).toEqual([
      "✓ 공유재산 및 물품 관리법 시행령 제81조(변상금) 제1항 실존",
    ])
    lawCache.clear()
    expect(lawLines(await run("공유재산 및 물품 관리법 시행령", art81, "「공유재산 및 물품 관리법 시행령」 제81조(변상금의 산정) 제1항"))[0]).toMatch(/^✗ .*\[CONTENT_MISMATCH\]/)
  })
})

describe("조 제목: 조사를 넣은 표기도 일부만 같음(별표 제목 대조, 4.15.61 다음)", () => {
  it("'행정처분의 기준'·'성실의 의무' 는 실제 제목에 조사 '의' 만 더한 표기다", () => {
    expect(compareCitedTitle("행정처분의 기준", "행정처분 기준")).toBe("partial")
    expect(compareCitedTitle("성실의 의무", "성실 의무")).toBe("partial")
    // 조사 말고 다른 글이 들면 여전히 다르다
    expect(compareCitedTitle("연체료 등의 징수", "연체료의 징수")).toBe("different")
    expect(compareCitedTitle("채권 압류의 효력", "급여채권의 압류 제한")).toBe("different")
  })
})

describe("폐지 법령: 연혁 검색 앞쪽 행이 이름이 비슷한 다른 법령으로 차면(예산회계법)", () => {
  beforeEach(() => lawCache.clear())
  afterEach(() => vi.unstubAllGlobals())

  it("연혁 검색을 100행까지 보고 폐지로 답한다", async () => {
    // 실측(2026-12-22): eflaw "예산회계법" 은 228행이고 첫 쪽 58번째 행부터 예산회계법이다. 그 앞은 기업예산회계법 연혁
    const row = (name: string, status: string, i: number, ef: string) =>
      `<law id="${i}"><법령일련번호>${i + 1}</법령일련번호><현행연혁코드>${status}</현행연혁코드><법령명한글><![CDATA[${name}]]></법령명한글>` +
      `<법령ID>${name === "예산회계법" ? "000777" : "001601"}</법령ID><법령구분명>법률</법령구분명><시행일자>${ef}</시행일자></law>`
    const history = [
      ...Array.from({ length: 58 }, (_, i) => row("기업예산회계법", "연혁", i, "20080229")),
      row("예산회계법", "연혁", 58, "20070101"),
      row("예산회계법", "연혁", 59, "20050701"),
    ]
    vi.stubGlobal("fetch", async (input: string | URL) => {
      const url = new URL(String(input))
      if (url.searchParams.get("LID")) return new Response(`<LawSearch><totalCnt>0</totalCnt></LawSearch>`)
      if (url.pathname.endsWith("lawSearch.do") && url.searchParams.get("target") === "eflaw") {
        const rows = history.slice(0, Number(url.searchParams.get("display") ?? "20"))
        return new Response(`<LawSearch><totalCnt>228</totalCnt>${rows.join("")}</LawSearch>`)
      }
      if (url.pathname.endsWith("lawSearch.do")) {
        return new Response(`<LawSearch><totalCnt>1</totalCnt>${row("국고금관리법 등의 위임사항 등에 관한 규칙", "현행", 0, "20250901")}</LawSearch>`)
      }
      return new Response(`<PrecSearch><totalCnt>0</totalCnt></PrecSearch>`)
    })
    const out = (await verifyCitations(new LawApiClient({ apiKey: "test" }), { text: "「예산회계법」 제96조에 따라 시효가 완성된다.", maxCitations: 5 })).content[0].text
    expect(lawLines(out)).toEqual([expect.stringMatching(/^⌛ 예산회계법 제96조 — \[REPEALED\] 「예산회계법」은\(는\) 폐지된 법령입니다\(연혁, 최종시행 2007-01-01\)/)])
  })
})

describe("법령명 줄임말(법·영·시행령)과 낱말 뒤 괄호의 조", () => {
  it("글에 나온 법률이 하나뿐이면 '법'·'영'·'시행령' 은 그 법률·그 시행령이다", () => {
    // 평가 세트 c d077
    const text = [
      " 나. 「개인정보 보호법」 및 같은 법 시행령",
      "",
      " - 유출 등 사고 발생 시 지체 없는 통지 의무(법 제28조의6 대응을 위함)",
      "| 3 | 위탁업무의 목적 및 범위 | 영 제28조 제1항 제1호 | □ |",
      " - 홈페이지 게재가 어려운 경우: 관보·일반일간신문 등에 싣는 등 시행령 제28조 제3항 각 호의 방법 중 하나 이상으로 공개합니다.",
    ].join("\n")
    expect(names(text)).toEqual(["개인정보 보호법", "개인정보 보호법 시행령", "개인정보 보호법 시행령"])
  })

  it("법률이 둘 이상이거나 하나도 없으면 줄임말은 미상이다", () => {
    // 평가 세트 test d058: 공원녹지법과 행정절차법이 함께 나온다
    expect(names("「도시공원 및 녹지 등에 관한 법률」 제24조제1항, 「행정절차법」 제21조제1항. 상태에 따라 법 제25조의 요건을 확인합니다.")).toEqual([
      "도시공원 및 녹지 등에 관한 법률", "행정절차법", undefined,
    ])
    expect(names("결재 전에 영 제28조 제1항을 확인합니다.")).toEqual([undefined])
  })

  it("법령명 바로 뒤 나열의 '시행령' 은 그 법령의 시행령이다", () => {
    // 평가 세트 test d051
    expect(names("「폐기물관리법」 제68조제3항제1호, 시행령 제38조의4. 의견제출 기한은 「질서위반행위규제법」 제16조제1항")).toEqual([
      "폐기물관리법", "폐기물관리법 시행령", "질서위반행위규제법",
    ])
  })

  it("같은 문장에서 앞 인용에 이어 낱말 뒤 괄호에 조만 들면 앞 인용의 법령이다", () => {
    // 평가 세트 b d062
    const text = "「의료법」 제45조제2항에 따라 게시하도록 하고 있고, 같은 법 제45조제3항에서는 그 게시한 금액을 초과하여 징수할 수 없도록 규정하고 있으며, 이를 위반하는 경우에는 시정명령(제63조제1항)의 대상이 되고, 그 시정명령을 이행하지 않으면 업무정지(제64조제1항제6호)까지 명할 수 있는데"
    expect(parseCitations(text, Infinity).map((c) => [c.lawName, c.displayArticle, c.hang, c.ho])).toEqual([
      ["의료법", "제45조", 2, undefined],
      ["의료법", "제45조", 3, undefined],
      ["의료법", "제63조", 1, undefined],
      ["의료법", "제64조", 1, 6],
    ])
  })

  it("문장이 끝났거나 사이에 다른 법령 낱말이 있으면 잇지 않는다", () => {
    expect(names("「의료법」 제45조에 따른다. 위반하면 시정명령(제63조제1항)의 대상이 된다.")).toEqual(["의료법", undefined])
    expect(names("「행정절차법」 제21조에 따라 통지하고 질서위반행위규제법상 과태료(제16조)를 부과한다.")).toEqual(["행정절차법", undefined])
  })
})

describe("삭제된 호·항", () => {
  beforeEach(() => lawCache.clear())
  // 의료법 제66조(2026-12-22 법제처 응답에서 줄임)
  const ART66 = {
    조문번호: "66",
    조문제목: "자격정지 등",
    항: [
      { 항번호: "①", 항내용: "①보건복지부장관은 의료인이 다음 각 호의 어느 하나에 해당하면 1년의 범위에서 면허자격을 정지시킬 수 있다.",
        호: [
          { 호번호: "4.", 호내용: "4. 제20조를 위반한 경우" },
          { 호번호: "5.", 호내용: "5. 삭제<2020.12.29>" },
          { 호번호: "6.", 호내용: "6. 의료기사가 아닌 자에게 의료기사의 업무를 하게 하거나 의료기사에게 그 업무 범위를 벗어나게 한 때" },
        ] },
      { 항번호: "②", 항내용: "② 삭제 <2016.5.29>" },
    ],
  }

  it("본문이 \"삭제 <날짜>\" 뿐인 호는 실존이 아니라 삭제로 판정한다", async () => {
    // 평가 세트 c d071
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제1항제5호에 따라"))).toEqual([
      "✗ 의료법 제66조(자격정지 등) 제1항 제5호. [DELETED] 삭제된 호 (2020.12.29). 현행 법령에 없는 호이므로 인용에서 빼거나 옛 조문임을 밝힐 것",
    ])
    lawCache.clear()
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제1항제6호에 따라"))).toEqual(["✓ 의료법 제66조(자격정지 등) 제1항 제6호 실존"])
  })

  it("삭제된 항도 같다", async () => {
    expect(lawLines(await run("의료법", ART66, "「의료법」 제66조제2항에 따라"))).toEqual([
      "✗ 의료법 제66조(자격정지 등) 제2항. [DELETED] 삭제된 항 (2016.5.29). 현행 법령에 없는 항이므로 인용에서 빼거나 옛 조문임을 밝힐 것",
    ])
  })
})
