import { describe, it, expect } from "vitest"
import {
  lawNameCandidates,
  lawNameFromCitationContext,
  resolveLawAnaphora,
  parseAnnexCitations,
  parseCitations,
  verifyCitations,
} from "./verify-citations.js"
import type { LawApiClient } from "../lib/api-client.js"

describe("lawNameFromCitationContext — 인용 직전 문맥에서 법령명 추출", () => {
  // 회귀: 「법령명」 제N조 는 법제처·판결문·실무 문서의 표준 표기인데, 닫는 낫표가
  // LAW_NAME_REGEX의 $ 앵커를 막아 법령명이 전혀 추출되지 않았다. 그 결과 조문 실존
  // 검증에 진입하지 못해 없는 조문·없는 항조차 ✗로 잡히지 않았다(환각 탐지 미가동).
  it("낫표로 감싼 표준 표기에서 법령명을 추출한다", () => {
    expect(lawNameFromCitationContext("「식품 등의 표시·광고에 관한 법률」 ")).toBe("식품 등의 표시·광고에 관한 법률")
    expect(lawNameFromCitationContext("이 사건에는 「형법」")).toBe("형법")
    expect(lawNameFromCitationContext("『민법』")).toBe("민법")
  })

  it("낫표 없는 평문은 종전대로 추출 (#55 동작 유지)", () => {
    expect(lawNameFromCitationContext("절도죄는 형법")).toBe("절도죄는 형법")
    expect(lawNameFromCitationContext("전자상거래 등에서의 소비자보호에 관한 법률")).toBe(
      "전자상거래 등에서의 소비자보호에 관한 법률"
    )
  })

  it("접속사·부사 수식어는 제거", () => {
    expect(lawNameFromCitationContext("또한 상법")).toBe("상법")
  })

  it("법령명이 없으면 undefined", () => {
    expect(lawNameFromCitationContext("계약서에 따라")).toBeUndefined()
    expect(lawNameFromCitationContext("")).toBeUndefined()
  })
})

describe("lawNameCandidates", () => {
  it("법령명 직전 캡처(수식어 없음)는 후보 1개", () => {
    expect(lawNameCandidates("형법")).toEqual(["형법"])
  })

  it("앞 수식어가 붙으면 전체→축약 순으로 후보 생성 (#55)", () => {
    expect(lawNameCandidates("절도죄는 형법")).toEqual(["절도죄는 형법", "형법"])
    expect(lawNameCandidates("이혼시 재산분할은 민법")).toEqual([
      "이혼시 재산분할은 민법",
      "재산분할은 민법",
      "민법",
    ])
  })

  it("다어절 법령명은 전체 후보가 먼저 와서 보존된다", () => {
    const cands = lawNameCandidates("전자상거래 등에서의 소비자보호에 관한 법률")
    expect(cands[0]).toBe("전자상거래 등에서의 소비자보호에 관한 법률")
  })

  it("2자 미만 후보는 제외", () => {
    // 마지막 어절이 1자면 후보에서 빠지고, 유효 후보가 없으면 원문 유지
    expect(lawNameCandidates("가 나")).toEqual(["가 나"])
  })

  // 회귀(#70): 앞 어절을 다 떼면 "시행규칙"·"법 시행규칙" 처럼 접미사만 남는 후보가 생기는데,
  // 이것들은 그 자체로 법령명이 될 수 없고 검색에 넣으면 무관한 법령을 물어온다
  // (관측: "시행규칙" → '119긴급신고의 관리 및 운영에 관한 법률 시행규칙').
  it("접미사뿐인 후보는 만들지 않는다", () => {
    expect(lawNameCandidates("같은 법 시행규칙")).toEqual(["같은 법 시행규칙"])
    expect(lawNameCandidates("노인장기요양보험법 시행규칙")).toEqual(["노인장기요양보험법 시행규칙"])
    expect(lawNameCandidates("전자상거래 등에서의 소비자보호에 관한 법률")).not.toContain("법률")
  })

  it("캡처가 접미사뿐이면 후보 없음 — 모른다고 하는 게 무관 법령보다 낫다", () => {
    expect(lawNameCandidates("시행규칙")).toEqual([])
    expect(lawNameCandidates("법 시행규칙")).toEqual([])
    expect(lawNameCandidates("법률")).toEqual([])
  })
})

