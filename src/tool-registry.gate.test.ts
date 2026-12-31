/**
 * tool-registry 최종 게이트 회귀 (2026-09-23 리뷰 C4·C5)
 *
 * - C4: 인자 문자열 길이 상한. 스키마에 .max() 가 없던 인자가 정규식 백트래킹으로 이벤트 루프를 멈췄다.
 * - C5: 도구 출력의 API 키 마스킹. 법제처 상세링크에 실려 온 OC 가 사용자에게 그대로 나갔다.
 */
import { describe, it, expect, beforeEach, vi } from "vitest"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { z } from "zod"
import { registerTools, findOversizedArg, allTools, MAX_ARG_CHARS, MAX_SHORT_ARG_CHARS, MAX_TEXT_ARG_CHARS } from "./tool-registry.js"
import { SERVER_INSTRUCTIONS } from "./lib/tool-profiles.js"
import { maskKeysInText } from "./lib/fetch-with-retry.js"
import { lawCache } from "./lib/cache.js"
import type { LawApiClient } from "./lib/api-client.js"
import { verifyCitations } from "./tools/verify-citations.js"

async function connect(apiClient: Partial<LawApiClient>) {
  const server = new Server({ name: "t", version: "1" }, { capabilities: { tools: {} } })
  registerTools(server, apiClient as LawApiClient)
  const [a, b] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "c", version: "1" })
  await Promise.all([server.connect(a), client.connect(b)])
  return client
}

const textOf = (r: unknown) => (r as { content: Array<{ text: string }> }).content[0].text

beforeEach(() => lawCache.clear())

describe("findOversizedArg", () => {
  it("일반 문자열 인자는 2천 자, text 는 5만 자까지 받는다", () => {
    expect(findOversizedArg({ query: "가".repeat(MAX_ARG_CHARS) })).toBeNull()
    expect(findOversizedArg({ query: "가".repeat(MAX_ARG_CHARS + 1) })).toContain("query")
    expect(findOversizedArg({ text: "가".repeat(MAX_TEXT_ARG_CHARS) })).toBeNull()
    expect(findOversizedArg({ text: "가".repeat(MAX_TEXT_ARG_CHARS + 1) })).toContain("text")
  })

  it("조문·별표 번호류는 100자까지만 받는다 (buildJO 숫자열 백트래킹 차단)", () => {
    expect(findOversizedArg({ jo: "제38조의2" })).toBeNull()
    expect(findOversizedArg({ jo: "제" + "1".repeat(MAX_SHORT_ARG_CHARS) + "조" })).toContain("jo")
    expect(findOversizedArg({ articles: ["제1조", "제" + "1".repeat(200) + "조"] })).toContain("articles")
  })

  it("execute_tool 의 params 처럼 중첩된 인자와 배열도 본다", () => {
    expect(findOversizedArg({ tool: "get_annexes", params: { lawName: " ".repeat(100_000) } })).toContain("lawName")
    expect(findOversizedArg({ tool: "get_law_text", params: { jo: "1".repeat(500) } })).toContain("jo")
  })
})

describe("maskKeysInText", () => {
  it("상세링크의 OC 를 가린다 (?OC=, &amp;OC=, &oc= 모두)", () => {
    expect(maskKeysInText("링크: /DRF/lawService.do?OC=ryuseungin&amp;target=prec&amp;ID=1"))
      .toBe("링크: /DRF/lawService.do?OC=***&amp;target=prec&amp;ID=1")
    expect(maskKeysInText("x?target=prec&amp;OC=secret1&amp;ID=2")).toBe("x?target=prec&amp;OC=***&amp;ID=2")
    expect(maskKeysInText("a&oc=secret2")).toBe("a&oc=***")
  })

  it("키 값만 가리고 뒤 문자열은 남긴다", () => {
    expect(maskKeysInText("…&amp;OC=abc)입니다. 다음")).toBe("…&amp;OC=***)입니다. 다음")
    expect(maskKeysInText("(oc=3) 참고")).toBe("(oc=***) 참고")
  })

  it("단어 안의 oc= 는 건드리지 않는다", () => {
    expect(maskKeysInText("DOC=1 protocol=2")).toBe("DOC=1 protocol=2")
  })

  it("알려진 키 값은 형태와 무관하게 지운다 (8자 미만은 오탐 방지로 제외)", () => {
    expect(maskKeysInText('{"key":"serverkey99"}', ["serverkey99"])).toBe('{"key":"***"}')
    expect(maskKeysInText("민법 제1조", ["민법"])).toBe("민법 제1조")
  })
})

