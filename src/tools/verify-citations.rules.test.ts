/**
 * 자치법규(조례·규칙)와 행정규칙(훈령·예규·고시) 인용 대조. 4.15.61 까지는 법령 검색만 보고 실제로 있는 "서울특별시 광진구 주차장 설치 및 관리 조례
 * 제3조" 를 지어낸 인용(✗)이라고 했다. 고정값은 2026-12-23 법제처 응답(자치법규 검색은 낱말을 모두 품은 이름을 준다)에서 줄였다
 */
import { beforeEach, describe, expect, it } from "vitest"
import { parseAnnexCitations, parseCitations, verifyCitations } from "./verify-citations.js"
import { adminRuleXmlCache } from "../lib/admin-rule-views.js"
import { lawCache } from "../lib/cache.js"
import type { LawApiClient } from "../lib/api-client.js"

interface Ordinance { org: string; articles?: Array<[code: string, title: string, text: string, heading?: true]>; annexes?: string[]; old?: boolean }
const PARKING = "서울특별시 광진구 주차장 설치 및 관리 조례"
const ORDINANCES: Record<string, Ordinance | Ordinance[]> = {
  [PARKING]: {
    org: "서울특별시 광진구",
    articles: [
      ["000000", "", "제1장 총칙", true],
      ["000100", "목적", "제1조(목적) 이 조례는 「주차장법」에서 위임한 사항을 정한다."],
      ["000300", "주차환경개선지구의 지정ㆍ관리", "제3조(주차환경개선지구의 지정ㆍ관리)① 구청장은 다음 각 호의 지역을 지정한다.1. 주택가 2. 상가2의2. 시장3. 그 밖의 지역② 구청장은 관리한다. <개정 2024. 1. 2.>"],
      ["000500", "제10조의4로 이동", "제5조(제10조의4로 이동)"],
      ["001004", "노외주차장", "제10조의4(노외주차장) 구청장은 노외주차장을 둔다."],
      ["000700", "면제", "제7조(면제) 다음 각 호의 차는 면제한다.1. 긴급자동차3. 장애인자동차"],
      ["002700", "시행규칙", "제27조(시행규칙) 필요한 사항은 규칙으로 정한다."],
      // 장 제목 줄은 조문여부가 N 이고 다음 조의 번호를 달고 오기도 한다
      ["002800", "", "제5장 보칙", true],
    ],
    annexes: ["[별표 1] 공영주차장 주차요금표", "[별지 제7호서식] 장애인전용주차구획"],
  },
  [`${PARKING} 시행규칙`]: { org: "서울특별시 광진구", articles: [["000200", "주차이용 안내", "제2조(주차이용 안내) 안내한다."]] },
  "서울특별시 광진구 주차장특별회계 설치 조례": { org: "서울특별시 광진구" },
  "서울특별시 도시계획 조례": { org: "서울특별시", articles: [["005400", "기능", "제54조(기능) 위원회의 기능은 다음 각 호와 같다.1. 심의2. 자문3. 조사"]] },
  "수원시 주차장 조례": { org: "경기도 수원시", articles: [["000300", "", "제3조 시장은 주차장을 둔다."]] },
  "대구광역시 중구 주차장 설치 및 관리 조례": { org: "대구광역시 중구" },
  "부산광역시 중구 주차장 설치 및 관리 조례": { org: "부산광역시 중구" },
  "서울특별시 중구 소속위원회의 설치·운영에 관한 조례": { org: "서울특별시 중구", articles: [["000300", "기본원칙", "제3조(기본원칙) 둔다."]] },
  "부산광역시동래구 사무위임 규칙": { org: "부산광역시 동래구", articles: [["000200", "위임사항", "제2조(위임사항) 위임한다."]] },
  "고성군 군세 조례": [{ org: "강원특별자치도 고성군" }, { org: "경상남도 고성군", articles: [["000300", "세목", "제3조(세목) 정한다."]] }],
  "양구군계약심의위원회의 구성ㆍ운영에 관한 조례": { org: "강원특별자치도 양구군", articles: [["000200", "구성", "제2조(구성) 구성한다."]] },
  "서울특별시 광진구 옛 이름 조례": { org: "서울특별시 광진구", old: true },
}
interface Rule { org: string; text: string }
const RULES: Record<string, Rule | Rule[]> = {
  "개인정보의 안전성 확보조치 기준": {
    org: "개인정보보호위원회",
    text: "제1조(목적) 이 기준은 안전성 확보에 필요한 기준을 정한다.\n제5조(접근 권한의 관리) ① 개인정보처리자는 권한을 차등 부여한다.\n② 개인정보처리자는 권한을 변경한다.\n제19조(재검토) 검토한다. 다만, 제15조의 기록은 뺀다.",
  },
  "훈령ㆍ예규 등의 발령 및 관리에 관한 규정": { org: "법제처", text: "제1조(목적) 정한다.\n제3조(적용범위) 다음 각 호에 적용한다.\n1. 훈령\n2. 예규" },
  "인사규정": { org: "관세청", text: "제5조(임용) 임용한다." },
  "당직 및 비상근무 규정": [{ org: "국방부", text: "제1조(목적) 정한다." }, { org: "조달청", text: "제1조(목적) 정한다." }],
  "대형폐기물 배출 지침": { org: "환경부", text: "1. 목적\n가. 배출 방법을 정한다." },
}
const LAWS: Record<string, string[]> = {
  "공무원임용령": ["16"], "공무원 행동강령": ["3"], "행정안전부와 그 소속기관 직제": ["5"], "중앙행정기관 및 지방자치단체 자체감사기준": ["5"],
  "가축분뇨의 관리 및 이용에 관한 법률": ["1"], "체육시설의 설치ㆍ이용에 관한 법률": ["3"],
  "수산업ㆍ어촌 공익기능 증진을 위한 직접지불제도 운영에 관한 법률": ["2"], "임업ㆍ산림 공익기능 증진을 위한 직접지불제도 운영에 관한 법률": ["4"],
  "주차장법": ["3"], "주차장법 시행규칙": ["3", "6"], "정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률": ["2"], "과학기술분야 정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률": ["5"], "관세법": ["68"], "관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙": ["3"], "제주특별자치도 주민소환관리규칙": ["2"],
}

