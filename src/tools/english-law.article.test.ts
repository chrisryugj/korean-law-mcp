import { describe, expect, it, vi } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { getDecisionText } from "./unified-decisions.js"
import { getEnglishLawText } from "./english-law.js"

/** 근로기준법 영문본(elaw ID 001872, 2027. 1. 1. 확인)의 모양: 조 번호와 가지번호가 따로 오고, 장 제목은 뒤 조문과 번호가 같다 */
const jo = (no: number, cts: string, br = 0, yn = "Y") => ({ joNo: String(no).padStart(4, "0"), joBrNo: String(br).padStart(2, "0"), joYn: yn, joCts: cts })
const law = (Jo: unknown[]) => ({ Law: { InfSection: { lsNmEng: "LABOR STANDARDS ACT", ancYd: "20260219" }, JoSection: { Jo } } })
const LSA = law([
  ...Array.from({ length: 60 }, (_, i) => jo(i + 1, `Article ${i + 1} (Sample) text`)),
  jo(43, "Article 43-2 (Disclosure of name of business owners) text", 2),
  jo(74, "CHAPTER V WOMEN AND MINORS", 0, "N"),
  jo(74, "Article 74 (Protection of Pregnant Women) (1) An employer shall grant leave."),
])
const client = (body: unknown) => ({ fetchApi: vi.fn(async () => JSON.stringify(body)) }) as unknown as LawApiClient
const read = async (params: Record<string, unknown>, body: unknown = LSA) => {
  const r = await getEnglishLawText(client(body), { lawId: "001872", ...params } as never)
  return { text: r.content[0].text, isError: r.isError }
}

describe("영문 법령의 한 조 보기", () => {
  it.each(["74", "제74조", "Article 74", "Article 74 (1)", "007400", 74])("앞 50개 밖의 조도 번호로 찾는다: %s", async (value) => {
    const { text, isError } = await read({ jo: value })
    expect(isError).toBeFalsy()
    expect(text).toContain("LABOR STANDARDS ACT")
    expect(text).toContain("Article 74 (Protection of Pregnant Women)")
    expect(text).not.toMatch(/Article 43|CHAPTER V|Article 7 |more articles/)
  })

  it("가지조문과 본조를 섞지 않는다", async () => {
    expect((await read({ jo: "제43조의2" })).text).toContain("Article 43-2 (Disclosure")
    expect((await read({ jo: "43-2" })).text).not.toContain("Article 43 (Sample)")
    expect((await read({ jo: "43" })).text).not.toContain("43-2")
  })

  it("없는 조는 지어내지 않게 없다고 하고, 읽을 수 없는 번호는 오류로 낸다", async () => {
    const none = await read({ jo: "999" })
    expect(none.isError).toBe(true)
    expect(none.text).toMatch(/^\[NOT_FOUND\] .*제999조/)
    expect((await read({ jo: "first" })).text).toMatch(/^\[INVALID_PARAMETER\]/)
  })

  it("전문이 길어 앞부분만 낼 때는 한 조를 고르는 방법을 맨 위에 알린다", async () => {
    const { text } = await read({})
    expect(text.indexOf("jo")).toBeGreaterThan(0)
    expect(text.indexOf("jo")).toBeLessThan(text.indexOf("Articles:"))
    expect(text).toContain("... and 13 more articles")
    expect((await read({}, law([jo(1, "Article 1 (Purpose) text")]))).text).not.toContain("jo")
  })

  it("get_decision_text 의 options.jo 로도 된다", async () => {
    const r = await getDecisionText(client(LSA), { domain: "english_law", id: "001872", options: { jo: 74 } })
    expect(r.content[0].text).toContain("Article 74 (Protection of Pregnant Women)")
    expect(r.content[0].text).not.toContain("Article 1 (Sample)")
  })
})

/** 2027-01-01 실측: 본문 API 에 LM=근로기준법 을 주면 법령 대신 안내 글이 온다 */
describe("이름으로 영문 법령 보기", () => {
  const MISS = { Law: "일치하는 영문법령이 없습니다.  영문법령명을 확인하여 주십시오." }
  const row = (id: string, ko: string, en: string) => `<law id="1"><법령ID>${id}</법령ID><법령명한글><![CDATA[${ko}]]></법령명한글><법령명영문><![CDATA[${en}]]></법령명영문></law>`
  const byName = (rows: string) => {
    const fetchApi = vi.fn(async (p: { endpoint: string; extraParams: Record<string, string> }) =>
      p.endpoint === "lawSearch.do" ? `<LawSearch><totalCnt>2</totalCnt><page>1</page>${rows}</LawSearch>` : JSON.stringify(p.extraParams.ID === "001872" ? LSA : MISS))
    return { fetchApi } as unknown as LawApiClient
  }
  const rows = row("003058", "근로기준법 시행령", "ENFORCEMENT DECREE OF THE LABOR STANDARDS ACT") + row("001872", "<strong>근로기준법</strong>", "LABOR STANDARDS ACT")

  it.each(["근로기준법", "Labor Standards Act"])("이름 조회가 안 되면 이름이 똑같은 법령의 번호로 다시 받는다: %s", async (lawName) => {
    const r = await getEnglishLawText(byName(rows), { lawName, jo: "74" } as never)
    expect(r.isError).toBeFalsy()
    expect(r.content[0].text).toContain("Article 74 (Protection of Pregnant Women)")
  })

  it("똑같은 이름이 없으면 비슷한 법령을 대신 보여 주거나 N/A 로 채우지 않고 없다고 한다", async () => {
    for (const args of [{ lawName: "근로기준" }, { lawId: "999999" }]) {
      const r = await getEnglishLawText(byName(rows), args as never)
      expect(r.isError).toBe(true)
      expect(r.content[0].text).toMatch(/^\[NOT_FOUND\]/)
      expect(r.content[0].text).not.toContain("N/A")
    }
  })
})
