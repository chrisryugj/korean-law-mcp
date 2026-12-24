import { expect, it } from "vitest"
import { lawCache } from "./cache.js"
import { RequestExecutionBudget, DEFAULT_EXECUTION_LIMITS } from "./execution-limits.js"
import { runWithRequestContext } from "./session-state.js"

it("credits a real cache hit only when no upstream call was made", () => {
  const budget = new RequestExecutionBudget(DEFAULT_EXECUTION_LIMITS)
  runWithRequestContext({ budget }, () => {
    lawCache.get("missing")
    expect(budget.cacheOnly()).toBe(false)
    lawCache.set("key", "record")
    lawCache.get("key")
    expect(budget.cacheOnly()).toBe(true)
    budget.consumeUpstreamRequest()
    expect(budget.cacheOnly()).toBe(false)
    lawCache.clear()
  })
})
