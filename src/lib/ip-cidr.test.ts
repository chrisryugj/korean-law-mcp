import { describe, expect, it } from "vitest"
import { parseCidrList } from "./ip-cidr.js"

describe("parseCidrList", () => {
  const inAnthropic = parseCidrList("160.79.104.0/21, 153.61.208.0/20")
  it("대역 안·밖을 가른다", () => {
    expect(inAnthropic("160.79.106.137")).toBe(true)
    expect(inAnthropic("160.79.111.255")).toBe(true)
    expect(inAnthropic("160.79.112.0")).toBe(false)
    expect(inAnthropic("153.61.223.1")).toBe(true)
    expect(inAnthropic("175.126.203.76")).toBe(false)
  })
  it("IPv4-mapped IPv6 도 본다, 그냥 IPv6 는 밖", () => {
    expect(inAnthropic("::ffff:160.79.104.1")).toBe(true)
    expect(inAnthropic("2607:6bc0::1")).toBe(false)
  })
  it("비우면 아무것도 안 맞고, 단일 IP 는 /32", () => {
    expect(parseCidrList(undefined)("1.2.3.4")).toBe(false)
    expect(parseCidrList("1.2.3.4")("1.2.3.4")).toBe(true)
    expect(parseCidrList("1.2.3.4")("1.2.3.5")).toBe(false)
  })
  it("잘못 적으면 던진다", () => {
    expect(() => parseCidrList("1.2.3/24", "X")).toThrow(/X: invalid/)
    expect(() => parseCidrList("1.2.3.4/33")).toThrow()
    expect(() => parseCidrList("300.1.1.1")).toThrow()
  })
  it("슬래시가 둘 이상이면 던진다 — 뒤를 버리고 앞 대역만 쓰지 않는다", () => {
    expect(() => parseCidrList("10.0.0.0/8/16", "X")).toThrow(/X: invalid IPv4 CIDR "10.0.0.0\/8\/16"/)
    expect(() => parseCidrList("10.0.0.0/8/")).toThrow()
    expect(() => parseCidrList("1.2.3.4/32/x")).toThrow()
  })
})
