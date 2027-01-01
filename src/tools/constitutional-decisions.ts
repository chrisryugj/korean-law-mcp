import { z } from "zod";
import type { LawApiClient } from "../lib/api-client.js";
import { detcDate, parseConstitutionalXML } from "../lib/xml-parser.js";
import { truncateResponse } from "../lib/schemas.js";
import { formatToolError, noResultHint } from "../lib/errors.js";
import { normalizeSearchScope } from "./customs-interpretations.js";
import { fieldHasExactCase } from "../lib/case-citation.js";
import { DETC_SOURCE, incompleteScanNote, scanConstitutionalCase, unconfirmedCaseResponse } from "../lib/case-number-scan.js";
import { decisionFields } from "../lib/decision-fields.js";
import {
  compactBody,
  densifyLawRefs,
  densifyPrecedentRefs,
  stripRepeatedSummary,
} from "../lib/decision-compact.js";

// Constitutional Court decision search tool - Search for Constitutional Court rulings
export const searchConstitutionalDecisionsSchema = z.object({
  query: z.string().optional().describe("검색 키워드 (예: '위헌', '기본권', '재산권')"),
  caseNumber: z.string().optional().describe("사건번호 (예: '2020헌바123')"),
  display: z.number().min(1).max(100).default(20).describe("페이지당 결과 개수 (기본값: 20, 최대: 100)"),
  page: z.number().min(1).default(1).describe("페이지 번호 (기본값: 1)"),
  sort: z.enum(["lasc", "ldes", "dasc", "ddes", "nasc", "ndes"]).optional()
    .describe("정렬 옵션: lasc/ldes (법령명순), dasc/ddes (날짜순), nasc/ndes (사건번호순)"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

export type SearchConstitutionalDecisionsInput = z.infer<typeof searchConstitutionalDecisionsSchema>;

export async function searchConstitutionalDecisions(
  apiClient: LawApiClient,
  args: SearchConstitutionalDecisionsInput & { search?: unknown }
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    const extraParams: Record<string, string> = {
      display: (args.display || 20).toString(),
      page: (args.page || 1).toString(),
    };
    const caseNo = args.caseNumber?.replace(/\s+/g, "");
    if (args.query) extraParams.query = args.query;
    if (caseNo) extraParams.nb = caseNo;
    // nb= 결과는 기본이 사건명순이라 정확 일치가 수백 번째로 밀린다. 사건번호순이 기본이다 (#229)
    const sort = args.sort || (caseNo ? "nasc" : undefined);
    if (sort) extraParams.sort = sort;
    const scope = normalizeSearchScope(args.search);
    if (scope) extraParams.search = scope;

    const xmlText = await apiClient.fetchApi({
      endpoint: "lawSearch.do",
      target: "detc",
      extraParams,
      apiKey: args.apiKey,
    });

    // 공통 파서 사용
    const result = parseConstitutionalXML(xmlText);
    const totalCount = result.totalCnt;
    const currentPage = result.page;
    const decisions = result.items;

    if (totalCount === 0) {
      return noResultHint(args.query || args.caseNumber || "", "헌법재판소 결정", result.emptyConfirmed && (args.page || 1) === 1)
    }

    // 사건번호(nb=)는 정확 일치가 아니라 totalCnt 는 정확 일치 건수가 아니라 후보 수다 (#226).
    // 판례와 달리 전방 일치도 아니다(97헌바26 → 2011헌바269·2019헌바26) (#229)
    let output = caseNo
      ? `헌재결정례 검색 결과 ('${caseNo}' 사건번호 검색 후보 ${totalCount}건, ${currentPage}페이지. 비슷한 번호가 섞여 오니 각 사건번호를 확인하세요):\n\n`
      : `헌재결정례 검색 결과 (총 ${totalCount}건, ${currentPage}페이지):\n\n`;

    for (const decision of decisions) {
      output += `[${decision.헌재결정례일련번호}] ${decision.사건명}\n`;
      output += `  사건번호: ${decision.사건번호 || "N/A"}\n`;
      output += `  종국일: ${decision.종국일자 || "N/A"}\n`;
      if (decision.헌재결정례상세링크) {
        output += `  링크: ${decision.헌재결정례상세링크}\n`;
      }
      output += `\n`;
    }

    // 응답 쪽 번호가 요청과 다르면(2쪽을 물었는데 1쪽이 다시 옴) 이 목록이 어느 쪽 후보인지 몰라
    // 본 건수도, 다음 쪽도, 후보에 없다는 판단도 낼 수 없다 (#241)
    const requestedPage = Number(extraParams.page);
    if (caseNo && currentPage !== requestedPage) {
      output += `⚠ ${requestedPage}페이지를 요청했는데 법제처 응답은 ${currentPage}페이지입니다. 어느 쪽 후보인지 알 수 없어 정확히 같은 사건번호 '${caseNo}'이 있는지 판단하지 않았습니다. 잠시 뒤 같은 조건에 page=${requestedPage} 로 다시 조회하세요. 부존재로 단정하지 마세요.\n`;
    } else if (caseNo && !decisions.some(d => fieldHasExactCase(d.사건번호 || "", caseNo))) {
      // 정확 일치가 이 쪽에 없으면 후보 목록만 보고 부존재로 읽지 않게 한다 (#229)
      const display = Number(extraParams.display);
      const seen = (currentPage - 1) * display + decisions.length;
      if (seen < totalCount && decisions.length > 0) {
        output += `⚠ 정확히 같은 사건번호 '${caseNo}'은 이 쪽에 없습니다. 후보 ${totalCount}건 중 ${seen}번째까지 봤습니다. 같은 조건에 page=${currentPage + 1} 로 이어 보세요. 부존재로 단정하지 마세요.\n`;
      } else if (currentPage === 1) {
        output += `⚠ 정확히 같은 사건번호 '${caseNo}'은 후보 ${totalCount}건에 없습니다.\n`;
      }
    }

    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }]
    };
  } catch (error) {
    return formatToolError(error, "search_constitutional_decisions");
  }
}

