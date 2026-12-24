import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const read = (path: string) => readFileSync(new URL("../../" + path, import.meta.url), "utf8")
const marketplace = JSON.parse(read(".claude-plugin/marketplace.json")).plugins
const entry = marketplace.find((plugin: { name: string }) => plugin.name === "korean-law")
const dir = entry.source.path
const manifest = JSON.parse(read(dir + "/.claude-plugin/plugin.json"))
const skillPath = dir + "/skills/korean-law/SKILL.md"
const guidePath = dir + "/README.md"

describe("Claude directory guidance", () => {
  it.each(["README.md", "README-EN.md", guidePath, skillPath])(
    "%s keeps permission prompts available", path => {
      const text = read(path).replace(/[*_]/g, " ")
      expect(text).not.toMatch(/always\s+allow|allow\s+(all|every)\s+tools?|항상\s*허용|모든\s*도구.{0,24}허용|^allowed-tools:/im)
      expect(text).toMatch(/권한 요청|permission prompt/i)
    },
  )

  it("keeps the notice visible in the marketplace and submitted plugin", () => {
    expect(manifest.documentationUrl).toBe(manifest.repository + "/blob/main/" + guidePath)
    expect(entry.description).toBe(manifest.description)
    for (const text of [manifest.description, read(guidePath), read(skillPath)]) {
      expect(text).toContain("법률 자문이 아닙니다")
      expect(text).toMatch(/not professional legal advice/i)
    }
  })

  it("explains the limits in both linked guides", () => {
    expect(read("README.md")).toContain("법률 자문이 아닙니다")
    expect(read("README-EN.md")).toMatch(/not professional legal advice/i)
  })
})

it("uses only the declared hosted connector in the submitted plugin", () => {
  expect(manifest.mcpServers).toEqual({ "korean-law": { type: "http", url: "https://mcp.gomdori.app/law" } })
  expect(entry.homepage).toBe(manifest.documentationUrl)
  expect(manifest.homepage).toBe(manifest.documentationUrl)
  for (const path of [guidePath, skillPath]) {
    expect(read(path)).not.toMatch(/\bnpx\b|mcp-remote|mcpServers|claude\s+mcp\s+add|\?oc=/i)
  }
})
