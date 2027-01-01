/**
 * 법제처 검색 응답의 상세링크는 요청한 쪽 인증키가 든 API 주소(/DRF/lawService.do?OC=…)라, 키를 가리고 나면 열리지 않는다.
 * 같은 자료의 국가법령정보센터 공개 페이지 주소로 바꾼다. 공개 페이지가 열리는 것을 확인한 자료만 적었고(2027-01-01),
 * 나머지(조세심판·관세 해석·특별행정심판 등)는 열 수 없는 주소를 주는 대신 링크 줄을 뺀다.
 */
const PAGES: Record<string, string> = {
  prec: "precInfoP.do?precSeq=",
  detc: "detcInfoP.do?detcSeq=",
  expc: "expcInfoP.do?expcSeq=",
  decc: "deccInfoP.do?deccSeq=",
  trty: "trtyInfoP.do?trtySeq=",
  ordin: "ordinInfoP.do?ordinSeq=",
  elaw: "lsInfoP.do?viewCls=engLsInfoR&urlMode=engLsInfoR&lsiSeq=",
  ftc: "ftcInfoP.do?ftcSeq=",
  ppc: "ppcInfoP.do?ppcSeq=",
  nlrc: "nlrcInfoP.do?nlrcSeq=",
  acr: "acrInfoP.do?acrSeq=",
  school: "schlPubRulInfoP.do?schlPubRulSeq=",
  public: "schlPubRulInfoP.do?schlPubRulSeq=",
}

const API_LINK_LINE = /^([ \t]*링크: )(?:https?:\/\/(?:www\.)?law\.go\.kr)?\/DRF\/lawService\.do\?(\S*)[ \t]*(?:\n|$)/gm

export function publicLinks(text: string): string {
  return text.replace(API_LINK_LINE, (_line, label: string, query: string) => {
    const params = new URLSearchParams(query.replace(/&amp;/g, "&"))
    const page = PAGES[params.get("target") ?? ""]
    const id = params.get("MST") || params.get("ID")
    return page && id && /^\d+$/.test(id) ? `${label}https://www.law.go.kr/LSW/${page}${id}\n` : ""
  })
}