describe("registerTools 게이트 배선", () => {
  it("잘못된 인용을 찾은 결과는 오류가 아니다: 라벨과 경고문으로 알린다", async () => {
    const text = "대법원 2099다99999 판결"
    for (const call of [
      { name: "verify_citations", arguments: { text } },
      { name: "legal_analysis", arguments: { mode: "verify_citations", text } },
      { name: "execute_tool", arguments: { tool_name: "verify_citations", params: { text } } },
    ]) {
      const client = await connect({})
      const r = await client.callTool(call)
      expect(textOf(r)).toMatch(/^\[HALLUCINATION_DETECTED\]/)
      expect(textOf(r)).toContain("절대로 \"검증 완료\"로 답변하지 마세요")
      expect(r.isError).toBeFalsy()
    }
    // CLI 종료 코드가 쓰는 핸들러의 값은 그대로다
    expect((await verifyCitations({} as LawApiClient, { text })).isError).toBe(true)
  })

  it("상한을 넘는 인자는 도구를 부르지 않고 INVALID_PARAMETER 로 돌려준다", async () => {
    let called = 0
    const client = await connect({ getLawText: async () => { called++; return "{}" } })
    const r = await client.callTool({ name: "get_law_text", arguments: { mst: "1".repeat(MAX_ARG_CHARS + 1) } })
    expect(r.isError).toBe(true)
    expect(textOf(r)).toContain("[INVALID_PARAMETER]")
    expect(called).toBe(0)
  })

  it("도구 출력에 실린 OC 를 가려서 내보낸다", async () => {
    const body = JSON.stringify({
      법령: {
        기본정보: { 법령명_한글: "테스트법" },
        조문: { 조문단위: [{ 조문여부: "조문", 조문번호: "1", 조문내용: "제1조 링크 /DRF/lawService.do?OC=leakedkey1&amp;ID=9" }] },
      },
    })
    const client = await connect({ getLawText: async () => body })
    const r = await client.callTool({ name: "get_law_text", arguments: { mst: "1", jo: "제1조" } })
    expect(textOf(r)).toContain("OC=***")
    expect(textOf(r)).not.toContain("leakedkey1")
  })

  it("tools/list 는 호출마다 같은 목록을 준다 (첫 요청에 한 번 만들어 재사용)", async () => {
    const client = await connect({})
    const first = await client.listTools()
    const second = await client.listTools()
    expect(first.tools.length).toBe(10)
    expect(second).toEqual(first)
  })
})

describe("tools/list 도구 제목", () => {
  it("노출 도구마다 title 과 annotations.title 이 있다 (Claude 커넥터 디렉터리 요건)", async () => {
    const client = await connect({})
    const { tools } = await client.listTools()
    const titles = tools.map(t => t.title)
    expect(tools.length).toBeGreaterThan(0)
    for (const t of tools) {
      expect(t.title, t.name).toBeTruthy()
      expect(t.annotations?.title, t.name).toBe(t.title)
      expect(t.annotations?.readOnlyHint, t.name).toBe(true)
    }
    expect(new Set(titles).size).toBe(titles.length)
  })
})

