import { expect, it, vi } from "vitest"
import { callTool, type ScenarioContext } from "./types.js"
import { runActionPlanScenario } from "./action-plan.js"

vi.mock("./types.js", () => ({ callTool: vi.fn() }))

it.each([true, false])("keeps research informational when lookup failure is %s", async isError => {
  vi.mocked(callTool).mockResolvedValue({ text: isError ? "" : "조회 자료", isError })
  const result = await runActionPlanScenario({
    query: "임금",
    apiClient: {} as ScenarioContext["apiClient"],
    law: { lawName: "근로기준법", lawId: "1", mst: "2", lawType: "법률" },
  })
  const text = result.sections.map(s => s.content).join("\n")
  expect(result.sections[0].content).toContain("법률 자문이 아닙니다")
  expect(text).not.toMatch(/적용을 받습니다|승소 조건|권리 자체가 소멸|10년|3년/)
  expect(text).toContain(isError ? "기한을 확인하지 못했습니다" : "조회 자료")
})
