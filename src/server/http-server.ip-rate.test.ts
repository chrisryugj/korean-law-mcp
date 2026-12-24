// IP별 분당 한도(RATE_LIMIT_RPM, 고정창)를 실제 HTTP 경로로 확인한다
import http from "node:http"
import type { AddressInfo } from "node:net"
import express from "express"
import { Server } from "@modelcontextprotocol/sdk/server/index.js"
import { CallToolRequestSchema } from "@modelcontextprotocol/sdk/types.js"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { startHTTPServer } from "./http-server.js"

let listener: http.Server
let url: string
const previousSignals = new Map<string, Set<Function>>()

beforeAll(async () => {
  for (const name of ["SIGINT", "SIGTERM"]) previousSignals.set(name, new Set(process.listeners(name)))
  vi.stubEnv("MCP_HTTP_HOST", "127.0.0.1")
  vi.stubEnv("MCP_AUTH_TOKEN", "")
  vi.stubEnv("ALLOWED_ORIGINS", "")
  vi.stubEnv("TRUST_PROXY", "1") // X-Forwarded-For 로 접속 IP 를 바꿔 가며 보낸다
  vi.stubEnv("RATE_LIMIT_RPM", "3")
  vi.spyOn(console, "error").mockImplementation(() => {})
  const listen = express.application.listen
  vi.spyOn(express.application, "listen").mockImplementation(function (this: express.Application, ...args: any[]) {
    listener = listen.apply(this, args as any)
    return listener
  })
  await startHTTPServer(() => {
    const server = new Server({ name: "ip-rate-test", version: "1" }, { capabilities: { tools: {} } })
    server.setRequestHandler(CallToolRequestSchema, async () => ({ content: [{ type: "text", text: "ok" }] }))
    return server
  }, 0)
  if (!listener.listening) await new Promise<void>(resolve => listener.once("listening", resolve))
  url = `http://127.0.0.1:${(listener.address() as AddressInfo).port}/mcp`
})

afterAll(async () => {
  listener?.closeAllConnections()
  if (listener) await new Promise<void>(resolve => listener.close(() => resolve()))
  for (const [name, previous] of previousSignals) {
    for (const handler of process.listeners(name)) {
      if (!previous.has(handler)) process.removeListener(name, handler)
    }
  }
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

// 자체 키를 실어 서버 키 폴백 게이트와 섞이지 않게 한다
const post = (ip: string, calls: number) => {
  const one = (id: number) => ({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "any", arguments: {} } })
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "x-forwarded-for": ip, apikey: "own-key" },
    body: JSON.stringify(calls === 1 ? one(1) : Array.from({ length: calls }, (_, i) => one(i + 1))),
  })
}

describe("IP별 분당 한도", () => {
  it("한도보다 큰 배치는 Retry-After 없이 나눠 보내라는 사유로 거부하고 창을 쓰지 않는다", async () => {
    const res = await post("203.0.113.20", 4)
    expect(res.status).toBe(429)
    expect(res.headers.get("retry-after")).toBeNull()
    expect((await res.json()).error.message).toMatch(/4 tool calls.*at most 3.*[Ss]plit/)
    for (let i = 0; i < 3; i++) expect((await post("203.0.113.20", 1)).status).toBe(200)
  })

  it("한도 안의 호출이 창을 다 쓰면 종전 문구와 Retry-After 로 거부한다", async () => {
    expect((await post("203.0.113.21", 3)).status).toBe(200)
    const denied = await post("203.0.113.21", 1)
    expect(denied.status).toBe(429)
    expect(denied.headers.get("retry-after")).toMatch(/^\d+$/)
    expect((await denied.json()).error.message).toMatch(/^Too many requests .* retry in \d+s\.$/)
  })
})

it("leaves the last IP slot available after a refused batch", async () => {
  const ip = "203.0.113.33"
  expect((await post(ip, 2)).status).toBe(200)
  expect((await post(ip, 2)).status).toBe(429)
  expect((await post(ip, 1)).status).toBe(200)
  expect((await post(ip, 1)).status).toBe(429)
})
