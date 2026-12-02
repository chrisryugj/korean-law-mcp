/** 별표 파싱 자식 프로세스 배관: 결과 받기·비정상 종료·시간 초과 (파서 자체는 annex-file-parser.test.ts) */
import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it } from "vitest"
import { parseInChild } from "./annex-file-parser.js"

const dir = mkdtempSync(join(tmpdir(), "annex-child-"))
const script = (name: string, body: string): string => {
  const p = join(dir, name)
  writeFileSync(p, body)
  return p
}

describe("parseInChild", () => {
  it("자식이 보낸 결과를 돌려준다 (받은 바이트 길이 확인)", async () => {
    const echo = script("echo.mjs", `process.once("message", d => { console.log("stdout 은 버린다"); process.send({ success: true, fileType: "pdf", markdown: "bytes=" + d.byteLength }, () => process.exit(0)) })`)
    const r = await parseInChild(new Uint8Array([1, 2, 3, 4, 5]).buffer, echo)
    expect(r).toEqual({ success: true, fileType: "pdf", markdown: "bytes=5" })
  })

  it("자식이 결과 없이 끝나면 실패로 돌려준다", async () => {
    const crash = script("crash.mjs", `process.once("message", () => process.exit(3))`)
    const r = await parseInChild(new ArrayBuffer(4), crash)
    expect(r.success).toBe(false)
    expect(r.error).toContain("결과 없이 끝남 (3)")
  })

  it("시간 안에 끝나지 않으면 자식을 내리고 실패로 돌려준다", async () => {
    const hang = script("hang.mjs", `process.once("message", () => setInterval(() => {}, 1000))`)
    const r = await parseInChild(new ArrayBuffer(4), hang, 300)
    expect(r.success).toBe(false)
    expect(r.error).toContain("안에 끝나지 않음")
  })
})