// 이름이 같은 법령이 없을 때 법제처 검색이 주는 다른 법령. 낱말이 흩어져 맞은 것과 이름을 품은 것
const SCATTERED: Record<string, string[]> = { 취업규칙: ["유해ㆍ위험작업의 취업 제한에 관한 규칙"], 복무규정: ["국가공무원 복무규정"] }

const key = (s: string) => s.replace(/[\s·ㆍ]/g, "")
const list = <T>(x: T | T[]): T[] => (Array.isArray(x) ? x : [x])
function fakeClient(fail?: "ordinance") {
  const calls: string[] = []
  const ords = Object.entries(ORDINANCES).flatMap(([name, o]) => list(o).map((v) => ({ name, ...v }))).map((o, i) => ({ ...o, id: String(100 + i) }))
  const rules = Object.entries(RULES).flatMap(([name, r]) => list(r).map((v) => ({ name, ...v }))).map((r, i) => ({ ...r, id: String(200 + i) }))
  // 자치법규·행정규칙 검색: 낱말을 모두 품은 이름. 공백과 가운뎃점은 보지 않는다
  const has = (name: string, query: string) => query.split(/\s+/).every((w) => key(name).includes(key(w)))
  const client = {
    searchLaw: async (query: string) => {
      calls.push(`법령 ${query}`)
      const hits = SCATTERED[query] ?? Object.keys(LAWS).filter((n) => has(n, query))
      return `<LawSearch><totalCnt>${hits.length}</totalCnt>${hits.map((n) => `<law id="1"><법령일련번호>${Object.keys(LAWS).indexOf(n) + 1}</법령일련번호><법령명한글><![CDATA[${n}]]></법령명한글><법령ID>9</법령ID></law>`).join("")}</LawSearch>`
    },
    getLawText: async ({ mst, jo }: { mst: string; jo?: string }) => {
      const units = Object.values(LAWS)[Number(mst) - 1].filter((n) => !jo || n.padStart(4, "0") === jo.slice(0, 4)).map((n) => ({ 조문여부: "조문", 조문번호: n, 조문제목: "제목" }))
      return JSON.stringify({ 법령: { 기본정보: {}, 조문: { 조문단위: units } } })
    },
    searchOrdinance: async ({ query, nw }: { query: string; nw?: string }) => {
      calls.push(`자치${nw ? "(연혁)" : ""} ${query}`)
      if (fail === "ordinance") throw new Error("서버 오류 (500)")
      const hits = ords.filter((o) => !!o.old === (nw === "2") && has(o.name, query))
      return `<OrdinSearch><totalCnt>${hits.length}</totalCnt>${hits.map((o) => `<law id="1"><자치법규일련번호>${o.id}</자치법규일련번호><자치법규명><![CDATA[${o.name}]]></자치법규명><지자체기관명>${o.org}</지자체기관명></law>`).join("")}</OrdinSearch>`
    },
    getOrdinance: async (id: string) => {
      const o = ords.find((x) => x.id === id)!
      const 조 = (o.articles ?? []).map(([code, title, text, heading]) => ({ 조문번호: code, 조문여부: heading ? "N" : "Y", 조제목: title, 조내용: text }))
      const units = (o.annexes ?? []).map((t) => ({ 별표제목: t }))
      // 하나뿐이면 배열이 아니라 객체로 온다
      return JSON.stringify({ LawService: { 조문: { 조: 조.length === 1 ? 조[0] : 조 }, ...(units.length ? { 별표: { 별표단위: units } } : {}) } })
    },
    searchAdminRule: async ({ query }: { query: string }) => {
      calls.push(`행정 ${query}`)
      const hits = rules.filter((r) => has(r.name, query))
      return `<AdmRulSearch><totalCnt>${hits.length}</totalCnt>${hits.map((r) => `<admrul id="1"><행정규칙일련번호>${r.id}</행정규칙일련번호><행정규칙명><![CDATA[${r.name}]]></행정규칙명><소관부처명>${r.org}</소관부처명></admrul>`).join("")}</AdmRulSearch>`
    },
    getAdminRule: async (id: string) => {
      const r = rules.find((x) => x.id === id)!
      return `<AdmRulService><행정규칙기본정보><행정규칙명><![CDATA[${r.name}]]></행정규칙명></행정규칙기본정보><조문내용><![CDATA[${r.text}]]></조문내용></AdmRulService>`
    },
    fetchApi: async () => `<LawSearch><totalCnt>0</totalCnt></LawSearch>`,
  } as unknown as LawApiClient
  return { client, calls }
}

