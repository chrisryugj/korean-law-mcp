/**
 * 결과 라벨 안내 (#229 리뷰). [UNCONFIRMED] 는 "끝까지 확인하지 못함"이지 부존재가 아니다.
 * 모델이 읽는 서버 안내문(두 프로필)과 라벨을 나열하는 문서가 그 뜻을 같이 적어야 한다.
 */
import { describe, expect, it } from "vitest"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { dirname, join } from "node:path"
import { DIRECTORY_INSTRUCTIONS, SERVER_INSTRUCTIONS } from "./tool-profiles.js"
import { ErrorCodes } from "./errors.js"

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..")
const read = (f: string) => readFileSync(join(ROOT, f), "utf8")

describe("결과 라벨 안내", () => {
  it("서버 안내문이 UNCONFIRMED 를 부존재로 말하지 말라고 한다", () => {
    expect(SERVER_INSTRUCTIONS).toContain("[UNCONFIRMED]")
    expect(SERVER_INSTRUCTIONS).toMatch(/\[UNCONFIRMED\][^\n]*없다고 답하지/)
    expect(DIRECTORY_INSTRUCTIONS).toContain("[UNCONFIRMED]")
    expect(DIRECTORY_INSTRUCTIONS).toMatch(/do not (?:say|state)[^.]*(?:not exist|does not exist)/i)
  })

  it("docs/API.md 가 모든 라벨 코드를 나열한다", () => {
    const api = read("docs/API.md")
    for (const code of Object.values(ErrorCodes)) expect(api).toContain(`[${code}]`)
    expect(api).toContain("[NOT_FOUND]")
  })

  it("README 두 판이 UNCONFIRMED 를 적는다", () => {
    expect(read("README.md")).toContain("[UNCONFIRMED]")
    expect(read("README-EN.md")).toContain("[UNCONFIRMED]")
  })
})