describe("resolveLawAnaphora — '같은 법'·'동법' 조응 해소 (#70)", () => {
  it("선행 법령명을 승계하고 접미사를 붙인다", () => {
    expect(resolveLawAnaphora("같은 법 시행규칙", "노인장기요양보험법")).toBe(
      "노인장기요양보험법 시행규칙"
    )
    expect(resolveLawAnaphora("동법 시행령", "관세법")).toBe("관세법 시행령")
    expect(resolveLawAnaphora("같은 법", "형법")).toBe("형법")
    expect(resolveLawAnaphora("같은 법률", "상법")).toBe("상법")
  })

  it("선행 법령명이 시행령·시행규칙이면 모법으로 되돌린 뒤 붙인다", () => {
    expect(resolveLawAnaphora("같은 법 시행규칙", "노인장기요양보험법 시행령")).toBe(
      "노인장기요양보험법 시행규칙"
    )
  })

  it("선행 법령명이 없으면 해소 불가 — 법령명 미상이 정직한 답", () => {
    expect(resolveLawAnaphora("같은 법 시행규칙", undefined)).toBeUndefined()
  })

  it("조응이 아닌 법령명은 그대로 통과 ('노동법'처럼 '동'으로 시작해도 건드리지 않음)", () => {
    expect(resolveLawAnaphora("형법", "민법")).toBe("형법")
    expect(resolveLawAnaphora("노동법", "민법")).toBe("노동법")
    expect(resolveLawAnaphora("협동조합기본법", undefined)).toBe("협동조합기본법")
  })
})

describe("parseCitations — 조응 인용의 법령명 승계 (#70)", () => {
  it("「A법」 제N조 및 같은 법 시행규칙 제M조 를 둘 다 해소한다", () => {
    const cites = parseCitations(
      "「노인장기요양보험법」 제38조제1항 및 같은 법 시행규칙 제30조에 따라 장기요양급여비용을 청구합니다.",
      15
    )
    expect(cites.map((c) => c.lawName)).toEqual([
      "노인장기요양보험법",
      "노인장기요양보험법 시행규칙",
    ])
  })

  it("문단이 바뀌면 승계하지 않는다 — 무관 법령을 근거로 판정하는 게 더 나쁘다", () => {
    const cites = parseCitations("「형법」 제250조\n\n같은 법 시행령 제3조", 15)
    expect(cites[0].lawName).toBe("형법")
    expect(cites[1].lawName).toBeUndefined()
  })

  it("선행 법령명 없이 '같은 법'만 있으면 법령명 미상", () => {
    const cites = parseCitations("같은 법 시행규칙 제30조에 따라 청구한다.", 15)
    expect(cites[0].lawName).toBeUndefined()
  })

  it("'같은 법' 은 앞의 법률을 가리킨다. 조례 시행규칙 인용은 선행 법령명을 바꾸지 않는다", () => {
    const cites = parseCitations(
      "주차장법 제19조에 따른 부설주차장은 서울특별시 주차장 설치 및 관리 조례 시행규칙 제3조와 같은 법 시행령 제8조에 따른다.",
      15
    )
    expect(cites[0].lawName).toBe("주차장법")
    expect(cites[1].lawName).toMatch(/조례 시행규칙$/)
    expect(cites[2].lawName).toBe("주차장법 시행령")
    const alone = parseCitations("서울특별시 주차장 설치 및 관리 조례 시행규칙 제3조와 같은 법 시행령 제8조에 따른다.", 15)
    expect(alone[1].lawName).toBeUndefined()
  })
})

describe("법령명 추출 — 가운뎃점 변형 (#75 후속)", () => {
  // looseMatch 정규화는 5종을 흡수하는데 추출 정규식이 2종만 통과시켜, U+2027 등으로
  // 표기된 법령명이 '광고에 관한 법률'로 절단 추출돼 조문 검증에 진입조차 못 했다.
  const 표기 = { "U+00B7": "·", "U+318D": "ㆍ", "U+2027": "‧", "U+2022": "•", "U+30FB": "・" }
  for (const [name, ch] of Object.entries(표기)) {
    it(`${name} 표기의 법령명을 온전히 추출한다`, () => {
      const cites = parseCitations(`「식품 등의 표시${ch}광고에 관한 법률」 제8조에 따라`, 15)
      expect(cites[0].lawName).toBe(`식품 등의 표시${ch}광고에 관한 법률`)
    })
  }
})

