import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"

const read = (path: string) => readFileSync(new URL("../../" + path, import.meta.url), "utf8")
const marketplace = JSON.parse(read(".claude-plugin/marketplace.json")).plugins
const entry = marketplace.find((plugin: { name: string }) => plugin.name === "korean-law")
const dir = entry.source.path
const manifest = JSON.parse(read(dir + "/.claude-plugin/plugin.json"))
const skillPath = dir + "/skills/korean-law/SKILL.md"
const guidePath = dir + "/README.md"
const repo = entry.source.url.replace(/\.git$/, "")

describe("Claude directory guidance", () => {
  it.each(["README.md", "README-EN.md", guidePath, skillPath])(
    "%s keeps permission prompts available", path => {
      const text = read(path).replace(/[*_]/g, " ")
      expect(text).not.toMatch(/always\s+allow|allow\s+(all|every)\s+tools?|항상\s*허용|모든\s*도구.{0,24}허용|^allowed-tools:/im)
      expect(text).toMatch(/권한 요청|permission prompt/i)
    },
  )

  it("keeps the notice visible in the marketplace and submitted plugin", () => {
    expect(manifest.documentationUrl).toBe(repo + "/blob/main/" + guidePath)
    expect(manifest.repository).toBe(repo + "/tree/main/" + dir)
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

describe("Claude directory guide", () => {
  const [korean, english] = read(guidePath).split(/\r?\n## English\r?\n/)

  it("leaves install steps to the main README and keeps commands out of the submitted text", () => {
    for (const path of ["README.md", "README-EN.md"]) expect(read(path)).toContain("/plugin install " + entry.name + "@")
    for (const path of [guidePath, skillPath]) {
      expect(read(path)).not.toMatch(/```|\/plugin\b|\binstall|\bnpm\b|\bcurl\b|\.mcp\.json|\.env\b|\$[A-Z_]{2,}/i)
    }
  })

  it("names every tool the skill calls and says that they only read", () => {
    const tools = new Set([...read(skillPath).matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(m => m[1])
      .filter(name => !["verify_citations", "cite_check", "applicable_law", "impact_map"].includes(name)))
    expect(tools.size).toBe(10)
    for (const part of [korean, english]) for (const tool of tools) expect(part).toContain("`" + tool + "`")
    expect(korean).toContain("모든 도구는 공개 자료를 읽기만 합니다")
    expect(english).toContain("Every tool only reads public sources")
  })

  it("offers three examples and troubleshooting", () => {
    expect((korean.match(/^- ".+"$/gm) ?? []).length).toBeGreaterThanOrEqual(3)
    expect((english.match(/^- ".+"$/gm) ?? []).length).toBeGreaterThanOrEqual(3)
    expect(korean).toMatch(/^## 문제가 생기면$/m)
    expect(english).toMatch(/^### Troubleshooting$/m)
  })

  it("discloses where queries go and links the privacy policy in both languages", () => {
    for (const part of [korean, english]) {
      for (const fact of [manifest.mcpServers["korean-law"].url, "law.go.kr", "taxlaw.nts.go.kr", "open.easylaw.go.kr", manifest.privacyPolicyUrl]) {
        expect(part).toContain(fact)
      }
    }
  })

  it("keeps the disclosed hosts in step with the request code", () => {
    const hosts = ["src/tools/precedents.ts", "src/lib/easylaw-client.ts"]
      .flatMap(path => [...read(path).matchAll(/https:\/\/((?:taxlaw|open)\.[a-z.]+\.kr)/g)].map(m => m[1]))
    for (const host of new Set(hosts)) expect(korean).toContain(host)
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