describe("도구 설명에 다른 도구 안내 없음 (커넥터 디렉터리 정책)", () => {
  it("노출 도구의 설명·인자 설명이 다른 도구 이름을 부르지 않는다", async () => {
    const client = await connect({})
    const { tools } = await client.listTools()
    const names = allTools.map(t => t.name)
    for (const t of tools) {
      const params = Object.values((t.inputSchema.properties ?? {}) as Record<string, { description?: string; enum?: string[] }>)
      const texts = [t.description ?? "", ...params.map(p => p.description ?? "")]
      // legal_analysis 의 mode 값(verify_citations 등)처럼 자기 인자 값과 같은 이름은 다른 도구 안내가 아니다
      const ownValues = new Set(params.flatMap(p => p.enum ?? []))
      for (const other of names.filter(n => n !== t.name && !ownValues.has(n))) {
        for (const text of texts) expect(text.includes(other), `${t.name} → ${other}`).toBe(false)
      }
    }
  })

  it("claude.ai 도구 검색 낱말: 사용자가 쓰는 '신구조문대비표'가 노출 설명에 그대로 있다(4.15.17 시연에서 검색 0건)", async () => {
    const client = await connect({})
    const { tools } = await client.listTools()
    const la = tools.find(t => t.name === "legal_analysis")!
    expect(la.description).toContain("신구조문대비표")
    expect(la.title).toContain("신구조문대비표")
  })

  it("생활법령 질문에서는 개인정보를 빼라고 안내한다", () => {
    const tool = allTools.find(t => t.name === "search_life_law")!
    for (const text of [SERVER_INSTRUCTIONS, tool.description, JSON.stringify(z.toJSONSchema(tool.schema as z.ZodType))]) {
      expect(text).toMatch(/개인정보(?:를 뺀 질문|는 빼고|는 뺀다)/)
      expect(text).not.toMatch(/질문 원문|질문을 그대로/)
    }
  })

  it("파일 저장 인자와 안내는 로컬 실행의 목록에만 나온다", async () => {
    const find = async (load: () => Promise<typeof import("./tool-registry.js")>) => {
      const { registerTools: register } = await load()
      const server = new Server({ name: "test", version: "1" }, { capabilities: { tools: {} } })
      register(server, {} as LawApiClient)
      const [a, b] = InMemoryTransport.createLinkedPair()
      const client = new Client({ name: "test", version: "1" })
      await Promise.all([server.connect(a), client.connect(b)])
      try {
        return (await client.listTools()).tools.find(t => t.name === "legal_analysis")!
      } finally {
        await client.close()
      }
    }
    const remote = await find(async () => ({ registerTools }) as typeof import("./tool-registry.js"))
    expect(remote.inputSchema.properties).not.toHaveProperty("outputPath")
    expect(remote.description).not.toContain("outputPath")
    // 목록은 처음 만든 것을 다시 쓰므로 로컬 실행은 새로 불러온 모듈로 본다
    vi.resetModules()
    const local = await find(async () => {
      const { enableAmendmentFileOutput } = await import("./tools/amendment-table.js")
      enableAmendmentFileOutput()
      return import("./tool-registry.js")
    })
    expect(local.inputSchema.properties).toHaveProperty("outputPath")
    expect(local.description).toContain("로컬 실행에서는 outputPath 로 한글(.hwpx) 저장")
  })

  it("도구 사이 안내는 서버 안내문(instructions)에 있다", () => {
    for (const hint of ["search_law_bulk", "applicable_law", "discover_tools", "execute_tool", "get_law_text"]) {
      expect(SERVER_INSTRUCTIONS).toContain(hint)
    }
  })
})

