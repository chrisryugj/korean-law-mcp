/** 날짜 파서 공통 타입 */

export interface DateRange {
  /** 시작일 (YYYYMMDD) */
  from: string
  /** 종료일 (YYYYMMDD) */
  to: string
}

/**
 * 한국 시각(KST)의 현재 시점을 로컬 getter(getFullYear·getMonth·getDate)가 그대로 읽히는 Date 로 돌려준다.
 * 서버(Docker·클라우드)는 UTC 라 `new Date()` 의 로컬 getter 를 쓰면 한국 시각 오전 9시 전에는
 * "오늘"·"이번 달"·"올해"가 전날(또는 전월·전년)로 계산된다.
 */
export function kstNow(): Date {
  const now = Date.now()
  return new Date(now + 9 * 3_600_000 + new Date(now).getTimezoneOffset() * 60_000)
}
