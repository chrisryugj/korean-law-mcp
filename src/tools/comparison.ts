/**
 * compare_old_new Tool - 신구법 대조
 */

import { z } from "zod"
import { collapseCdataRuns, responseXmlParser } from "../lib/xml-parser.js"
import type { LawApiClient } from "../lib/api-client.js"
import { truncateResponse } from "../lib/schemas.js"
import { formatToolError } from "../lib/errors.js"
import { cleanHtml } from "../lib/article-parser.js"
import { findLaws, resolvedLawMatches } from "../lib/law-search.js"
import { invalidJoResponse, parseJoFilter } from "../lib/jo-filter.js"
import { runWithRequestContext } from "../lib/session-state.js"

/** 조문 머리 "제43조(…)"·"제43조의2". 본문 속 "제43조에 따라" 같은 인용이 아니라 줄 맨 앞만 */
const ARTICLE_HEAD = /^제\s*(\d+)\s*조(?:\s*의\s*(\d+))?/

export const CompareOldNewSchema = z.object({
  mst: z.string().optional().describe("법령일련번호"),
  lawId: z.string().optional().describe("법령ID"),
  ld: z.string().optional().describe("공포일자 (YYYYMMDD)"),
  ln: z.string().optional().describe("공포번호"),
  lawName: z.string().optional().describe("법령명 (mst·lawId 대신)"),
  jo: z.string().optional().describe("이 조만 (예: '제43조', '43', '제5조의2')"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달")
}).refine(data => data.mst || data.lawId || data.lawName, {
  message: "mst·lawId·lawName 중 하나는 필수입니다"
})

export type CompareOldNewInput = z.infer<typeof CompareOldNewSchema>

/** 별표·서식을 고친 문장의 첫머리 ("별표 4 비고 제4호에 카목을 다음과 같이 신설한다.", "별지 제90호서식을 별지와 같이 한다.") */
const ANNEX_LINE = /^\[?(?:별표|별지|부표)(?:\s|\d|[을를의에])/

/**
 * 개정문에서 별표·서식을 고친 문장. 대조표 자료에는 조문만 있어서 별표만 바뀐 개정이 "개정 이력 없음"으로 나갔다(환경영향평가법 시행령 2026-08-18 별표 9).
 * 일부개정은 부칙 앞의 첫 칸에서 시작하는 줄이고(들여 쓴 줄은 새로 넣는 글이다), 타법개정은 부칙 안의 이 법령 몫이다(다른 법령 몫은 법제처가 생략한다)
 */
export function annexAmendments(lines: string[], byOtherLaw: boolean): string[] {
  const at = lines.findIndex(l => /^\s*부\s*칙/.test(l)), end = at < 0 ? lines.length : at
  return (byOtherLaw ? lines.slice(end).map(l => l.trimStart()) : lines.slice(0, end)).filter(l => ANNEX_LINE.test(l)).map(l => l.trimEnd())
}

/** 그 공포본의 개정문을 읽는다(전문을 한 번 받는다, 8초까지). 읽지 못하면 undefined */
async function changedAnnexes(apiClient: LawApiClient, mst: string, byOtherLaw: boolean, apiKey?: string): Promise<string[] | undefined> {
  try {
    const body = await runWithRequestContext({ signal: AbortSignal.timeout(8000) }, () => apiClient.getLawText({ mst, apiKey }))
    const lines = [JSON.parse(body)?.법령?.개정문?.개정문내용].flat(Infinity).filter((l): l is string => typeof l === "string")
    return lines.length ? annexAmendments(lines, byOtherLaw) : undefined
  } catch {
    return undefined
  }
}

const MAX_ANNEX_LINES = 30
const clip = (l: string) => (l.length > 120 ? `${l.slice(0, 120)}…` : l)

export async function compareOldNew(
  apiClient: LawApiClient,
  input: CompareOldNewInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    const wantJo = input.jo ? parseJoFilter(input.jo) : undefined
    if (input.jo && !wantJo) return invalidJoResponse(input.jo)
    let { mst, lawId } = input
    if (!mst && !lawId) {
      const hits = await findLaws(apiClient, input.lawName!, input.apiKey, 3)
      const hit = hits.find(h => resolvedLawMatches(input.lawName!, h.lawName)) ?? hits[0]
      if (!hit) return { content: [{ type: "text", text: `[NOT_FOUND] '${input.lawName}' 법령을 찾지 못했습니다. 정식 법령명이나 공식 약칭으로 다시 찾으세요.` }], isError: true }
      lawId = hit.lawId
      mst = lawId ? undefined : hit.mst
    }
    const xmlText = await apiClient.compareOldNew({
      mst,
      lawId,
      ld: input.ld,
      ln: input.ln,
      apiKey: input.apiKey
    })

    const parser = responseXmlParser()
    const doc = parser.parseFromString(collapseCdataRuns(xmlText), "text/xml")

    const lawName = doc.getElementsByTagName("법령명")[0]?.textContent || "알 수 없음"
    const oldInfo = doc.getElementsByTagName("구조문_기본정보")[0]
    const newInfo = doc.getElementsByTagName("신조문_기본정보")[0]

    const oldDate = oldInfo?.getElementsByTagName("공포일자")[0]?.textContent || ""
    const newDate = newInfo?.getElementsByTagName("공포일자")[0]?.textContent || ""
    const revisionType = newInfo?.getElementsByTagName("제개정구분명")[0]?.textContent || ""

    let resultText = `법령명: ${lawName}\n`
    if (revisionType) resultText += `개정구분: ${revisionType}\n`
    if (oldDate) resultText += `구법 공포일: ${oldDate}\n`
    if (newDate) resultText += `신법 공포일: ${newDate}\n`

    // 한 조만 묻는 호출은 별표를 보지 않는다. 제정·전부개정은 별표도 모두 새것이라 견줄 것이 없다
    const newMst = newInfo?.getElementsByTagName("법령일련번호")[0]?.textContent?.trim()
    const annexes = !wantJo && newMst && /^(?:일부|타법)개정$/.test(revisionType)
      ? await changedAnnexes(apiClient, newMst, revisionType === "타법개정", input.apiKey) ?? null
      : undefined
    if (annexes === null) resultText += `별표·서식: 바뀌었는지 확인하지 못했습니다. 아래 대조표에는 조문만 있으니 get_annexes({ lawName: "${lawName}" }) 로 확인하세요.\n`
    else if (annexes && !annexes.length) resultText += `별표·서식: 개정문에 고친 내용이 없습니다.\n`
    else if (annexes) {
      // 시행일이 여럿인 공포본은 마지막 날짜로 온다. 개정 뒤와 같거나 늦으면 그 날짜로는 개정 전 판이 나오지 않는다
      const [oldEff, newEff] = [oldInfo, newInfo].map(i => i?.getElementsByTagName("시행일자")[0]?.textContent?.trim() ?? "")
      const before = oldEff && oldEff < newEff ? `date: "${oldEff}" 를 더하세요` : "date 에 개정 전 날짜를 넣으세요"
      const first = annexes[0].match(/^\[?(?:별지 제\d+호(?:의\d+)?서식|별표 ?\d+(?:의\d+)?)/)?.[0].replace("[", "") ?? "별표"
      resultText += `\n이 개정으로 바뀐 별표·서식 (개정문 기준, 아래 대조표에는 조문만 있음):\n${annexes.slice(0, MAX_ANNEX_LINES).map(l => `- ${clip(l)}`).join("\n")}\n`
      if (annexes.length > MAX_ANNEX_LINES) resultText += `- 외 ${annexes.length - MAX_ANNEX_LINES}건\n`
      resultText += `내용은 get_annexes({ lawName: "${lawName} ${first}" }) 처럼 확인하고, 개정 전 내용은 ${before}.\n`
    }
    resultText += `\n---\n`
    resultText += `신구법 대조\n`
    resultText += `---\n\n`

    const noTable = () => annexes?.length
      ? { content: [{ type: "text", text: resultText + "이 개정은 조문 대조표가 없습니다. 바뀐 별표·서식은 위 목록을 보세요." }] }
      : { content: [{ type: "text", text: resultText + "[NOT_FOUND] 개정 이력이 없거나 신구법 대조 데이터가 없습니다.\n⚠️ LLM은 대조 내용을 추측하지 마세요." }], isError: true }

    // 구조문목록과 신조문목록 파싱
    const oldArticleList = doc.getElementsByTagName("구조문목록")[0]
    const newArticleList = doc.getElementsByTagName("신조문목록")[0]

    if (!oldArticleList || !newArticleList) {
      return noTable()
    }

    const oldArticles = oldArticleList.getElementsByTagName("조문")
    const newArticles = newArticleList.getElementsByTagName("조문")

    if (oldArticles.length === 0 && newArticles.length === 0) {
      return noTable()
    }

    // 구/신 조문을 쌍으로 매칭 (동일 인덱스 기반. API가 대응 쌍을 순서대로 반환). 한 조가 항·호 줄 여러 쌍으로 오므로 조 머리로
    // 시작하는 쌍에서 묶음을 열고, 머리 없는 쌍(항·호 줄)은 앞 조에 딸린다. 종전엔 쌍마다 본문 첫 "제N조"를 라벨로 써서
    // 호 줄이 그 줄이 인용한 조("제43조")나 "조문 2" 로 찍히고, <P> 태그가 남고, 30쌍에서 잘렸다(도로교통법)
    const maxArticles = Math.max(oldArticles.length, newArticles.length)
    type Group = { label: string; key?: string; rows: Array<[string, string]> }
    const groups: Group[] = []
    for (let i = 0; i < maxArticles; i++) {
      const oldContent = cleanHtml(oldArticles[i]?.textContent || "").trim()
      const newContent = cleanHtml(newArticles[i]?.textContent || "").trim()
      const head = (newContent.match(ARTICLE_HEAD) ?? oldContent.match(ARTICLE_HEAD))
      if (head || !groups.length) {
        groups.push({ label: head ? head[0].replace(/\s+/g, "") : `조문 ${groups.length + 1}`, key: head ? `${head[1]}-${head[2] ?? "0"}` : undefined, rows: [] })
      }
      groups[groups.length - 1].rows.push([oldContent, newContent])
    }
    const picked = wantJo ? groups.filter(g => g.key === `${wantJo.no}-${wantJo.branch}`) : groups
    if (wantJo && !picked.length) {
      return { content: [{ type: "text", text: resultText + `[NOT_FOUND] 이 개정에서 ${input.jo} 는 바뀌지 않았습니다. 바뀐 조: ${groups.map(g => g.label).join(", ")}` }] }
    }
    const displayCount = Math.min(picked.length, 40)

    for (const g of picked.slice(0, displayCount)) {
      resultText += `\n---\n${g.label}\n---\n\n`
      const olds = g.rows.map(r => r[0]).filter(Boolean)
      const news = g.rows.map(r => r[1]).filter(Boolean)
      resultText += olds.length ? `[개정 전]\n${olds.join("\n")}\n\n` : `[개정 전] (신설)\n\n`
      resultText += news.length ? `[개정 후]\n${news.join("\n")}\n\n` : `[개정 후] (삭제)\n\n`
    }

    if (picked.length > displayCount) {
      resultText += `\n... 외 ${picked.length - displayCount}개 조문 (생략): ${picked.slice(displayCount).map(g => g.label).join(", ")}\n`
      resultText += `전체 ${picked.length}개 조문 중 ${displayCount}개만 표시합니다. 특정 조는 jo 로 골라 보세요.\n`
    }

    return {
      content: [{
        type: "text",
        text: truncateResponse(resultText)
      }]
    }
  } catch (error) {
    return formatToolError(error, "compare_old_new")
  }
}
