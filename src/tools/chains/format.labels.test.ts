/** 체인 섹션의 라벨: 0건과 조회 실패를 가른다. 종전엔 둘 다 [NOT_FOUND / FAILED] 라 서버 안내문의 라벨 뜻과 달랐다 */
import { describe, expect, it } from "vitest"
import { noResultHint } from "../../lib/errors.js"
import { secOrSkip } from "./format.js"

const failed = (text: string) => secOrSkip("관련 판례", { text, isError: true })

describe("secOrSkip 라벨", () => {
  it("0건은 [NOT_FOUND] 이고 조회 실패라고 적지 않는다", () => {
    const out = failed(noResultHint("없는 말", "판례").content[0].text)
    expect(out).toContain("▶ 관련 판례 [NOT_FOUND]")
    expect(out).toContain("검색 결과 없음")
    expect(out).not.toContain("조회를 마치지 못함")
  })
  it.each(["UNCONFIRMED", "UPSTREAM_NO_DATA"])("[%s] 는 그 라벨 그대로, 자료가 없다는 뜻이 아니라고 밝힌다", label => {
    const out = failed(`[${label}] 확인하지 못했습니다`)
    expect(out).toContain(`▶ 관련 판례 [${label}]`)
    expect(out).toContain("자료가 없다는 뜻이 아님")
  })
  it.each(["오류: 법제처 서버 오류 (500)", "[EXTERNAL_API_ERROR] 접속 실패", ""])("그 밖의 실패는 [FAILED]: %s", text => {
    const out = failed(text)
    expect(out).toContain("▶ 관련 판례 [FAILED]")
    expect(out).not.toContain("NOT_FOUND")
  })
})