describe("public directory tools", () => {
  it("publishes individual operations and rejects unlisted tools and parameters", async () => {
    const server = new Server({ name: "test", version: "1" }, { capabilities: { tools: {} } })
    registerTools(server, {} as LawApiClient, undefined, "directory")
    const [a, b] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: "test", version: "1" })
    await Promise.all([server.connect(a), client.connect(b)])
    try {
      const { tools } = await client.listTools()
      const names = tools.map(t => t.name)
      for (const name of ["search_law_bulk", "compare_old_new", "search_ordinance",
        "search_constitutional_decisions", "get_constitutional_decision_text", "search_legal_terms",
        "get_legal_term_detail", "search_precedents", "summarize_precedent",
        "search_tax_tribunal_decisions", "search_english_law", "applicable_law", "cite_check", "verify_citations"]) {
        expect(names).toContain(name)
      }
      const internal = ["discover_tools", "execute_tool", "legal_analysis", "legal_research"]
      expect(names.sort()).toEqual(allTools.map(t => t.name).filter(n => !internal.includes(n)).sort())
      for (const t of tools) {
        expect(t.title).toBeTruthy()
        expect(t.inputSchema.properties).not.toHaveProperty("outputPath")
        expect(t.description).not.toContain("outputPath")
        expect(t.description).toBeTruthy()
        expect(t.inputSchema.properties).not.toHaveProperty("apiKey")
        expect(t.annotations).toMatchObject({ readOnlyHint: true, destructiveHint: false, openWorldHint: !["parse_jo_code", "get_external_links", "analyze_document"].includes(t.name) })
      }
      const search = tools.find(t => t.name === "advanced_search")!
      expect(search.inputSchema.properties).not.toHaveProperty("org")
      expect(search.description).toContain("공포일")
      expect(tools.find(t => t.name === "get_delegated_laws")!.inputSchema.properties).not.toHaveProperty("display")
      for (const name of ["chain_document_review", "analyze_document"]) {
        expect(tools.find(t => t.name === name)!.description).toContain("규칙")
      }
      const save = await client.callTool({ name: "amendment_table", arguments: { outputPath: "x.hwpx" } })
      expect(textOf(save)).toContain("Unexpected argument")
      const nested = await client.callTool({ name: "search_decisions", arguments: { domain: "precedent", options: { apiKey: "example" } } })
      expect(nested.isError).toBe(true)
      const local = await client.callTool({ name: "analyze_document", arguments: { text: "제1조 발주기관은 계약 기간을 연장할 수 있다. 제2조 계약은 서면으로 한다." } })
      expect(local.isError).not.toBe(true)
      expect(textOf(local)).toContain("chain_document_review(")
      expect(textOf(local)).not.toContain("legal_research(")
      expect(JSON.stringify(tools)).not.toMatch(/\b(?:execute_tool|legal_research|legal_analysis|discover_tools)\b/)
      for (const name of internal) {
        expect(names).not.toContain(name)
        expect(textOf(await client.callTool({ name, arguments: {} }))).toContain("Unknown tool")
      }
      for (const extra of [{ apiKey: "example" }, { tool_name: "search_law" }]) {
        const result = await client.callTool({ name: "search_law", arguments: { query: "민법", ...extra } })
        expect(textOf(result)).toContain("Unexpected argument")
      }
      const standard = await connect({})
      expect((await standard.listTools()).tools).toHaveLength(10)
      await standard.close()
    } finally {
      await client.close()
    }
  })
})

it("rejects malformed dates and pagination before dispatch, including execute_tool", async () => {
  const client = await connect({})
  try {
    for (const args of [
      { name: "get_law_history", arguments: { regDt: "20260231" } },
      { name: "get_law_text", arguments: { lawId: "   " } },
      { name: "search_law", arguments: { query: "민법", page: 1.5 } },
      { name: "search_law", arguments: { query: "민법", display: 1500 } },
      { name: "search_admin_rule", arguments: { query: "훈령", display: -1 } },
      { name: "get_article_history", arguments: { lawName: "민법", fromRegDt: "20260202" } },
      { name: "execute_tool", arguments: { tool_name: "get_law_history", params: { regDt: " " } } },
    ]) {
      const result = await client.callTool(args)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain("INVALID_PARAMETER")
    }
  } finally {
    await client.close()
  }
})