describe("'같은 법' 조응 — 문단 경계 이후", () => {
  // 경계로 승계가 거부돼도 antecedent를 남겨두면, 같은 단락의 두 번째 조응부터는
  // 검사 구간(직전 인용~현재)에 빈 줄이 없어 이전 문단의 법령명을 물려받았다.
  // 그 결과 '형법 시행령'(비실존)이 만들어져 ✗ 환각으로 오탐된다.
  it("문단이 바뀐 뒤 연속된 조응 모두 승계하지 않는다", () => {
    const cites = parseCitations(
      "「형법」 제250조에 따른다.\n\n같은 법 시행령 제3조와 같은 법 시행령 제4조를 본다.",
      15
    )
    expect(cites[0].lawName).toBe("형법")
    expect(cites[1].lawName).toBeUndefined()
    expect(cites[2].lawName).toBeUndefined()
  })

  it("같은 문단 안에서는 종전대로 승계한다", () => {
    const cites = parseCitations("「형법」 제250조와 같은 법 제251조를 본다.", 15)
    expect(cites[0].lawName).toBe("형법")
    expect(cites[1].lawName).toBe("형법")
  })
})

describe("'같은 법' 조응 — 조 번호 없이 낫표로만 든 법률 (#246)", () => {
  it("앞 인용 뒤 낫표로만 든 법률을 가리킨다", () => {
    const cites = parseCitations(
      "주차장법 제19조에 따른 부설주차장은 「건축법」에 따른 건축물로서 같은 법 제11조에 따라 허가를 받은 건축물에 둔다.",
      15
    )
    expect(cites.map((c) => c.lawName)).toEqual(["주차장법", "건축법"])
  })

  it("시행령·시행규칙은 떼고 법률을 가리키며, 조례·규칙은 법률로 삼지 않는다", () => {
    expect(parseCitations("주차장법 제19조와 「건축법 시행령」에 따른 같은 법 제11조", 15)[1].lawName).toBe("건축법")
    const ord = parseCitations("주차장법 제19조와 「서울특별시 주차장 설치 및 관리 조례」에 따른 같은 법 제11조", 15)
    expect(ord[1].lawName).toBe("주차장법")
  })

  it("낫표 법률 뒤 절이 끊기면 그 법률을 가리키지 않는다 (법제처 해석례 21-0307)", () => {
    const cites = parseCitations(
      "「의료법」 제33조제2항제4호에 따르면 「민법」이나 특별법에 따라 설립된 비영리법인이 의료기관을 개설하려면 정관의 변경허가를 받아야 하고, 그 위임에 따라 같은 법 시행령 제16조제1항제2호에서는 요건을 정한다.",
      15
    )
    expect(cites.map((c) => c.lawName)).toEqual(["의료법", "의료법 시행령"])
  })

  it("문단이 바뀌면 낫표 법률명도 승계하지 않는다", () => {
    const cites = parseCitations("주차장법 제19조를 본다. 「건축법」에 따른 건축물로서\n\n같은 법 제11조에 따른다.", 15)
    expect(cites[1].lawName).toBeUndefined()
  })
})

describe("verifyCitations — 판례 인용 검증 범위 (#93)", () => {
  const CIVIL_LAW_XML = `<?xml version="1.0" encoding="UTF-8"?><LawSearch><totalCnt>1</totalCnt>` +
    `<law id="1"><법령일련번호>284415</법령일련번호><법령명한글><![CDATA[민법]]></법령명한글>` +
    `<법령ID>001706</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`

  // 제999조의9는 없고 제1조~제1118조만 있는 응답
  const LAW_JSON = JSON.stringify({
    법령: { 조문: { 조문단위: [
      { 조문여부: "조문", 조문번호: "1", 조문가지번호: "0", 조문제목: "법원" },
      { 조문여부: "조문", 조문번호: "1118", 조문가지번호: "0", 조문제목: "준용규정" },
    ] } },
  })
  const EMPTY_PREC = `<?xml version="1.0" encoding="UTF-8"?><PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>`

  function client(): LawApiClient {
    return {
      searchLaw: async () => CIVIL_LAW_XML,
      getLawText: async () => LAW_JSON,
      fetchApi: async () => EMPTY_PREC,
    } as unknown as LawApiClient
  }

  it("법령 인용과 함께 사건번호 인용도 검증 대상에 넣는다", async () => {
    const r = await verifyCitations(client(), {
      text: "민법 제999조의9와 대법원 2099다99999 판결에 따르면 가능하다.",
      maxCitations: 15,
    })
    expect(r.content[0].text).toContain("2099다99999")
  })

  it("검증 범위(법령 N건 / 판례 M건)를 헤더에 명시한다", async () => {
    const r = await verifyCitations(client(), {
      text: "민법 제999조의9와 대법원 2099다99999 판결에 따르면 가능하다.",
      maxCitations: 15,
    })
    const text = r.content[0].text
    expect(text).toMatch(/판례 인용 1건/)
    expect(text).toMatch(/법령 인용 1건/)
  })

  it("업스트림 미검색은 부존재 단정이 아니라 '미확인'으로 표기한다", async () => {
    const r = await verifyCitations(client(), {
      text: "대법원 2013다61381 판결 참조.",
      maxCitations: 15,
    })
    const text = r.content[0].text
    expect(text).toContain("미확인")
    expect(text).not.toContain("[HALLUCINATION_DETECTED]")
  })
})