// Constitutional Court decision text retrieval tool
export const getConstitutionalDecisionTextSchema = z.object({
  id: z.string().describe("헌재결정례일련번호 (검색 결과에서 획득)"),
  caseName: z.string().optional().describe("사건명 (선택사항, 검증용)"),
  full: z.boolean().optional().describe("true=전문 그대로. 미지정 시 '전문' 섹션 계단식 축약"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

export type GetConstitutionalDecisionTextInput = z.infer<typeof getConstitutionalDecisionTextSchema>;

export async function getConstitutionalDecisionText(
  apiClient: LawApiClient,
  args: GetConstitutionalDecisionTextInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    const extraParams: Record<string, string> = { ID: args.id };

    const responseText = await apiClient.fetchApi({
      endpoint: "lawService.do",
      target: "detc",
      type: "JSON",
      extraParams,
      apiKey: args.apiKey,
    });

    let data: any;
    try {
      data = JSON.parse(responseText);
    } catch (err) {
      throw new Error("Failed to parse JSON response from API");
    }

    if (!data.DetcService && !data.헌재결정례) {
      throw new Error("헌재결정례를 찾을 수 없거나 응답 형식이 올바르지 않습니다.");
    }

    const decision = decisionFields(data.DetcService || data.헌재결정례);

    let output = `=== ${decision.사건명 || "헌재결정례"} ===\n\n`;

    output += `기본 정보:\n`;
    output += `  사건번호: ${decision.사건번호 || "N/A"}\n`;
    output += `  종국일자: ${detcDate(decision.종국일자 || "") || detcDate(decision.선고일자 || "") || "N/A"}\n`;
    if (decision.청구인) output += `  청구인: ${decision.청구인}\n`;
    if (decision.피청구인) output += `  피청구인: ${decision.피청구인}\n`;
    output += `\n`;

    const summaryText = decision.결정요지 || decision.판결요지;

    if (decision.판시사항) {
      output += `판시사항:\n${decision.판시사항}\n\n`;
    }

    if (summaryText) {
      output += `결정요지:\n${summaryText}\n\n`;
    }

    if (decision.참조조문) {
      output += `참조조문:\n${densifyLawRefs(decision.참조조문)}\n\n`;
    }

    if (decision.참조판례) {
      output += `참조판례:\n${densifyPrecedentRefs(decision.참조판례)}\n\n`;
    }

    const bodyText = decision.판례내용 || decision.결정내용 || decision.전문;
    if (bodyText) {
      const deduped = stripRepeatedSummary(bodyText, [decision.판시사항, summaryText]);
      const compacted = compactBody(deduped, { full: args.full });
      output += `전문:\n${compacted}\n`;
    }

    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }]
    };
  } catch (error) {
    return formatToolError(error, "get_constitutional_decision_text");
  }
}

/**
 * 사건번호로 헌재 결정 본문 (#229). get_precedent_text(caseNumber)가 헌재 사건번호를 받으면 여기로 온다.
 * 헌재 결정은 판례(prec)에 없어 그쪽에서는 실존 결정도 늘 [NOT_FOUND]였다.
 */
export async function getConstitutionalDecisionByCaseNumber(
  apiClient: LawApiClient,
  caseNo: string,
  args: { full?: boolean; apiKey?: string }
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  const scan = await scanConstitutionalCase(apiClient, caseNo, i => fieldHasExactCase(i.사건번호 || "", caseNo), args.apiKey);
  const id = scan.hits[0]?.헌재결정례일련번호;
  if (!id) {
    const gap = incompleteScanNote(scan, DETC_SOURCE);
    if (gap) {
      return unconfirmedCaseResponse(`사건번호 '${caseNo}' 헌재 결정`, gap,
        `잠시 뒤 다시 조회하거나 search_decisions(domain="constitutional", options={caseNumber:"${caseNo}"}, sort="nasc", display=100, page=N) 로 쪽을 넘겨 확인하세요.`);
    }
    return { content: [{ type: "text", text: `[NOT_FOUND] 사건번호 '${caseNo}' 헌재 결정을 헌재결정례에서 찾지 못했습니다. 부호(헌가·헌바·헌마 등)와 번호를 확인하세요.` }], isError: true };
  }
  const result = await getConstitutionalDecisionText(apiClient, { id, full: args.full, apiKey: args.apiKey });
  if (result.isError) return result;
  // 판례일련번호가 아니라 헌재결정례일련번호다. get_precedent_text(id=…)로는 조회되지 않는다
  const note = `ℹ️ 헌재 사건번호라 판례가 아닌 헌재결정례에서 찾았습니다. 다시 볼 때: get_decision_text(domain="constitutional", id="${id}")\n\n`;
  return { content: result.content.map((c, i) => i === 0 ? { ...c, text: truncateResponse(note + c.text) } : c) };
}
