import { afterEach, describe, expect, it } from "vitest"
import { detectAbolishedAdminRule } from "./abolished-laws.js"
import { lawCache } from "./cache.js"
import { ExecutionLimitError } from "./execution-limits.js"
import { runWithRequestContext } from "./session-state.js"
import type { LawApiClient } from "./api-client.js"

const ABOLISHED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<AdmRulSearch>
  <admrul>
    <행정규칙명>관세평가 운영에 관한 고시</행정규칙명>
    <행정규칙일련번호>2100000200001</행정규칙일련번호>
    <행정규칙ID>100001</행정규칙ID>
    <발령일자>20240101</발령일자>
    <제개정구분명>폐지</제개정구분명>
    <현행연혁구분>연혁</현행연혁구분>
    <행정규칙종류>고시</행정규칙종류>
    <소관부처명>관세청</소관부처명>
  </admrul>
</AdmRulSearch>`

afterEach(() => {
  lawCache.clear()
})

describe("detectAbolishedAdminRule fatal error handling", () => {
  it("rethrows ExecutionLimitError from searchAdminRule", async () => {
    const apiClient = {
      searchAdminRule: async () => {
        throw new ExecutionLimitError("upstream request budget exceeded")
      },
    } as unknown as LawApiClient

    await expect(detectAbolishedAdminRule(apiClient, "관세평가 운영에 관한 고시")).rejects.toBeInstanceOf(
      ExecutionLimitError
    )
    expect(lawCache.get("abolished-admrul:관세평가 운영에 관한 고시")).toBeNull()
  })

  it("rethrows ExecutionLimitError from getAdminRule without caching a degraded note", async () => {
    const apiClient = {
      searchAdminRule: async () => ABOLISHED_XML,
      getAdminRule: async () => {
        throw new ExecutionLimitError("upstream request budget exceeded")
      },
    } as unknown as LawApiClient

    await expect(detectAbolishedAdminRule(apiClient, "관세평가 운영에 관한 고시")).rejects.toBeInstanceOf(
      ExecutionLimitError
    )
    expect(lawCache.get("abolished-admrul:관세평가 운영에 관한 고시")).toBeNull()
  })

  it("rethrows errors when the request signal is aborted", async () => {
    const controller = new AbortController()
    controller.abort(new Error("client disconnected"))

    const apiClient = {
      searchAdminRule: async () => ABOLISHED_XML,
      getAdminRule: async () => {
        throw new Error("aborted")
      },
    } as unknown as LawApiClient

    await expect(
      runWithRequestContext({ signal: controller.signal }, () =>
        detectAbolishedAdminRule(apiClient, "관세평가 운영에 관한 고시")
      )
    ).rejects.toThrow("aborted")
    expect(lawCache.get("abolished-admrul:관세평가 운영에 관한 고시")).toBeNull()
  })
})