describe("인용 법령명 추출·후보 (2026-09-28 성능 감사)", () => {
  it("앞 인용의 꼬리를 법령명으로 삼키지 않는다 ('민법 제751조와 민법 제756조')", () => {
    const cites = parseCitations("민법 제751조와 민법 제756조에 따라", 10)
    expect(cites.map(c => c.lawName)).toEqual(["민법", "민법"])
  })
})

describe("나열 인용 (#244)", () => {
  // 둘째 조부터 법령명을 잃어 "법령명 추출 실패" ⚠ 가 났고, 같은 조의 "및 제2항" 은 아예 검사하지 않았다
  const names = (t: string) => parseCitations(t, 20).map(c =>
    `${c.lawName ?? "?"} ${c.displayArticle}${c.hang ? ` 제${c.hang}항` : ""}${c.ho ? ` 제${c.ho}호${c.hoBranch ? `의${c.hoBranch}` : ""}` : ""}`)

  it("접속어·쉼표·가운뎃점만 사이에 있으면 앞 인용의 법령명을 잇는다", () => {
    expect(names("민법 제393조 및 제394조에 따라")).toEqual(["민법 제393조", "민법 제394조"])
    expect(names("민법 제393조, 제394조")).toEqual(["민법 제393조", "민법 제394조"])
    expect(names("민법 제393조·제394조")).toEqual(["민법 제393조", "민법 제394조"])
    expect(names("민법 제750조 또는 제756조")).toEqual(["민법 제750조", "민법 제756조"])
    expect(names("민법 제750조와 제756조")).toEqual(["민법 제750조", "민법 제756조"])
    expect(names("민법 제393조부터 제399조까지")).toEqual(["민법 제393조", "민법 제399조"])
    expect(names("민법 제393조, 제394조 및 제395조")).toEqual(["민법 제393조", "민법 제394조", "민법 제395조"])
  })

  it("사이에 다른 말이 있거나 다른 법령명이 있으면 잇지 않는다", () => {
    expect(names("민법 제750조에 따라 배상하고 제751조도 본다")).toEqual(["민법 제750조", "? 제751조"])
    expect(names("민법 제750조와 상법 제24조")).toEqual(["민법 제750조", "상법 제24조"])
  })

  it("같은 조의 항·호 나열도 인용으로 읽는다", () => {
    expect(names("민법 제750조 제1항 및 제2항")).toEqual(["민법 제750조 제1항", "민법 제750조 제2항"])
    expect(names("건축법 시행령 제2조 제1호, 제2호 및 제15호의2")).toEqual([
      "건축법 시행령 제2조 제1호", "건축법 시행령 제2조 제2호", "건축법 시행령 제2조 제15호의2",
    ])
    expect(names("민법 제3조 제1항 제1호 및 제2호")).toEqual(["민법 제3조 제1항 제1호", "민법 제3조 제1항 제2호"])
    expect(names("민법 제3조 제1항 제1호 및 제2항")).toEqual(["민법 제3조 제1항 제1호", "민법 제3조 제2항"])
    // 항·호 나열 뒤 조 나열도 법령명을 잇는다
    expect(names("민법 제750조 제1항 및 제2항, 제751조")).toEqual(["민법 제750조 제1항", "민법 제750조 제2항", "민법 제751조"])
  })

  it("수준이 다른 꼬리는 나열로 읽지 않는다 (조 인용 뒤 '및 제2항', 항 인용 뒤 '및 제2호')", () => {
    expect(names("민법 제3조 및 제2항")).toEqual(["민법 제3조"])
    expect(names("민법 제3조 제1항 및 제2호")).toEqual(["민법 제3조 제1항"])
  })
})

