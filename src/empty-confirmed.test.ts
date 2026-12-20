import { describe, expect, it } from "vitest"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"
import { registerTools } from "./tool-registry.js"
import type { LawApiClient } from "./lib/api-client.js"
import { parseSearchXML } from "./lib/xml-parser.js"

const zero = (root = "PrecSearch") => `<${root}><totalCnt>0</totalCnt><page>1</page></${root}>`

describe("emptyConfirmed is additive and conservative", () => {
  it.each([
    "", "<Wrong><totalCnt>0</totalCnt><page>1</page></Wrong>",
    "<PrecSearch><page>1</page></PrecSearch>",
    zero().replace("<page>1</page>", ""),
    zero().replace("<page>1</page>", "<page>2</page>"),
    zero().replace("<totalCnt>0</totalCnt>", "<totalCnt>0oops</totalCnt>"),
    zero().replace("<totalCnt>0</totalCnt>", "<totalCnt><unexpected>0</unexpected></totalCnt>"),
    zero().replace("<totalCnt>0</totalCnt>", "<totalCnt>0</totalCnt><totalCnt>7</totalCnt>"),
    zero().replace("</PrecSearch>", "<prec/></PrecSearch>"),
    zero().replace("</PrecSearch>", "<broken></PrecSearch>"),
    `<wrapper>${zero()}</wrapper>`,
  ])("does not confirm incomplete or inconsistent XML: %s", xml => {
    expect(parseSearchXML(xml, "PrecSearch", "prec", c => c).emptyConfirmed).toBeUndefined()
  })

  async function call(domain: string, body: string | (() => string), options: Record<string, unknown> = {}) {
    const server = new Server({ name: "test", version: "1" }, { capabilities: { tools: {} } })
    registerTools(server, { fetchApi: async () => typeof body === "function" ? body() : body } as LawApiClient)
    const client = new Client({ name: "test", version: "1" })
    const [a, b] = InMemoryTransport.createLinkedPair()
    await Promise.all([server.connect(a), client.connect(b)])
    try {
      const { page, ...extra } = options
      return await client.callTool({ name: "search_decisions", arguments: { domain, query: "fixture", page, options: extra } })
    } finally {
      await client.close()
      await server.close()
    }
  }

  it.each([
    ["precedent", "PrecSearch"], ["interpretation", "Expc"], ["tax_tribunal", "Decc"],
    ["admin_appeal", "Decc"], ["constitutional", "DetcSearch"],
    ["appeal_review", "Decc"], ["acr_special", "Decc"],
  ])("preserves the legacy error and exposes the marker over MCP: %s", async (domain, root) => {
    const result = await call(domain, zero(root))
    expect(result.isError).toBe(true)
    expect(result._meta).toEqual({ emptyConfirmed: true })
    expect(JSON.stringify(result.content)).toContain("[NOT_FOUND]")
  })

  it("does not confirm the existing missing-root/count NOT_FOUND paths", async () => {
    for (const body of ["<wrong/>", "<PrecSearch><page>1</page></PrecSearch>"]) {
      expect((await call("precedent", body))._meta).toBeUndefined()
    }
  })

  it("does not confirm a later requested page even if the source repeats page 1", async () => {
    expect((await call("precedent", zero(), { page: 2 }))._meta).toBeUndefined()
    expect((await call("interpretation", zero("Expc"), { page: 2 }))._meta).toBeUndefined()
  })

  it("does not confirm incomplete candidate scans or a failed fallback", async () => {
    const partial = "<PrecSearch><totalCnt>10</totalCnt><page>1</page></PrecSearch>"
    expect((await call("precedent", partial, { caseNumber: "80다7" }))._meta).toBeUndefined()
    let calls = 0
    expect((await call("precedent", () => ++calls === 1 ? zero() : "<wrong/>"))._meta).toBeUndefined()
    expect(calls).toBeGreaterThan(1)
  })

  it("does not confirm upstream errors", async () => {
    expect((await call("precedent", () => { throw new Error("upstream unavailable") }))._meta).toBeUndefined()
  })
})
