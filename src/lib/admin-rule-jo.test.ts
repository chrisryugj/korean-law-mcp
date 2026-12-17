import { describe, expect, it } from "vitest"
import { normalizeAdminJo } from "./admin-rule-jo.js"

describe("normalizeAdminJo clause tail stripping", () => {
  it("preserves branch digits when space-separated clause numbers follow", () => {
    expect(normalizeAdminJo("제10조의2 1항")).toEqual(["10의2"])
    expect(normalizeAdminJo("제9-5조의2 3항")).toEqual(["9-5의2"])
    expect(normalizeAdminJo("제9-5 1항")).toEqual(["9-5", "9의5"])
    expect(normalizeAdminJo("제10조의2 제1항 제2호")).toEqual(["10의2"])
  })

  it("keeps compact clause tail handling working", () => {
    expect(normalizeAdminJo("제9-5조제3항")).toEqual(["9-5", "9의5"])
    expect(normalizeAdminJo("제10조1항")).toEqual(["10"])
  })
})
