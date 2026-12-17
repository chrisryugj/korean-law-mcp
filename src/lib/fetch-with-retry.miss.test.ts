import { afterEach, describe, expect, it } from "vitest"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { UpstreamRecordMissingError } from "./upstream-miss.js"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("fetchWithRetry singleRecordLookup final attempt miss confirmation", () => {
  it("throws UpstreamRecordMissingError when empty 200 confirms miss on final attempt after 503s", async () => {
    const responses = [
      new Response("unavailable", { status: 503 }),
      new Response("unavailable", { status: 503 }),
      new Response("", { status: 200 }),
      new Response("", { status: 200 }),
    ]
    let calls = 0
    globalThis.fetch = (async () => responses[calls++]) as typeof fetch

    await expect(
      fetchWithRetry("https://example.test/lawService.do?ID=1", {
        retries: 3,
        retryDelay: 1,
        singleRecordLookup: true,
      })
    ).rejects.toBeInstanceOf(UpstreamRecordMissingError)
    expect(calls).toBe(4)
  })

  it("throws UpstreamRecordMissingError with retries=1 when both attempts return empty 200", async () => {
    const responses = [
      new Response("", { status: 200 }),
      new Response("", { status: 200 }),
    ]
    let calls = 0
    globalThis.fetch = (async () => responses[calls++]) as typeof fetch

    await expect(
      fetchWithRetry("https://example.test/lawService.do?ID=2", {
        retries: 1,
        retryDelay: 1,
        singleRecordLookup: true,
      })
    ).rejects.toBeInstanceOf(UpstreamRecordMissingError)
    expect(calls).toBe(2)
  })

  it("returns the response when the final confirmation attempt recovers with a valid body", async () => {
    const responses = [
      new Response("unavailable", { status: 503 }),
      new Response("unavailable", { status: 503 }),
      new Response("", { status: 200 }),
      new Response("<ok/>", { status: 200 }),
    ]
    let calls = 0
    globalThis.fetch = (async () => responses[calls++]) as typeof fetch

    const res = await fetchWithRetry("https://example.test/lawService.do?ID=3", {
      retries: 3,
      retryDelay: 1,
      singleRecordLookup: true,
    })
    expect(await res.text()).toBe("<ok/>")
    expect(calls).toBe(4)
  })
})
