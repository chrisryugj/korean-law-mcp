/**
 * 나열 인용(#244). "민법 제393조 및 제394조" 의 둘째 조는 앞 인용의 법령명을 잇고,
 * "제750조 제1항 및 제2항" 처럼 같은 조의 항·호를 나열한 꼬리도 인용으로 읽는다.
 * 전에는 둘째 조가 "법령명 추출 실패" ⚠ 로 나왔고, 꼬리의 항·호는 검사하지 않았다.
 */
import { INTERPUNCT_CHARS } from "./law-search.js"

const CONNECTOR = `(?:[,，${INTERPUNCT_CHARS}~∼]|및|또는|와|과|내지|부터)`
// 앞 인용 뒤 조 제목 괄호는 건너뛴다: "「형법」 제136조(공무집행방해), 제144조"
const GAP_RE = new RegExp(`^\\s*(?:\\([^()\\n]{1,40}\\)\\s*)?${CONNECTOR}\\s*$`)
// "및 제2항", "및 제2항 제3호". 항에는 가지번호가 없다
const HANG_TAIL_RE = new RegExp(`^\\s*${CONNECTOR}\\s*제\\s*(\\d+)\\s*항(?:\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?)?`)
// ", 제2호", "및 제15호의2". "제2호서식" 은 호가 아니다
const HO_TAIL_RE = new RegExp(`^\\s*${CONNECTOR}\\s*제\\s*(\\d+)\\s*호(?:\\s*의\\s*(\\d+))?(?!\\s*서식)`)

/** 앞 인용 끝과 이 인용 사이가 (조 제목 괄호와) 나열 접속어(및·또는·와·과·내지·부터·쉼표·가운뎃점) 하나뿐인가 */
export function isEnumerationGap(between: string): boolean {
  return GAP_RE.test(between)
}

export interface TailItem {
  hang?: number
  ho?: number
  hoBranch?: number
  /** 이 항목이 끝나는 text 위치 */
  end: number
}

/**
 * start 부터 이어지는 같은 조의 항·호 나열. 수준이 같은 것만 잇는다: 호를 인용했으면 호(또는 새 항),
 * 항만 인용했으면 항. 조만 인용한 뒤의 "및 제2항", 항 인용 뒤의 "및 제2호" 는 무엇을 가리키는지 모호해 읽지 않는다
 */
export function enumerationTail(text: string, start: number, first: { hang?: number; ho?: number }): TailItem[] {
  const items: TailItem[] = []
  let hang = first.hang
  let hasHo = first.ho !== undefined
  let pos = start
  for (;;) {
    const rest = text.slice(pos, pos + 60)
    const ho = hasHo ? HO_TAIL_RE.exec(rest) : null
    if (ho) {
      items.push({ hang, ho: Number(ho[1]), hoBranch: ho[2] ? Number(ho[2]) : undefined, end: pos + ho[0].length })
    } else {
      const h = hang !== undefined ? HANG_TAIL_RE.exec(rest) : null
      if (!h) break
      hang = Number(h[1])
      hasHo = h[2] !== undefined
      items.push({ hang, ho: hasHo ? Number(h[2]) : undefined, hoBranch: hasHo && h[3] ? Number(h[3]) : undefined, end: pos + h[0].length })
    }
    pos = items[items.length - 1].end
  }
  return items
}
