/**
 * MCP 도구 레지스트리
 * 모든 도구 등록 및 핸들러 관리
 */

import { checkToolInput } from "./lib/agency-input.js"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { z } from "zod"
import type { LawApiClient } from "./lib/api-client.js"
import type { McpTool } from "./lib/types.js"
import { ErrorCodes, formatToolError, LawApiError } from "./lib/errors.js"
import { maskToolText } from "./lib/tool-output.js"
import { RequestExecutionBudget, readExecutionLimits, type ExecutionLimits } from "./lib/execution-limits.js"
import { truncateResponse } from "./lib/schemas.js"
import { getRequestSignal, requestContext, runWithRequestContext, throwIfRequestCancelled } from "./lib/session-state.js"
import { discoverTools, DiscoverToolsSchema, executeTool, ExecuteToolSchema, setAllToolsRef } from "./tools/meta-tools.js"
import { LOCAL_TOOLS, V3_EXPOSED, TOOL_TITLES, DIRECTORY_TITLES, type ToolProfile } from "./lib/tool-profiles.js"
import { searchDecisions, SearchDecisionsSchema, getDecisionText, GetDecisionTextSchema } from "./tools/unified-decisions.js"

// Tool imports
import { searchLaw, SearchLawSchema } from "./tools/search.js"
import { searchLawBulk, SearchLawBulkSchema } from "./tools/search-bulk.js"
import { getLawText, GetLawTextSchema } from "./tools/law-text.js"
import { parseJoCode, ParseJoCodeSchema, getLawAbbreviations, GetLawAbbreviationsSchema } from "./tools/utils.js"
import { compareOldNew, CompareOldNewSchema } from "./tools/comparison.js"
import { getThreeTier, GetThreeTierSchema } from "./tools/three-tier.js"
import { searchLawText, SearchLawTextSchema, searchArticlesInLaw, SearchArticlesInLawSchema } from "./tools/law-body-search.js"
import { getUpcomingChanges, GetUpcomingChangesSchema } from "./tools/upcoming-changes.js"
import { getDelegatedOrdinances, GetDelegatedOrdinancesSchema } from "./tools/delegated-ordinances.js"
import { compareOrdinanceWithLaw, CompareOrdinanceWithLawSchema } from "./tools/ordinance-law-compare.js"
import { explainLegalTerm, ExplainLegalTermSchema } from "./tools/explain-legal-term.js"
import { searchAdminRule, SearchAdminRuleSchema, getAdminRule, GetAdminRuleSchema, compareAdminRuleOldNew, CompareAdminRuleOldNewSchema } from "./tools/admin-rule.js"
import { getArticleDetail, GetArticleDetailSchema } from "./tools/article-detail.js"
import { getAnnexes, GetAnnexesSchema } from "./tools/annex.js"
import { getOrdinance, GetOrdinanceSchema } from "./tools/ordinance.js"
import { searchOrdinance, SearchOrdinanceSchema } from "./tools/ordinance-search.js"
import { ordinanceRadar, OrdinanceRadarSchema } from "./tools/ordinance-radar.js"
import { compareArticles, CompareArticlesSchema } from "./tools/article-compare.js"
import { getLawTree, GetLawTreeSchema } from "./tools/law-tree.js"
import { searchAll, SearchAllSchema } from "./tools/search-all.js"
import { suggestLawNames, SuggestLawNamesSchema } from "./tools/autocomplete.js"
import { searchPrecedents, searchPrecedentsSchema, getPrecedentText, getPrecedentTextSchema } from "./tools/precedents.js"
import { searchInterpretations, searchInterpretationsSchema, getInterpretationText, getInterpretationTextSchema } from "./tools/interpretations.js"
import { getBatchArticles, GetBatchArticlesSchema } from "./tools/batch-articles.js"
import { getArticleWithPrecedents, GetArticleWithPrecedentsSchema } from "./tools/article-with-precedents.js"
import { getArticleHistory, ArticleHistorySchema } from "./tools/article-history.js"
import { getLawHistory, LawHistorySchema } from "./tools/law-history.js"
import { summarizePrecedent, SummarizePrecedentSchema } from "./tools/precedent-summary.js"
import { extractPrecedentKeywords, ExtractKeywordsSchema } from "./tools/precedent-keywords.js"
import { findSimilarPrecedents, FindSimilarPrecedentsSchema } from "./tools/similar-precedents.js"
import { getLawStatistics, LawStatisticsSchema } from "./tools/law-statistics.js"
import { parseArticleLinks, ParseArticleLinksSchema } from "./tools/article-link-parser.js"
import { getExternalLinks, ExternalLinksSchema } from "./tools/external-links.js"
import { advancedSearch, AdvancedSearchSchema } from "./tools/advanced-search.js"
import { searchTaxTribunalDecisions, searchTaxTribunalDecisionsSchema, getTaxTribunalDecisionText, getTaxTribunalDecisionTextSchema } from "./tools/tax-tribunal-decisions.js"
import { searchCustomsInterpretations, searchCustomsInterpretationsSchema, getCustomsInterpretationText, getCustomsInterpretationTextSchema } from "./tools/customs-interpretations.js"
import { searchConstitutionalDecisions, searchConstitutionalDecisionsSchema, getConstitutionalDecisionText, getConstitutionalDecisionTextSchema } from "./tools/constitutional-decisions.js"
import { searchAdminAppeals, searchAdminAppealsSchema, getAdminAppealText, getAdminAppealTextSchema } from "./tools/admin-appeals.js"
import { searchTreaties, searchTreatiesSchema, getTreatyText, getTreatyTextSchema } from "./tools/treaties.js"
import { searchEnglishLaw, searchEnglishLawSchema, getEnglishLawText, getEnglishLawTextSchema } from "./tools/english-law.js"
import { searchLegalTerms, searchLegalTermsSchema } from "./tools/legal-terms.js"
import { searchAiLaw, searchAiLawSchema } from "./tools/life-law.js"
import { searchLifeLaw, searchLifeLawSchema } from "./tools/life-law-guide.js"
import { getLifeLaw, getLifeLawSchema } from "./tools/life-law-detail.js"
import { getLawInfo, getLawInfoSchema } from "./tools/law-info.js"
import { getPenalties, getPenaltiesSchema } from "./tools/penalties.js"
import { getLegalTermKB, getLegalTermKBSchema, getLegalTermDetail, getLegalTermDetailSchema, getDailyTerm, getDailyTermSchema, getDailyToLegal, getDailyToLegalSchema, getLegalToDaily, getLegalToDailySchema, getTermArticles, getTermArticlesSchema, getRelatedLaws, getRelatedLawsSchema } from "./tools/knowledge-base.js"
import { searchFtcDecisions, searchFtcDecisionsSchema, getFtcDecisionText, getFtcDecisionTextSchema, searchPipcDecisions, searchPipcDecisionsSchema, getPipcDecisionText, getPipcDecisionTextSchema, searchNlrcDecisions, searchNlrcDecisionsSchema, getNlrcDecisionText, getNlrcDecisionTextSchema, searchAcrDecisions, searchAcrDecisionsSchema, getAcrDecisionText, getAcrDecisionTextSchema } from "./tools/committee-decisions.js"
import { searchSchoolRules, searchSchoolRulesSchema, getSchoolRuleText, getSchoolRuleTextSchema, searchPublicCorpRules, searchPublicCorpRulesSchema, getPublicCorpRuleText, getPublicCorpRuleTextSchema, searchPublicInstitutionRules, searchPublicInstitutionRulesSchema, getPublicInstitutionRuleText, getPublicInstitutionRuleTextSchema } from "./tools/institutional-rules.js"
import { searchAppealReviewDecisions, searchAppealReviewDecisionsSchema, getAppealReviewDecisionText, getAppealReviewDecisionTextSchema, searchAcrSpecialAppeals, searchAcrSpecialAppealsSchema, getAcrSpecialAppealText, getAcrSpecialAppealTextSchema } from "./tools/special-admin-appeals.js"
import { getHistoricalLaw, getHistoricalLawSchema, searchHistoricalLaw, searchHistoricalLawSchema } from "./tools/historical-law.js"
import { getLawSystemTree, getLawSystemTreeSchema } from "./tools/law-system-tree.js"
import { getLinkedOrdinances, LinkedOrdinancesSchema, getLinkedOrdinanceArticles, LinkedOrdinanceArticlesSchema, getDelegatedLaws, DelegatedLawsSchema, getLinkedLawsFromOrdinance, LinkedLawsFromOrdinanceSchema } from "./tools/law-linkage.js"
import { analyzeDocument, AnalyzeDocumentSchema } from "./tools/document-analysis.js"
import { verifyCitations, VerifyCitationsSchema } from "./tools/verify-citations.js"
import { impactMap, ImpactMapSchema } from "./tools/impact-map.js"
import { citeCheck, CiteCheckSchema } from "./tools/cite-check.js"
import { applicableLaw, ApplicableLawSchema } from "./tools/applicable-law.js"
// 통합 진입점 (v4.4.0 — 노출 도구 수 축소용)
import { legalResearch, LegalResearchSchema } from "./tools/legal-research.js"
import { legalAnalysis, LegalAnalysisSchema } from "./tools/legal-analysis.js"
import { amendmentFileOutputEnabled, amendmentTable, AmendmentTableSchema, withoutFileOutputNote } from "./tools/amendment-table.js"
// Chain tool imports
import {
  chainLawSystem, chainLawSystemSchema,
  chainActionBasis, chainActionBasisSchema,
  chainDisputePrep, chainDisputePrepSchema,
  chainAmendmentTrack, chainAmendmentTrackSchema,
  chainOrdinanceCompare, chainOrdinanceCompareSchema,
  chainFullResearch, chainFullResearchSchema,
  chainProcedureDetail, chainProcedureDetailSchema,
  chainDocumentReview, chainDocumentReviewSchema,
} from "./tools/chains.js"

