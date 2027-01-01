/**
 * 조문 없이 첨부파일로만 제공되는 행정규칙의 본문을 그 파일에서 읽는다.
 * 운영 서버 표본 39건 중 5건이 이런 규칙이었고, 최저임금 고시처럼 금액이 파일에만 있는 것도 링크만 돌려줬다(2027. 1. 1. 확인).
 */
import type { AdminRuleDoc } from "./admin-rule-doc.js"
import { parseAnnexFile } from "./annex-file-parser.js"
import { fetchWithRetry } from "./fetch-with-retry.js"
import { getLawSiteBaseUrl } from "./law-url-config.js"
import { readResponseArrayBuffer } from "./response-body.js"

const MAX_TRIES = 2
const plain = (s: string) => s.replace(/[^가-힣A-Za-z0-9]/g, "")

/** 고시 이름이 든 파일 → 나머지 → 이유서·규제심사 서류. 한국표준산업분류는 첫 파일이 제·개정이유서다 */
function readingOrder({ ruleName, attachments }: AdminRuleDoc): AdminRuleDoc["attachments"] {
  const rank = (name: string) => /이유서|규제심사/.test(name) ? 2 : plain(name).includes(plain(ruleName)) ? 0 : 1
  return [...attachments].sort((a, b) => rank(a.name) - rank(b.name))
}

/** 첨부파일의 글을 본문으로 넣은 문서(캐시된 문서에 함께 둔다). 읽지 못하면 undefined */
export async function readAttachmentBody(doc: AdminRuleDoc): Promise<AdminRuleDoc["fromFile"]> {
  if (doc.fromFile) return doc.fromFile
  for (const { name, link } of readingOrder(doc).slice(0, MAX_TRIES)) {
    const path = /^https?:\/\/(?:www\.)?law\.go\.kr(\/.+)$/.exec(link)?.[1]
    if (!path) continue
    try {
      const response = await fetchWithRetry(getLawSiteBaseUrl() + path, { timeout: 30000 })
      if (!response.ok) continue
      const { markdown } = await parseAnnexFile(await readResponseArrayBuffer(response))
      if (markdown?.trim()) return doc.fromFile = { name, doc: { ...doc, articlesText: markdown.trim() } }
    } catch {
      // 크기 한도를 넘는 파일(14MB 품셈) 등. 호출부가 "읽지 못했다"고 적고 링크를 주므로 조회 전체를 실패로 만들지 않는다
    }
  }
  return undefined
}
