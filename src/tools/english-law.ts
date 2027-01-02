import { z } from "zod";
import type { LawApiClient } from "../lib/api-client.js";
import { truncateResponse } from "../lib/schemas.js";
import { parseSearchXML, extractTag, stripHtml, toArray } from "../lib/xml-parser.js";
import { ErrorCodes, formatToolError, LawApiError, noResultHint, notFoundResponse } from "../lib/errors.js";
import { buildJO, formatJO } from "../lib/law-parser.js";
import { normalizeSearchScope } from "./customs-interpretations.js";
import { cleanHtml } from "../lib/article-parser.js";
import { decisionFields } from "../lib/decision-fields.js";
import { fieldText } from "../lib/precedent-body.js";

// English law search tool - Search for English translations of Korean laws
export const searchEnglishLawSchema = z.object({
  query: z.string().optional().describe("법령명 검색어 (영문 또는 한글, 예: 'Customs Act', '관세법')"),
  display: z.number().min(1).max(100).default(20).describe("페이지당 결과 개수 (기본값: 20, 최대: 100)"),
  page: z.number().min(1).default(1).describe("페이지 번호 (기본값: 1)"),
  sort: z.enum(["lasc", "ldes", "dasc", "ddes"]).optional()
    .describe("정렬 옵션: lasc/ldes (법령명순), dasc/ddes (날짜순)"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

export type SearchEnglishLawInput = z.infer<typeof searchEnglishLawSchema>;

export async function searchEnglishLaw(
  apiClient: LawApiClient,
  args: SearchEnglishLawInput & { search?: unknown }
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    const extraParams: Record<string, string> = {
      display: (args.display || 20).toString(),
      page: (args.page || 1).toString(),
    };
    if (args.query) extraParams.query = args.query;
    if (args.sort) extraParams.sort = args.sort;
    const scope = normalizeSearchScope(args.search);
    if (scope) extraParams.search = scope;

    const xmlText = await apiClient.fetchApi({
      endpoint: "lawSearch.do",
      target: "elaw",
      extraParams,
      apiKey: args.apiKey,
    });
    // parseSearchXML 사용 (rootTag: "" = 전체 XML, itemTag: law)
    // 영문법령 API는 루트 태그가 일정하지 않아 전체 XML에서 추출
    const { totalCnt, page: currentPage, items: allLaws } = parseSearchXML(
      xmlText, "", "law",
      (content) => ({
        법령ID: extractTag(content, "법령ID"),
        // 영문명에도 검색어 하이라이트(`<strong class="tbl_tx_type">CUSTOMS</strong> ACT`)가 실려 온다.
        // 한글명만 벗기고 있어 태그가 그대로 노출됐다 (2026-09-23 리뷰 D9, 실측 query=Customs).
        영문법령명: cleanHtml(extractTag(content, "법령명영문")),
        한글법령명: stripHtml(extractTag(content, "법령명한글")),
        시행일자: extractTag(content, "시행일자"),
        법령구분: extractTag(content, "법령구분명"),
        법령상세링크: extractTag(content, "법령상세링크"),
      })
    );

    const totalCount = totalCnt;
    // 유효한 항목만 필터링 (기존 동작 유지)
    const laws = allLaws.filter(item => item.법령ID || item.영문법령명);

    if (totalCount === 0) {
      return noResultHint(args.query || "", "영문법령")
    }

    let output = `영문법령 검색 결과 (총 ${totalCount}건, ${currentPage}페이지):\n\n`;

    for (const law of laws) {
      output += `[${law.법령ID}] ${law.영문법령명}\n`;
      output += `  한글명: ${law.한글법령명 || "N/A"}\n`;
      output += `  시행일자: ${law.시행일자 || "N/A"}\n`;
      output += `  법령구분: ${law.법령구분 || "N/A"}\n`;
      if (law.법령상세링크) {
        output += `  링크: ${law.법령상세링크}\n`;
      }
      output += `\n`;
    }

    // 후속 도구 안내 제거 (LLM이 이미 도구 목록을 알고 있음)

    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }]
    };
  } catch (error) {
    return formatToolError(error, "search_english_law");
  }
}

