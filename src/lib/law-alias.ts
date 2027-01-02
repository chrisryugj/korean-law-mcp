/**
 * 문서 내 명시 약칭 정의("(이하 "법"이라 한다)", "같은 법 시행령(이하 "영"이라 한다)") 추출·해소.
 * 법률이 여럿인 문서에서도 정의 이후의 줄임말·약칭 인용을 정식 법령명으로 푼다.
 */
import { INTERPUNCT_CHARS, NON_LAW_BEOP_RE } from "./law-search.js"
import { quotedLawName, wholeLawName, type TextIndex } from "./citation-lookback.js"

const SUBORDINATE_RE = /\s*(?:시행령|시행규칙)$/
const STATUTE_RE = /(?:법|법률)$/
const NAME_END_RE = /(?:법률|법|령|규칙|규정|조례)$/
const BRACKETED_RE = /(?:「([^「」\n]{2,80})」|『([^『』\n]{2,80})』|【([^【】\n]{2,80})】)/g

// "(이하 "법"이라 한다)", "(이하 “정보공개법”이라 함)", "(이하 법이라 한다)", "(이하 "영")"
const DEF_PAREN_RE = /\((?:이하|다음부터)\s*(?:["'“”‘’]([^()\n"'“”‘’]{1,25})["'“”‘’]\s*(?:(?:이?라\s*(?:한|하|함)|으?로\s*(?:한|하|함|약칭)|약칭)[^()\n]{0,20})?|([가-힣A-Za-z0-9·ㆍ‧•・]{1,20})\s*(?:이?라\s*(?:한다|함|하며|하고)|으?로\s*(?:한다|함|약칭))[^()\n]{0,20})\)/g
const SAME_LAW_BEFORE_DEF_RE = /(?:^|[^가-힣])(?:같은|동)\s*법(?:률)?(?:\s*(시행령|시행규칙))?\s*$/
const ABBR_SUB_BEFORE_DEF_RE = /(?:^|[^가-힣])법\s*(시행령|시행규칙)\s*$/
const UNQUOTED_DEF_NAME_RE = new RegExp(`([가-힣][가-힣${INTERPUNCT_CHARS}\\s]{0,45}?(?:법률|법|시행령|시행규칙|규칙|규정|조례|직제|강령|통칙|준칙|기준|지침|고시|훈령|예규|요령))$`)
const LEADING_PROSE_RE = /^(?:(?:또한|그리고|하며|따라서|따라|위해|위하여|의한|의하여|따른|해당|관련|이에|아울러|본|이|저|그|또|및|또는|혹은|한편|더불어|이어|이는|즉|와|과|내지|[가-힣]+[은는이가을를])\s+)+/u
const UNQUOTED_PROSE_BREAK_RE = /^.*\s(?:시|관련|경우|할|해야|하여야)\s+/u
const LONG_LAW_STRUCTURE_RE = /(?:에\s*관한|을\s*위한|를\s*위한|에\s*따른|\s및\s)/
const GENERIC_ALIAS_RE = /^(?:법|영|시행령|시행규칙|규칙|규정|조례|직제|지침|기준|고시|훈령|예규|요령)$/
const DET_BEFORE_ALIAS_RE = /(?:^|[^가-힣])(?:같은|동|이|그|저|당해|해당|다른|타|본)$/
const SUB_ALIAS_RE = /^(?:시행령|시행규칙|규칙|규정|조례)$/
// 종류 이름으로 정한 약칭("(이하 "조례"라 한다)")은 앞말이 다른 규정의 이름("건축 조례 제6조"·"화재안전 기준 제4조")이면 그 약칭이 아니다.
// 명사 끝 글자와 같은 조사(가·의·과·도·로: "평가 기준"·"도로 조례")는 조사로 보지 않는다
const RULE_KIND_ALIAS_RE = /^(?:규칙|규정|조례|직제|지침|기준|고시|훈령|예규|요령)$/
const LINK_WORD_BEFORE_RE = /(?:^|[^가-힣])(?:[가-힣]+(?:[은는을를에와]|에서|에는|에게|으로|하여|하며|하고|한다|된다|이나)|및|또는|그리고|따라|따른|위해|경우|시|등|때|중)$/
const BARE_STATUTE_BEFORE_RE = new RegExp(`([가-힣][가-힣${INTERPUNCT_CHARS}\\s]{0,40}?(?:법률|법))(?=\\s*(?:시행령|시행규칙)?\\s*제\\s*\\d+\\s*조)`, "g")

