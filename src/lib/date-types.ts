/** 날짜 파서 공통 타입 */

export interface DateRange {
  /** 시작일 (YYYYMMDD) */
  from: string
  /** 종료일 (YYYYMMDD) */
  to: string
}

/** 한국의 오늘 날짜를 서버의 현지 정오로 만든다. 날짜 연산 전용이며 실제 시각으로 쓰지 않는다. */
export function kstToday(): Date {
  // 현재 시차로 시각을 밀면 서버의 일광절약시간 경계를 지날 때 날짜가 달라진다.
  const kst = new Date(Date.now() + 9 * 3_600_000)
  return new Date(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), 12)
}