// English law text retrieval tool
export const getEnglishLawTextSchema = z.object({
  lawId: z.string().optional().describe("법령ID (검색 결과에서 획득)"),
  mst: z.string().optional().describe("법령일련번호 (MST)"),
  lawName: z.string().optional().describe("법령명 (영문 또는 한글)"),
  jo: z.union([z.string(), z.number()]).optional().describe("조 번호. 그 조만 본다 (예: '74', '43-2', '제43조의2')"),
  apiKey: z.string().optional().describe("법제처 Open API 인증키(OC). 사용자가 제공한 경우 전달"),
});

export type GetEnglishLawTextInput = z.infer<typeof getEnglishLawTextSchema>;

const MAX_ENTRIES = 50;

/** "제43조의2", "43-2", "Article 74 (1)", "007400" → 조 4자리 + 가지 2자리. 괄호 안의 항 번호는 뗀다 */
function articleCode(jo: string | number): string {
  const text = String(jo).replace(/\(.*$/, "").trim();
  if (!/\d/.test(text)) throw new LawApiError("jo 에서 조 번호를 읽지 못했습니다", ErrorCodes.INVALID_PARAM, ["'74', '43-2', '제43조의2'처럼 적으세요"]);
  return /^\d{6}$/.test(text) ? text : buildJO(text);
}

const numberOf = (article: Record<string, string>) => article.조문번호 || article.조번호 || article.joNo || "";

/** 영문 법령 본문. 없는 법령이면 법제처 안내 글(문자열)이 그대로 온다 */
async function fetchEnglishLaw(apiClient: LawApiClient, extraParams: Record<string, string>, apiKey?: string): Promise<any> {
  const responseText = await apiClient.fetchApi({ endpoint: "lawService.do", target: "elaw", type: "JSON", extraParams, apiKey });
  let data: any;
  try {
    data = JSON.parse(responseText);
  } catch (err) {
    throw new Error("Failed to parse JSON response from API");
  }
  // API 응답 형식: ElawService (구형) 또는 Law (신형)
  const law = data.ElawService || data.Law;
  if (!law) {
    throw new Error("영문법령을 찾을 수 없거나 응답 형식이 올바르지 않습니다.");
  }
  return law;
}

/** 이름(한글·영문, 띄어쓰기와 대소문자 무시)이 똑같은 영문 법령의 법령ID */
async function findEnglishLawId(apiClient: LawApiClient, lawName: string, apiKey?: string): Promise<string | undefined> {
  const xmlText = await apiClient.fetchApi({ endpoint: "lawSearch.do", target: "elaw", extraParams: { query: lawName, display: "100" }, apiKey });
  const key = (name: string) => name.replace(/\s+/g, "").toLowerCase();
  return parseSearchXML(xmlText, "", "law", content => ({
    id: extractTag(content, "법령ID"),
    names: [cleanHtml(extractTag(content, "법령명영문")), stripHtml(extractTag(content, "법령명한글"))],
  })).items.find(law => law.names.some(name => key(name) === key(lawName)))?.id;
}

export async function getEnglishLawText(
  apiClient: LawApiClient,
  args: GetEnglishLawTextInput
): Promise<{ content: Array<{ type: string, text: string }>, isError?: boolean }> {
  try {
    if (!args.lawId && !args.mst && !args.lawName) {
      throw new Error("lawId, mst, 또는 lawName 중 하나가 필요합니다.");
    }

    const extraParams: Record<string, string> = {};
    if (args.lawId) extraParams.ID = String(args.lawId);
    if (args.mst) extraParams.MST = String(args.mst);
    if (args.lawName) extraParams.LM = String(args.lawName);

    let law = await fetchEnglishLaw(apiClient, extraParams, args.apiKey);
    // 본문 API 의 이름 조회(LM)는 근로기준법·상법을 "일치하는 영문법령이 없습니다" 라는 글로 답한다(2027-01-01 실측, 민법은 됨).
    // 그 글을 법령으로 읽어 모든 항목이 N/A 인 빈 결과를 정상으로 돌려줬다. 검색에서 이름이 똑같은 법령을 찾아 번호로 다시 받는다
    if (typeof law === "string" && args.lawName) {
      const id = await findEnglishLawId(apiClient, String(args.lawName), args.apiKey);
      if (id) law = await fetchEnglishLaw(apiClient, { ID: id }, args.apiKey);
    }
    if (typeof law === "string") {
      return notFoundResponse(`영문 법령을 찾지 못했습니다: ${args.lawName || args.lawId || args.mst}`, ["search_english_law 로 법령명 일부를 찾아 lawId 를 얻은 뒤 다시 조회하세요", "영문본이 없는 법령일 수 있습니다. 한글본은 get_law_text 로 확인하세요"]);
    }

    // 신형 API: Law.InfSection에 기본정보, Law.JoSection.Jo[]에 조문
    const inf = law.InfSection || {};
    const basic = decisionFields({
      영문법령명: law.영문법령명 || law.법령명_영문 || inf.lsNmEng,
      한글법령명: law.한글법령명 || law.법령명_한글 || inf.lsNmKor,
      시행일자: law.시행일자,
      공포일자: law.공포일자 || inf.ancYd,
      공포번호: law.공포번호 || inf.ancNo,
      법령구분: law.법령구분,
      소관부처: law.소관부처,
    });

    let output = `=== ${basic.영문법령명 || "English Law"} ===\n`;
    if (basic.한글법령명) output += `(${basic.한글법령명})\n`;
    output += `\nBasic Information:\n`;
    // 신형 본문 API 는 영문명·공포일·공포번호만 준다. 받은 값만 낸다
    const rows = {
      "English Name": basic.영문법령명, "Korean Name": basic.한글법령명,
      "Effective Date": basic.시행일자, "Promulgation Date": basic.공포일자, "Promulgation No.": basic.공포번호,
      "Law Type": basic.법령구분, "Competent Ministry": basic.소관부처,
    };
    for (const [label, value] of Object.entries(rows)) if (value) output += `  ${label}: ${value}\n`;
    output += `\n`;

    // 조문 추출: ElawService 형식 또는 Law.JoSection.Jo[] 형식
    const joSection = law.JoSection?.Jo;
    let articles = toArray<any>(law.조문 || law.조문목록 || joSection).map(raw => decisionFields(raw));
    if (args.jo) {
      const code = articleCode(args.jo);
      articles = articles.filter(a => a.joYn !== "N" && numberOf(a).padStart(4, "0") + (a.joBrNo || "").padStart(2, "0") === code);
      if (articles.length === 0) {
        return notFoundResponse(`이 영문본(공포일 ${basic.공포일자 || "미상"})에서 ${formatJO(code)}를 찾지 못했습니다.`, ["현행 조문이 있는지는 한글본(get_law_text)으로 확인하세요"]);
      }
    } else if (articles.length > MAX_ENTRIES) {
      output += `Only the beginning is shown. To read one article, pass jo, for example "74" or "43-2" (options.jo in get_decision_text).\n\n`;
    }
    if (articles.length > 0) {
      output += `Articles:\n\n`;
      for (const article of articles.slice(0, MAX_ENTRIES)) {
        const articleNo = numberOf(article);
        const articleTitle = article.조문제목_영문 || article.조문제목 || "";
        const articleContent = article.조문내용_영문 || article.조문내용 || article.joCts || "";

        // elaw 편·장·절 헤더는 후속 조문과 joNo를 공유하고 joYn=N으로 구분된다.
        if (article.joYn === "N") {
          if (articleTitle) output += `${articleTitle}\n`;
        } else if (articleNo || articleTitle) {
          output += `Article ${articleNo}`;
          if (articleTitle) output += ` ${articleTitle}`;
          output += `\n`;
        }
        if (articleContent) {
          output += `${articleContent}\n\n`;
        }
      }
      if (articles.length > MAX_ENTRIES) {
        output += `\n... and ${articles.length - MAX_ENTRIES} more articles\n`;
      }
    } else if (law.법령내용_영문 || law.법령내용) {
      output += `Content:\n${fieldText(law.법령내용_영문 || law.법령내용)}\n`;
    }

    return {
      content: [{
        type: "text",
        text: truncateResponse(output)
      }]
    };
  } catch (error) {
    return formatToolError(error, "get_english_law_text");
  }
}
