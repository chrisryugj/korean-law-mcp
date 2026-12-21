/**
 * 법령 맞춤 평가(#244, 4.15.58 재실행)에서 "법령명 추출 실패"·잘못 짚은 어긋남·못 읽은 인용으로 나온 꼴.
 * 문장은 평가 세트(patrol-jev/patrol-jev eval/law) 문서에서 줄였다
 */
import { beforeEach, describe, expect, it } from "vitest"
import { parseCitations, quantitiesOf, verifyCitations } from "./verify-citations.js"
import { lawCache } from "../lib/cache.js"
import type { LawApiClient } from "../lib/api-client.js"

const names = (text: string) => parseCitations(text, Infinity).map((c) => c.lawName)

describe("표 칸: 같은 행 앞 칸의 법령명", () => {
  it("인용이 칸 첫머리면 바로 앞 칸의 법령명을 쓴다", () => {
    const table = [
      "| 법령 | 구체적인 조항 | 주요 내용 |",
      "| ---------- | ---------- | ------------------------ |",
      "| 「의료법」      | 제21조제1항    | 환자 본인의 기록 열람 |",
      "| 의료법 시행규칙 | 제13조의3제2항  | 대리인 신청 시 구비서류 |",
      "| 공공기관의 정보공개에 관한 법률 | 제9조 제1항 제6호 | 개인정보의 비공개 |",
    ].join("\n")
    expect(names(table)).toEqual(["의료법", "의료법 시행규칙", "공공기관의 정보공개에 관한 법률"])
  })

  it("앞 칸의 '같은 법' 은 앞 행의 법률을 가리킨다", () => {
    const table = [
      "| 「도시공원 및 녹지 등에 관한 법률」 | 제24조제1항 | 도시공원 점용허가  |",
      "| 같은 법                 | 제25조    | 원상회복       |",
    ].join("\n")
    expect(names(table)).toEqual(["도시공원 및 녹지 등에 관한 법률", "도시공원 및 녹지 등에 관한 법률"])
  })

  it("들여쓴 표·인용 블록 표도 같다. 앞 칸이 법령명이 아니면 종전대로 미상", () => {
    expect(names("      | 대금 결제 기록 | 「전자상거래법 시행령」 | 제6조제1항제3호 | 5년 |")).toEqual(["전자상거래법 시행령"])
    expect(names("> | 의료법 | 제21조 |")).toEqual(["의료법"])
    expect(names("| 설치 근거 | 개인정보 보호법 제25조 제1항 제2호 |\n| 의견 수렴 | 제25조 제2항 |")).toEqual(["개인정보 보호법", undefined])
  })
})

describe("법령명과 조 사이의 정의 괄호·강조 표시·조사", () => {
  it("(이하 “…”이라 함) 정의 괄호를 건너 법령명을 읽고, 뒤의 나열·같은 법도 잇는다", () => {
    const text = "「공공기관의 정보공개에 관한 법률」(이하 “정보공개법”이라 함) 제10조 및 제11조에 따르면 공공기관은 공개 여부를 결정하도록 규정하고 있고, 같은 법 제21조제2항에서는 제3자의 비공개 요청을 정한다."
    expect(names(text)).toEqual(Array(3).fill("공공기관의 정보공개에 관한 법률"))
    expect(names(`「공유재산 및 물품 관리법」(이하 "공유재산법"이라 한다) 제40조제1항제3호`)).toEqual(["공유재산 및 물품 관리법"])
  })

  it("마크다운 강조 표시(**)가 법령명과 조 사이에 있어도 읽는다", () => {
    expect(names("- 공원녹지법 **제49조 제1항의 호 번호**\n- 행정절차법 **제27조 제1항**(의견제출)의 위치")).toEqual(["공원녹지법", "행정절차법"])
  })

  it("낫표 법령명 뒤 조사(에서·의·상) 다음의 조도 그 법령의 조다", () => {
    expect(names("먼저 「행정사법」에서 제2조제1항제5호에 따른 ‘행정기관’의 범위를 정하지 않으나")).toEqual(["행정사법"])
    expect(names("「민법」의 제750조와 「형법」상 제250조")).toEqual(["민법", "형법"])
  })

  it("문장 낱말 뒤의 맨 '법' 은 법령명이 아니다(어느 법인지 모른다, ✗ 법령 없음이 아니다)", () => {
    expect(names("실제 위반 행위와 시설물의 상태에 따라 법 제25조의 적용 요건을 확인해야 합니다.")).toEqual([undefined])
    expect(names("수탁자의 손해배상 책임은 계약서에 법 제26조 제1항의 사항을 적는다.")).toEqual([undefined])
    expect(names("근로기준법 제5조와 「독점규제 및 공정거래에 관한 법률」 제3조")).toEqual(["근로기준법", "독점규제 및 공정거래에 관한 법률"])
  })
})

