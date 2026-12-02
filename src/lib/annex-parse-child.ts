/**
 * 별표 파일 파싱 자식 프로세스 (annex-file-parser.ts 의 parseInChild 가 띄운다).
 * 파일 바이트를 받아 한 번 파싱하고 결과를 보낸 뒤 끝난다. 파싱에 쓴 메모리는 프로세스와 함께 반납된다.
 */
import { parseInProcess, type AnnexParseResult } from "./annex-file-parser.js"

process.once("message", async (data: Uint8Array) => {
  let reply: AnnexParseResult
  try {
    reply = await parseInProcess(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer)
  } catch (e) {
    reply = { success: false, fileType: "unknown", error: e instanceof Error ? e.message : String(e) }
  }
  process.send!(reply, () => process.exit(0))
})