export interface LawAliasDef {
  alias: string
  lawName: string
  /** 정의 괄호가 끝나는 text 자리 — 이 자리 이후 인용에만 적용한다 */
  end: number
}

/** 같은 문단 앞 창(최대 400자)에서 가장 마지막으로 나온 법률명(시행령·시행규칙 꼬리는 떼고 본법만) */
function lastStatuteNear(
  text: string,
  pos: number,
  index: TextIndex,
  lastStatuteDef: { end: number; base: string } | undefined,
): string | undefined {
  let best = lastStatuteDef && !index.paragraphBreak(lastStatuteDef.end, pos) ? lastStatuteDef : undefined
  const winStart = Math.max(0, pos - 400)
  const slice = text.slice(winStart, pos)
  for (const m of slice.matchAll(BRACKETED_RE)) {
    const abs = winStart + m.index!
    if (index.paragraphBreak(abs, pos)) continue
    const base = (m[1] ?? m[2] ?? m[3]).replace(/\s+/g, " ").trim().replace(SUBORDINATE_RE, "").trim()
    if (STATUTE_RE.test(base) && !/^(?:같은|동)\s*법/.test(base) && (!best || abs >= best.end)) best = { end: abs, base }
  }
  for (const m of slice.matchAll(BARE_STATUTE_BEFORE_RE)) {
    const abs = winStart + m.index!
    if (index.paragraphBreak(abs, pos)) continue
    const cleaned = m[1].replace(/\s+/g, " ").trim().replace(LEADING_PROSE_RE, "").trim()
    const lastWord = cleaned.split(/\s+/).pop() ?? ""
    if (cleaned.length >= 2 && !/\s법$/.test(cleaned) && !NON_LAW_BEOP_RE.test(lastWord) && (!best || abs >= best.end)) {
      best = { end: abs, base: cleaned }
    }
  }
  return best?.base
}

/**
 * 글에서 법령·규정에 붙은 명시 약칭 정의("(이하 "법"이라 한다)", "같은 법 시행령(이하 "영"이라 한다)")를 문서 순서로 모은다.
 * 긴 글에서도 선형 시간으로 동작한다.
 */
export function extractLawAliases(text: string, index: TextIndex): LawAliasDef[] {
  if (!text.includes("이하") && !text.includes("다음부터")) return []
  const defs: LawAliasDef[] = []
  let lastStatuteDef: { end: number; base: string } | undefined
  let activeLawAlias: string | undefined
  for (const m of text.matchAll(DEF_PAREN_RE)) {
    const alias = (m[1] ?? m[2]).replace(/\s+/g, " ").trim()
    if (!alias || !/[가-힣A-Za-z]/.test(alias)) continue
    const pos = m.index!
    const before = text.slice(Math.max(0, pos - 160), pos)
    let target = quotedLawName(before)
    if (!target) {
      const same = before.match(SAME_LAW_BEFORE_DEF_RE)
      if (same) {
        const base = lastStatuteNear(text, pos, index, lastStatuteDef)
        if (base) target = same[1] ? `${base} ${same[1]}` : base
      }
    }
    if (!target && activeLawAlias) {
      const abbrSub = before.match(ABBR_SUB_BEFORE_DEF_RE)
      if (abbrSub) target = `${activeLawAlias.replace(SUBORDINATE_RE, "").trim()} ${abbrSub[1]}`
    }
    if (!target) {
      const cut = Math.max(
        before.lastIndexOf("\n"), before.lastIndexOf(","), before.lastIndexOf("."),
        before.lastIndexOf(";"), before.lastIndexOf(":"), before.lastIndexOf("|"),
        before.lastIndexOf(")"), before.lastIndexOf("]"), before.lastIndexOf("」"),
        before.lastIndexOf("』"), before.lastIndexOf("】"),
      )
      const tail = before.slice(cut + 1).replace(/\s+$/, "").replace(UNQUOTED_PROSE_BREAK_RE, "")
      const nm = tail.match(UNQUOTED_DEF_NAME_RE)
      if (nm) {
        const cand = nm[1].replace(/\s+/g, " ").trim().replace(LEADING_PROSE_RE, "").trim()
        const baseWords = cand.replace(SUBORDINATE_RE, "").trim().split(/\s+/).filter(Boolean)
        const lastWord = cand.split(/\s+/).pop() ?? ""
        const cleanShape = baseWords.length <= 2 || LONG_LAW_STRUCTURE_RE.test(cand)
        if (cand.length >= 2 && cleanShape && !GENERIC_ALIAS_RE.test(cand) && !NON_LAW_BEOP_RE.test(lastWord)) {
          target = wholeLawName(cand)
        }
      }
    }
    if (!target) continue
    const end = pos + m[0].length
    defs.push({ alias, lawName: target, end })
    if (alias === "법") activeLawAlias = target
    const base = target.replace(SUBORDINATE_RE, "").trim()
    if (STATUTE_RE.test(base)) lastStatuteDef = { end, base }
  }
  return defs
}