/**
 * 모든 MCP 도구 정의
 */
export const allTools: McpTool[] = [
  // === 법령 검색/조회 ===
  {
    name: "search_law",
    description: "[법령검색] 법령명·조례명·행정규칙명 키워드검색 → lawId, mst 획득. 지자체 조례·규칙(자치법규), 훈령·예규·고시(행정규칙)도 검색 — 0건 시 자치법규/행정규칙으로 자동 폴백(예: '광진구 복무조례', '외국환거래규정'). 약칭 자동변환. 제명변경·시행예정 개정 자동 병기. 폐지된 법령·행정규칙은 폐지 사실과 후속(통합) 규정을 자동 안내. 법령·조례·행정규칙 조회 전 식별자 확보용.",
    schema: SearchLawSchema,
    handler: searchLaw
  },
  {
    name: "search_law_bulk",
    description: "[법령검색] 법령명 배열을 한 번에 조회 — 건당 법령ID·MST·시행일·시행예정만 컴팩트 반환(부분매칭 목록·안내문 없음). previous={법령ID:직전MST} 를 주면 MST가 달라진 법령만 돌려주는 diff 모드 — MST는 개정마다 바뀌므로 그 자체가 변경 감지 키다. ISO 준법 등록부처럼 수십 건의 개정 여부를 주기적으로 확인할 때 search_law 건당 호출 대신 사용.",
    schema: SearchLawBulkSchema,
    handler: searchLawBulk
  },
  {
    name: "get_upcoming_changes",
    description: "[법령조회] 공포됐지만 아직 시행 전인 개정 목록과, 가장 이른 시행일(efYd 로 고름)에 바뀌는 조·항·호 줄(오늘 문구 대 그날 문구). '이 법 곧 바뀌나', '언제부터 뭐가 달라지나'. 개정 날짜 표시만 바뀐 줄은 뺀다.",
    schema: GetUpcomingChangesSchema,
    handler: getUpcomingChanges
  },
  {
    name: "search_law_text",
    description: "[법령검색] 조문 본문에 낱말이 나오는 법령 목록(이름에 없는 낱말로 찾기, 예: '전동킥보드'). 법령명 가나다순이라 관련도 순이 아니다. 그 법령 안 조문은 search_articles_in_law.",
    schema: SearchLawTextSchema,
    handler: searchLawText
  },
  {
    name: "search_articles_in_law",
    description: "[법령조회] 한 법령 안에서 낱말이 나오는 조문(제목·본문·항·호·목)과 발췌. lawId·mst·lawName 중 하나. 조문 번호를 모를 때 쓰고, 전문은 get_law_text(jo).",
    schema: SearchArticlesInLawSchema,
    handler: searchArticlesInLaw
  },
  {
    name: "get_law_text",
    description: "[법령조회] 조문 전문 조회. mst·lawId·lawName 중 하나 필수, jo로 특정 조문만 가능. jo는 '제148조의2' 같은 자연어 조문 표기를 그대로 받는다(권장). 6자리 JO 코드를 직접 쓰려면 조번호 4자리 zero-pad + 의X 2자리: 제10조의2→001002, 제234조의2→023402(234002 아님). jo='부칙' 이면 부칙 원문(시행일·경과조치, 최근 공포부터). 과거 시점 본문은 efYd 에 그 날짜를 넣으면 그날 시행 중이던 버전으로 자동 보정한다(제명이 바뀌기 전 버전 포함).",
    schema: GetLawTextSchema,
    handler: getLawText
  },
  {
    name: "get_article_detail",
    description: "[법령조회] 조항호목 단위 정밀 조회. 제38조 제2항 제3호 같은 세부 단위 지정 가능. mst/lawId + jo 필수, hang/ho/mok 선택.",
    schema: GetArticleDetailSchema,
    handler: getArticleDetail
  },
  {
    name: "search_all",
    description: "[통합검색] 법령+행정규칙+자치법규 동시검색. 도메인 불명확 시 사용.",
    schema: SearchAllSchema,
    handler: searchAll
  },
  {
    name: "advanced_search",
    description: "[고급검색] 법령종류/부처/시행일 필터 검색. 복합 조건 시.",
    schema: AdvancedSearchSchema,
    handler: advancedSearch
  },
  {
    name: "suggest_law_names",
    description: "[자동완성] 법령명 일부 입력 시 후보 목록 제안. 정확한 법령명을 모를 때 사용.",
    schema: SuggestLawNamesSchema,
    handler: suggestLawNames
  },

  // === 행정규칙 ===
  {
    name: "search_admin_rule",
    description: "[행정규칙] 훈령/예규/고시/지침 검색. knd 파라미터로 종류 필터 가능(1=훈령, 2=예규, 3=고시). 현행 0건이면 연혁을 자동 추적해 폐지(폐지사유·후속 통합 규정)·제명변경을 안내. history=true면 행정규칙ID별 발령 연혁표(옛 명칭 시절까지 — 화재안전기준 NFSC→NFPC 등).",
    schema: SearchAdminRuleSchema,
    handler: searchAdminRule
  },
  {
    name: "get_admin_rule",
    description: "[행정규칙] 행정규칙 전문 조회. 전문이 긴 규칙(외국환거래규정 등)은 jo(조문 단위, 예: '제9-5조', 화재안전기술기준은 절 번호 '2.7.3')·chapter(장)·keyword(본문 검색)·page(페이징) 파라미터로 부분 조회 — 파라미터 없이 호출하면 앞부분 5만 자에서 잘린다. 연혁 일련번호를 넣으면 그 시절 본문(연혁본 표시). 본문이 첨부파일로만 있는 고시는 그 파일(HWP·HWPX·PDF)을 읽어 보여 준다.",
    schema: GetAdminRuleSchema,
    handler: getAdminRule
  },
  {
    name: "compare_admin_rule_old_new",
    description: "[행정규칙] 행정규칙 신구법 비교. query로 검색, id로 본문 대조표 조회. 신구대조 데이터가 없는 규칙은 제·개정이유(개정문 요지)로 자동 대체 반환.",
    schema: CompareAdminRuleOldNewSchema,
    handler: compareAdminRuleOldNew
  },

  // === 자치법규 ===
  {
    name: "search_ordinance",
    description: "[자치법규] 조례/규칙 검색. 지역명 포함 권장. history=true로 연혁 검색. 판별 일련번호로 get_ordinance에서 본문 조회.",
    schema: SearchOrdinanceSchema,
    handler: searchOrdinance
  },
  {
    name: "get_ordinance",
    description: "[자치법규] 조례/규칙 전문 조회. jo 파라미터로 특정 조문 본문 조회 가능.",
    schema: GetOrdinanceSchema,
    handler: getOrdinance
  },
  {
    name: "ordinance_radar",
    description: "[자치법규] 조례 정비 레이더 — 조례가 인용한 근거 상위법령(법률/시행령/시행규칙)을 본문에서 추출하고, 각 상위법의 현행 시행일과 조례 시행일을 대조해 '상위법이 조례 시행 이후 개정됨 → 정비 검토 대상'을 자동 플래그. 조례 담당 공무원의 상위법 개정 추적·조례 정비 판단용. ordinSeq(또는 id)나 ordinanceName 중 하나 지정.",
    schema: OrdinanceRadarSchema,
    handler: ordinanceRadar
  },

  // === 법령-자치법규 연계 ===
  {
    name: "get_linked_ordinances",
    description: "[연계] 자치법규와 연계된 법령 목록. 법령-조례 조문 대응은 get_linked_ordinance_articles로 조회.",
    schema: LinkedOrdinancesSchema,
    handler: getLinkedOrdinances
  },
  {
    name: "get_linked_ordinance_articles",
    description: "[연계] 법령-자치법규 조문 연계. 법령 조문과 자치법규 조문 간 대응 관계 조회.",
    schema: LinkedOrdinanceArticlesSchema,
    handler: getLinkedOrdinanceArticles
  },
  {
    name: "explain_legal_term",
    description: "[용어사전] 일상어↔법령용어 바꾸기, 법령용어 뜻, 그 용어가 쓰인 조문을 한 번에. '월세가 법률 용어로 뭐야', '차임이 무슨 뜻이야'.",
    schema: ExplainLegalTermSchema,
    handler: explainLegalTerm
  },
  {
    name: "compare_ordinance_with_law",
    description: "[비교] 조례·규칙 조문과 그 조문이 인용한 근거법 조문(오늘 시행본)을 나란히. '우리 조례 제7조가 근거법과 맞나'. 내용 판정은 하지 않는다. 날짜로 본 정비 필요 여부는 ordinance_radar.",
    schema: CompareOrdinanceWithLawSchema,
    handler: compareOrdinanceWithLaw
  },
  {
    name: "get_delegated_ordinances",
    description: "[연계] 법령이 조례로 정하도록 위임한 조('…조례로 정한다' 문구)와 그 법령에 연결된 조례 조문. region 으로 지자체, jo 로 한 조만. '주차장법에서 조례로 정하라고 한 게 뭐야', '광진구 조례 중 이 위임을 받은 것'.",
    schema: GetDelegatedOrdinancesSchema,
    handler: getDelegatedOrdinances
  },
  {
    name: "get_delegated_laws",
    description: "[연계] 소관부처별 위임 연계 자치법규 목록. 조회 페이지 최대 100건 내에서 부처 필터 적용.",
    schema: DelegatedLawsSchema,
    handler: getDelegatedLaws
  },
  {
    name: "get_linked_laws_from_ordinance",
    description: "[연계] 법령과 연계된 자치법규 목록. 근거 상위법령은 해당 자치법규 본문에서 확인.",
    schema: LinkedLawsFromOrdinanceSchema,
    handler: getLinkedLawsFromOrdinance
  },

  // === 비교/분석 ===
  {
    name: "compare_old_new",
    description: "[비교] 신구법 대조표 조회.",
    schema: CompareOldNewSchema,
    handler: compareOldNew
  },
  {
    name: "amendment_table",
    description: "[개정입안] 일부개정안의 신·구조문대비표 작성. 개정안 조문 전문(amendments[].text)을 주면 현행 조문을 법제처에서 조회해 대조 — 바뀐 부분 밑줄, 개정안 칸의 같은 부분 '----', 바뀌지 않은 항·호는 '(생  략)'/'(현행과 같음)'으로 묶고 <신  설>·<삭  제>·<단서 신설>. 개정안에도 '② ∼ ⑤ (현행과 같음)' 자리표시를 쓸 수 있다. 조례·행정규칙은 currentText 에 현행 원문. 로컬 실행에서는 outputPath 로 한글(.hwpx) 저장(법제업무편람 서식). 이미 공포된 개정의 대조표 조회는 compare_old_new.",
    schema: AmendmentTableSchema,
    handler: amendmentTable
  },
  {
    name: "get_three_tier",
    description: "[비교] 3단비교(법률-시행령-시행규칙) 위임조문/인용조문. jo 로 한 조만(예: '제9조'), lawName 으로 바로 조회.",
    schema: GetThreeTierSchema,
    handler: getThreeTier
  },
  {
    name: "compare_articles",
    description: "[비교] 두 법령 조문 비교.",
    schema: CompareArticlesSchema,
    handler: compareArticles
  },

  // === 부가정보 ===
  {
    name: "get_annexes",
    description: "[별표] 별표/서식 조회. lawName+'별표N'으로 내용 추출. 금액/기준은 별표에 있는 경우 많음. date(기준일)를 주면 그날 시행 중이던 버전의 별표 — 건축허가·착공·처분 시점의 설치기준·과태료표 등 과거 기준이 필요할 때(제명이 바뀐 법령도 옛 버전까지, 별표 번호가 시점마다 달라 query로 별표명을 주는 편이 안전).",
    schema: GetAnnexesSchema,
    handler: getAnnexes
  },
  {
    name: "get_law_tree",
    description: "[체계] 위임조문 3단비교로 법률 조 → 시행령·시행규칙 조 연결 트리(앞 5개 조 표본, 전체는 get_three_tier 의 jo). 편·장·절 목차는 get_law_text 를 jo 없이 부르면 나온다.",
    schema: GetLawTreeSchema,
    handler: getLawTree
  },
  {
    name: "get_law_system_tree",
    description: "[체계] 상위법·하위법·관련법령 관계 조회. 법령 간 위임 관계 파악용.",
    schema: getLawSystemTreeSchema,
    handler: getLawSystemTree
  },
  {
    name: "get_law_statistics",
    description: "[통계] 최근 개정 법령 TOP N 조회. 지정 기간(일) 내 개정된 법령 목록 반환.",
    schema: LawStatisticsSchema,
    handler: getLawStatistics
  },
  {
    name: "get_external_links",
    description: "[링크] 법령 외부 참조 링크.",
    schema: ExternalLinksSchema,
    handler: (_apiClient, input) => getExternalLinks(input)
  },
  {
    name: "parse_article_links",
    description: "[분석] 조문 내 법령 참조 추출.",
    schema: ParseArticleLinksSchema,
    handler: parseArticleLinks
  },

  // === 이력 ===
  {
    name: "get_article_history",
    description: "[이력] 조문별 개정 이력.",
    schema: ArticleHistorySchema,
    handler: getArticleHistory
  },
  {
    name: "get_law_history",
    description: "[이력] 법령 변경이력 목록.",
    schema: LawHistorySchema,
    handler: getLawHistory
  },
  {
    name: "get_historical_law",
    description: "[이력] 특정 시점 연혁법령 조회 — search_historical_law가 준 MST와 시행일(efYd)을 함께 넘긴다.",
    schema: getHistoricalLawSchema,
    handler: getHistoricalLaw
  },
  {
    name: "search_historical_law",
    description: "[이력] 연혁법령 검색 — 법령ID 계보로 제명이 바뀌기 전 버전까지 시행일별 전 목록(제명 변천 병기). 약칭·옛 법령명도 받는다.",
    schema: searchHistoricalLawSchema,
    handler: searchHistoricalLaw
  },

  // === 판례 ===
  {
    name: "search_precedents",
    description: "[판례] 대법원 판례 검색.",
    schema: searchPrecedentsSchema,
    handler: searchPrecedents
  },
  {
    name: "get_precedent_text",
    description: "[판례] 판례 전문 조회.",
    schema: getPrecedentTextSchema,
    handler: getPrecedentText
  },
  {
    name: "summarize_precedent",
    description: "[판례] 판례 요약 생성.",
    schema: SummarizePrecedentSchema,
    handler: summarizePrecedent
  },
  {
    name: "extract_precedent_keywords",
    description: "[판례] 판례 키워드 추출.",
    schema: ExtractKeywordsSchema,
    handler: extractPrecedentKeywords
  },
  {
    name: "find_similar_precedents",
    description: "[판례] 유사 판례 검색.",
    schema: FindSimilarPrecedentsSchema,
    handler: findSimilarPrecedents
  },

  // === 해석례 ===
  {
    name: "search_interpretations",
    description: "[해석례] 법령해석례 검색.",
    schema: searchInterpretationsSchema,
    handler: searchInterpretations
  },
  {
    name: "get_interpretation_text",
    description: "[해석례] 해석례 전문 조회.",
    schema: getInterpretationTextSchema,
    handler: getInterpretationText
  },

  // === 조세심판/관세해석 ===
  {
    name: "search_tax_tribunal_decisions",
    description: "[조세심판] 조세심판원 결정례 검색. 관세·소득세·법인세·부가세 등 세목별 검색 가능.",
    schema: searchTaxTribunalDecisionsSchema,
    handler: searchTaxTribunalDecisions
  },
  {
    name: "get_tax_tribunal_decision_text",
    description: "[조세심판] 조세심판 결정례 전문.",
    schema: getTaxTribunalDecisionTextSchema,
    handler: getTaxTribunalDecisionText
  },
  {
    name: "search_customs_interpretations",
    description: "[관세] 관세청 법령해석(관세 해석례) 검색. 관세법·FTA특례법·대외무역법 해석례.",
    schema: searchCustomsInterpretationsSchema,
    handler: searchCustomsInterpretations
  },
  {
    name: "get_customs_interpretation_text",
    description: "[관세] 관세 해석례 전문 조회. 질의요지·회답·이유·관련법령 포함.",
    schema: getCustomsInterpretationTextSchema,
    handler: getCustomsInterpretationText
  },

  // === 헌재/행심 ===
  {
    name: "search_constitutional_decisions",
    description: "[헌재] 헌법재판소 결정례 검색.",
    schema: searchConstitutionalDecisionsSchema,
    handler: searchConstitutionalDecisions
  },
  {
    name: "get_constitutional_decision_text",
    description: "[헌재] 헌재 결정례 전문.",
    schema: getConstitutionalDecisionTextSchema,
    handler: getConstitutionalDecisionText
  },
  {
    name: "search_admin_appeals",
    description: "[행심] 행정심판례 검색.",
    schema: searchAdminAppealsSchema,
    handler: searchAdminAppeals
  },
  {
    name: "get_admin_appeal_text",
    description: "[행심] 행정심판례 전문.",
    schema: getAdminAppealTextSchema,
    handler: getAdminAppealText
  },

  // === 위원회 결정문 ===
  {
    name: "search_ftc_decisions",
    description: "[공정위] 공정거래위원회 결정문 검색.",
    schema: searchFtcDecisionsSchema,
    handler: searchFtcDecisions
  },
  {
    name: "get_ftc_decision_text",
    description: "[공정위] 공정위 결정문 전문.",
    schema: getFtcDecisionTextSchema,
    handler: getFtcDecisionText
  },
  {
    name: "search_pipc_decisions",
    description: "[개인정보위] 개인정보보호위원회 결정문 검색.",
    schema: searchPipcDecisionsSchema,
    handler: searchPipcDecisions
  },
  {
    name: "get_pipc_decision_text",
    description: "[개인정보위] 개인정보위 결정문 전문.",
    schema: getPipcDecisionTextSchema,
    handler: getPipcDecisionText
  },
  {
    name: "search_nlrc_decisions",
    description: "[노동위] 중앙노동위원회 결정문 검색.",
    schema: searchNlrcDecisionsSchema,
    handler: searchNlrcDecisions
  },
  {
    name: "get_nlrc_decision_text",
    description: "[노동위] 노동위 결정문 전문.",
    schema: getNlrcDecisionTextSchema,
    handler: getNlrcDecisionText
  },
  {
    name: "search_acr_decisions",
    description: "[권익위] 국민권익위원회 결정문 검색.",
    schema: searchAcrDecisionsSchema,
    handler: searchAcrDecisions
  },
  {
    name: "get_acr_decision_text",
    description: "[권익위] 국민권익위 결정문 전문.",
    schema: getAcrDecisionTextSchema,
    handler: getAcrDecisionText
  },

  // === 학칙/공단/공공기관 규정 ===
  {
    name: "search_school_rules",
    description: "[학칙] 학칙(대학교·고등학교 등) 검색.",
    schema: searchSchoolRulesSchema,
    handler: searchSchoolRules
  },
  {
    name: "get_school_rule_text",
    description: "[학칙] 학칙 본문 조회.",
    schema: getSchoolRuleTextSchema,
    handler: getSchoolRuleText
  },
  {
    name: "search_public_corp_rules",
    description: "[공사공단] 지방공사공단 규정 검색.",
    schema: searchPublicCorpRulesSchema,
    handler: searchPublicCorpRules
  },
  {
    name: "get_public_corp_rule_text",
    description: "[공사공단] 지방공사공단 규정 본문 조회.",
    schema: getPublicCorpRuleTextSchema,
    handler: getPublicCorpRuleText
  },
  {
    name: "search_public_institution_rules",
    description: "[공공기관] 공공기관 규정 검색.",
    schema: searchPublicInstitutionRulesSchema,
    handler: searchPublicInstitutionRules
  },
  {
    name: "get_public_institution_rule_text",
    description: "[공공기관] 공공기관 규정 본문 조회.",
    schema: getPublicInstitutionRuleTextSchema,
    handler: getPublicInstitutionRuleText
  },

  // === 특별행정심판 ===
  {
    name: "search_appeal_review_decisions",
    description: "[소청심사] 소청심사위원회 재결례 검색. 공무원 징계(파면·해임·감봉 등) 불복.",
    schema: searchAppealReviewDecisionsSchema,
    handler: searchAppealReviewDecisions
  },
  {
    name: "get_appeal_review_decision_text",
    description: "[소청심사] 소청심사위원회 재결례 전문.",
    schema: getAppealReviewDecisionTextSchema,
    handler: getAppealReviewDecisionText
  },
  {
    name: "search_acr_special_appeals",
    description: "[권익위심판] 국민권익위 특별행정심판 재결례 검색.",
    schema: searchAcrSpecialAppealsSchema,
    handler: searchAcrSpecialAppeals
  },
  {
    name: "get_acr_special_appeal_text",
    description: "[권익위심판] 국민권익위 특별행정심판 재결례 전문.",
    schema: getAcrSpecialAppealTextSchema,
    handler: getAcrSpecialAppealText
  },

  // === 조약 ===
  {
    name: "search_treaties",
    description: "[조약] 조약(양자/다자) 검색. 국가코드·체결일·발효일 필터 가능.",
    schema: searchTreatiesSchema,
    handler: searchTreaties
  },
  {
    name: "get_treaty_text",
    description: "[조약] 조약 본문 조회. 한글/영문 선택 가능.",
    schema: getTreatyTextSchema,
    handler: getTreatyText
  },

  // === 영문법령/용어 ===
  {
    name: "search_english_law",
    description: "[영문] 영문 법령 검색.",
    schema: searchEnglishLawSchema,
    handler: searchEnglishLaw
  },
  {
    name: "get_english_law_text",
    description: "[영문] 영문 법령 본문. jo(예: '74', '43-2')를 주면 그 조만.",
    schema: getEnglishLawTextSchema,
    handler: getEnglishLawText
  },
  {
    name: "search_legal_terms",
    description: "[용어사전] 법령용어 정의·해설 검색.",
    schema: searchLegalTermsSchema,
    handler: searchLegalTerms
  },

  // === 생활법령/AI검색 ===
  {
    name: "search_ai_law",
    description: "[AI검색] 자연어로 관련 조문 의미검색. 법령명 몰라도 사용 가능. 법령명을 알면 search_law가 더 정확.",
    schema: searchAiLawSchema,
    handler: searchAiLaw
  },
  {
    name: "get_penalties",
    description: "[벌칙] 법령을 어기면 받는 제재: 벌칙 장 조문(벌칙·과태료·양벌규정), 의무 조문(duty)을 지목한 항·호, 시행령 과태료·과징금 부과기준 별표에서 그 조가 나오는 행(1차·2차·3차 금액).",
    schema: getPenaltiesSchema,
    handler: getPenalties
  },
  {
    name: "get_law_info",
    description: "[법령정보] 법령 기본정보 카드(조문 없음): 소관부처·업무별 담당부서와 전화번호, 공포·시행일, 조문별 시행일, 이번 공포본의 제개정이유, 시행예정 개정.",
    schema: getLawInfoSchema,
    handler: getLawInfo
  },
  {
    name: "search_life_law",
    description: "[생활법령] 찾기 쉬운 생활법령정보(법제처)의 쉬운 말 해설(생활분야·관심규정해설·백문백답) 검색. 일상 질문을 넣으면 해설 발췌와 원문 링크를 돌려준다. 이름·연락처 같은 개인정보는 빼고 넣는다.",
    schema: searchLifeLawSchema,
    handler: searchLifeLaw
  },
  {
    name: "get_life_law",
    description: "[생활법령] 찾기 쉬운 생활법령정보 본문 전문: 백문백답 답변과 관련 법령(qa), 관심규정해설(guide), 지자체 생활조례 해설(bylaw), 외국어 생활법령(foreign). 생활법령 검색 결과의 식별값으로 부른다.",
    schema: getLifeLawSchema,
    handler: getLifeLaw
  },

  // === 법령용어 지식베이스 ===
  {
    name: "get_legal_term_kb",
    description: "[지식베이스] 법령용어 검색. 동음이의어·용어관계 포함.",
    schema: getLegalTermKBSchema,
    handler: getLegalTermKB
  },
  {
    name: "get_legal_term_detail",
    description: "[지식베이스] 법령용어 상세정보.",
    schema: getLegalTermDetailSchema,
    handler: getLegalTermDetail
  },
  {
    name: "get_daily_term",
    description: "[지식베이스] 일상용어(월세, 뺑소니 등)로 검색하여 대응하는 법령용어를 찾을 때 사용.",
    schema: getDailyTermSchema,
    handler: getDailyTerm
  },
  {
    name: "get_daily_to_legal",
    description: "[지식베이스] 일상용어→법령용어 매핑.",
    schema: getDailyToLegalSchema,
    handler: getDailyToLegal
  },
  {
    name: "get_legal_to_daily",
    description: "[지식베이스] 법령용어→일상용어 매핑.",
    schema: getLegalToDailySchema,
    handler: getLegalToDaily
  },
  {
    name: "get_term_articles",
    description: "[지식베이스] 용어 사용 조문 목록.",
    schema: getTermArticlesSchema,
    handler: getTermArticles
  },
  {
    name: "get_related_laws",
    description: "[지식베이스] 용어 관련 법령 목록.",
    schema: getRelatedLawsSchema,
    handler: getRelatedLaws
  },

  // === 유틸리티 ===
  {
    name: "parse_jo_code",
    description: "[유틸] 조문번호 ↔ JO코드 변환.",
    schema: ParseJoCodeSchema,
    handler: (_apiClient, input) => parseJoCode(input)
  },
  {
    name: "get_law_abbreviations",
    description: "[유틸] 법령 약칭 전체 목록 조회. stdDt/endDt로 기간 필터 가능.",
    schema: GetLawAbbreviationsSchema,
    handler: getLawAbbreviations
  },
  {
    name: "get_batch_articles",
    description: "[배치] 여러 조문 일괄 조회. mst+articles 또는 laws 배열.",
    schema: GetBatchArticlesSchema,
    handler: getBatchArticles
  },
  {
    name: "get_article_with_precedents",
    description: "[통합] 조문 + 관련 판례 동시 조회.",
    schema: GetArticleWithPrecedentsSchema,
    handler: getArticleWithPrecedents
  },

  // === 통합 진입점 (v4.4.0) ===
  // legal_research/legal_analysis가 아래 chain_*/킬러피처 12개를 대체 노출.
  // 원본 도구는 allTools에 유지 — 직접 CallTool/execute_tool 하위호환.
  {
    name: "legal_research",
    description: "[⛓리서치] 다단계 법령 리서치 통합 — 여러 API를 병렬로 엮는 복합 질문 전용. task: full_research=도메인·법령명 불명확한 자연어 질문 폴백(기본값, 예 '음주운전 처벌 기준') | law_system=법률·시행령·시행규칙 3단+위임+별표(예 '관세법 체계') | action_basis=처분·허가의 법적 근거+해석례+판례+행심(예 '영업정지 근거') | dispute_prep=불복·소송 준비, 판례+심판례+도메인 결정례(예 '과세처분 불복') | amendment_track=개정 이력+신구대조+연혁(예 '2023년 개정 뭐 바뀜') | ordinance_compare=조례 전국 비교+상위법 적합성(예 '서울시 주차 조례') | procedure_detail=절차·수수료·별표서식(예 '건축허가 절차') | document_review=계약서·약관 조항 리스크+근거법령(text 필수). scenario(선택): 확장 시나리오 — time_travel(두 시점 본문 diff)·timeline·penalty·action_plan·delegation·impact·compliance·customs·manual. 미지정 시 쿼리에서 자동 감지되며, task별 호환 조합은 scenario 파라미터 설명 참조.",
    schema: LegalResearchSchema,
    handler: legalResearch
  },
  {
    name: "legal_analysis",
    description: "[정밀분석] 검증·분석·신구조문대비표 5종 통합. mode: verify_citations=텍스트 속 법령 조문·판례 인용('민법 제750조', '대법원 2013다61381' 등)이 실존하는지 법제처 DB 교차검증, LLM 환각 방지, 판례는 실존불가/미확인 구분. 별표·서식 인용('도로교통법 시행규칙 별표 28', '별지 제1호서식')은 그 법령의 별표 목록과 번호·종류를 대조(text 필수) | cite_check=판례 생사 확인: 사건번호로 후속 인용 역추적+변경·폐기 감지, 한국형 Citator(caseNumber 필수) | applicable_law=사건 시점에 시행되던 법령 버전+그 시점 조문+부칙 경과조치, 행위시법 판단(lawName+date 필수, jo 선택). 제명이 바뀐 법령은 옛 이름 시절 버전으로 특정. 법령이 아니면 행정규칙(고시·훈령. 예: '스프링클러설비의 화재안전기준', 'NFTC 103')의 기준일 시행 버전 | impact_map=한 조문을 인용한 판례·헌재·해석례·행심·조례 역방향 그래프+mermaid(lawName+jo 필수, jo는 '제103조'·'103조'·JO 6자리 코드 '010300' 모두 수용) | amendment_table=일부개정안의 신구조문대비표(신·구조문대비표·신구대비표·개정안 대비표) 작성. 개정 후 조문만 주면 현행 조문을 법제처에서 가져와 법제처 대비표 표기 그대로 대조: 바뀐 부분 밑줄(채팅 표에서는 굵은 글씨), 개정안 칸의 같은 부분 '----'(글자 수만큼, 문장 끝 마침표 유지), 같은 항·호 '①·② (생  략)'/'(현행과 같음)' 묶음, <신  설>·<삭  제>·<단서 신설>. 줄표 수·묶음·밑줄 범위를 규칙대로 계산한 결과라 표를 그대로 쓸 수 있다(lawName+amendments 필수, 조례·행정규칙은 amendments[].currentText). 로컬 실행에서는 outputPath 로 한글(.hwpx) 저장",
    schema: LegalAnalysisSchema,
    handler: legalAnalysis
  },

  // === 체인 도구 (다단계 자동 실행) ===
  // 사용 원칙: 단일 조회(search_law/get_law_text)로 답이 되면 체인 쓰지 말 것.
  // 체인은 "여러 API를 병렬로 엮어야 하는" 복합 질문 전용.
  {
    name: "chain_law_system",
    description: "[⛓체인] 법령 전체 구조 종합. 1개 법령의 법률·시행령·시행규칙 3단 + 위임조문 + 하위법령 + 별표까지 한 번에. 예: '관세법 체계 알려줘', '이 법 하위법령 뭐 있어?', '위임관계 보여줘'. scenario=delegation: 위임은 있는데 미제정된 하위법령 감시(감사원용). scenario=impact: 법령 개정 시 연쇄 영향받는 하위법령/조례 탐지(입법영향평가용). 단순 법령명 검색만 필요하면 search_law 쓸 것.",
    schema: chainLawSystemSchema,
    handler: chainLawSystem
  },
  {
    name: "chain_action_basis",
    description: "[⛓체인] 행정처분·허가·인가의 법적 근거 종합. 3단비교+해석례+판례+행심 병렬 조회. 예: '음식점 영업정지 근거', '건축허가 요건', '과징금 부과 기준 + 감경 판례'. scenario=penalty: 과태료/과징금/영업정지 금액·기간 별표 + 1·2·3차 위반 기준 + 감경 판례 + 행심 인용률까지. 공무원 처분 담당자/피처분자 모두 타겟. 단순 판례 검색이면 search_precedents 쓸 것.",
    schema: chainActionBasisSchema,
    handler: chainActionBasis
  },
  {
    name: "chain_dispute_prep",
    description: "[⛓체인] 불복·소송·심판 준비. 대법원 판례 + 행정심판례 + 해당 도메인 결정례(조세심판·공정위·노동위 등) 병렬 수집. 예: '과세처분 불복 방법', '해고 부당노동 구제', '공정위 과징금 취소소송'. 소송/심판 전략 준비용. 단일 도메인만 보면 search_decisions 쓸 것.",
    schema: chainDisputePrepSchema,
    handler: chainDisputePrep
  },
  {
    name: "chain_amendment_track",
    description: "[⛓체인] 법령·조문 개정 이력 종합. 신구대조표 + 조문별 개정이력 + 연혁법령. 예: '개인정보보호법 2023년 개정 뭐 바뀌었어', '이 조문 언제부터 적용'. scenario=timeline: 제정~현재 구간별로 판례/해석례 시계열 매핑(소급적용 쟁점용). 단순 최신 법령 조회는 get_law_text 쓸 것.",
    schema: chainAmendmentTrackSchema,
    handler: chainAmendmentTrack
  },
  {
    name: "chain_ordinance_compare",
    description: "[⛓체인] 자치법규(조례·규칙) 종합 분석. 상위법령 + 위임체계 + 전국 동일유형 조례 비교. 예: '서울시 주차 조례 전국 비교', '광진구 조례가 상위법 위임 범위 안인가'. scenario=compliance: 상위법 적합성 검증(지자체 법제심사용) — 위헌/위법 판결 선례 + 권익위 심판례까지. 특정 조례 단건 조회는 get_ordinance 쓸 것.",
    schema: chainOrdinanceCompareSchema,
    handler: chainOrdinanceCompare
  },
  {
    name: "chain_full_research",
    description: "[⛓체인] 도메인·법령명이 불명확한 복합 질문 전용. AI검색 + 법령검색 + 판례 + 해석례 병렬. 예: '음주운전 처벌 기준', '퇴직금 중간정산', '상가 권리금 받는 법'. 일반인 자연어 질문용 폴백 체인. scenario=customs: 관세 3법(관세/FTA특례/대외무역) + 관세청 해석 + FTA 조약 + 조세심판 관세건. 법령명을 알면 search_law → get_law_text가 더 정확.",
    schema: chainFullResearchSchema,
    handler: chainFullResearch
  },
  {
    name: "chain_procedure_detail",
    description: "[⛓체인] 행정 절차·비용·서식 종합. 법적 근거(법률·시행령·시행규칙) + 처리기한 + 별표/별지서식 + 수수료. 예: '건축허가 처리 절차', '법인설립 신고서', '영업허가 수수료'. scenario=manual: 일선 공무원용 처리 매뉴얼 — 훈령/예규/고시(내부지침) + 우리 지자체 조례 특칙 + FAQ 성격 해석례까지 포함. 단일 별표 조회는 get_annexes 쓸 것.",
    schema: chainProcedureDetailSchema,
    handler: chainProcedureDetail
  },
  {
    name: "chain_document_review",
    description: "[⛓체인] 계약서·약관·협정서 조항별 리스크 검토. analyze_document + 근거법령 자동검색 + 관련 판례. 예: '이 임대차계약서 위험한 조항 있어?', '비밀유지약정 독소조항 체크'. 문서 본문을 text로 넘기면 조항 파싱 → 리스크 탐지 → 관련 법령/판례 매핑. 단순 리스크 분석만이면 analyze_document 쓸 것.",
    schema: chainDocumentReviewSchema,
    handler: chainDocumentReview
  },

  // === 문서 분석 ===
  {
    name: "analyze_document",
    description: "[문서분석] 계약서/약관/협정서 텍스트의 조항별 법적 리스크 분석. 문서 유형 자동 분류, 위험 조항 식별, 관련 법령 검색 힌트 제공.",
    schema: AnalyzeDocumentSchema,
    handler: analyzeDocument
  },

  // === 인용 검증 (killer feature) ===
  {
    name: "verify_citations",
    description: "[인용검증] LLM 환각 방지: 사용자/AI가 쓴 텍스트에서 '민법 제750조', '상법 제401조의2 제2항' 등 조문 인용을 추출하고 법제처 DB에 실제로 존재하는지 교차검증. 별표·서식 인용('시행규칙 별표 3', '별지 제1호서식')은 그 법령 본문의 별표 목록과 번호·가지번호·종류를 대조하고, 별표 안의 호·목은 보지 않는다. 법률 답변 신뢰도 체크, 계약서 인용 검증, 법률 문서 교정용. text만 넘기면 자동 파싱 + 병렬 조회.",
    schema: VerifyCitationsSchema,
    handler: verifyCitations
  },

  // === 영향 그래프 (v4.0 killer feature) ===
  {
    name: "impact_map",
    description: "[영향그래프] 조문 한 줄의 파급효과 그래프. 특정 조문(예: 민법 제103조)을 인용한 모든 판례·헌재·해석례·행심·자치법규를 역방향 탐색 + 그 조문이 인용한 다른 법령(정방향) + mermaid 시각화. lawName + jo 필수. 다른 chain은 query 단방향이지만 이 도구는 '한 조문 → 영향받는 모든 곳' 역방향.",
    schema: ImpactMapSchema,
    handler: impactMap
  },

  // === 판례 인용 추적 (v4.3 killer feature) ===
  {
    name: "cite_check",
    description: "[판례생사] 한국형 Shepard's Citator — 사건번호(예: 2013다61381)로 ① 그 판례를 인용한 후속 판례 역추적(본문검색) ② 전원합의체 후속 판결의 변경·폐기 문구 정밀 스캔 ③ 계속인용/변경가능성 판정. '이 판례 아직 유효한가' 확인용. 변경·폐기된 판례 인용 사고 방지.",
    schema: CiteCheckSchema,
    handler: citeCheck
  },

  // === 행위시법 판단 (v4.3 killer feature) ===
  {
    name: "applicable_law",
    description: "[행위시법] '사건 시점(예: 2023.5.10)에 적용되는 법은?' — 기준일에 시행 중이던 법령 버전(MST) 특정 + 그 시점 조문 본문 + 현행과 비교 + 이후 개정 부칙의 적용례·경과조치 자동 발췌 + 행위시법/처분시법 법리 안내. lawName + date 필수, jo 선택. LLM이 현행법으로 오답하는 것 방지.",
    schema: ApplicableLawSchema,
    handler: applicableLaw
  },

  // === 메타 도구 (lite 프로필용) ===
  {
    name: "discover_tools",
    description: "[메타] 전문도구(조세심판·관세·헌재·행심·공정위·개인정보위·노동위·학칙·조약·영문법령·용어 등 80+개) 카테고리 검색. 도구 이름과 설명을 돌려준다",
    schema: DiscoverToolsSchema,
    handler: discoverTools
  },
  {
    name: "execute_tool",
    description: "[메타] 전문도구를 이름(tool_name)과 인자(params)로 실행",
    schema: ExecuteToolSchema,
    handler: executeTool
  },

  // === 통합 도구 (v3) ===
  {
    name: "search_decisions",
    description: "[통합검색] 23개 도메인(판례·해석례·헌재·행심·조세심판·관세·국세청·고용노동부·행정안전부 해석·중앙부처 1차 해석·공정위·개인정보위·노동위·산재보험재심사·고용보험심사·권익위·소청심사·학칙·공사공단·공공기관·조약·영문법령) 통합 검색. domain으로 선택. 판례 본문까지 필요하면 domain='precedent', options.includeText=true, options.detailLimit=N. 판례 기본은 판례명 검색이라 법리·사실관계·유사판례 탐색은 options.search='both'(판례명+본문). 세무 관련 국세청 직접 회신 해석은 domain='nts', 고용노동부 행정해석(질의회시)은 domain='moel'(본문검색 options.search=2), 지방세(취득세·재산세 등) 행정안전부 유권해석은 domain='mois', 그 밖의 부처(국토교통부·재정경제부·보건복지부 등 39개) 1차 해석은 domain='ministry'+options.ministry(부처 코드나 부처명), 산재보험 재심사 재결은 'iaciac', 고용보험 재심사 재결은 'eiac'.",
    schema: SearchDecisionsSchema,
    handler: searchDecisions
  },
  {
    name: "get_decision_text",
    description: "[통합조회] 23개 도메인 전문 조회. domain+id. full=false(기본) 시 본문 계단식 축약",
    schema: GetDecisionTextSchema,
    handler: getDecisionText
  },
]

