import { describe, expect, it } from "vitest"
import { publicLinks } from "./public-links.js"
import { maskToolText } from "./tool-output.js"

const api = (target: string, id: string, key = "ID") => `/DRF/lawService.do?OC=***&amp;target=${target}&amp;${key}=${id}&amp;type=HTML&amp;mobileYn=`

describe("검색 결과의 상세링크", () => {
  it.each([
    ["detc", "ID", "https://www.law.go.kr/LSW/detcInfoP.do?detcSeq=45633"],
    ["ordin", "MST", "https://www.law.go.kr/LSW/ordinInfoP.do?ordinSeq=45633"],
    ["elaw", "MST", "https://www.law.go.kr/LSW/lsInfoP.do?viewCls=engLsInfoR&urlMode=engLsInfoR&lsiSeq=45633"],
    ["school", "ID", "https://www.law.go.kr/LSW/schlPubRulInfoP.do?schlPubRulSeq=45633"],
  ])("%s: 인증키 없이 열리는 공개 페이지로 바꾼다", (target, key, url) => {
    expect(publicLinks(`[45633] 제목\n  링크: ${api(target, "45633", key)}\n\n다음`)).toBe(`[45633] 제목\n  링크: ${url}\n\n다음`)
  })

  it("공개 페이지를 확인하지 못한 자료는 링크 줄만 뺀다", () => {
    expect(publicLinks(`[1] 제목\n  종국일: 2026.1.1\n  링크: ${api("ttSpecialDecc", "1")}\n\n[2] 다음`)).toBe("[1] 제목\n  종국일: 2026.1.1\n\n[2] 다음")
  })

  it("링크 줄이 아닌 글(조문 속 주소·오류 문구·원문 링크)은 그대로 둔다", () => {
    for (const t of [`제1조 링크 ${api("prec", "9")}`, `오류 - https://www.law.go.kr${api("prec", "9")}`, "  링크: https://www.law.go.kr/LSW/precInfoP.do?precSeq=1\n", "원문 링크: https://unipass.customs.go.kr/x"]) {
      expect(publicLinks(t)).toBe(t)
    }
  })

  it("도구 출력 마지막 단계에서 키를 가리고 링크도 바꾼다", () => {
    expect(maskToolText("  링크: /DRF/lawService.do?OC=realkey01&amp;target=expc&amp;ID=326907&amp;type=HTML"))
      .toBe("  링크: https://www.law.go.kr/LSW/expcInfoP.do?expcSeq=326907\n")
  })
})
