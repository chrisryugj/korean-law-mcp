import { requestContext } from "./session-state.js"

/** Format only server-authored follow-ups, never rewrite the returned source text. */
export function toolHint(name: string, args: string): string {
  const direct = requestContext.getStore()?.directory
  const task = name.startsWith("chain_")
  if (task || name === "applicable_law" || name === "cite_check") {
    if (direct) return `${name}(${args})`
    const route = task ? `legal_research(task="${name.slice(6)}"` : `legal_analysis(mode="${name}"`
    return `${route}${args ? ", " + args : ""})`
  }
  return direct ? `${name}({${args}})` : `execute_tool(tool_name="${name}", params={${args}})`
}