describe("꼬리 후보 거르기가 실존 법령을 떨어뜨리지 않는다 (2026-09-28 리뷰)", () => {
  it("'구 독립유공자예우에 관한 법률 제4조' → 조사로 끝나는 첫 어절 후보도 검색해 ✓", async () => {
    const LAW = "독립유공자예우에 관한 법률"
    const client = {
      searchLaw: async (q: string) => q.replace(/\s/g, "") === LAW.replace(/\s/g, "")
        ? `<LawSearch><law id="1"><법령일련번호>1</법령일련번호><법령명한글><![CDATA[${LAW}]]></법령명한글><법령ID>1</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`
        : `<LawSearch></LawSearch>`,
      getLawText: async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "4", 조문제목: "적용 대상자" }] } } }),
      fetchApi: async () => `<LawSearch></LawSearch>`,
    } as unknown as LawApiClient
    const text = (await verifyCitations(client, { text: "구 독립유공자예우에 관한 법률 제4조", maxCitations: 5 })).content[0].text
    expect(text).toContain(`✓ ${LAW} 제4조`)
    expect(text).not.toContain("HALLUCINATION")
  })
})

describe("항 구분 없는 조문의 항 인용 (2026-11-03)", () => {
  // 법제처 응답 실측: 한 문장짜리 조문(민법 제750조)은 항 필드가 없고,
  // 호만 있는 조문(민법 제777조)은 항번호 없는 항 객체 하나에 호만 담긴다
  const CIVIL = `<LawSearch><law id="1"><법령일련번호>1</법령일련번호><법령명한글><![CDATA[민법]]></법령명한글><법령ID>1</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`
  function client(unit: Record<string, unknown>): LawApiClient {
    return {
      searchLaw: async () => CIVIL,
      getLawText: async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", ...unit }] } } }),
      fetchApi: async () => `<LawSearch></LawSearch>`,
    } as unknown as LawApiClient
  }
  const run = async (unit: Record<string, unknown>, text: string) =>
    (await verifyCitations(client(unit), { text, maxCitations: 5 })).content[0].text

  it("항 필드가 없는 조문의 제2항 인용은 ✗", async () => {
    const text = await run({ 조문번호: "750", 조문제목: "불법행위의 내용" }, "민법 제750조 제2항")
    expect(text).toContain("✗ 민법 제750조(불법행위의 내용) — [NOT_FOUND] 제2항 없음 (항으로 나뉘지 않은 조문)")
    expect(text).toContain("[HALLUCINATION_DETECTED]")
  })

  it("호만 있는 조문의 제3항 인용도 ✗", async () => {
    const unit = { 조문번호: "777", 조문제목: "친족의 범위", 항: { 호: [{ 호번호: "1.", 호내용: "1. 8촌 이내의 혈족" }] } }
    expect(await run(unit, "민법 제777조 제3항")).toContain("[NOT_FOUND] 제3항 없음 (항으로 나뉘지 않은 조문)")
  })

  it("제1항 인용은 조문 자체가 있으므로 ⚠ 표기 안내", async () => {
    const text = await run({ 조문번호: "750", 조문제목: "불법행위의 내용" }, "민법 제750조 제1항")
    expect(text).toContain("⚠ 민법 제750조(불법행위의 내용) 실존, 항으로 나뉘지 않은 조문이라 '제1항' 없이 '제750조'로 인용")
    expect(text).not.toContain("API 응답 형식 이상")
  })

  it("조문내용에 ①이 있는데 항 필드가 빠진 응답은 ✗로 단정하지 않는다", async () => {
    const unit = { 조문번호: "7", 조문내용: "제7조(증감청구) ① 당사자는 … ② 증액청구는 …" }
    const text = await run(unit, "민법 제7조 제2항")
    expect(text).toContain("확인 실패 (API 응답 형식 이상)")
    expect(text).not.toContain("HALLUCINATION")
  })

  it("항번호가 있는데 읽지 못하면 종전대로 응답 이상 ⚠", async () => {
    const unit = { 조문번호: "7", 항: [{ 항번호: "??", 항내용: "알 수 없음" }] }
    expect(await run(unit, "민법 제7조 제2항")).toContain("확인 실패 (API 응답 형식 이상)")
  })
})

