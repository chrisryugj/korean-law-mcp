import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { verifyCaseCitations } from "./case-citation.js"
import type { LawApiClient } from "./api-client.js"

// 프로세스 시간대를 UTC 로 고정한다. 한국 시간대 기계에서는 고치기 전 코드도 이 시험을 통과했다.
const originalTZ = process.env.TZ
beforeEach(() => {
  process.env.TZ = "UTC"
  vi.useFakeTimers({ toFake: ["Date"] })
})
afterEach(() => {
  vi.useRealTimers()
  if (originalTZ === undefined) delete process.env.TZ
  else process.env.TZ = originalTZ
})

const xml = (caseNo: string) => `<?xml version="1.0" encoding="UTF-8"?><PrecSearch>` +
  `<totalCnt>1</totalCnt><page>1</page><prec><판례일련번호>1</판례일련번호>` +
  `<사건명><![CDATA[손해배상(기)]]></사건명><사건번호>${caseNo}</사건번호>` +
  `<법원명>대법원</법원명><선고일자>20270101</선고일자></prec></PrecSearch>`

// 사건연도가 '미래'인지는 한국 시각으로 판단한다. UTC 서버에서는 1월 1일 0시~9시(KST)
// 동안 새해 사건번호를 미래 연도로 읽어 ✗ 실존불가를 단정했다.
describe("future case years follow Korean time, not the process time zone", () => {
  // 2027-01-01 00:30 KST (UTC 로는 아직 2026년)
  const newYearInKorea = "2026-12-31T15:30:00Z"

  it("does not call a case from the new Korean year impossible", async () => {
    vi.setSystemTime(new Date(newYearInKorea))
    const fetchApi = vi.fn(async () => xml("2027다1"))
    const r = await verifyCaseCitations({ fetchApi } as unknown as LawApiClient, "대법원 2027다1 판결 참조.")
    expect(r.fail).toBe(0)
    expect(r.ok).toBe(1)
    expect(fetchApi).toHaveBeenCalledTimes(1)
  })

  it("still calls a case from a later year impossible", async () => {
    vi.setSystemTime(new Date(newYearInKorea))
    const fetchApi = vi.fn()
    const r = await verifyCaseCitations({ fetchApi } as unknown as LawApiClient, "대법원 2028다1 판결 참조.")
    expect(r.fail).toBe(1)
    expect(fetchApi).not.toHaveBeenCalled()
  })
})
