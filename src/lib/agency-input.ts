import { dateSchema } from "./schemas.js"

// No user-supplied values, identifiers, URL or header data in counters or errors.
const rejected = { date: 0, range: 0, selector: 0, query: 0, pagination: 0, credential: 0, syntax: 0 }
export const rejectedAgencyInputs = () => ({ ...rejected })
export class AgencyInputError extends Error {
  constructor(reason: keyof typeof rejected, message: string) {
    super(message)
    this.name = "AgencyInputError"
    rejected[reason]++
  }
}

function date(value: unknown) {
  if (!dateSchema.safeParse(value).success) {
    throw new AgencyInputError("date", "실제 달력에 있는 날짜를 YYYYMMDD 형식으로 입력하세요.")
  }
}

function articleDates(day: unknown, start: unknown, end: unknown) {
  if (day != null && start == null && end == null) return date(day)
  if (day != null || typeof start !== "string" || typeof end !== "string" || start > end) {
    throw new AgencyInputError("range", "조문 개정일 또는 시작일과 종료일을 날짜순으로 입력하세요.")
  }
  date(start)
  date(end)
}

function pageSize(page: unknown, display: unknown, max = 100) {
  const valid = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 1
  if ((page != null && !valid(page)) || (display != null && (!valid(display) || display > max))) {
    throw new AgencyInputError("pagination", `페이지는 양의 정수, 표시 건수는 1부터 ${max} 사이의 정수로 입력하세요.`)
  }
}

function selector(value: unknown) {
  if (typeof value === "string" && !value.trim()) {
    throw new AgencyInputError("selector", "법령명 또는 식별자를 공백으로 입력할 수 없습니다.")
  }
}

function query(value: string) {
  if (!value.trim() || /^(?:https?|file):\/\/\S+$/i.test(value.trim())) {
    throw new AgencyInputError("query", "조회할 명칭이나 검색어를 입력하세요.")
  }
}

// Check before handlers can normalize invalid numbers or start helper searches.
export function checkToolInput(name: string, input: unknown): void {
  const args = input as Record<string, unknown>
  if (["search_law", "search_admin_rule", "search_ordinance", "get_law_history", "get_article_history"].includes(name)) {
    pageSize(args.page, args.display)
    if (typeof args.query === "string") query(args.query)
  }
  if (name === "get_law_history") date(args.regDt)
  if (name === "get_law_text" || name === "get_article_history") {
    selector(args.lawId)
    selector(args.lawName)
    selector(args.mst)
    if (args.efYd != null) date(args.efYd)
    if (args.regDt != null || args.fromRegDt != null || args.toRegDt != null) {
      articleDates(args.regDt, args.fromRegDt, args.toRegDt)
    }
  }
}

// Inspect only decoded DRF parameters. Document text and other providers are
// outside this boundary. Date-only, case-only and ID-only lookups are valid.
export function checkAgencyUrl(url: string): void {
  if (!url.includes("/DRF/")) return
  const parsed = new URL(url)
  if (!/(^|\.)law\.go\.kr$/i.test(parsed.hostname) || !parsed.pathname.startsWith("/DRF/")) return
  const params = parsed.searchParams
  const target = params.get("target")
  const credentials = params.getAll("OC")
  if (credentials.length > 1 || credentials.some(value => !value || /[\s/?#&<>]/.test(value))) {
    throw new AgencyInputError("credential", "법제처 인증키 형식을 확인하세요.")
  }
  for (const value of params.values()) {
    if (/[\u0000-\u001f\u007f]|%(?:00|0a|0d)|<\s*(?:script|iframe|object|embed)\b|(?:^|[/\\])\.\.[/\\]/i.test(value)) {
      throw new AgencyInputError("syntax", "법제처 조회 조건에 사용할 수 없는 문자가 있습니다.")
    }
  }
  for (const key of ["ID", "MST", "LID"]) selector(params.get(key))
  if (parsed.pathname === "/DRF/lawSearch.do") {
    const term = params.get("query")
    if (term != null) query(term)
    pageSize(params.has("page") ? Number(params.get("page")) : null,
      params.has("display") ? Number(params.get("display")) : null, target === "lsHistory" ? 500 : 100)
    if (target === "lsHstInf") date(params.get("regDt"))
    if (target === "lsJoHstInf") articleDates(params.get("regDt"), params.get("fromRegDt"), params.get("toRegDt"))
  }
  // The eflaw detail API requires efYd with MST, but explicitly omits it
  // for a current-law ID. An eflaw list search has a separate optional range.
  if (parsed.pathname === "/DRF/lawService.do" && target === "eflaw") {
    if (!params.has("ID") && !params.has("MST")) throw new AgencyInputError("selector", "법령ID 또는 일련번호가 필요합니다.")
    if (params.has("MST") || params.has("efYd")) date(params.get("efYd"))
  }
}