describe("호 인용 확인 (#242)", () => {
  // 조·항이 있으면 호를 보지 않고 ✓를 내서, 지어낸 호가 "검증됨"으로 통과했다
  const CIVIL = `<LawSearch><law id="1"><법령일련번호>1</법령일련번호><법령명한글><![CDATA[민법]]></법령명한글><법령ID>1</법령ID><법령구분명>법률</법령구분명></law></LawSearch>`
  const run = async (unit: Record<string, unknown>, text: string) => {
    const client = {
      searchLaw: async () => CIVIL,
      getLawText: async () => JSON.stringify({ 법령: { 조문: { 조문단위: [{ 조문여부: "조문", ...unit }] } } }),
      fetchApi: async () => `<LawSearch></LawSearch>`,
    } as unknown as LawApiClient
    return (await verifyCitations(client, { text, maxCitations: 5 })).content[0].text
  }
  const ho = (n: string) => ({ 호번호: `${n}.`, 호내용: `${n}. 내용` })
  // 민법 제777조: 항번호 없는 항 객체 하나에 호 셋
  const ART777 = { 조문번호: "777", 조문제목: "친족의 범위", 항: { 호: [ho("1"), ho("2"), ho("3")] } }
  // 제1항에만 호 둘, 제2항은 호 없음
  const ART23 = {
    조문번호: "23",
    조문제목: "시험",
    항: [
      { 항번호: "①", 항내용: "① 다음 각 호의 어느 하나에 해당하면 그러하다.", 호: [ho("1"), ho("2")] },
      { 항번호: "②", 항내용: "② 제1항의 경우에는 그러하지 아니하다." },
    ],
  }

  it("없는 호는 ✗ (최대 호 번호 안내)", async () => {
    const text = await run(ART777, "민법 제777조 제9호에 따르면")
    expect(text).toContain("✗ 민법 제777조(친족의 범위) — [NOT_FOUND] 제9호 없음 (최대 제3호)")
    expect(text).toContain("[HALLUCINATION_DETECTED]")
  })

  it("있는 호는 ✓ 에 호까지 적는다", async () => {
    const text = await run(ART777, "민법 제777조 제2호")
    expect(text).toContain("✓ 민법 제777조(친족의 범위) 제2호 실존")
    expect(text).not.toContain("HALLUCINATION")
  })

  it("항 안의 호는 그 항의 호 목록으로 본다", async () => {
    expect(await run(ART23, "민법 제23조 제1항 제2호")).toContain("✓ 민법 제23조(시험) 제1항 제2호 실존")
    const bad = await run(ART23, "민법 제23조 제1항 제5호")
    expect(bad).toContain("✗ 민법 제23조(시험) — [NOT_FOUND] 제1항 제5호 없음 (최대 제2호)")
    expect(bad).toContain("[HALLUCINATION_DETECTED]")
  })

  it("호로 나뉘지 않은 항·조의 호 인용은 ✗", async () => {
    expect(await run(ART23, "민법 제23조 제2항 제1호")).toContain("[NOT_FOUND] 제2항 제1호 없음 (호로 나뉘지 않은 항)")
    const unit = { 조문번호: "750", 조문제목: "불법행위의 내용", 조문내용: "제750조(불법행위의 내용) 고의 또는 과실로 …" }
    expect(await run(unit, "민법 제750조 제1호")).toContain("[NOT_FOUND] 제1호 없음 (호로 나뉘지 않은 조문)")
  })

  it("본문에 '각 호'가 있는데 호 목록이 빠진 응답은 ✗로 단정하지 않는다", async () => {
    const unit = { 조문번호: "8", 조문제목: "시험", 항: [{ 항번호: "①", 항내용: "① 다음 각 호의 사항을 정한다." }] }
    const text = await run(unit, "민법 제8조 제1항 제3호")
    expect(text).toContain("⚠ 민법 제8조(시험) 실존, 제1항 제3호 확인 실패 (API 응답 형식 이상)")
    expect(text).not.toContain("HALLUCINATION")
  })

  it("호 가지번호는 가지번호까지 맞춘다", async () => {
    // 법제처 실측 꼴(건축법 시행령 제2조): 가지 호는 호번호 "1." + 호가지번호 "2"
    const unit = { 조문번호: "9", 조문제목: "시험", 항: { 호: [ho("1"), { 호번호: "1.", 호가지번호: "2", 호내용: "1의2. 내용" }, ho("2")] } }
    expect(await run(unit, "민법 제9조 제1호의2")).toContain("✓ 민법 제9조(시험) 제1호의2 실존")
    expect(await run(unit, "민법 제9조 제1호의3")).toContain("[NOT_FOUND] 제1호의3 없음 (최대 제2호)")
  })

  it("항으로 나뉘지 않은 조문의 '제1항 제N호'도 없는 호는 ✗", async () => {
    expect(await run(ART777, "민법 제777조 제1항 제9호")).toContain("[NOT_FOUND] 제9호 없음 (최대 제3호)")
    expect(await run(ART777, "민법 제777조 제1항 제2호")).toContain("'제1항' 없이 '제777조 제2호'로 인용")
  })
})