/**
 * Zod 스키마 → MCP 광고용 JSON Schema 변환 (apiKey 숨김 포함)
 */
function toMcpInputSchema(schema: unknown, fileOutput: boolean) {
  // Zod v4: z.toJSONSchema()로 직접 변환 (zod-to-json-schema는 Zod v4 미지원)
  // io:"input" 필수 — 기본 "output" 모드는 .default() 필드를 required로 직렬화함
  // (legal_research.task, search_law.display가 required로 광고되던 버그, v4.4.1)
  const rawSchema = z.toJSONSchema(schema as z.ZodType, { io: "input" }) as any

  if (rawSchema?.type === "object" && rawSchema?.properties) {
    // apiKey는 HTTP 헤더(session-state)로 전달되는 게 정식 경로 — 광고 스키마에서 숨김.
    // Zod parse는 여전히 수용하므로 인자로 넘기는 기존 클라이언트도 동작.
    const props = { ...rawSchema.properties }
    delete props.apiKey
    if (!fileOutput) delete props.outputPath
    const required = Array.isArray(rawSchema.required)
      ? rawSchema.required.filter((k: string) => k !== "apiKey")
      : []
    return {
      type: "object",
      properties: props,
      required,
      additionalProperties: rawSchema.additionalProperties ?? false
    }
  }

  return rawSchema
}