export interface LawAliasResolver {
  /** at 자리 인용의 앞 문맥(lookback)이 정의된 약칭(또는 "약칭 시행령/시행규칙")이면 정식 법령명 */
  resolve(at: number, lookback: string, quotedName: string | undefined): string | undefined
}

/** 문서 순서(at 오름차순) 인용 스캔에서 선형 시간으로 약칭을 해소한다 */
export function createLawAliasResolver(text: string, index: TextIndex): LawAliasResolver {
  const defs = extractLawAliases(text, index)
  if (!defs.length) return { resolve: () => undefined }
  const active = new Map<string, string>()
  let ordered: Array<[string, string]> = []
  let cursor = 0

  const advanceTo = (at: number): void => {
    let dirty = false
    while (cursor < defs.length && defs[cursor].end <= at) {
      active.set(defs[cursor].alias, defs[cursor].lawName)
      cursor++
      dirty = true
    }
    if (dirty) ordered = [...active.entries()].sort((a, b) => b[0].length - a[0].length)
  }

  const matchTail = (tail: string, allowShort: boolean): string | undefined => {
    for (const [alias, target] of ordered) {
      if (!allowShort && alias.length < 2) continue
      let sub = ""
      let stem = tail
      const subHit = tail.match(/\s+(시행령|시행규칙)$/)
      if (subHit && !alias.endsWith(subHit[1]) && tail.slice(0, -subHit[0].length).endsWith(alias)) {
        sub = subHit[1]
        stem = tail.slice(0, -subHit[0].length)
      } else if (!tail.endsWith(alias)) continue
      const idx = stem.length - alias.length
      if (idx > 0 && /[가-힣]/.test(stem[idx - 1])) continue
      const prefix = stem.slice(0, idx).trimEnd()
      if (GENERIC_ALIAS_RE.test(alias)) {
        if (DET_BEFORE_ALIAS_RE.test(prefix)) continue
        if (SUB_ALIAS_RE.test(alias) && NAME_END_RE.test(prefix)) continue
        if (RULE_KIND_ALIAS_RE.test(alias) && /[가-힣]$/.test(prefix) && !LINK_WORD_BEFORE_RE.test(prefix)) continue
      }
      return sub ? `${target.replace(SUBORDINATE_RE, "").trim()} ${sub}` : target
    }
    return undefined
  }

  return {
    resolve(at, lookback, quotedName) {
      advanceTo(at)
      if (!active.size) return undefined
      if (quotedName) {
        const exact = active.get(quotedName)
        if (exact) return exact
        const sub = quotedName.match(/\s+(시행령|시행규칙)$/)
        if (sub) {
          const base = active.get(quotedName.slice(0, -sub[0].length).trim())
          if (base) return `${base.replace(SUBORDINATE_RE, "").trim()} ${sub[1]}`
        }
        return undefined
      }
      const rawTail = lookback.replace(/[\s*]+$/, "")
      const direct = matchTail(rawTail, true)
      if (direct) return direct
      const noParticle = rawTail.replace(/(?:에서|의|상)$/, "")
      return noParticle.length < rawTail.length ? matchTail(noParticle, false) : undefined
    },
  }
}
