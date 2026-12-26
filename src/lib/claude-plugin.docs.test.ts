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
      .filter(name => !["verify_citations", "cite_check", "applicable_law", "impact_map", "amendment_table"].includes(name)))
    expect(tools.size).toBe(10)
    for (const part of [korean, english]) for (const tool of tools) expect(part).toContain("`" + tool + "`")
    expect(korean).toContain("모든 도구는 공개 자료와 사용자가 보낸 글을 읽기만 합니다")
    expect(english).toContain("Every tool only reads public sources and the text you send")
  })

  it("describes contract flags, dispute research and amendment tables where the tools offer them", () => {
    const row = (part: string, tool: string) => part.split(/\r?\n/).find(line => line.startsWith("|") && line.includes("`" + tool + "`"))
    expect(row(korean, "legal_research")).toMatch(/불복·소송.*계약서/)
    expect(row(korean, "legal_analysis")).toContain("신구조문대비표")
    expect(row(english, "legal_research")).toMatch(/dispute.*contract/)
    expect(row(english, "legal_analysis")).toContain("draft amendment")
    // 보내는 내용에도 계약서와 개정안이 들어 있다
    expect(korean).toMatch(/전송됩니다\..*계약서와 약관, 개정안 조문/)
    expect(english).toMatch(/a contract or terms, or draft amendment articles/)
    // 스킬이 답변의 인용을 verify_citations 로 확인하게 하므로 Claude 가 쓴 문장도 서버로 간다
    expect(korean).toMatch(/전송됩니다\..*Claude가 자기 답변의 인용을 확인할 때는.*문장도 전송됩니다/)
    expect(english).toMatch(/checks the citations in its own answer, it also sends the sentences/)
    expect(read(skillPath)).toMatch(/verify_citations"\)`로 .*인용이 든 문장만 보내고/)
    // legal_research 는 질문을 그대로 검색에 쓰기도 한다. 국세법령정보시스템에는 문서 번호만 간다
    expect(korean.match(/질문이나 검색어, 법령 이름, 조문 번호, 사건번호, 날짜/g)).toHaveLength(2)
    expect(english.match(/your question or search terms, statute names, article numbers, case numbers/g)).toHaveLength(2)
    expect(korean).toMatch(/taxlaw\.nts\.go\.kr\)에 문서 번호만/)
    expect(english).toMatch(/only a document number to the National Tax Law Information System/)
    // 인용 대조는 법령 이름을 찾으려고 인용 앞 단어까지 묶어 검색한다(lawNameCandidates)
    expect(korean).toMatch(/바로 앞에 적힌 단어가 함께 갈 수 있습니다/)
    expect(english).toMatch(/words just before a citation can go with it/)
  })

  it("tells the assistant what to leave out and how to read contract flags", () => {
    const skill = read(skillPath)
    expect(skill).toMatch(/검색어와 확인할 글에서 개인정보/)
    expect(skill).toContain("`amendment_table`")
    expect(skill).toMatch(/점수만 보고 계약이 위법하거나 불리하다고 단정하지 않/)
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