/**
 * v4.4.0 통합 프로필 — 노출 도구 최소화, 나머지는 execute_tool로 접근 (v4.7.0: ordinance_radar 추가로 10개)
 *
 * 노출 기준:
 *   1) 체인 도구가 fallback으로 자주 호출하는 종착 도구
 *   2) discover_tools → execute_tool 왕복으로 평균 5초+ 손실 발생
 *   3) 그 외는 execute_tool 경유 유지
 *
 * v4.4.0 통폐합: chain_* 8개 → legal_research(task), 킬러피처 4개
 * (verify_citations/cite_check/applicable_law/impact_map) → legal_analysis(mode).
 * 원본 12개는 allTools에 유지 — CallTool 직접 호출/execute_tool 하위호환.
 *
 * 목록 자체는 lib/tool-profiles 의 V3_EXPOSED — discover_tools 의 말미 안내가
 * 같은 목록을 봐야 "1-hop 도구를 주면서 2-hop 을 안내"하는 어긋남이 안 생긴다.
 */

/**
 * 마켓플레이스(playmcp 등) 광고용 메타데이터.
 * 원본 allTools 정의는 그대로 두고, ListTools 광고 시점에만 주입한다.
 *   - 서비스명: description에 "Korean-law-mcp" 포함 요구 충족
 *   - annotations: MCP ToolAnnotations. 노출 도구 모두 법제처 read-only 조회(멱등) + 외부 API 호출.
 */
