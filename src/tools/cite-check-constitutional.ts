/**
 * cite_check 의 헌재 사건번호 갈래 (#229)
 *
 * 헌재 결정은 판례(prec)에 없어, 판례로만 찾던 cite_check 는 실존 결정에도
 * "[NOT_FOUND] … '해당 데이터 없음'을 사용자에게 명시하세요"를 냈다.
 * 후속 인용 역추적·변경 감지는 판례 기준(본문검색 결과·전원합의체 판정)이라 헌재 결정에는 하지 않는다.
 * 실존만 헌재결정례(detc)에서 정확 일치로 확인하고, 생사 판정을 하지 않았다는 사실을 함께 낸다.
 */
import type { LawApiClient } from "../lib/api-client.js"
import { fieldHasExactCase } from "../lib/case-citation.js"
import { incompleteScanNote, scanConstitutionalCase } from "../lib/case-number-scan.js"
import { notFoundResponse } from "../lib/errors.js"
import { truncateResponse } from "../lib/schemas.js"
import type { ToolResponse } from "../lib/types.js"

export async function citeCheckConstitutional(
  apiClient: LawApiClient,
  caseNo: string,
  apiKey?: string
): Promise<ToolResponse> {
  const scan = await scanConstitutionalCase(apiClient, caseNo, i => fieldHasExactCase(i.사건번호 || "", caseNo), apiKey)
  const hit = scan.hits[0]
  if (!hit) {
    const gap = incompleteScanNote(scan, "헌재결정례")
    // 후보를 다 보지 못한 것은 부존재가 아니다. notFoundResponse 의 "'해당 데이터 없음'을 명시하세요"를 붙이지 않는다
    if (gap) {
      return {
        content: [{
          type: "text",
          text: `[NOT_FOUND] 사건번호 '${caseNo}' 헌재 결정을 확인하지 못했습니다. ${gap}. 부존재로 단정하지 마세요. ` +
            `잠시 뒤 다시 조회하거나 search_decisions(domain="constitutional", options={caseNumber:"${caseNo}"}, sort="nasc", display=100, page=N) 로 쪽을 넘겨 확인하세요.`,
        }],
        isError: true,
      }
    }
    return notFoundResponse(`사건번호 '${caseNo}' 헌재 결정을 헌재결정례에서 찾을 수 없습니다.`, [
      "사건번호 오탈자 확인 (예: 헌바/헌마/헌가 구분)",
      "사건명을 알면 search_decisions(domain=\"constitutional\", query=키워드)로 검색하세요.",
    ])
  }

  const lines = [
    `═══ 판례 인용 추적 (Citator): ${caseNo} ═══`,
    `대상: 헌법재판소 ${hit.종국일자 || ""} 결정 ${hit.사건번호 || caseNo}`.replace(/\s+/g, " "),
  ]
  if (hit.사건명) lines.push(`사건명: ${hit.사건명}`)
  lines.push(
    "",
    "📊 판정: ℹ️ 헌재 결정의 실존만 확인했습니다. 후속 인용·변경 여부는 확인하지 않았습니다.",
    "   이 도구의 후속 인용 역추적과 변경·폐기 감지는 법제처 판례(대법원 중심) 기준이라 헌재 결정에는 적용하지 않습니다.",
    "   '계속 유효' 또는 '변경됨'으로 답하지 마세요.",
    "",
    `▶ 결정 전문: get_decision_text(domain="constitutional", id="${hit.헌재결정례일련번호}")`,
  )
  return { content: [{ type: "text", text: truncateResponse(lines.join("\n")) }] }
}
