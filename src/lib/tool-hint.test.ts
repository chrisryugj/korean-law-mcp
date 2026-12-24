import { expect, it } from "vitest"
import { runWithRequestContext } from "./session-state.js"
import { toolHint } from "./tool-hint.js"

it("uses the caller's tool names in concurrent follow-ups and leaves quoted arguments intact", async () => {
  const render = (directory: boolean) => runWithRequestContext({ directory }, async () => {
    await Promise.resolve()
    return [
      toolHint("get_ordinance", 'query:"legal_analysis(mode=...)"'),
      toolHint("chain_document_review", 'text="..."'),
      toolHint("cite_check", 'caseNumber="..."'),
    ]
  })
  const [direct, cloud] = await Promise.all([render(true), render(false)])
  expect(direct).toEqual(['get_ordinance({query:"legal_analysis(mode=...)"})', 'chain_document_review(text="...")', 'cite_check(caseNumber="...")'])
  expect(cloud).toEqual(['execute_tool(tool_name="get_ordinance", params={query:"legal_analysis(mode=...)"})',
    'legal_research(task="document_review", text="...")', 'legal_analysis(mode="cite_check", caseNumber="...")'])
})
