/**
 * IPv4 CIDR 목록 → "이 IP 가 목록 안인가" 판정 함수. 폴백 게이트의 공용 출구 IP(claude.ai 커넥터처럼
 * 사용자 여럿이 같은 IP 로 오는 곳) 제외에 쓴다. 잘못 적은 항목은 시작 시점에 던진다.
 * IPv6 는 받지 않는다(공개된 공용 출구 대역이 IPv4 뿐).
 */

function ipv4ToInt(ip: string): number | undefined {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/)
  if (!m) return undefined
  const parts = m.slice(1).map(Number)
  if (parts.some(p => p > 255)) return undefined
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3]
}

export function parseCidrList(raw: string | undefined, name = "CIDR list"): (ip: string) => boolean {
  const ranges = (raw ?? "").split(",").map(s => s.trim()).filter(Boolean).map(entry => {
    // "10.0.0.0/8/16" 처럼 슬래시가 더 있으면 뒤를 버리고 /8 로 받아들이지 않는다.
    const [addr, bitsRaw = "32", ...rest] = entry.split("/")
    const base = ipv4ToInt(addr)
    const bits = Number(bitsRaw)
    if (base === undefined || rest.length > 0 || !/^\d{1,2}$/.test(bitsRaw) || bits > 32) throw new Error(`${name}: invalid IPv4 CIDR "${entry}"`)
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0
    return { net: (base & mask) >>> 0, mask }
  })
  if (!ranges.length) return () => false
  return (ip: string) => {
    const n = ipv4ToInt(ip.replace(/^::ffff:/i, ""))
    return n !== undefined && ranges.some(r => ((n & r.mask) >>> 0) === r.net)
  }
}