const SERVICE_NAME = "Korean-law-mcp"

// 이름 기반 O(1) 조회용 Map
// allTools는 정적 — 모듈 로드 시 1회만 구성 (HTTP 모드에서 요청마다 재구성 방지)
const toolMap = new Map<string, McpTool>(allTools.map(tool => [tool.name, tool]))

// 메타 도구가 전체 도구 목록 참조할 수 있도록 주입
setAllToolsRef(allTools)

// V3_EXPOSED만 노출 (나머지는 execute_tool 경유)
const exposedTools = allTools.filter(t => V3_EXPOSED.has(t.name))

/** 노출/전체 도구 수 — 헬스체크 등 표기용 파생값 (하드코딩 금지) */
export const TOOL_COUNTS = { exposed: exposedTools.length, total: allTools.length }

// tools/list 응답은 정적이다. HTTP stateless 모드는 POST 마다 서버를 새로 만들어 매번
// Zod → JSON Schema 변환을 10회씩 반복했다. 첫 요청에 한 번 만들고 재사용한다.
// Validate exactly the same directory schemas that tools/list advertises.
const option = z.string().optional()
const directoryTools = allTools.filter(tool => Object.prototype.hasOwnProperty.call(DIRECTORY_TITLES, tool.name)).map(tool => {
  switch (tool.name) {
    case "search_admin_rule":
      return { ...tool, schema: SearchAdminRuleSchema.extend({
        history: SearchAdminRuleSchema.shape.history.describe("행정규칙 ID별로 옛 명칭을 포함해 시행일과 발령번호, 일련번호를 조회합니다."),
      }) }
    case "advanced_search":
      return { ...tool, schema: AdvancedSearchSchema.omit({ org: true }),
        description: "검색어로 법령, 행정규칙, 자치법규 목록을 조회합니다. 받은 목록을 공포일(행정규칙은 발령일) 범위로 거릅니다." }
    case "get_linked_ordinances":
      return { ...tool, description: "법령명으로 법제처의 자치법규 연계 목록을 검색해 법령 식별 정보를 반환합니다. 조례 조문은 포함하지 않습니다." }
    case "get_delegated_laws":
      return { ...tool, schema: DelegatedLawsSchema.omit({ display: true }),
        description: "법제처 위임 연계 자치법규 목록의 지정한 페이지에서 최대 100건을 읽고 검색어가 포함된 항목을 반환합니다. 다른 페이지는 검색하지 않습니다." }
    case "get_linked_laws_from_ordinance":
      return { ...tool, description: "자치법규명으로 법제처 연계 목록에서 자치법규 식별 정보를 조회합니다. 상위법 조문은 포함하지 않습니다." }
    case "chain_full_research":
      return { ...tool, schema: chainFullResearchSchema.extend({
        scenario: chainFullResearchSchema.shape.scenario.describe("관세 자료 검색(customs) 또는 행정규칙과 서식 등 참고 자료 검색(action_plan). 생략하면 질문에 따라 선택합니다."),
      }), description: "질문의 검색어로 공개 법령과 판례, 법령해석 자료를 찾아 수집된 결과를 묶어 반환합니다. 일부 출처가 응답하지 않으면 결과가 제한됩니다. 개별 법률 자문은 제공하지 않습니다." }
    case "chain_document_review":
      return { ...tool, description: "입력한 계약서나 약관의 조항을 규칙과 대조합니다. 일치한 규칙에서 검색어를 얻은 경우에만 관련 법령과 판례를 조회합니다. 개별 법률 자문은 제공하지 않습니다." }
    case "analyze_document":
      return { ...tool, description: "입력한 계약서나 약관의 조항에서 미리 정한 규칙과 일치하는 문구를 찾아 검토 항목을 표시합니다. 외부 검색이나 법적 판단은 수행하지 않습니다." }
    case "amendment_table":
      return { ...tool,
        description: "개정안과 현행 조문의 신구조문대비표를 텍스트로 작성합니다. 미공포안이나 조례는 currentText에 현행 조문을 입력합니다." }
    case "search_decisions":
      return { ...tool, schema: SearchDecisionsSchema.extend({ options: z.strictObject({
        court: option, caseNumber: option, fromDate: option, toDate: option,
        search: z.union([z.string(), z.number()]).optional(), cls: option, gana: option,
        dpaYd: option, rslYd: option, inq: option, rpl: option, explYd: option, ministry: option,
        natCd: option, eftYd: option, concYd: option, refLaw: option,
        includeText: z.boolean().optional(), detailLimit: z.number().int().positive().optional(),
      }).optional() }) }
    case "get_decision_text":
      return { ...tool, schema: GetDecisionTextSchema.extend({ options: z.strictObject({
        chrClsCd: option, mst: option, lawName: option, ministry: option, caseName: option,
        decisionName: option, interpretationName: option, caseNumber: option, court: option,
      }).optional() }) }
    default: return tool
  }
})
const directoryMap = new Map<string, McpTool>(directoryTools.map(t => [t.name, t]))
const listToolsResult: Partial<Record<ToolProfile, ReturnType<typeof buildToolList>>> = {}
function listTools(profile: ToolProfile) {
  return listToolsResult[profile] ??= buildToolList(profile)
}