async function verdicts(text: string, fail?: "ordinance") {
  const { client, calls } = fakeClient(fail)
  const r = await verifyCitations(client, { text } as never)
  return { lines: r.content[0].text.split("\n").filter((l) => /^[✓✗⚠⌛] /.test(l)), isError: !!r.isError, calls }
}
const lines = async (text: string) => (await verdicts(text)).lines

beforeEach(() => { lawCache.clear(); adminRuleXmlCache.clear() })

describe("자치법규 인용", () => {
  it("조·항·호가 있으면 ✓, 없는 조는 ✗", async () => {
    const r = await verdicts(`「${PARKING}」 제3조제1항제3호, 제3조제1항제2호의2, 제10조의4, 제99조`)
    expect(r.lines).toEqual([
      `✓ ${PARKING} 제3조(주차환경개선지구의 지정ㆍ관리) 제1항 제3호 실존 · 자치법규`,
      `✓ ${PARKING} 제3조(주차환경개선지구의 지정ㆍ관리) 제1항 제2호의2 실존 · 자치법규`,
      `✓ ${PARKING} 제10조의4(노외주차장) 실존 · 자치법규`,
      `✗ ${PARKING} 제99조. [NOT_FOUND] 해당 조문 없음 (마지막 조: 제27조) · 자치법규`,
    ])
    expect(r.isError).toBe(true)
    expect((await lines(`「${PARKING}」 제3조제5항`))[0]).toMatch(/^✗ .*제3조.*제5항 없음/)
    expect((await lines(`「${PARKING}」 제3조제1항제9호`))[0]).toMatch(/^✗ .*제1항 제9호 없음 \(최대 제3호\)/)
    expect((await lines(`「${PARKING}」 제28조`))[0]).toMatch(/^✗ .*제28조\. \[NOT_FOUND\]/)
  })

  it("글에서 가려내지 못한 호는 그 번호가 글에 보이면 ✗ 가 아니라 ⚠ 다", async () => {
    expect(await lines(`「${PARKING}」 제7조제3호`)).toEqual([`⚠ ${PARKING} 제7조(면제) 실존, 제3호 확인 실패 (본문 글에서 가려내지 못함) · 자치법규`])
    expect((await lines(`「${PARKING}」 제7조제5호`))[0]).toMatch(/^✗ .*제5호 없음/)
  })

  it("옮긴 조문은 새 번호를 알리고, 장 제목 줄은 조가 아니다", async () => {
    expect(await lines(`「${PARKING}」 제5조제2항`)).toEqual([`⚠ ${PARKING} 제5조. 제10조의4로 옮긴 조문. 번호를 고칠 것 · 자치법규`])
  })

  it("줄여 적은 지자체 이름과 시·도를 뺀 이름을 정식 이름으로 찾는다", async () => {
    expect(await lines("광진구 주차장 설치 및 관리 조례 제3조")).toEqual([`✓ ${PARKING} 제3조(주차환경개선지구의 지정ㆍ관리) 실존 · 자치법규`])
    expect(await lines("서울시 도시계획 조례 제54조제3호")).toEqual(["✓ 서울특별시 도시계획 조례 제54조(기능) 제3호 실존 · 자치법규"])
    expect(await lines("경기도 수원시 주차장 조례 제3조")).toEqual(["✓ 수원시 주차장 조례 제3조 실존 · 자치법규"])
    expect(await lines(`이에 따라 다시 ${PARKING} 제3조를 본다`)).toEqual([`✓ ${PARKING} 제3조(주차환경개선지구의 지정ㆍ관리) 실존 · 자치법규`])
    expect(await lines("「서울특별시 중구 소속위원회의 설치·운영에 관한 조례」 제3조")).toEqual(["✓ 서울특별시 중구 소속위원회의 설치·운영에 관한 조례 제3조(기본원칙) 실존 · 자치법규"])
    expect(await lines("부산광역시동래구 사무위임 규칙 제2조")).toEqual(["✓ 부산광역시동래구 사무위임 규칙 제2조(위임사항) 실존 · 자치법규"])
    // 시·군 이름을 붙여 쓴 이름은 글자가 같을 때만
    expect(await lines("「양구군계약심의위원회의 구성·운영에 관한 조례」 제2조")).toEqual(["✓ 양구군계약심의위원회의 구성ㆍ운영에 관한 조례 제2조(구성) 실존 · 자치법규"])
    // 도를 함께 적으면 이름이 같은 군 가운데 그 도의 것
    expect(await lines("경상남도 고성군 군세 조례 제3조")).toEqual(["✓ 고성군 군세 조례 제3조(세목) 실존 · 자치법규"])
  })

  it("같은 이름이 여러 지자체에 있거나 가까운 이름뿐이면 ⚠", async () => {
    expect(await lines("중구 주차장 설치 및 관리 조례 제3조")).toEqual([
      "⚠ 중구 주차장 설치 및 관리 조례 제3조. 같은 이름의 자치법규가 2곳에 있어 정하지 못함 (대구광역시 중구, 부산광역시 중구). 시·도 이름까지 적을 것",
    ])
    expect((await lines("「고성군 군세 조례」 제3조"))[0]).toMatch(/^⚠ .*2곳에 있어 정하지 못함 \(강원특별자치도 고성군, 경상남도 고성군\)/)
    // 짧은 "주차장특별회계 설치 조례" 가 아니라 낱말 "주차장" 이 그대로 든 이름
    expect(await lines("광진구 주차장 조례 제3조")).toEqual([`⚠ 광진구 주차장 조례 제3조. 자치법규 검색은 '${PARKING}'(으)로만 매칭됨. 이름 확인 필요`])
    expect((await lines("「서울특별시 광진구 옛 이름 조례」 제3조"))[0]).toMatch(/^⚠ .*현행 자치법규에는 없고 연혁에만 있음/)
  })

  it("없는 이름은 낫표로 감쌌거나 그 이름만 적었을 때만 ✗. 문장이 섞이면 ⚠", async () => {
    const made = await verdicts("「서울특별시 광진구 청년 우주여행 지원 조례」 제3조")
    expect(made.lines).toEqual(["✗ 서울특별시 광진구 청년 우주여행 지원 조례 제3조. [NOT_FOUND] 법제처 자치법규에 해당 이름 없음 (이름 오탈자 또는 존재하지 않는 자치법규)"])
    expect(made.isError).toBe(true)
    const sentence = await verdicts("구청장은 광진구 청년 우주여행 지원 조례 제3조에 따라")
    expect(sentence.lines[0]).toMatch(/^⚠ .*법제처 자치법규에 해당 이름 없음/)
    expect(sentence.isError).toBe(false)
    expect((await lines("서울특별시 광진구에서 만든 청년 우주여행 지원 조례 제3조"))[0]).toMatch(/^⚠ /)
    expect((await lines("서울특별시 광진구 청년 우주여행 지원 조례 제3조"))[0]).toMatch(/^✗ /)
  })

  it("지자체 이름이 없으면 정하지 않고, 조회에 실패하면 없다고 하지 않는다", async () => {
    expect(await lines("주차장 조례 제5조")).toEqual(["⚠ 주차장 조례 제5조. 지방자치단체와 조례 이름을 함께 적지 않아 어느 자치법규인지 정하지 못함"])
    expect(await lines("서울특별시 조례 제3조")).toEqual(["⚠ 서울특별시 조례 제3조. 지방자치단체와 조례 이름을 함께 적지 않아 어느 자치법규인지 정하지 못함"])
    const failed = await verdicts(`「${PARKING}」 제3조`, "ordinance")
    expect(failed.lines).toEqual([`⚠ ${PARKING} 제3조. 자치법규·행정규칙 조회 실패: 서버 오류 (500)`])
    expect(failed.isError).toBe(false)
  })

  it("별표·별지 서식은 제목의 번호로 찾는다. 목록에 없으면 ⚠", async () => {
    expect(await lines(`「${PARKING}」 별표 1, 별지 제7호서식, 「${PARKING}」 별표 9`)).toEqual([
      `✓ ${PARKING} 별표 1 실존 ([별표 1] 공영주차장 주차요금표) · 자치법규`,
      `✓ ${PARKING} 별지 제7호서식 실존 ([별지 제7호서식] 장애인전용주차구획) · 자치법규`,
      `⚠ ${PARKING} 별표 9. 별표·서식 목록에서 찾지 못함 · 자치법규`,
    ])
  })

  it("시·도로 시작하는 규칙은 자치법규에서 먼저 찾고, 없으면 법령에서 찾는다", async () => {
    expect(await lines("「제주특별자치도 주민소환관리규칙」 제2조")).toEqual(["✓ 제주특별자치도 주민소환관리규칙 제2조(제목) 실존"])
  })
})

