/**
 * 사건번호 조회가 후보를 다 보지 못하고 끝나면(쪽 한도·빈 응답) 부존재가 아니다 (#229 리뷰).
 * 대괄호 라벨은 산문의 유보보다 세게 읽히므로 [NOT_FOUND] 를 달지 않고 [UNCONFIRMED] 로 밝힌다.
 * cite_check 판례 갈래는 notFoundResponse 의 "'해당 데이터 없음'을 명시하세요"와
 * "부존재로 단정하지 마세요"가 한 응답에 같이 나왔다.
 */
import { beforeEach, describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { citeCheck } from "./cite-check.js"
import { getPrecedentText, precedentCache } from "./precedents.js"

beforeEach(() => precedentCache.clear())

/** 정확 일치도 전방 일치 이웃도 없는 후보 1000건 (쪽 한도에 걸린다) */
function limitApi() {
  const fetchApi = async ({ target, extraParams: q }: { target: string; extraParams: Record<string, string> }) => {
    const n = Number(q.display || 20), page = Number(q.page || 1), start = (page - 1) * n
    if (target === "detc") {
      const rows = Array.from({ length: n }, (_, i) => `<Detc><헌재결정례일련번호>${start + i + 1}</헌재결정례일련번호>` +
        `<사건명>x</사건명><사건번호>2019헌마${5000 + start + i}</사건번호><종국일자>20200101</종국일자></Detc>`)
      return `<DetcSearch><totalCnt>1000</totalCnt><page>${page}</page>${rows.join("")}</DetcSearch>`
    }
    if (!q.nb) return `<PrecSearch><totalCnt>0</totalCnt><page>1</page></PrecSearch>`
    const rows = Array.from({ length: n }, (_, i) => `<prec><판례일련번호>${start + i + 1}</판례일련번호><사건명>x</사건명>` +
      `<사건번호>81다${5000 + start + i}</사건번호><법원명>대법원</법원명><선고일자>19810101</선고일자></prec>`)
    return `<PrecSearch><totalCnt>1000</totalCnt><page>${page}</page>${rows.join("")}</PrecSearch>`
  }
  return { fetchApi } as unknown as LawApiClient
}

function expectUnconfirmed(text: string) {
  expect(text.startsWith("[UNCONFIRMED]")).toBe(true)
  expect(text).not.toContain("[NOT_FOUND]")
  expect(text).not.toContain("해당 데이터 없음")
  expect(text).toContain("조회 한도")
  expect(text).toContain("부존재로 단정하지 마세요")
}

describe("사건번호 조회 미완료는 NOT_FOUND 가 아니다", () => {
  it("get_precedent_text 판례 사건번호", async () => {
    const r = await getPrecedentText(limitApi(), { caseNumber: "80다7" })
    expect(r.isError).toBe(true)
    expectUnconfirmed(r.content[0].text)
  })

  it("get_precedent_text 헌재 사건번호", async () => {
    const r = await getPrecedentText(limitApi(), { caseNumber: "2017헌마1" })
    expect(r.isError).toBe(true)
    expectUnconfirmed(r.content[0].text)
  })

  it("cite_check 판례 사건번호", async () => {
    const r = await citeCheck(limitApi(), { caseNumber: "80다7", display: 20, deepScan: false })
    expect(r.isError).toBe(true)
    expectUnconfirmed(r.content[0].text)
  })

  it("cite_check 헌재 사건번호", async () => {
    const r = await citeCheck(limitApi(), { caseNumber: "2017헌마1", display: 20, deepScan: false })
    expect(r.isError).toBe(true)
    expectUnconfirmed(r.content[0].text)
  })
})