function buildToolList(profile: ToolProfile) {
  const titles = profile === "directory" ? DIRECTORY_TITLES : TOOL_TITLES
  // 파일 저장은 로컬 실행에서만 된다. 원격 서버의 목록에서는 저장 경로 인자와 안내를 뺀다
  const fileOutput = profile !== "directory" && amendmentFileOutputEnabled()
  return {
    tools: (profile === "directory" ? directoryTools : exposedTools).map(tool => ({
      name: tool.name,
      title: titles[tool.name],
      description: `${SERVICE_NAME} — ${fileOutput ? tool.description : withoutFileOutputNote(tool.description)}`,
      inputSchema: toMcpInputSchema(tool.schema, fileOutput),
      annotations: {
        title: titles[tool.name],
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: !LOCAL_TOOLS.has(tool.name),
      }
    }))
  }
}

/**
 * 인자 문자열 길이 상한. 스키마 대부분에 .max() 가 없어 100KB 인자가 그대로 정규식에
 * 들어갔고, 공백·쉼표·숫자 반복만으로 이벤트 루프가 12~24초 멈췄다(2026-09-23 리뷰 C1~C4,
 * 실측: get_annexes lawName 10만 자 19.3초, legal_research document_review 11.9초).
 * 본문을 받는 `text` 만 5만 자, 나머지는 2천 자(체인 query 의 기존 상한 #121 과 같다).
 * execute_tool 의 params 처럼 중첩된 인자도 본다.
 */