describe("행정규칙 인용", () => {
  it("조·항·호가 있으면 ✓, 없는 조는 ✗. 본문 글에 번호가 보이면 단정하지 않는다", async () => {
    const r = await verdicts("「개인정보의 안전성 확보조치 기준」 제5조제2항, 제99조, 제15조")
    expect(r.lines).toEqual([
      "✓ 개인정보의 안전성 확보조치 기준 제5조(접근 권한의 관리) 제2항 실존 · 행정규칙(개인정보보호위원회)",
      "✗ 개인정보의 안전성 확보조치 기준 제99조. [NOT_FOUND] 해당 조문 없음 (마지막 조: 제19조) · 행정규칙(개인정보보호위원회)",
      "⚠ 개인정보의 안전성 확보조치 기준 제15조. 본문에서 해당 조를 가려내지 못함 · 행정규칙(개인정보보호위원회)",
    ])
    // "…기준" 은 행정규칙부터 본다. 낱말을 떼며 법령을 찾지 않는다
    expect(r.calls).toEqual(["행정 개인정보의 안전성 확보조치 기준"])
    expect(await lines("「훈령·예규 등의 발령 및 관리에 관한 규정」 제3조제2호")).toEqual(["✓ 훈령ㆍ예규 등의 발령 및 관리에 관한 규정 제3조(적용범위) 제2호 실존 · 행정규칙(법제처)"])
  })

  it("'…기준' 이 법령이면 법령에서 찾는다", async () => {
    expect(await lines("「중앙행정기관 및 지방자치단체 자체감사기준」 제5조")).toEqual(["✓ 중앙행정기관 및 지방자치단체 자체감사기준 제5조(제목) 실존"])
  })

  it("기관 내부 규정·여러 기관의 같은 이름·조가 없는 지침·별표 번호는 ⚠", async () => {
    expect((await lines("인사규정 제5조"))[0]).toMatch(/^⚠ 인사규정 제5조\. 관세청에 같은 이름의 행정규칙이 있으나 기관 내부 규정일 수 있어/)
    expect(await lines("○○공단 여비규정 제10조")).toEqual(["⚠ 공단 여비규정 제10조. 법령·행정규칙 검색에서 같은 이름을 찾지 못함 (기관 내부 규정은 법제처에 없음)"])
    expect((await lines("「당직 및 비상근무 규정」 제1조"))[0]).toMatch(/^⚠ .*2개 기관에 있어 정하지 못함 \(국방부, 조달청\)/)
    expect(await lines("「대형폐기물 배출 지침」 제3조")).toEqual(["⚠ 대형폐기물 배출 지침 제3조. 조로 나뉘지 않은 규정이라 확인하지 못함 · 행정규칙(환경부)"])
    expect(await lines("「개인정보의 안전성 확보조치 기준」 별표 1")).toEqual(["⚠ 개인정보의 안전성 확보조치 기준 별표 1. 행정규칙 자료에는 별표 번호가 없어 확인하지 못함 · 행정규칙(개인정보보호위원회)"])
  })

  it("낱말이 흩어져 맞은 법령은 가까운 이름으로 알리지 않는다. 이름을 품은 법령은 알린다", async () => {
    expect(await lines("취업규칙 제10조")).toEqual(["⚠ 취업규칙 제10조. 법령·행정규칙 검색에서 같은 이름을 찾지 못함 (기관 내부 규정은 법제처에 없음)"])
    expect((await lines("복무규정 제3조"))[0]).toMatch(/^⚠ 복무규정 제3조 .*'국가공무원 복무규정'\(으\)로만 매칭됨/)
  })

  it("낫표로 감싼 이름은 앞 낱말을 떼어 다른 규정으로 읽지 않는다", async () => {
    expect((await lines("「가상 개인정보의 안전성 확보조치 기준」 제5조"))[0]).toMatch(/^⚠ 가상 개인정보의 안전성 확보조치 기준 제5조/)
  })

  it("'…에 관한 규칙' 이 법령·행정규칙 어디에도 없으면 없는 법령(✗)이다", async () => {
    const r = await verdicts("「청년 우주여행 지원에 관한 규칙」 제3조")
    expect(r.lines[0]).toMatch(/^✗ 청년 우주여행 지원에 관한 규칙 제3조/)
    expect(r.isError).toBe(true)
  })
})

