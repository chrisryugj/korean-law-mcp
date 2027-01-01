import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { executeTool, setAllToolsRef } from "./meta-tools.js"
import { allTools } from "../tool-registry.js"

/** 숨은 도구는 이름과 설명만 보인다. Claude 가 인자 이름을 짐작해 보낸 호출이 어떻게 되는지 본다 */
const handler = vi.fn(async (_client: unknown, input: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(input) }] }))
const run = async (tool_name: string, params: Record<string, unknown>) => {
  const result = await executeTool({} as never, { tool_name, params })
  return { text: result.content.map(c => c.text).join("\n"), isError: result.isError }
}
const call = (schema: z.ZodType, params: Record<string, unknown>) => {
  setAllToolsRef([{ name: "sample", description: "", schema, handler }] as never)
  return run("sample", params)
}
afterEach(() => { handler.mockClear(); setAllToolsRef(allTools) })

const life = z.object({ question: z.string().min(1), keywords: z.array(z.string()).optional(), maxItems: z.number().default(3) })

describe("execute_tool 인자 이름", () => {
  it("검색어를 query 로 보내면 그 도구가 쓰는 검색어 이름으로 받는다", async () => {
    expect((await call(life, { query: "층간소음이 심할 때", keywords: ["층간소음"] })).isError).toBeFalsy()
    expect(handler).toHaveBeenLastCalledWith(expect.anything(), { question: "층간소음이 심할 때", keywords: ["층간소음"], maxItems: 3 })
  })

  it("이름이 맞는 호출은 모르는 인자가 섞여도 전과 같다", async () => {
    await call(life, { question: "임금 체불", query: "월급" })
    expect(handler).toHaveBeenLastCalledWith(expect.anything(), { question: "임금 체불", maxItems: 3 })
  })

  it("식별값 자리이거나 빠진 인자가 둘이면 짐작으로 채우지 않는다", async () => {
    expect((await call(z.object({ id: z.string() }), { query: "연차휴가" })).isError).toBe(true)
    expect((await call(z.object({ term: z.string(), lawName: z.string() }), { query: "임대차" })).isError).toBe(true)
    expect((await call(life, { query: 3 })).isError).toBe(true)
    expect(handler).not.toHaveBeenCalled()
  })

  it("틀린 호출에는 받는 인자 이름을 알려 주고, 보낸 값은 다시 적지 않는다", async () => {
    const r = await call(z.object({ id: z.string(), full: z.boolean().optional(), apiKey: z.string().optional() }), { query: "홍길동 사건" })
    expect(r.text).toMatch(/^\[INVALID_PARAMETER\] id: [^]*\n이 도구가 받는 인자: id\(필수\), full$/)
    expect(r.text).not.toContain("홍길동")
  })

  it("실제 도구 가운데 query 를 다른 이름으로 옮겨 받는 것은 정해진 목록뿐이다", async () => {
    setAllToolsRef(allTools.map(t => ({ ...t, handler })) as never)
    const moved: string[] = []
    for (const t of allTools.filter(t => t.schema instanceof z.ZodObject && !("query" in t.schema.shape))) {
      const filled = { query: "임대차", date: "20230510", jo: "제1조" }
      if ((await run(t.name, filled)).text.match(/"(?:question|term|partial|dailyTerm|legalTerm|lawName)":"임대차"/)) moved.push(t.name)
    }
    expect(moved.sort()).toEqual([
      "applicable_law", "explain_legal_term", "get_daily_to_legal", "get_legal_to_daily", "get_term_articles",
      "impact_map", "search_historical_law", "search_life_law", "suggest_law_names",
    ])
  })
})