export const MAX_ARG_CHARS = 2_000
export const MAX_TEXT_ARG_CHARS = 50_000
/**
 * 조문·별표 번호류는 정상값이 수십 자다. buildJO(LexDiff, 수정 금지)의 정규식이 숫자 연속에
 * O(n²) 라 2천 자에서도 1회 94ms 였고, articles 배열로 여러 번 부르면 수 초가 된다(2026-09-23 독립 리뷰).
 */
export const MAX_SHORT_ARG_CHARS = 100
/** 조문 본문을 받는 인자 — 본문(text)과 같은 상한. 대비표의 현행 원문(currentText)도 조문 전체다 */
const LONG_ARG_KEYS = new Set(["text", "currentText"])
const SHORT_ARG_KEYS = new Set(["jo", "articles", "annexNo", "bylSeq", "hang", "ho", "mok"])

export function findOversizedArg(value: unknown, key = "", depth = 0): string | null {
  if (typeof value === "string") {
    const limit = LONG_ARG_KEYS.has(key) ? MAX_TEXT_ARG_CHARS : SHORT_ARG_KEYS.has(key) ? MAX_SHORT_ARG_CHARS : MAX_ARG_CHARS
    return value.length > limit ? `${key || "인자"} ${value.length}자 (상한 ${limit}자)` : null
  }
  if (depth >= 5 || value === null || typeof value !== "object") return null
  const entries: Array<[string, unknown]> = Array.isArray(value) ? value.map(v => [key, v]) : Object.entries(value)
  for (const [k, v] of entries) {
    const hit = findOversizedArg(v, k, depth + 1)
    if (hit) return hit
  }
  return null
}