describe("법령 이름 읽기", () => {
  const read = (text: string) => parseCitations(text, Infinity).map((c) => [c.lawName, c.displayArticle])

  it("직제·강령·○○령을 읽고, 종류만 적은 말은 이름으로 보지 않는다", async () => {
    expect(await lines("「행정안전부와 그 소속기관 직제」 제5조, 공무원임용령 제16조, 공무원 행동강령 제3조")).toEqual([
      "✓ 행정안전부와 그 소속기관 직제 제5조(제목) 실존", "✓ 공무원임용령 제16조(제목) 실존", "✓ 공무원 행동강령 제3조(제목) 실존",
    ])
    expect(read("대통령령 제3조")).toEqual([[undefined, "제3조"]])
    expect(read("관계 법령 제5조")).toEqual([[undefined, "제5조"]])
    expect(read("행정기관의 조직과 정원에 관한 통칙 제4조와 국방정보본부령 제2조")).toEqual([["행정기관의 조직과 정원에 관한 통칙", "제4조"], ["국방정보본부령", "제2조"]])
    // 조사 뒤 맨 규칙·규정·조례는 어느 것인지 모른다. "휴가 규정"·"마을 조례" 는 이름이다
    expect(read("인증수수료는 규칙 제90조에 따라")).toEqual([[undefined, "제90조"]])
    expect(read("위원장이 규정 제3조를 어겼고, 이 경우 조례 제5조에 따라")).toEqual([[undefined, "제3조"], [undefined, "제5조"]])
    expect(read("공무원 휴가 규정 제3조, 정다운 마을 조례 제7조")).toEqual([["공무원 휴가 규정", "제3조"], ["정다운 마을 조례", "제7조"]])
    // 어느 법의 시행령인지 모른다
    expect(read("시행령 제48조의5에 따라")).toEqual([[undefined, "제48조의5"]])
  })

  it("낫표 없이 적은 긴 이름의 앞이 잘려 다른 법령의 온전한 이름이 되어도 글에 적힌 이름의 법령이다", async () => {
    const long = "과학기술분야 정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률"
    expect(await lines(`${long.replace("ㆍ", "·")} 제5조에 따라`)).toEqual([`✓ ${long} 제5조(제목) 실존`])
    expect(await lines("정부출연연구기관 등의 설립·운영 및 육성에 관한 법률 제2조에 따라")).toEqual(["✓ 정부출연연구기관 등의 설립ㆍ운영 및 육성에 관한 법률 제2조(제목) 실존"])
  })

  it("앞이 잘린 이름과 끝이 같은 법령이 여럿이면 글에 적힌 이름의 법령이다", async () => {
    const long = "임업ㆍ산림 공익기능 증진을 위한 직접지불제도 운영에 관한 법률"
    expect(await lines(`${long.replace("ㆍ", "·")} 제4조에 따라`)).toEqual([`✓ ${long} 제4조(제목) 실존`])
  })

  it("같은 이름의 법령이 없으면 낱말이 가장 많이 같은 법령을 든다", async () => {
    expect(await lines("「체육시설의 설치 및 이용에 관한 법률」 제3조")).toEqual([
      "⚠ 체육시설의 설치 및 이용에 관한 법률 제3조 — 법제처 검색은 '체육시설의 설치ㆍ이용에 관한 법률'(으)로만 매칭됨. 법령명 정확성 재확인 필요",
    ])
    // 똑같이 가까우면 검색 순서가 앞선 법령
    expect((await lines("「축산 공익기능 증진을 위한 직접지불제도 운영에 관한 법률」 제4조"))[0]).toContain("'수산업ㆍ어촌 공익기능 증진을 위한 직접지불제도 운영에 관한 법률'(으)로만")
  })

  it("이름에 든 '제N조' 는 인용이 아니다", async () => {
    const text = "「관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙」 제3조"
    expect(read(text)).toEqual([["관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙", "제3조"]])
    expect(await lines(text)).toEqual(["✓ 관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙 제3조(제목) 실존"])
  })

  it("'같은 조례·규칙·규정' 은 같은 문단 앞의 그 종류를 가리킨다", async () => {
    expect(read(`「${PARKING}」 제3조와 같은 조례 제10조의4, 같은 조례 시행규칙 제2조`)).toEqual([[PARKING, "제3조"], [PARKING, "제10조의4"], [`${PARKING} 시행규칙`, "제2조"]])
    expect(read("「주차장법 시행규칙」 제3조 및 「주차장법」 제3조와 같은 규칙 제6조")).toEqual([["주차장법 시행규칙", "제3조"], ["주차장법", "제3조"], ["주차장법 시행규칙", "제6조"]])
    // 문단이 바뀌거나 앞에 그 종류가 없으면 모른다. "같은 규칙" 을 이름으로 검색하면 없는 법령(✗)이 됐다
    expect(read("「주차장법 시행규칙」 제3조\n\n같은 규칙 제6조")).toEqual([["주차장법 시행규칙", "제3조"], [undefined, "제6조"]])
    expect(read("「주차장법」 제3조와 같은 규정 제5조")).toEqual([["주차장법", "제3조"], [undefined, "제5조"]])
    expect(parseAnnexCitations("「주차장법 시행규칙」 제3조, 같은 규칙 별표 1").map((c) => [c.lawName, c.display])).toEqual([["주차장법 시행규칙", "별표 1"]])
  })

  it("나열한 별표 뒤의 조도 같은 법령이다", () => {
    expect(read("「주차장법 시행규칙」 별표 1 및 제6조제2항")).toEqual([["주차장법 시행규칙", "제6조"]])
    expect(read("「주차장법 시행규칙」 제3조, 별지 제2호서식, 제6조")).toEqual([["주차장법 시행규칙", "제3조"], ["주차장법 시행규칙", "제6조"]])
    expect(read("「주차장법」 별표 1에 따라 제6조를")).toEqual([[undefined, "제6조"]])
    expect(read("별표 1 및 제6조")).toEqual([[undefined, "제6조"]])
  })
})
