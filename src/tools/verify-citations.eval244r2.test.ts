/**
 * 법령 맞춤 평가(#244, 4.15.60 재실행)에서 놓친 어긋남: 조 제목 뒤에 바로 항을 든 인용의 제목, 조 제목 일치 기준,
 * 폐지 법령(예산회계법), 법령명 줄임말(법·영·시행령)과 낱말 뒤 괄호의 조, 삭제된 호.
 * 문장은 평가 세트 문서에서 줄였고 조문 글은 2026-12-22 법제처 응답이다
 */
import { beforeEach, describe, expect, it } from "vitest"
import { verifyCitations } from "./verify-citations.js"
import { lawCache } from "../lib/cache.js"
import type { LawApiClient } from "../lib/api-client.js"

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
const lawLines = (out: string) => out.split("\n").filter((l) => /^[✓✗⚠⌛] /.test(l))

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
