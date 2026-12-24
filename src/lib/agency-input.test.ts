import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { LawApiClient } from "./api-client.js"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { setUpstreamPacer } from "./upstream-pace.js"
import { getArticleHistory } from "../tools/article-history.js"
import { searchLaw } from "../tools/search.js"

const client = new LawApiClient({ apiKey: "fixture" })
const root = "https://www.law.go.kr/DRF/"
const acquire = vi.fn(async () => false)
const network = vi.fn(async (_url: string) => new Response("<LawSearch><totalCnt>0</totalCnt></LawSearch>"))
beforeEach(() => {
  vi.stubGlobal("fetch", network)
  setUpstreamPacer({ acquire })
})
afterEach(() => {
  setUpstreamPacer(undefined)
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it.each([
  "lawSearch.do?target=lsHstInf",
  "lawSearch.do?target=lsHstInf&regDt=",
  "lawSearch.do?target=lsHstInf&regDt=20260229",
  "lawSearch.do?target=lsJoHstInf&ID=123&fromRegDt=20260101",
  "lawSearch.do?target=lsJoHstInf&ID=123&fromRegDt=20260102&toRegDt=20260101",
  "lawSearch.do?target=lsJoHstInf&ID=123",
  "lawService.do?target=eflaw&MST=123",
  "lawService.do?target=eflaw&MST=123&efYd=20260431",
  "lawService.do?target=eflaw&ID=%20",
  "lawSearch.do?target=law&query=%00",
  "lawSearch.do?target=law&query=https%3A%2F%2Fexample.invalid",
  "lawSearch.do?target=law&query=abc%0D%0Adef",
  "lawSearch.do?target=law&OC=Basic%20fixture",
  "lawSearch.do?target=law&OC=fixture&OC=other",
  "lawSearch.do?target=law&page=1.5",
  "lawSearch.do?target=law&display=1500",
  "lawSearch.do?target=lsHistory&display=500&query=test",
])("stops an invalid request before pacing or sending %s", async path => {
  await expect(fetchWithRetry(root + path)).rejects.toMatchObject({ name: "AgencyInputError" })
  expect(acquire).not.toHaveBeenCalled()
  expect(network).not.toHaveBeenCalled()
})

it.each([
  "lawSearch.do?target=lsHstInf&regDt=20240229",
  "lawSearch.do?target=lsJoHstInf&ID=123&fromRegDt=20240101&toRegDt=20240229",
  "lawService.do?target=eflaw&ID=001656",
  "lawService.do?target=eflaw&MST=123&efYd=20241201",
  "lawService.do?target=law&MST=123",
  "lawSearch.do?target=eflaw&LID=123&nw=2&display=100",
  "lawSearch.do?target=prec&prncYd=20260101~20260201",
  "lawSearch.do?target=lsHistory&display=100&query=test",
  "lawSearch.do?target=law&query=개인정보보호법%20제3조",
])("keeps legitimate lookups %s", async path => {
  await fetchWithRetry(root + path)
  expect(network).toHaveBeenCalledTimes(1)
})

it("prevents blank search amplification even for the direct handler", async () => {
  const result = await searchLaw(client, { query: "   ", display: 20 })
  expect(network).not.toHaveBeenCalled()
  expect(result.content[0].text).toContain("INVALID_PARAMETER")
})

it("keeps explicit dates on article lookup and supplies both existing default boundaries", async () => {
  await getArticleHistory(client, { lawId: "001656", page: 1 })
  const params = new URL(network.mock.calls[0][0]).searchParams
  expect([params.get("fromRegDt"), params.get("toRegDt")]).toEqual(["19480101", "20991231"])
})