describe("명시 약칭, 겹낫표·겹꺾쇠, 규정 지시어, 비법령어 경계", () => {
  it("법률이 여럿인 문서에서도 (이하 \"법\"/\"영\"/약칭) 정의 이후 조문·별표 인용을 해소한다", () => {
    const text = [
      '「개인정보 보호법」(이하 "법"이라 한다) 제15조, 같은 법 시행령(이하 "영"이라 한다) 제16조 및',
      '「신용정보의 이용 및 보호에 관한 법률」 제32조에 따라 법 제29조, 법 시행령 제30조, 영 제31조와 영 별표 1을 준수한다.',
      "",
      "법 제33조 및 영 제35조도 같다.",
    ].join("\n")
    expect(parseCitations(text, Infinity).map((c) => [c.lawName, c.displayArticle, !!c.guessed])).toEqual([
      ["개인정보 보호법", "제15조", false],
      ["개인정보 보호법 시행령", "제16조", false],
      ["신용정보의 이용 및 보호에 관한 법률", "제32조", false],
      ["개인정보 보호법", "제29조", false],
      ["개인정보 보호법 시행령", "제30조", false],
      ["개인정보 보호법 시행령", "제31조", false],
      ["개인정보 보호법", "제33조", false],
      ["개인정보 보호법 시행령", "제35조", false],
    ])
    expect(parseAnnexCitations(text).map((a) => [a.lawName, a.display])).toEqual([
      ["개인정보 보호법 시행령", "별표 1"],
    ])
  })

  it("사용자 약칭(\"개보법\"·\"기간제법\")과 그 시행령 꼬리를 정식 법령명으로 풀고, 같은 법 조응은 우선한다", () => {
    const custom = '「개인정보 보호법」(이하 "개보법"이라 한다) 제15조, 「민법」 제750조 및 같은 법 제751조에 따르며, 개보법 제17조와 개보법 시행령 제15조를 본다.'
    expect(parseCitations(custom, Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([
      ["개인정보 보호법", "제15조"],
      ["민법", "제750조"],
      ["민법", "제751조"],
      ["개인정보 보호법", "제17조"],
      ["개인정보 보호법 시행령", "제15조"],
    ])
    // 명시 약칭 없는 복수 법령 문서의 맨 "법" 은 기존대로 미상
    const noDef = "「개인정보 보호법」 제15조, 「민법」 제750조. 상태에 따라 법 제29조를 본다."
    expect(parseCitations(noDef, Infinity).map((c) => c.lawName)).toEqual(["개인정보 보호법", "민법", undefined])
  })

  it("겹낫표(『』)·겹꺾쇠(【】) 법령명도 쉼표·조 번호 포함 이름과 soleStatute·같은 법 조응을 온전히 처리한다", () => {
    const fire = "화재예방, 소방시설 설치ㆍ유지 및 안전관리에 관한 법률"
    expect(parseCitations(`『${fire}』 제1조 및 【${fire}】 제2조`, Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([
      [fire, "제1조"],
      [fire, "제2조"],
    ])
    expect(parseCitations("『관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙』 제3조", Infinity).map((c) => [c.lawName, c.displayArticle])).toEqual([
      ["관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙", "제3조"],
    ])
    expect(parseCitations("『개인정보 보호법』에 따라 법 제15조를 적용한다.", Infinity).map((c) => c.lawName)).toEqual(["개인정보 보호법"])
    expect(parseCitations("주차장법 제19조에 따른 부설주차장은 【건축법】에 따른 건축물로서 같은 법 제11조에 따라", Infinity).map((c) => c.lawName)).toEqual([
      "주차장법",
      "건축법",
    ])
  })

  it("이/본 기준·고시·조례·규정 지시어와 조 번호 없이 괄호로만 든 규정을 같은 문단에서 해소한다", () => {
    expect(parseCitations("「개인정보의 안전성 확보조치 기준」 제4조에 따르며, 이 기준 제5조 및 본 기준 제6조를 본다.", Infinity).map((c) => c.lawName)).toEqual([
      "개인정보의 안전성 확보조치 기준",
      "개인정보의 안전성 확보조치 기준",
      "개인정보의 안전성 확보조치 기준",
    ])
    expect(parseCitations("「서울특별시 광진구 주차장 설치 및 관리 조례」 제3조에 따르며, 이 조례 제7조 및 본 조례 제10조의4를 본다.", Infinity).map((c) => c.lawName)).toEqual([
      "서울특별시 광진구 주차장 설치 및 관리 조례",
      "서울특별시 광진구 주차장 설치 및 관리 조례",
      "서울특별시 광진구 주차장 설치 및 관리 조례",
    ])
    expect(parseCitations("「개인정보의 안전성 확보조치 기준」에 따라 이 기준 제5조 및 같은 기준 제6조를 적용한다.", Infinity).map((c) => c.lawName)).toEqual([
      "개인정보의 안전성 확보조치 기준",
      "개인정보의 안전성 확보조치 기준",
    ])
    // 명시 약칭 (이하 "고시"라 한다) 가 있으면 동 고시도 해소한다
    expect(parseCitations('「개인정보의 안전성 확보조치 기준」(이하 "고시"라 한다) 제4조에 따르며, 동 고시 제6조를 본다.', Infinity).map((c) => c.lawName)).toEqual([
      "개인정보의 안전성 확보조치 기준",
      "개인정보의 안전성 확보조치 기준",
    ])
    // "이 조례" 는 확인할 글 자신일 수도 있어 짐작으로 적는다. "같은 조례" 는 앞에 든 조례다
    expect(parseCitations("「서울특별시 광진구 주차장 설치 및 관리 조례」 제3조에 따르며, 이 조례 제7조 및 같은 조례 제8조를 본다.", Infinity).map((c) => !!c.guessed)).toEqual([
      false, true, false,
    ])
    // 선행 규정 없는 단독 "이 조례" 는 "조례" 로 검색하지 않고 미상으로 둔다
    expect(parseCitations("제1조(목적) 이 조례 제5조에 따른다.", Infinity).map((c) => c.lawName)).toEqual([undefined, undefined])
  })

  it("법령명이 아닌 '…방법'·'본법'·'타법'·'위법' 낱말은 거르고, 실제 법령명(예방법·소방법·징수법·등기법·국적법 등)은 보존한다", () => {
    const nonLaws = "처리방법 제2조, 산출방법 제3조, 권리행사의 방법 제4조, 입법 제5조, 위법 제6조, 불법 제7조, 타법 제8조, 본법 제9조"
    expect(parseCitations(nonLaws, Infinity).map((c) => c.lawName)).toEqual(Array(8).fill(undefined))

    const realLaws = [
      "결핵예방법 제1조",
      "가축전염병 예방법 제2조",
      "소방법 제3조",
      "국세징수법 제4조",
      "부동산등기법 제5조",
      "국적법 제6조",
      "근로기준법 제7조",
      "국세기본법 제8조",
      "개인정보 보호법 제9조",
      "국제사법 제10조",
      "통합방위법 제11조",
      "우편법 제12조",
    ].join(", ")
    expect(parseCitations(realLaws, Infinity).map((c) => c.lawName)).toEqual([
      "결핵예방법",
      "가축전염병 예방법",
      "소방법",
      "국세징수법",
      "부동산등기법",
      "국적법",
      "근로기준법",
      "국세기본법",
      "개인정보 보호법",
      "국제사법",
      "통합방위법",
      "우편법",
    ])
  })
})