describe("'같은 영'", () => {
  it("앞의 시행령을 가리킨다(표 칸 안에서도)", () => {
    const table = [
      "| 표시·광고에 관한 기록 | 「전자상거래법 시행령」 제6조제1항제1호 | 6개월 |",
      "| 계약 또는 청약철회 등에 관한 기록 | 같은 영 제6조제1항제2호 | 5년 |",
    ].join("\n")
    expect(names(table)).toEqual(["전자상거래법 시행령", "전자상거래법 시행령"])
    expect(names("「건축법」 제11조, 같은 법 시행령 제8조 및 같은 영 제9조")).toEqual(["건축법", "건축법 시행령", "건축법 시행령"])
  })

  it("앞에 시행령이 없거나 문단이 바뀌면 미상", () => {
    expect(names("「건축법」 제11조 및 같은 영 제9조")).toEqual(["건축법", undefined])
    expect(names("「건축법 시행령」 제8조\n\n같은 영 제9조")).toEqual(["건축법 시행령", undefined])
  })
})

describe("조 표기 변형", () => {
  it("조 제목 뒤의 항·호(제21조(처분의 사전 통지) 제1항)도 인용으로 읽는다", () => {
    const cites = parseCitations("「행정절차법」 제21조(처분의 사전 통지) 제1항 및 제22조(의견청취) 제1항에 따라", Infinity)
    expect(cites.map((c) => [c.lawName, c.jo, c.hang, c.claimTitle])).toEqual([
      ["행정절차법", 21, 1, "처분의 사전 통지"],
      ["행정절차법", 22, 1, "의견청취"],
    ])
    const ho = parseCitations("「식품위생법」 제75조(허가취소 등)제1항제13호에 따라", Infinity)[0]
    expect([ho.jo, ho.hang, ho.ho, ho.claimTitle]).toEqual([75, 1, 13, "허가취소 등"])
  })

  it("나열 사이에 조 제목 괄호가 있어도 앞 인용의 법령명을 잇는다", () => {
    expect(names("가. 「형법」 제136조(공무집행방해), 제144조(특수공무방해)")).toEqual(["형법", "형법"])
    expect(names("「형사소송법」 제223조(고소권자), 제234조(고발), 제237조(고소, 고발의 방식)")).toEqual(Array(3).fill("형사소송법"))
    expect(names("「민법」 제763조에 따라 준용되는 같은 법 제393조 제1항(통상의 손해) 및 제394조(금전배상)에 따릅니다")).toEqual(Array(3).fill("민법"))
  })

  it("괄호 없이 띄어 쓴 짧은 조 제목을 끼운 나열도 잇는다. 서술·조사로 이어진 말은 나열이 아니다", () => {
    // 평가 세트 d075
    expect(names("(「공익신고자 보호법」 제12조 비밀보장, 제15조 불이익조치 금지 / 「형법」 제155조)")).toEqual(["공익신고자 보호법", "공익신고자 보호법", "형법"])
    expect(names("「근로기준법」 제23조 해고 등의 제한 및 제24조")).toEqual(["근로기준법", "근로기준법"])
    // 평가 세트의 같은 꼴 가운데 나열이 아닌 것(d033·d054·d056)
    expect(names("「의료법」 제64조제1항제5호에 제56조 위반이 포함되는지, 제89조제1호의 벌칙 범위")).toEqual(["의료법", undefined, undefined])
    expect(names("「행정절차법」 제21조에 따른 사전통지 및 제22조에 따른 의견제출")).toEqual(["행정절차법", undefined])
    expect(names("「건축법」 제80조 제2항의 부과 전 계고 절차와 제80조 제4항의 통지")).toEqual(["건축법", undefined])
  })

  it("'같은 조 제N항'·'같은 항 제N호' 는 앞 인용의 조·항으로 읽는다", () => {
    const cites = parseCitations(
      "「행정사법」 제2조제1항 본문에서는 같은 항 각 호의 업무를 정하고, 같은 항 제5호에서는 대리 업무를 정하며, 같은 조 제2항에서는 범위를 대통령령으로 정한다.",
      Infinity
    )
    expect(cites.map((c) => [c.lawName, c.jo, c.hang, c.ho])).toEqual([
      ["행정사법", 2, 1, undefined],
      ["행정사법", 2, 1, 5],
      ["행정사법", 2, 2, undefined],
    ])
    const branch = parseCitations("「의료법」 제38조의2제8항에서는 같은 조 제2항에 따라 촬영한 영상정보의 열람 비용을 정한다.", Infinity)
    expect(branch.map((c) => [c.lawName, c.displayArticle, c.hang])).toEqual([["의료법", "제38조의2", 8], ["의료법", "제38조의2", 2]])
    // "같은 조 제4항(…)" 의 괄호는 그 항의 풀이라 조 제목으로 견주지 않는다
    const note = parseCitations("「행정기본법」 제36조제1항에 따라 이의신청을 하고 같은 조 제4항(결과를 통지받은 날부터 90일 이내 행정심판)도 적는다.", Infinity)
    expect(note.map((c) => [c.hang, c.claimTitle])).toEqual([[1, undefined], [4, undefined]])
  })

  it("띄어 쓴 '조의' 뒤 수량은 가지번호가 아니다(제82조의 5년 규정)", () => {
    const [c] = parseCitations("「지방재정법」 제82조의 5년 규정을 일률적으로 적용하지 말 것", Infinity)
    expect([c.lawName, c.displayArticle]).toEqual(["지방재정법", "제82조"])
    expect(quantitiesOf(c.claimText ?? "").map((q) => q.key)).toEqual(["5년"])
    expect(parseCitations("「개인정보 보호법」 제39조의 6에 따라", Infinity)[0].displayArticle).toBe("제39조의6")
  })

  it("'같은 조' 는 앞 인용의 법령명을 모르거나 문단이 바뀌면 읽지 않는다", () => {
    expect(parseCitations("제21조제1항에 따르면 같은 조 제2항에서는", Infinity)).toHaveLength(1)
    expect(parseCitations("「의료법」 제21조제1항에 따르면\n\n같은 조 제2항에서는", Infinity)).toHaveLength(1)
    expect(parseCitations("「의료법」 제21조와 같은 조문", Infinity)).toHaveLength(1)
  })
})

