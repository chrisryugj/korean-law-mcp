/**
 * 헌재결정례의 nb= 는 전방 일치가 아니다. 97헌바26 으로 물으면 2011헌바269·2019헌바26 이 온다(실측).
 * 판례(prec)와 같이 "전방 일치 후보"라고 쓰면 후보의 성격을 틀리게 알린다 (#229 리뷰)
 */
import { describe, expect, it } from "vitest"
import type { LawApiClient } from "../lib/api-client.js"
import { verifyCaseCitations } from "../lib/case-citation.js"
import { searchConstitutionalDecisions } from "./constitutional-decisions.js"

function api() {
  const fetchApi = async ({ extraParams: q }: { extraParams: Record<string, string> }) => {
    const n = Number(q.display || 20), page = Number(q.page || 1), start = (page - 1) * n
    const rows = Array.from({ length: n }, (_, i) => `<Detc><헌재결정례일련번호>${start + i + 1}</헌재결정례일련번호>` +
      `<사건명>x</사건명><사건번호>2019헌마${5000 + start + i}</사건번호><종국일자>20200101</종국일자></Detc>`)
    return `<DetcSearch><totalCnt>430</totalCnt><page>${page}</page>${rows.join("")}</DetcSearch>`
  }
  return { fetchApi } as unknown as LawApiClient
}

describe("헌재결정례 후보 표기", () => {
  it("인용 검증의 조회 한도 사유가 전방 일치라고 하지 않는다", async () => {
    const r = await verifyCaseCitations(api(), "헌재 2017헌마1 결정")
    expect(r.lines[0]).toContain("사건번호 검색 후보 430건 중 300건만 확인")
    expect(r.lines[0]).not.toContain("전방 일치")
  })

  it("헌재 결정 사건번호 검색 머리말이 전방 일치라고 하지 않는다", async () => {
    const r = await searchConstitutionalDecisions(api(), { caseNumber: "2017헌마1", display: 20, page: 1 })
    expect(r.content[0].text).toContain("사건번호 검색 후보 430건")
    expect(r.content[0].text).not.toContain("전방 일치")
  })
})
