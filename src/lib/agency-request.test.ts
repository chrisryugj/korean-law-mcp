import { afterEach, expect, it, vi } from "vitest"
import { LawApiClient } from "./api-client.js"
import { fetchWithRetry } from "./fetch-with-retry.js"

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it("sends explicit DRF fields with a current UTC request date for every attempt", async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 24) })
  const seen: Array<{ url: URL; headers: Headers; expected: string }> = []
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    seen.push({ url: new URL(url), headers: new Headers(options.headers), expected: new Date().toUTCString() })
    return seen.length === 1 ? new Response("busy", { status: 503, headers: { "Retry-After": "2" } })
      : new Response("<LawSearch><totalCnt>1</totalCnt></LawSearch>")
  })
  const client = new LawApiClient({ apiKey: "fixture" })
  const read = client.fetchApi({ endpoint: "lawSearch.do", target: "prec", extraParams: { query: "민법" } })
  await vi.advanceTimersByTimeAsync(3500)
  await read
  expect(seen.length).toBe(2)
  for (const { url, headers, expected } of seen) {
    for (const [key, value] of [["type", "XML"], ["OC", "fixture"], ["target", "prec"]]) {
      expect(url.searchParams.getAll(key)).toEqual([value])
    }
    expect(headers.get("date")).toBe(expected)
    expect(headers.get("accept")).toContain("xml")
    expect(headers.has("user-agent")).toBe(true)
    expect(headers.has("referer")).toBe(true)
  }
  expect(seen[0].expected).not.toBe(seen[1].expected)
})

it("preserves explicit types and caller Accept and scopes dates to the agency", async () => {
  const seen: Headers[] = []
  vi.stubGlobal("fetch", async (_url: string, options: RequestInit) => {
    seen.push(new Headers(options.headers))
    return new Response('{"ok":true}')
  })
  const client = new LawApiClient({ apiKey: "fixture" })
  await client.fetchApi({ endpoint: "lawService.do", target: "law", type: "JSON", extraParams: { MST: "1" } })
  await fetchWithRetry("https://www.law.go.kr/DRF/lawSearch.do?target=prec&type=XML", { headers: { accept: "custom" } })
  await fetchWithRetry("https://example.invalid/resource")
  await client.fetchApi({ endpoint: "lawSearch.do", target: "lsHistory", type: "HTML", extraParams: { query: "민법" } })
  expect(seen[3].get("accept")).toContain("html")
  expect(seen[0].get("accept")).toContain("json")
  expect(seen[1].get("accept")).toBe("custom")
  expect(seen[2].has("date")).toBe(false)
})

it("prevents a second target or type overriding the declared request fields", async () => {
  const fetch = vi.fn(async () => new Response("<data/>"))
  vi.stubGlobal("fetch", fetch)
  const client = new LawApiClient({ apiKey: "fixture" })
  for (const key of ["target", "type", "OC", "TYPE", "oc"]) {
    await expect(client.fetchApi({ endpoint: "lawSearch.do", target: "prec", extraParams: { [key]: "other" } }))
      .rejects.toMatchObject({ name: "AgencyInputError" })
  }
  await expect(client.fetchApi({ endpoint: "lawSearch.do", target: " " }))
    .rejects.toMatchObject({ name: "AgencyInputError" })
  expect(fetch).not.toHaveBeenCalled()
})