describe("맞는 인용을 어긋남이라 하지 않기", () => {
  beforeEach(() => lawCache.clear())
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
  // 의료법 제56조: 제2항 각 호가 금지 광고
  const ART56 = {
    조문번호: "56",
    조문제목: "의료광고의 금지 등",
    항: [
      { 항번호: "①", 항내용: "① 의료기관 개설자 등이 아닌 자는 의료에 관한 광고를 하지 못한다." },
      { 항번호: "②", 항내용: "② 의료법인ㆍ의료기관 또는 의료인은 다음 각 호의 어느 하나에 해당하는 의료광고를 하지 못한다.",
        호: [
          { 호번호: "3.", 호내용: "3. 거짓된 내용을 표시하는 광고" },
          { 호번호: "8.", 호내용: "8. 객관적인 사실을 과장하는 내용의 광고" },
          { 호번호: "11.", 호내용: "11. 제57조에 따른 심의를 받지 아니하거나 심의받은 내용과 다른 내용의 광고" },
        ] },
    ],
  }

  it("항·호 뒤 괄호가 그 호의 풀이면 조 제목과 달라도 어긋남이 아니다", async () => {
    const ok = await run("의료법", ART56, "「의료법」 제56조제2항제3호(거짓된 내용을 표시하는 광고)")
    expect(ok).toContain("✓ 의료법 제56조(의료광고의 금지 등) 제2항 제3호 실존")
    expect(ok).not.toContain("CONTENT_MISMATCH")
    // 호 글을 줄인 풀이
    expect(await run("의료법", ART56, "「의료법」 제56조제2항제11호(심의를 받지 아니한 광고)")).toContain("✓ 의료법 제56조(의료광고의 금지 등) 제2항 제11호 실존")
  })

  it("항·호 뒤 괄호가 조 제목과도 그 호와도 다르면 종전대로 ✗", async () => {
    const bad = await run("의료법", ART56, "「의료법」 제56조제2항제3호(환자 유인 알선 금지)")
    expect(bad).toMatch(/^✗ 의료법 제56조 /m)
    expect(bad).toContain("[CONTENT_MISMATCH] 인용 제목 '환자 유인 알선 금지'")
  })

  it("출처 표시 괄호(국가법령정보센터)는 조 제목이 아니다", async () => {
    const text = "[의료법 제21조(국가법령정보센터)](https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1)"
    expect(parseCitations(text, Infinity)[0].claimTitle).toBeUndefined()
    const r = await run("의료법", { 조문번호: "21", 조문제목: "기록 열람 등" }, text)
    expect(r).toContain("✓ 의료법 제21조(기록 열람 등) 실존")
  })

  it("죄명 괄호는 조 제목에서 '등'·띄어쓰기를 빼고 대조한다. 다른 죄명이면 종전대로 ✗", async () => {
    // 평가 세트 d063: "「형법」 제269조제1항(자기낙태죄) 및 제270조제1항(의사낙태죄)". 제270조 제목은 "의사 등의 낙태, 부동의낙태"
    const art270 = { 조문번호: "270", 조문제목: "의사 등의 낙태, 부동의낙태", 항: [{ 항번호: "①", 항내용: "① 의사, 한의사, 조산사, 약제사 또는 약종상이 부녀의 촉탁 또는 승낙을 받어 낙태하게 한 때에는 2년 이하의 징역에 처한다." }] }
    expect(await run("형법", art270, "「형법」 제270조제1항(의사낙태죄)")).not.toContain("CONTENT_MISMATCH")
    expect(await run("형법", { 조문번호: "250", 조문제목: "살인, 존속살해" }, "「형법」 제250조(살인죄)")).toContain("제목 일치")
    expect(await run("형법", { 조문번호: "329", 조문제목: "절도" }, "「형법」 제329조(살인죄)")).toContain("[CONTENT_MISMATCH] 인용 제목 '살인죄'")
  })

  it("조건·범위를 적은 작성자 메모 괄호는 조 제목이 아니다(조 제목 끝의 '경우'·'때'는 그대로 제목)", async () => {
    // 평가 세트 d045: "같은 법 시행령 제41조제2항제2호(해당하는 경우에만)"
    const memo = "「통신비밀보호법」 제15조의2제2항, 「통신비밀보호법 시행령」 제41조제2항제2호(해당하는 경우에만)"
    expect(parseCitations(memo, Infinity)[1].claimTitle).toBeUndefined()
    for (const m of ["(공무원에 한함)", "(사업자만)", "(해당되는 경우)"]) expect(parseCitations(`「건축법」 제11조${m}`, Infinity)[0].claimTitle).toBeUndefined()
    const unit = { 조문번호: "41", 조문제목: "전기통신사업자의 협조의무 등", 항: [{ 항번호: "②", 항내용: "② 보관기간은 다음 각 호와 같다.", 호: [{ 호번호: "2.", 호내용: "2. 법 제2조제11호마목 및 사목에 따른 통신사실확인자료 : 3개월" }] }] }
    const r = await run("통신비밀보호법 시행령", unit, "「통신비밀보호법 시행령」 제41조제2항제2호(해당하는 경우에만)")
    expect(r).not.toContain("CONTENT_MISMATCH")
    // 현행 조 제목(민사소송법 제95조·제386조, 가족관계의 등록 등에 관한 법률 제47조)은 '경우'·'때'로 끝나도 제목으로 읽는다
    for (const [cite, title] of [["민사소송법 제95조", "소송대리권이 소멸되지 아니하는 경우"], ["민사소송법 제386조", "화해가 성립된 경우"], ["가족관계의 등록 등에 관한 법률 제47조", "친생부인의 소를 제기한 때"]]) {
      expect(parseCitations(`${cite}(${title})`, Infinity)[0].claimTitle).toBe(title)
    }
  })

  it("옛 표기 '연 5푼'·'연 5분' 은 5퍼센트다", async () => {
    expect(quantitiesOf("다른 법률의 규정이나 당사자의 약정이 없으면 연 5분으로 한다.").map((q) => q.key)).toContain("5%")
    expect(quantitiesOf("5분 이내에 신고한다").map((q) => q.key)).not.toContain("5%")
    // 현행 민법 제379조 원문(2026-12-21 법제처 응답)
    const unit = { 조문번호: "379", 조문제목: "법정이율", 조문내용: "이자있는 채권의 이율은 다른 법률의 규정이나 당사자의 약정이 없으면 연 5푼으로 한다." }
    const r = await run("민법", unit, "손해 발생일부터 다 갚는 날까지 「민법」 제379조에 따른 연 5%의 지연손해금을 청구할 수 있습니다.")
    expect(r).not.toContain("NUMBER_MISMATCH")
  })

  it("인용 뒤 다른 낫표 이름이 나오면 그 뒤 수량은 이 인용의 주장이 아니다", () => {
    const [c] = parseCitations("「민원 처리에 관한 법률 시행령」 제4조의 항·호, 「표준 개인정보 보호지침」의 30일 보관 조항 번호를 확인하세요.", Infinity)
    expect(quantitiesOf(c.claimText ?? "")).toEqual([])
  })
})
