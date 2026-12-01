import { describe, expect, it } from "vitest"
import { heavyCallLine, heavyThresholdMb, toolCallNames } from "./heavy-call-log.js"

const MB = 1048576

describe("heavy-call-log", () => {
  it("tools/call 이름만 모으고 execute_tool 은 안쪽 이름까지", () => {
    const body = [
      { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_annexes", arguments: { lawName: "개인 정보" } } },
      { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "execute_tool", arguments: { tool_name: "get_annex\nfake", params: {} } } },
      { jsonrpc: "2.0", id: 3, method: "tools/list" },
    ]
    expect(toolCallNames(body)).toEqual(["get_annexes", "execute_tool>get_annex?fake"])
  })

  it("문턱 아래는 null, 넘으면 증가량·도구 이름 한 줄 (인자 값은 없음)", () => {
    const body = { method: "tools/call", params: { name: "get_annexes", arguments: { lawName: "비밀값" } } }
    expect(heavyCallLine(500 * MB, 540 * MB, 10, body, 64)).toBeNull()
    const line = heavyCallLine(504 * MB, 850 * MB, 4200, body, 64)
    expect(line).toBe("[heavy] rss +346MB → 850MB ms=4200 tools=get_annexes")
    expect(line).not.toContain("비밀값")
    expect(heavyCallLine(0, 900 * MB, 1, body, 0)).toBeNull()
  })

  it("MCP_HEAVY_RSS_MB 기본 64, 0 은 끔, 잘못된 값은 기본", () => {
    expect(heavyThresholdMb({})).toBe(64)
    expect(heavyThresholdMb({ MCP_HEAVY_RSS_MB: "0" })).toBe(0)
    expect(heavyThresholdMb({ MCP_HEAVY_RSS_MB: "abc" })).toBe(64)
  })
})
