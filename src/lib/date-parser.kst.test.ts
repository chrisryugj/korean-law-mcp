import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { parseDateRange } from "./date-parser.js"

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }))
afterEach(() => vi.useRealTimers())

// 서버는 UTC 인 경우가 많다. 날짜 기준은 프로세스 시간대가 아니라 한국 시각이어야 한다.
describe("relative dates follow Korean time, not the process time zone", () => {
  it.each([
    // 2025-04-01 01:00 KST (UTC 로는 아직 3월 31일)
    ["2025-03-31T16:00:00Z", "이번달 판례", "20250401", "20250430"],
    ["2025-03-31T16:00:00Z", "지난달 판례", "20250301", "20250331"],
    ["2025-03-31T16:00:00Z", "최근 1개월 판례", "20250301", "20250401"],
    ["2025-03-31T16:00:00Z", "최근 1년 판례", "20240401", "20250401"],
    // 2026-01-01 00:30 KST (UTC 로는 아직 2025년)
    ["2025-12-31T15:30:00Z", "올해 판례", "20260101", "20261231"],
    ["2025-12-31T15:30:00Z", "작년 판례", "20250101", "20251231"],
    ["2025-12-31T15:30:00Z", "올해 상반기 판례", "20260101", "20260630"],
    // Pacific/Auckland의 일광절약시간 전환 직후에도 한국 날짜를 유지한다.
    ["2025-04-05T14:30:00Z", "최근 1년 판례", "20240405", "20250405"],
    ["2025-09-27T15:30:00Z", "최근 1년 판례", "20240928", "20250928"],
    // 2025-03-31 23:00 KST — 같은 날 안이면 그대로
    ["2025-03-31T14:00:00Z", "이번달 판례", "20250301", "20250331"],
  ])("%s: %s", (instant, phrase, from, to) => {
    vi.setSystemTime(new Date(instant))
    expect(parseDateRange(phrase).range).toEqual({ from, to })
  })
})
