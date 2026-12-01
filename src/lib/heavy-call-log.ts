/**
 * 메모리를 크게 올린 요청 기록 (HTTP 모드 전용).
 *
 * 통합 호스트는 law 프로세스 RSS 가 상한을 넘으면 재시작하고, 그동안 들어온 요청은 502 로 끊긴다
 * (2026-12-01 세 번, 요청 하나 뒤 RSS 가 504 → 850MB 로 계단처럼 오르고 내려오지 않았다). 어느 도구가
 * 올리는지 남기려고, 요청 하나의 RSS 증가가 문턱을 넘으면 도구 이름만 한 줄 남긴다. 인자 값은 남기지 않는다
 * (사용자 입력·키가 섞일 수 있다). 같은 시각에 돈 다른 요청의 몫이 섞일 수 있어 단서로만 쓴다.
 */

const SAFE = (v: unknown): string => (typeof v === "string" ? v.slice(0, 40).replace(/[^\w.:-]/g, "?") : "?")

/** JSON-RPC 봉투의 tools/call 도구 이름들. execute_tool 은 안쪽 tool_name 까지 ("execute_tool>get_annexes") */
export function toolCallNames(body: unknown): string[] {
  const messages = Array.isArray(body) ? body : [body]
  const names: string[] = []
  for (const m of messages) {
    if (typeof m !== "object" || m === null) continue
    const r = m as { method?: unknown; params?: { name?: unknown; arguments?: { tool_name?: unknown } } }
    if (r.method !== "tools/call") continue
    const name = SAFE(r.params?.name)
    const inner = r.params?.arguments?.tool_name
    names.push(inner === undefined ? name : `${name}>${SAFE(inner)}`)
  }
  return names
}

/** 문턱(MB)을 넘으면 로그 줄, 아니면 null */
export function heavyCallLine(rssBefore: number, rssAfter: number, ms: number, body: unknown, thresholdMb: number): string | null {
  const mb = (b: number) => Math.round(b / 1048576)
  const delta = mb(rssAfter - rssBefore)
  if (thresholdMb <= 0 || delta < thresholdMb) return null
  const names = toolCallNames(body)
  return `[heavy] rss +${delta}MB → ${mb(rssAfter)}MB ms=${ms} tools=${names.length ? names.join(",") : "-"}`
}

/** MCP_HEAVY_RSS_MB (기본 64, 0 이면 끔) */
export function heavyThresholdMb(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number.parseInt(env.MCP_HEAVY_RSS_MB ?? "", 10)
  return Number.isFinite(n) && n >= 0 ? n : 64
}