/** 출력 최종 게이트: 키 마스킹 → 길이 절단 (마스킹이 길이를 늘리지 않으므로 이 순서가 안전) */
function finalizeText(text: string, maxChars: number, args?: Record<string, unknown>): string {
  return truncateResponse(maskToolText(text, args), maxChars)
}

export function registerTools(
  server: Server,
  apiClient: LawApiClient,
  executionLimits: ExecutionLimits = readExecutionLimits(),
  profile: ToolProfile = "default",
) {
  // ListTools 핸들러
  server.setRequestHandler(ListToolsRequestSchema, async () => listTools(profile))

  // CallTool 핸들러 — 전체 도구 실행 가능 (execute_tool 프록시 지원)
  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    // The HTTP entrypoint puts one budget in AsyncLocalStorage for the whole
    // JSON-RPC envelope.  A stdio request has no outer context, so create one
    // here.  `extra.signal` is item-specific: cancelling one batch item does
    // not cancel siblings that only share the budget.
    const budget = requestContext.getStore()?.budget ?? new RequestExecutionBudget(executionLimits)
    return runWithRequestContext({ budget, signal: extra.signal, directory: profile === "directory" }, async () => {
      const { name, arguments: args } = request.params
      const tool = (profile === "directory" ? directoryMap : toolMap).get(name)
      if (!tool) {
        return {
          content: [{ type: "text" as const, text: `Unknown tool: ${name}` }],
          isError: true,
        }
      }

      try {
        throwIfRequestCancelled()
        const oversized = findOversizedArg(args)
        if (oversized) {
          throw new LawApiError(`인자가 너무 깁니다: ${oversized}`, ErrorCodes.INVALID_PARAM, [
            `조문·별표 번호는 ${MAX_SHORT_ARG_CHARS}자, 법령명·검색어는 ${MAX_ARG_CHARS}자, 본문(text)은 ${MAX_TEXT_ARG_CHARS}자까지 받습니다. 필요한 부분만 잘라 다시 호출하세요.`,
          ])
        }
        if (profile === "directory") {
          const spec = listTools(profile).tools.find(t => t.name === name)
          const properties = spec?.inputSchema.properties
          if (!properties || Object.keys(args ?? {}).some(k => !Object.prototype.hasOwnProperty.call(properties, k))) {
            return { content: [{ type: "text" as const, text: "Unexpected argument" }], isError: true }
          }
        }
        const input = tool.schema.parse(args)
        checkToolInput(name, input)
        const result = await tool.handler(apiClient, input)
        throwIfRequestCancelled()
        const text = finalizeText(
          result.content.map(content => content.text).join("\n"),
          executionLimits.maxToolResponseChars,
          args,
        )
        return {
          content: [{ type: "text" as const, text }],
          // 잘못된 인용을 찾은 것은 도구가 할 일을 마친 결과다. 오류로 내면 클라이언트가 실행 실패로 표시한다.
          // 핸들러의 isError 는 CLI 종료 코드가 쓰므로 여기서만 뺀다. 라벨과 경고문은 그대로 나간다
          isError: text.startsWith("[HALLUCINATION_DETECTED]") ? false : result.isError,
          ...(result._meta ? { _meta: result._meta } : {}),
        }
      } catch (error) {
        // Do not turn MCP or connection cancellation into a normal tool
        // result.  The SDK will suppress the response for its cancelled item;
        // rethrowing also keeps upstream cancellation visible to the transport.
        if (getRequestSignal()?.aborted) throw error
        const errResult = formatToolError(error, name)
        return {
          content: [{
            type: "text" as const,
            text: finalizeText(
              errResult.content.map(content => content.text).join("\n"),
              executionLimits.maxToolResponseChars,
              args,
            ),
          }],
          isError: true,
        }
      }
    })
  })
}
