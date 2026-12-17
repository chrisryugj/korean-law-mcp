/**
 * 체인의 판례 갈래 -- 구조화 검색, 근거(상세) 조회, 여러 검색 결과 합치기
 */
import type { LawApiClient } from "../../lib/api-client.js"
import { raceDeadline, type ChainDeadline } from "../chain-deadline.js"
import { renderPrecedentSearchResult, type SearchPrecedentsInput } from "../precedents.js"
import {
  searchPrecedentsStructured,
  type PrecedentSearchContext,
  type StructuredPrecedentSearchResult,
} from "../precedent-search-core.js"
import { fetchPrecedentEvidence, validatePrecedentSearchResult, type PrecedentDetailMemo } from "../precedent-evidence.js"
import { getRequestSignal, throwIfRequestCancelled } from "../../lib/session-state.js"
import { errorCallResult, type CallResult } from "./shared.js"
import type { StagedOutcomes } from "./deadline.js"

export const PRECEDENT_FALLBACK_LIMIT = 5

function emptyStructuredPrecedentResult(args: SearchPrecedentsInput): StructuredPrecedentSearchResult {
  return {
    originalArgs: args,
    totalCount: 0,
    page: args.page || 1,
    hits: [],
    attempts: [],
    fallbackUsed: false,
  }
}

export async function safeSearchPrecedentsStructured(
  apiClient: LawApiClient,
  args: SearchPrecedentsInput,
  context: PrecedentSearchContext = {}
): Promise<{ result: StructuredPrecedentSearchResult; error?: CallResult }> {
  try {
    throwIfRequestCancelled()
    return {
      result: await searchPrecedentsStructured(apiClient, args, context),
    }
  } catch (error) {
    if (getRequestSignal()?.aborted) throw error
    return {
      result: emptyStructuredPrecedentResult(args),
      error: errorCallResult(error, "search_precedents"),
    }
  }
}

/** 판례 갈래의 검색 단계 결과. 근거(상세) 단계가 같은 detailMemo 를 이어 쓴다 */
interface PrecedentChainSearch {
  structuredResult: StructuredPrecedentSearchResult
  searchResult: CallResult
  detailMemo: PrecedentDetailMemo
}

async function searchPrecedentsForChain(
  apiClient: LawApiClient,
  input: { query: string; display: number; apiKey?: string },
  context: PrecedentSearchContext = {}
): Promise<PrecedentChainSearch> {
  const args: SearchPrecedentsInput = {
    query: input.query,
    display: input.display,
    page: 1,
    apiKey: input.apiKey,
  }
  // 검증이 받은 상위 판례 상세를 근거 조회가 다시 받지 않게 한 호출 안에서 공유한다 (B#10)
  const detailMemo: PrecedentDetailMemo = new Map()
  const { result: search, error } = await safeSearchPrecedentsStructured(apiClient, args, {
    ...context,
    maxFallbackAttempts: context.maxFallbackAttempts ?? PRECEDENT_FALLBACK_LIMIT,
    validateResult: validation => validatePrecedentSearchResult(apiClient, validation, { apiKey: input.apiKey, detailMemo }),
  })

  if (error) return { structuredResult: search, searchResult: error, detailMemo }

  return {
    structuredResult: search,
    searchResult: {
      text: renderPrecedentSearchResult(search),
      isError: search.hits.length === 0,
    },
    detailMemo,
  }
}

/** 판례 갈래의 근거(상세) 단계. 검색이 실패했거나 0건이면 받을 상세가 없다 */
async function fetchPrecedentDetailForChain(
  apiClient: LawApiClient,
  search: PrecedentChainSearch,
  apiKey?: string,
  detailLimit = 2
): Promise<CallResult | null> {
  if (search.searchResult.isError) return null
  const evidence = await fetchPrecedentEvidence(apiClient, search.structuredResult, {
    apiKey,
    detailLimit,
    full: false,
    detailMemo: search.detailMemo,
  })
  return evidence ? { text: evidence.text, isError: evidence.isError } : null
}

export function combineStructuredPrecedentResults(
  results: StructuredPrecedentSearchResult[]
): StructuredPrecedentSearchResult | null {
  const nonEmpty = results.filter(result => result.hits.length > 0)
  if (nonEmpty.length === 0) return null

  const seen = new Set<string>()
  const hits = nonEmpty.flatMap(result => result.hits)
    .filter(hit => {
      if (seen.has(hit.id)) return false
      seen.add(hit.id)
      return true
    })

  return {
    originalArgs: nonEmpty[0].originalArgs,
    totalCount: hits.length,
    page: 1,
    hits,
    attempts: results.flatMap(result => result.attempts),
    fallbackUsed: results.some(result => result.fallbackUsed),
    successfulAttempt: nonEmpty[0].successfulAttempt,
  }
}

/**
 * 판례 갈래(구조화 검색 → 근거 상세)를 단계별로 데드라인과 경주시킨다. 규칙은 searchThenDetail 과 같다.
 * 갈래를 통짜로 race 하면 상세 한 건만 늦어도 시간 안에 받은 검색 목록까지 "관련 판례 ⏱"로 바뀐다
 * (실측: 상세 1건 8초 지연, 검색은 79ms 에 200).
 */
export async function precedentSearchThenDetail(
  deadline: ChainDeadline,
  apiClient: LawApiClient,
  input: { query: string; display: number; apiKey?: string },
  context: PrecedentSearchContext = {}
): Promise<StagedOutcomes> {
  const searchO = await raceDeadline(deadline, searchPrecedentsForChain(apiClient, input, context))
  if (!searchO.ok) return { searchO, detailO: { ok: true, value: null } }
  const detailO = await raceDeadline(deadline, fetchPrecedentDetailForChain(apiClient, searchO.value, input.apiKey))
  return { searchO: { ok: true, value: searchO.value.searchResult }, detailO }
}
