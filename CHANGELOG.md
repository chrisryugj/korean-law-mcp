# Changelog

## [Unreleased]

## [4.15.81] - 2027-01-02

- `verify_citations`: resolve short names that the text defines for itself (#269, #270 by P4NTENG). After `「개인정보 보호법」(이하 "법"이라 한다)`, `법 제29조` and `영 제30조` are checked against that act and its decree even when the text cites other acts. Names in `『』` and `【】`, article numbers inside a name, and `이 기준`, `본 조례` are read too, and ordinary words such as `처리방법` and `위법` are no longer taken as act names.
- `verify_citations`: a short name that is only a kind of rule, such as `(이하 "조례"라 한다)`, is not applied to another rule such as `건축 조례 제6조`. `이 조례` may mean the text itself, so a missing article there is reported as ⚠, not ✗.

## [4.15.80] - 2027-01-01

- `compare_old_new`: list the annexes and forms changed by the same amendment, taken from the amendment text, above the article table. The source table holds articles only, so an amendment that changed only an annex used to end in `[NOT_FOUND]` (Enforcement Decree of the Environmental Impact Assessment Act, 2026-08-18, Annex 9), and a mixed one showed no sign that forms had changed too. If the amendment text cannot be read, the result says so. Calls for a single article (`jo`) and full enactments skip the extra request. `legal_research` (`amendment_track`) shows the same list.
- Treaty search: accept two-letter country codes in `natCd` and convert them to the ministry's numeric codes. `US` with "사회보장" returned 222 unrelated multilateral treaties and now returns the one agreement. A code that cannot be read returns `[INVALID_PARAMETER]` with the accepted forms.
- `get_english_law_text`: show only the fields the source returns in the heading, and add the promulgation number. It used to print `N/A` five times.

## [4.15.79] - 2027-01-01

- `get_english_law_text`: add `jo` to read one article (`74`, `43-2`). Only the first 50 entries were shown before, so the Labor Standards Act stopped around Article 43. `get_decision_text` takes it as `options.jo`.
- `get_english_law_text`: when the name lookup finds nothing, look for an act with exactly the same Korean or English name and read it by ID. "근로기준법" and "상법" used to return a page of `N/A` as a success. An act with no English text now returns `[NOT_FOUND]`.
- `get_admin_rule`: when a notice has no article text and is published only as an attached file, read that file and show its text under the link. 5 of 39 sampled notices were like this, including the 2027 minimum wage notice. Keyword search no longer cuts the last few characters of a text.
- Search results: links now open the public Korea Law Information Center page. They pointed to an API address that needs a key and could not be opened. Tax tribunal, customs interpretation and special administrative appeal results, which have no confirmed public page, no longer show a link.
- `search_life_law`: when an everyday question has no match, try the term the law uses first. "월급을 못 받았어요" now searches "임금체불" instead of "월급", which listed survivor benefits for crime victims first.

## [4.15.78] - 2027-01-01

- `search_decisions`: outside the court precedent domain, when a query matches no title, search the full text once more, newest first, and say so at the top of the result. Constitutional Court "낙태" goes from 0 to 15 results and "표현의 자유" from 0 to 1,082. If the full-text search fails, return that error instead of `[NOT_FOUND]`. Case-number searches, lists without a query and searches with an explicit scope are unchanged, and the research chains do not run the extra search.
- `search_life_law`: when the whole question has no match, retry with fewer words before asking the public everyday-law server, and wait for that server once for up to 6 seconds. If it does not answer, return `[NOT_FOUND]` with a hint to pass `keywords`. On 2027-01-01 that server was down and such questions ended in `[EXTERNAL_API_ERROR]` after about 25 seconds.
- Empty results: the suggested retry no longer repeats the two words just searched.
- `execute_tool`: accept a search term sent as `query` when the tool takes it under another name (`question`, `term`, `lawName` and similar), which used to end in `[INVALID_PARAMETER]`. Only calls that already failed are retried, and identifiers such as `id` and `mst` are never filled in. If the arguments are still wrong, the error lists the argument names the tool accepts. In 200 first calls written from the descriptions alone, failures fell from 26 to 16.

## [4.15.77] - 2026-12-31

- `verify_citations`: return a finished check that found wrong citations as a normal MCP result. The `[HALLUCINATION_DETECTED]` label and warnings stay in the text, and the CLI still exits with code 1.
- `analyze_document` and `legal_research` (`document_review`): flag termination or price changes at will by the stronger party, clauses that bar objections or damage claims, forfeited deposits and waived key money. Clauses that let the weaker party leave at any time are not flagged.
- `time_travel` and `amendment_track`: when the query names an article, show that article only. The change counts still cover the whole act.
- Research tools: label an empty section `[NOT_FOUND]` and a section that could not be fetched `[FAILED]`, `[UNCONFIRMED]` or `[UPSTREAM_NO_DATA]`, instead of `[NOT_FOUND / FAILED]` for both.
- Rate limit messages: say when to retry first, and that an API key is not required.
- `get_law_text` description: state that `lawName` works in place of `mst` or `lawId`. Server instructions: point tax tribunal, customs, constitutional, treaty and English-law lookups to `search_decisions`.

## [4.15.76] - 2026-12-31

- `get_penalties`: leave out articles that belong to another act, back-references, exclusion clauses such as "제277조의 과태료는 제외한다" and quoted replacement text when reading which duties a penalty covers, and include the middle articles of a "제14조 내지 제16조" range. Across the penalty provisions of 80 acts (6,456 lines), article numbers that do not exist in the act fell from 20 to 1, and the remaining one is correct (#260, #261, @P4NTENG).
- `ordinance_radar`: when the purpose article names no parent act, look up the acts cited in the body (up to eight) instead of ending with `[NO_PARENT]`. When it does name one, mention the other cited acts in one line without extra requests, and look them up with `bodyCites=true`. Only deleted or moved articles, former names and repealed acts are reported (#262, #263, @yabooung).
- `ordinance_radar`, `get_ordinance` and `compare_ordinance_with_law`: choose the ordinance whose name matches instead of the first search hit. If none matches, `ordinance_radar` states which ordinance was checked and lists the other candidates.
- `ordinance_radar`: treat act names that differ only in spacing as one act, and do not count an ordinance's own enforcement rule as a parent act.

## [4.15.75] - 2026-12-25

- Keep search terms and request text out of server logs. Timeouts, connection failures and cancelled requests record the host name only. A malformed body records the error type, an unexpected client message records the reason without its content, and broken XML from a source records the severity only. Errors returned to the caller are unchanged.
- Leave the `outputPath` argument and its description out of the tool list and `discover_tools` on hosted servers, which cannot save files. Local runs still show both.
- State in contract clause and dispute research results that they are not legal advice. A contract with no matching rule is no longer labelled safe.
- Ask for questions without personal details in the everyday-law tool and the server instructions.
- Correct the Claude plugin guide: what each tool does, which text goes to which public source, and why a citation check can return an error result.

## [4.15.74] - 2026-12-24

- Send explicit DRF response types, including XML for generic calls that previously relied on defaults. Reject overrides of common parameters. Set a matching Accept header unless supplied and stamp the HTTP Date after pacing on every send.
- Keep legal effective dates separate from the request time. Request at most 100 rows per lsHistory page and calculate pagination using the transmitted size.
- Retain the agency request budget, client quotas and tool catalog. Includes the 4.15.73 input checks.

## [4.15.73] - 2026-12-24

- Validate law change dates and article-history ranges before transmission, including direct and nested tool calls. Keep the established default article-history range in the client. Only require an effective date for the effective-law detail selector that needs it. Preserve current ID lookups and list searches.
- Reject blank selectors, invalid page sizes, malformed credentials, control characters and inappropriate query values before reserving agency capacity. Count rejection reasons without recording content or keys.
- Preserve the agency pacing limit, per-client quotas, shared refill and tool catalog.

## [4.15.72] - 2026-12-24

- Reuse complete, positive DRF responses for concurrent identical reads. Keep cancellation, deadlines, response budgets and key redaction independent for each reader.
- Pace actual agency dispatches, release cancelled queue positions and stop duplicate searches on overload. Look up current law before sending the optional future-law query. Keep the 5-second queue limit and the configured agency cap.
- Give ordinary cloud callers a turn in refill order within the existing 16-request, three-second bound. Return shared minute quota on single cache-only calls, retain client and daily accounting and avoid charging IP quota for rejected batches. Add aggregate admission counters.

## [4.15.71] - 2026-12-24

- Let up to 16 ordinary waiters recheck the shared minute quota for up to three seconds, enough to outlast a directory burst. Stop on disconnect, IP, daily or batch limits. Only admission is retried. Each admitted request executes once.

## [4.15.70] - 2026-12-24

- Protect up to 10 upcoming shared tokens for waiting directory calls for up to 2 seconds. Priority refills at 20% of the shared rate. Keep IP, batch, daily and upstream caps in force and recheck before execution.
- Use direct directory tool names in follow-up examples and remove an unavailable wrapper from the administrative rule history description. Preserve source text and the standard tool interface.

## [4.15.69] - 2026-12-24

| 항목 | 4.15.68 | 4.15.69 |
| --- | ---: | ---: |
| 여러 사용자가 1시간 안에 같은 조회를 10번 할 때 법제처로 나가는 요청 | 10건 | **1건** |
| 분당 상한에 이르렀을 때 요청 하나가 기다리는 시간(최대) | 10초 | **5초** |

### Added

- `LAW_RESPONSE_CACHE_MB`: 법제처 조회 응답을 압축해 1시간 두고, 인증키만 다른 같은 조회에 다시 쓴다. 기본은 끔이고 운영 서버는 64MB 다. 4.15.68 의 분당 1,000건 상한을 켜자 필요한 요청이 분당 1,070~1,220건이라 조회마다 10초를 기다리고 분당 94~245건은 보내지 못했다. 종전 결과 캐시는 500개뿐이라 분당 2,000건이 들어오는 서버에서는 금방 밀려났다. 0건·없음·인증 실패 응답은 두지 않고, 응답 안 링크에 든 인증키는 가린다. 법제처 접속이 막힌 동안에도 받아 둔 자료는 답한다
- 1분 합계 로그에 받아 둔 응답을 사용한 수를 더한다

### Changed

- 분당 상한에 이르렀을 때 기다리는 시간을 최대 10초에서 5초로 줄인다. 상한을 계속 넘는 동안에는 길게 기다려도 보낼 수 있는 양이 같고 답만 늦어진다

## [4.15.68] - 2026-12-24

| 항목 | 4.15.67 | 4.15.68 |
| --- | ---: | ---: |
| 분당 5,000건이 몰릴 때 법제처로 나가는 요청(모의 시험, 가장 많은 60초) | 상한 없음 | **1,000건 이하** |

### Added

- `LAW_UPSTREAM_RPM`: 법제처(law.go.kr·easylaw.go.kr)로 나가는 HTTP 요청의 서버 전체 분당 상한. 기본은 끔이고 운영 서버는 1,000 이다. 종전 한도는 서버 키를 쓴 도구 호출만 제한해, 자체 키 호출과 도구 하나가 내는 여러 요청·재시도에는 상한이 없었다. 이제 키와 도구를 가리지 않고 나가는 요청마다 자리를 하나씩 쓰고, 1분에 고르게 나눠 보낸다. 자리가 없으면 최대 10초 차례를 기다리고, 그래도 없으면 보내지 않고 `[UPSTREAM_NO_DATA]` 로 답한다
- 상한을 켠 서버는 1분마다 보낸 요청 수, 기다린 수, 보내지 않은 수를 로그에 한 줄 남긴다

## [4.15.67] - 2026-12-24

- Align seven directory tool definitions with actual searches and rule-based text checks. Remove unsupported directory filters.
- Exclude discovery, local calls through execute_tool, and comparisons with complete current text from the shared source quota. Keep request limits and mixed comparisons metered.

## [4.15.66] - 2026-12-24

- Pause queries to a restricted law host when it returns an explicit IP denial in an HTTP 200 notice. After 60 seconds only one request may check recovery. Other callers receive a source-unavailable result during the pause.

## [4.15.65] - 2026-12-24

- Expose 106 named read-only operations on the OpenAI endpoint. Keep the standard 10-tool interface. Restrict nested options and keep local file paths and personal keys out of directory calls.
- Exempt three local transformations from upstream quota, retry a one-second shared limit once with a bounded queue, and track quota usage. Preserve client and daily limits.
- Give Claude a dedicated guide, per-call permission guidance and a visible disclaimer. Avoid unsupported case outcomes and deadlines in action plans.

## [4.15.64] - 2026-12-23

| 항목 | 4.15.63 | 4.15.64 |
| --- | ---: | ---: |
| 날짜 조건을 준 검색이 0건일 때 그 조건과 다시 찾는 법을 알리는 도구 | 4개 중 0개 | **4개 중 4개** |

### Changed

- 날짜 조건을 준 검색이 0건이면 응답에 그 조건을 적고, 기간 밖에는 자료가 있을 수 있으니 조건만 빼고 다시 찾으라고 안내한다(#249). 판례(`fromDate`·`toDate`), 조세심판(`dpaYd`·`rslYd`), 관세 해석(`explYd`), 조약(`eftYd`·`concYd`) 검색이 같다. 종전에는 기간 이야기 없이 "검색 결과가 없습니다"라고만 해서 기간 밖의 자료까지 없는 것으로 답할 수 있었다

## [4.15.63] - 2026-12-23

| 항목 | 4.15.62 | 4.15.63 |
| --- | ---: | ---: |
| 법제처가 자료 대신 안내 스크립트를 줄 때 조회 29가지 가운데 "없음"(`[NOT_FOUND]`)으로 답한 것 | 27 | **0** |
| 같은 상황에서 "민법 제103조" 인용 | `[HALLUCINATION_DETECTED]` | **`[PARTIAL_VERIFIED]`(확인하지 못함)** |
| 법제처 접속이 막힌 동안 셋째 `search_law` 호출이 답하기까지 · 그 호출의 접속 시도 | 45.0초 · 4회 | **0.0초 · 0회** |

### Fixed

- 법제처가 200 으로 `<script>alert(…)</script>` 안내 페이지를 주면 판례·해석례·법령 검색이 "없음"으로 답하던 것(#248). 응답이 웹 페이지인지 볼 때 `<!doctype`·`<html` 로 시작하는 것만 걸러 `<script>` 는 0건짜리 자료로 처리됐다. `search_decisions` 18개 종류와 `search_law`·`get_law_text`·`get_annexes` 등 29가지 조회 가운데 27가지가 `[NOT_FOUND]` 였고 `verify_citations` 는 실제로 있는 조문을 지어낸 인용이라고 했다. 이제 `[UPSTREAM_NO_DATA]` 로 답하고 안내 문구를 함께 적는다. 다시 물어도 같은 답이라 재시도하지 않는다. `type=HTML` 조회는 `alert` 로 시작하는 것만 안내로 본다

### Changed

- 업스트림에 연결 자체가 다섯 번 잇따라 실패하면 15초 동안 접속하지 않고 바로 `[UPSTREAM_NO_DATA]` 로 답한다. 그 뒤 한 요청만 보내 살아났는지 보고, 응답이 하나라도 오면 풀린다. 종전에는 막힌 동안에도 호출마다 10초씩 네 번까지 다시 접속해 40초가 넘게 걸렸다(#248). 응답이 느린 시간 초과는 치지 않으므로 무거운 조회 하나가 다른 조회를 막지 않는다. 호스트마다 따로 친다
- 취약점 권고에 따라 `hono` 4.13.28 (GHSA-fchq-xxfc-3c5m)

## [4.15.62] - 2026-12-23

| 항목 | 4.15.61 | 4.15.62 |
| --- | ---: | ---: |
| 검색어에 가운뎃점 `·` 이 든 도구 호출 13가지 가운데 "없음"으로 답한 것 | 12 | **1** |
| 실제 조례·규칙 40건의 `「이름」 제1조`: 있다고 판정(✓) | 0(✗ 31) | **40** |
| 실제 훈령·예규·고시 25건의 `「이름」 제1조`: 있다고 판정(✓) | 0 | **17**(⚠ 8: 조로 나뉘지 않은 규정) |
| 현행 법령 5,655개의 `「이름」 제1조`: 맞는 법령으로 판정 | 4,633 | **5,655** |
| 낫표 없는 `이름 제1조`: 맞는 법령으로 판정 · 다른 법령을 ✓ 로 냄 | 4,749 · 12 | **5,616 · 0** |
| 평가 정답표의 별표 인용 13건: 읽은 것 | 0 | **13**(✓ 10 · ⚠ 3) |

### Added

- `verify_citations` 가 자치법규(조례·규칙)와 행정규칙(훈령·예규·고시) 인용을 그 규정의 본문과 대조한다. 전에는 법령 검색만 보고 실제로 있는 `「서울특별시 광진구 주차장 설치 및 관리 조례」 제3조` 를 지어낸 인용(✗)이라고 했다. 지자체 이름은 `서울시`·`경기도 수원시`·`부산광역시동래구` 처럼 적어도 맞추고, `광진구 주차장 … 조례` 처럼 짧게 적어도 그런 지자체가 하나면 읽는다. `중구` 처럼 여럿이면 ⚠ 로 두고 어느 지자체인지 적으라고 한다. 조·항·호·조 제목·별표 제목을 견주고, 조가 옮겨 갔으면 새 번호를 알린다. 조로 나뉘지 않은 지침과 기관 내부 규정(취업규칙 등)은 ⚠ 이고 ✗ 로 내지 않는다. 낫표로 적은 조례가 그 지자체에 없으면 ✗ 다. 같은 문단의 `같은 조례`·`같은 규칙`·`같은 규정` 도 앞의 규정으로 읽는다
- `verify_citations` 가 별표·서식 인용을 읽어 그 법령의 별표 목록과 대조한다(#244 4.15.60 재평가에서 못 읽음으로 남은 별표 인용 13건). 전에는 별표 인용을 읽지도, 읽지 않았다고 알리지도 않아 없는 별표를 들어도 표시가 없었다. 읽는 꼴: `별표 2의2`, `[별표 5]`, `별표1`, `(별표 4)`·`<별표 4>`·`〔별표 4〕`(괄호 앞 법령명), `같은 법 시행규칙 별표 3`, `영 별표 1`, `제21조제1항 및 별표 5`·`제57조 [별표 17]`·`제57조(별표 17)`·`제89조 관련 별표 23`(앞 인용의 법령), `별표 1(제3조 관련) 및 별표 2`(괄호 안 조문은 근거라 나열을 끊지 않는다), `별지 제3호의2서식`, 서식 머리글 `■ 의료법 시행규칙 [별지 제1호서식]`. 나열은 적힌 번호를 모두 읽는다: `별표 1 및 3`, `별표 1·2`, `별표 1, 2 및 3`, `별지 제1호서식 및 제2호서식`, `별지 제1호·제2호서식`(서식이 끝에만 붙어도 앞 번호도 서식). 범위(`별표 1부터 3까지`, `별표 1~3`, `별표 1 내지 3`, `별표 28의9부터 28의11까지`, `별지 제3호서식부터 제5호서식까지`)는 적힌 두 끝을 읽고, 끝 번호 줄에 가운데 번호는 보지 않았다고 적는다. 법령명은 조 인용과 같은 규칙(역추적·같은 법·같은 영·줄임말·나열·표 칸·낱말 뒤 괄호)으로 정한다. 번호 없는 `별표` 는 법령명에 바로 붙을 때만 읽고, 별표가 하나뿐인 법령이면 그 별표로 본다(법제처는 번호 없는 별표를 별표번호 0000 으로 준다)
- 별표 번호로 읽지 않는 꼴: 띄어 쓴 "의" 뒤 숫자에 호·항·목·셈말이 붙은 `별표 1의 2호 가목`(별표 1 안의 제2호가목)·`별표 28의 2배`·`별표 23의 3회`, 숫자에 바로 붙은 셈말(`별표 1개`, `별표 5점`), 나열 뒤 수량·날짜·소수·조(`별표 1, 3년 이하`, `별표 1 및 2회 위반`, `별표 1, 3.5%`, `별표 4, 2024. 1. 1. 시행`, `별표 1, 3 이상`, `별표 1 및 제3조`, `별표 4 및 1,000만원`), 나열 숫자에 조사·부호가 아닌 낱말이 이어지는 꼴(`별표 1 및 제2종 근린생활시설`, `별표 2, 5톤 이상 차량`), 줄이 바뀐 뒤 번호(`별표 1` 다음 줄 `2. 신청서`), 자리표시(`별표 ○`), 번호 없는 `별지 서식`. 붙여 쓴 `별표 2의2` 와 셈말 없이 띄어 쓴 `별표 2의 2에 따라` 는 가지번호다. `별표 1-2` 는 가지번호인지 범위인지 몰라 ⚠ 로 둔다
- 별표 목록은 법령 본문(target=law, 현행 MST)의 별표단위에서 법령마다 한 번 받고 6시간 둔다(캐시 키 `annexindex:`). 별표 검색 색인(licbyl)은 개정으로 생긴 별표를 늦게 싣는다(#77). 있으면 ✓ 와 실제 제목, 없으면 ✗ `[NOT_FOUND]` 와 범위(별표 1~N, 별지 제1호~제N호서식), 삭제된 별표·서식은 ✗ `[DELETED]` 이고 종류(별표/서식)와 가지번호까지 견준다. 괄호 제목은 실제 제목 끝의 "(제N조 관련)" 을 떼고 조 제목과 같은 기준으로 견준다. 서식 제목이 다르면 ⚠ 다(서식은 약칭으로 부르는 일이 많다). 쪽 표시(`(앞쪽)`)와 설명 괄호는 제목으로 보지 않는다. 법령을 못 정하거나 목록을 못 받으면 ⚠ 이고 ✗ 로 내지 않는다. 별표 안의 호·목("별표 1 제2호가목")은 보지 않았다고 적고 `get_annexes` 를 안내한다
- 확인 상한(`maxCitations`)은 조 인용 다음 차례로 나눠 쓰고, 별표 목록(큰 본문)은 조 인용 검증을 마친 뒤 받는다. 조 인용의 결과·순서는 그대로이고 별표 결과는 "▶ 별표·서식 인용" 절과 "별표·서식 인용 N건" 줄로 따로 낸다. 별표 인용이 없는 글의 출력은 종전과 같다
- 평가 세트 89개 부분(실제 법제처 응답) 재실행: 조 인용 789줄 가운데 6줄이 바뀌었다. 앞이 잘려 ⚠ 였던 "부패방지 및 국민권익위원회의 설치와 운영에 관한 법률" 2줄이 ✓ 가 됐고, ⚠ 4줄은 가까운 법령으로 법률 대신 그 시행령을 든다. 판례 절은 그대로다. 정답표의 별표 인용 13건(모두 맞는 인용)은 못 읽음 13건에서 ✓ 10건·⚠ 3건(법령명 미상 2건, 제목의 조사 차이 1건)이 되고 ✗ 는 0건이다. 세트 밖 법령 16개에 있는 번호와 없는 번호 48건을 섞어 돌린 결과(✓ 30건·✗ 18건)는 별표 검색 색인과 모두 같다. 공개된 정부 문서에서 뽑은 별표·서식 인용 118건은 ✓ 109건·⚠ 7건·✗ 2건이고, ✗ 2건은 원문이 틀린 인용(별표가 없는 법률의 별표)과 그 뒤 삭제된 서식이다

### Changed

- `verify_citations` 가 삭제된 조·서식을 삭제됐다고 적은 글("제13조 삭제", "별지 제5호서식을 삭제하고")은 맞는 말로 본다(✓). 전에는 ✗ `[DELETED]` 였다
- `verify_citations` 는 글에서 추정한 법령(그 법률이 나오기 전의 "법 제N조")으로는 ✗ 를 내지 않고 ⚠ 로 둔다
- 이름이 꼭 같은 법령이 없을 때 드는 가까운 법령을 글의 이름과 낱말이 가장 많이 같은 것으로 고른다. "체육시설의 설치 및 이용에 관한 법률" 에 "가축분뇨의 관리 및 이용에 관한 법률" 을 들던 것이 "체육시설의 설치ㆍ이용에 관한 법률" 이 됐다
- `verify_citations` 의 조 제목 대조에서 조사 "의" 만 더한 표기("성실의 의무" ← "성실 의무")도 ⚠ `[TITLE_PARTIAL]` 이다(전에는 ✗ `[CONTENT_MISMATCH]`). 조사를 뺀 표기와 같은 축이고, 별표 제목 대조에서 맞는 인용 "별표 23(행정처분의 기준)"(실제 "행정처분 기준")이 ✗ 로 나와 맞췄다. 평가 세트의 조 제목 판정은 바뀌지 않는다

### Fixed

- 검색어에 가운뎃점 `·` 이 들면 자치법규·판례·해석례·헌재결정례·위원회 결정·조세심판·별표·용어·조약 검색이 0건이던 것. 법제처 검색은 법령·행정규칙만 `·`(U+00B7)를 `ㆍ`(U+318D)와 같게 보고 나머지는 0건을 준다. 검색어의 가운뎃점(`·‧•・･∙⋅`)을 `ㆍ` 로 바꿔 보낸다. 실측: 해석례 `설치·운영` 0 → 127건, 공정위 `표시·광고` 0 → 104건, 조세심판 `취득·보유` 0 → 269건, 조약 `문화·교육` 0 → 43건, 자치법규 `광진구 설치·운영 조례` 0 → 46건, `식품 등의 표시·광고에 관한 법률 시행규칙` 별표 0 → 13건
- `verify_citations` 가 긴 법령명의 앞을 잘라 ⚠ 로 두거나 다른 법령으로 답하던 것. 낫표 안의 이름은 숫자·쉼표·한자·조 번호가 들어도 통째로 읽고("「10ㆍ27법난 피해자의 명예회복 등에 관한 법률」", "「관세법 제68조에 따른 특별긴급관세 부과에 관한 규칙」 제3조"), 낫표가 없으면 검색 결과에서 글에 적힌 이름과 끝까지 같은 법령을 찾는다. `○○ 직제`·`○○강령`·`공무원임용령`·`○○통칙` 도 법령명으로 읽는다
- 이름이 같은 현행 법령이 있는데 검색 순서 때문에 폐지·다른 법령으로 답하던 것("도로의 구조·시설 기준에 관한 규칙" 이 ⌛ 폐지로 나왔다). 띄어쓰기와 가운뎃점을 뺀 이름이 같은 법령을 먼저 본다. 가운뎃점이 든 현행 법령 464개를 `·` 로 적어도, 가운뎃점을 빼도 모두 첫 결과로 나온다(종전 457개)
- `verify_citations` 가 별표 다음 조 인용("「주차장법 시행규칙」 별표 1 및 제6조")의 법령을 모른다고 하던 것. "인증수수료는 규칙 제90조" 처럼 조사 뒤에 온 맨 규칙·규정·조례는 이름으로 읽지 않는다
- `verify_citations` 가 인용이 많은 긴 글에서 읽는 시간이 글 길이의 제곱으로 늘던 것(4.15.61 에도 있었다). 인용마다 표 칸을 확인하려고 그 줄의 시작을 글을 거슬러 다시 찾았다. 줄바꿈과 빈 줄 자리를 글마다 한 번 구해 두고 찾는다. 줄바꿈 없는 글에서 "의료법 제4조 " 2만 번(16만 자)은 1.8초에서 46ms, "제1조 별표 4 [별표] " 2만 번(28만 자)은 조·별표를 함께 읽어 63ms 다. 판독 결과는 같다(평가 세트 조 인용 789건, 무작위 글 4천 편의 표 칸·빈 줄·조 인용 판독 모두 종전과 같다)

## [4.15.61] - 2026-12-22

### Fixed

- `verify_citations` 의 조 제목 대조(#244 4.15.60 재평가에서 놓친 "조 제목 다름" 12건). 글자 두 개씩의 겹침(bigram 0.25)으로 비교해 "의사 등의 신고 및 보고" 와 "의사 등의 감염병 발생신고", "청문의 공개" 와 "청문의 종결" 도 같다고 했다. 이제 띄어쓰기·가운뎃점·쉼표만 다르면 ✓ 제목 일치, 인용 제목이 실제 제목의 두 글자 이상 조각으로만 같은 차례로 이루어진 줄임·조사 생략("의견 수렴" ← "고정형 영상정보처리기기 설치 시 의견 수렴", "성실 의무" ← "성실의 의무")이면 ⚠ `[TITLE_PARTIAL]`, 실제 제목에 없는 글이 있으면 ✗ `[CONTENT_MISMATCH]` 다. 평가 세트에서 정답이 맞음인 제목 괄호 48건 가운데 줄임·조사 생략은 없었다(띄어쓰기만 다른 1건·가운뎃점만 다른 2건은 일치로 남는다). 죄명 괄호는 조 제목 전체가 죄명에 들어 있어도 맞다(제269조 "낙태" → 자기낙태죄). 항 뒤 괄호가 조 제목 전체를 품고 그 항에 맞게 좁혀 쓴 풀이("제81조 제1항(변상금의 산정)" ← 제목 "변상금")도 맞다
- `verify_citations` 가 조 번호 바로 뒤 제목 괄호에 항을 이어 쓴 인용("「행정절차법」 제21조(처분의 통지)제1항")의 괄호를 항 글과도 비교해 ✓ 로 넘기던 것. 이 자리 괄호는 조 제목과만 비교한다(항 뒤 괄호 "제56조제2항제3호(…)" 는 종전대로 항·호의 풀이와도 비교한다). 항·호를 든 인용도 제목이 같으면 "제목 일치" 를 적는다. 조 번호와 괄호 사이 강조 표시("제48조**(성실 의무)")도 건너 제목을 읽는다
- `verify_citations` 가 폐지 법령 「예산회계법」 을 ⌛ 폐지가 아니라 "다른 법령으로만 매칭" ⚠ 로 내던 것. 연혁 이름 검색을 30행만 받아 앞 58행을 채운 「기업예산회계법」 연혁에 밀렸다. 한 번에 100행을 받는다(조회 수는 같다)
- `verify_citations` 가 삭제된 호·항(의료법 제66조제1항제5호 "5. 삭제<2020.12.29>")을 ✓ 실존으로 내던 것. 조처럼 ✗ `[DELETED]` 로 낸다
- `verify_citations` 가 법령명 줄임말과 낱말 뒤 괄호의 조를 읽지 못하던 것. 글에 나온 법률이 하나뿐이면 "법 제28조의6"·"영 제28조"·"시행령 제28조" 의 "법"·"영"·"시행령" 을 그 법률·그 시행령으로 읽는다(둘 이상이면 종전대로 미상). 법령명 바로 뒤 나열의 "시행령"("「폐기물관리법」 제68조제3항제1호, 시행령 제38조의4")은 그 법령의 시행령이다. 같은 문장 앞 인용에 이어 낱말 뒤 괄호에 조만 들면("시정명령(제63조제1항)") 앞 인용의 법령이다. 평가 세트 89개 부분에서 법령명이 새로 정해진 인용 32건은 모두 정답표의 법령과 같다
- 위 고침으로 평가 세트(4.15.60 의 89개 부분, 실제 법제처 응답)를 다시 돌리면 어긋남 ✗·⌛ 은 test 6→7·c 30→38 건이고 ⚠ `[TITLE_PARTIAL]` 이 test 2·c 5 건 더 있다(test 9건·c 43건 모두 표시). 정답이 맞음인 인용을 어긋남으로 낸 것은 0건 그대로다. b 의 어긋남 12건은 모두 "작성 뒤 개정" 이라 문서 날짜를 받지 않는 이 모드의 과제 밖이다

## [4.15.60] - 2026-12-21

### Fixed

- `verify_citations` 가 조건·범위를 적은 작성자 메모 괄호("「통신비밀보호법 시행령」 제41조제2항제2호(해당하는 경우에만)")를 조 제목으로 읽어 `[CONTENT_MISMATCH]` ✗ 를 내던 것(#244 평가 d045). "만"으로 끝나거나 "해당하·해당되·해당할"이 들었거나 "에 한함·한정"으로 끝나는 괄호는 조 제목으로 보지 않는다. 법령 30개의 현행 조 제목 7,914개에 이 꼴은 없다. "경우"·"때"로 끝나는 조 제목은 있어(민사소송법 제386조(화해가 성립된 경우)) 그 말로는 거르지 않는다. 평가 세트에서 정답표가 제목으로 적은 괄호 69개 가운데 버려지는 것은 없다
- `verify_citations` 가 죄명 괄호("「형법」 제270조제1항(의사낙태죄)")를 조 제목 "의사 등의 낙태, 부동의낙태" 와 글자 유사도로만 비교해 ✗ 를 내던 것(#244 평가 d063). 죄명은 조 제목에서 "등"·띄어쓰기·문장부호를 뺀 글에 들어 있으면 맞는 것으로 본다. 조 제목 자체가 죄명인 조(상법 "비밀누설죄")가 있어 죄명 괄호를 대조에서 빼지는 않는다
- `verify_citations` 가 괄호 없는 조 제목을 끼운 나열("「공익신고자 보호법」 제12조 비밀보장, 제15조")의 둘째 조를 "법령명 추출 실패"로 내던 것(#244 평가 d075). 앞 인용과 이 인용 사이가 띄어 쓴 낱말 셋까지와 접속어뿐이면 나열로 읽는다. 조 번호에 붙어 시작하는 말("제21조에 따른 사전통지 및 제22조")이나 문장을 끝맺는 말("포함되는지")이 든 사이는 종전대로 잇지 않는다

### Changed

- `verify_citations` 의 법령명 후보 검색 순서(#244 평가 b d069, 조회 한도에 걸린 3줄). 원문 그대로의 후보를 먼저 보고 나머지는 짧은 후보부터 보며, 짧은 후보를 품은 법령명이 검색 결과에 없으면 그 후보로 끝나는 더 긴 후보는 검색하지 않는다(법제처 이름 검색은 부분 일치). 연혁(폐지) 검색도 같은 순서로 하고 같은 후보는 한 호출 안에서 한 번만 검색한다. 고르는 결과는 종전과 같다. d069 해석례 인용 6건의 조회는 47번에서 12번, 평가 세트 89개 부분 전체(가짜 법제처)는 1,073번에서 1,011번이 되고 한도를 넘는 부분은 없어진다. 앞에 문장 낱말이 붙은 여러 낱말 법령명("그러나 공공기관의 정보공개에 관한 법률")은 조회가 한 번 늘 수 있다

## [4.15.59] - 2026-12-21

### Fixed

- `verify_citations`·조례 대조(`compare_ordinance_with_law`·`ordinance_radar`)에서 "같은 법" 이 조 번호 없이 낫표로만 든 법률을 가리키면 앞의 다른 법률로 풀던 것을 고쳤다(#246). "주차장법 제19조에 따른 부설주차장은 「건축법」에 따른 건축물로서 같은 법 제11조" 의 둘째 인용을 주차장법 제11조로 읽었다. 앞 인용 뒤 같은 절(쉼표·마침표·쌍점·빈 줄로 끊기지 않은 구간) 안의 낫표 법률을 가리킨다. 시행령·시행규칙은 떼고 법률만 보며, 조례·규칙은 법률로 삼지 않는다. 문단 경계 비승계 규칙은 그대로다. 절 조건은 법제처 해석례 21-0307 처럼 앞 문장에서 지나가며 든 「민법」 을 고르지 않기 위해 두었다
- `get_penalties` 가 벌칙 조문의 "제A조부터 제B조까지" 를 본조 번호로만 펼쳐, "제44조의2부터 제44조의4까지" 에서 제44조의3 이 빠지고 "제9조의2부터 제12조까지" 에 본조 제9조가 섞이고 "「민법」 제750조부터 제752조까지" 가 이 법의 조로 들어가던 것을 고쳤다(#247). 같은 조 안의 범위는 가지번호로 펼친다. 조가 다른 범위는 가지조로 시작하면 본조를 넣지 않고, 가운데 조는 본조만 넣는다(가운데 조의 가지조 수는 글만으로 알 수 없다). 끝 조가 가지조면 본조와 그 앞 가지조까지 넣는다. 낫표 다른 법으로 시작한 범위는 끝 조까지 뺀다
- `verify_citations` 가 법령명을 읽지 못하던 꼴(#244 법령 맞춤 평가 4.15.58 재실행, "법령명 추출 실패" 186줄 가운데 72줄). 표 칸 첫머리 인용은 같은 행 앞 칸의 법령명(앞 칸이 "같은 법" 이면 앞 행의 법률)을 쓴다. 나열 사이의 조 제목 괄호("「형법」 제136조(공무집행방해), 제144조"), 법령명 뒤 정의 괄호("(이하 …이라 함)"), 마크다운 강조 표시(`**`), 낫표 뒤 조사("「행정사법」에서 제2조")를 건너 읽는다. "같은 영" 은 같은 문단 앞의 시행령을 가리킨다
- `verify_citations` 가 "같은 조 제2항"·"같은 항 제5호" 를 인용으로 읽지 않던 것(#244). 같은 문단 앞 인용의 조·항으로 읽고, 앞 인용의 법령명을 모르면 읽지 않는다. "제21조(처분의 사전 통지) 제1항" 처럼 조 제목 뒤에 적은 항·호도 인용으로 읽는다(전에는 조만 검사했다)
- `verify_citations` 가 맞는 인용을 어긋남으로 내던 것(#244). 항·호를 든 인용 뒤 괄호가 그 항·호의 풀이면("제56조제2항제3호(거짓된 내용을 표시하는 광고)") 조 제목과 달라도 `[CONTENT_MISMATCH]` 로 내지 않는다. 출처 표시 괄호("(국가법령정보센터)")를 조 제목으로 읽지 않는다. 옛 이율 표기 "연 5푼"(민법 제379조)·"연 5분"을 5퍼센트로 읽는다. 인용 뒤 다른 낫표 이름이 나오면 그 뒤 수량은 이 인용과 대조하지 않는다. "제82조의 5년 규정" 을 제82조의5 로 읽지 않는다. 문장 낱말 뒤의 맨 "법"("상태에 따라 법 제25조")을 법령명으로 검색해 "법령 없음" ✗ 를 내던 것은 법령명 미상 ⚠ 로 둔다
- 기여: @heeoneie (#246·#247 원인과 고칠 방향), @patrol-jev (#244 평가와 답 원문)

## [4.15.58] - 2026-12-20

### Added

- `search_decisions` 의 확인된 0건 신호(#243, #245). 법제처 XML 의 루트가 맞고 `totalCnt=0`·`page=1`·항목 없음을 분명히 답한 첫 쪽 검색에만 MCP 결과 메타데이터 `_meta.emptyConfirmed: true` 를 붙인다. 대상은 `precedent`(기본 목록)·`interpretation`·`tax_tribunal`·`constitutional`·`admin_appeal`·`appeal_review`·`acr_special`, 판례 보정 검색은 모든 시도가 이 조건일 때만. 뒤쪽 페이지, 로컬 필터 뒤 0건, 불완전한 사건번호 후보 스캔, 응답·파싱 실패에는 붙이지 않는다. 신호가 없으면 미확인이고, 있어도 그 호출 범위만 뜻한다. 본문 텍스트·`isError`·입력 스키마는 그대로. 실제 법제처 응답으로 확인: 없는 말 검색 5갈래 모두 신호, 결과가 있는 검색은 신호 없음
- 기여: @simdorei (#243 제안, #245)

## [4.15.57] - 2026-12-20

### Fixed

- `verify_citations` 가 인용한 호(號)를 확인하지 않아, 조·항이 있으면 없는 호도 `[VERIFIED]` 로 냈다(#242, 민법 제777조 제9호). 인용한 항의 호 목록(항 인용이 없으면 조의 항 객체 전부)에서 호를 찾아 없으면 `[NOT_FOUND] 제L호 없음 (최대 제M호)` 또는 "호로 나뉘지 않은 항·조문" 으로 낸다. 호 목록이 비었는데 본문에 "각 호"가 있으면 응답 누락일 수 있어 ⚠ 로 둔다. 가지 호("제15호의2")는 법제처가 `호번호: "15."` + `호가지번호: "2"` 로 주는 것을 실측해 맞췄다. 운영 서버에서 받은 원본 응답 11건 대조: 4.15.56 은 없는 호 6건이 모두 VERIFIED, 고친 판은 6건 모두 ✗·있는 호 4건 ✓
- `applicable_law` 의 항·호 자르기가 제15호를 고를 때 제15호의2 를 같이 내던 것
- 키에 등록하지 않은 서버 IP·도메인에서 부를 때 법제처가 200 으로 주는 인증 실패 봉투(`{"Response": {"result": "사용자 정보 검증에 실패하였습니다."}}`)를 결과로 넘겨, `verify_citations` 가 실존 조문까지 "해당 조문 없음" ✗·`[HALLUCINATION_DETECTED]` 로 냈다. 이제 "키 인증 실패" 오류로 내고 인용은 ⚠ "조문 조회 실패" 가 된다

### Changed

- `verify_citations` 나열 인용(#244): "민법 제393조 및 제394조" 처럼 앞 인용과 이 인용 사이가 접속어(및·또는·와·과·내지·부터·쉼표·가운뎃점)뿐이면 앞 인용의 법령명으로 판정한다(전에는 "법령명 추출 실패" ⚠). 같은 조의 항·호 나열("제1항 및 제2항", "제1호, 제2호 및 제15호의2")도 인용으로 더해 검사한다. 수준이 다른 꼬리(조 인용 뒤 "및 제2항", 항 인용 뒤 "및 제2호")는 모호해 읽지 않는다
- 기여: @heeoneie (#242 보고·고칠 방향), @patrol-jev (#244 평가)

## [4.15.56] - 2026-12-20

### Fixed

- 판례 사건번호 검색에서 2쪽을 요청했는데 1쪽이 다시 오면 그 응답을 2쪽으로 세어 `caseNumberScan.complete` 가 true 가 되고 `[NOT_FOUND]` 를 내던 것을 고쳤다(#241). 응답 쪽 번호가 요청과 다르면 그 응답은 확인 건수와 결과에서 빼고 `pageMismatch` 로 사유를 알리며, 같은 page 재조회를 안내한다. 검색 보정이 문장 속 사건번호로 쪽을 넘길 때와 헌재결정례 사건번호 검색(`search_decisions` constitutional)의 다음 쪽 안내에도 같은 결함이 있어 함께 고쳤다
- 기여: @lawcroach-afk (#241)

## [4.15.55] - 2026-12-18

### Fixed

- 폐지 행정규칙 감지가 실행 예산 소진·취소를 삼켜 "폐지 이력 없음" 으로 끝나던 것을 고쳤다(#238). 같은 계열로, 다른 도구가 보조로 부르는 공개 도구(search_law 0건 폴백의 행정규칙·자치법규 검색, explain_legal_term 의 용어 도구 넷, get_penalties 가 부르는 get_annexes)가 예산 소진·취소를 오류 결과로 바꿔 부르는 쪽이 "검색 결과 없음"·"[NOT_FOUND] 찾지 못했습니다"·"부과기준 별표를 찾지 못했습니다" 로 답하던 것도 고쳤다. 이제 예산 소진·취소로 알린다. MCP 로 직접 부른 도구의 출력은 그대로다
- 행정규칙 부분 조회(`get_admin_rule` 의 `jo`)가 공백부터 지워 "제5조 제1항" 의 항 꼬리를 떼지 못하던 것을 고쳤다(#239). 행위시법 판단(`applicable_law`)의 조·항 가르기도 "제10조의2 1항" 의 항을 놓치고 조 전체를 비교하던 같은 결함이 있어 함께 고쳤다
- 조를 고르는 `jo` 인자에 항 꼬리("제10조의2 제1항")가 붙으면 조 필터를 조용히 무시하고 전체를 보여주던 도구 다섯 곳(`get_upcoming_changes`·`get_delegated_ordinances`·`compare_ordinance_with_law`·`compare_old_new`·`get_three_tier`)을 고쳤다. 항·호 꼬리를 떼고 그 조로 거르며, 조로 읽지 못하는 입력은 조회 전에 `[INVALID_INPUT]` 으로 알린다. 6자리 JO 코드("001002")는 다른 도구처럼 제10조의2 로 읽는다
- 단건 조회의 미스 확인이 재시도 마지막 시도에서 돌지 않던 것을 고쳤다(#240). 같은 함수가 재시도 여부를 안티봇 우회 전 원본(200 챌린지 페이지)으로 판정해, 우회 뒤 받은 503·404 를 시도가 남아도 그대로 돌려주던 것도 고쳤다
- 기여: @751836594 (#238, #239, #240)

## [4.15.54] - 2026-12-17

### Fixed

- 조례 대조(`ordinance_cite_check`)가 앞에 법령 인용 없이 "같은 법 시행령"을 만나면 "undefined 시행령"·"undefined 시행규칙"을 근거법으로 만들던 것을 고쳤다(#236). 조례 시행규칙을 낫표로 인용하면 앞의 법령명이 조례 이름으로 바뀌어 뒤의 "같은 법 시행령 제8조"가 "…조례 시행령"이 되고 근거법 목록과 맞지 않던 것도 고쳤다. "같은 법"은 법·법률로 끝나는 앞의 법률만 가리킨다
- 인용 검증(`verify_citations`)도 같은 규칙으로 맞췄다. 조례·규칙·규정 인용 뒤의 "같은 법"은 그 앞의 법률을 가리키고, 앞에 법률이 없으면 법령명 미상으로 둔다
- 신·구조문대비표(`amendment_table`)의 조사 나누기가 한쪽 꼬리 공백을 다른 쪽 칸에 넣어 "…또는 군수 (이하…" 처럼 공백이 하나 더 들어가던 것을 고쳤다(#237). 무작위 입력 100만 건에서 현행·개정안 글이 원문 그대로 이어지는 것을 확인했다. 밑줄 경계는 그대로다
- 기여: @751836594 (#236, #237)

## [4.15.53] - 2026-12-17

### Fixed

- 서버 키 폴백의 클라이언트별 하루 몫(`FALLBACK_PER_IP_DAILY`)이 클라이언트의 첫 요청과 24시간 창이 지난 뒤 첫 요청에서는 검사되지 않아, 하루 몫보다 큰 JSON-RPC 배치가 공유 분당·일일 버킷을 쓰고 하루 몫을 넘긴 수를 기록하던 것을 고쳤다(#233). 공용 출구 IP 는 지금처럼 집계만 한다
- 배치 크기가 하루 몫이나 분당·일일 버킷 용량보다 커서 기다려도 통과할 수 없으면 "N초 뒤 재시도" 와 `Retry-After` 대신 몇 건 이하로 나눠 보내라는 사유(`batch`)로 거부한다. 몫은 쓰지 않는다. HTTP 서버의 IP별 분당 한도(`RATE_LIMIT_RPM`)도 같다. 종전엔 거부된 큰 배치가 창을 채워 같은 IP 의 단건 호출까지 1분 동안 막았다
- 벌칙 대조(`get_penalties`)가 ㉑~㉟ 항을 "제0항" 으로 적고 ㊱~㊿ 항은 항으로 읽지 못하던 것을 고쳤다(#234). 같은 20항 한정 결함이 있던 행위시법 판단의 항·호 발췌, 조례 대조의 조문 인용·개정 표시 대조도 ①~㊿ 전체를 항 번호로 읽는다. ㉠·㊀ 같은 원문자는 항으로 읽지 않는다
- 폐지·제명 변경 법령 찾기(`pickRepealed`)가 공백만 지우고 비교해, 라틴 중점(·)으로 쓴 이름이 한글 가운뎃점(ㆍ)으로 저장된 연혁과 맞지 않던 것을 고쳤다(#235). 실제 법제처 연혁은 같은 법령 이름이 가운뎃점 표기만 달리 섞여 와서 종전엔 옛 판(2012)을 골랐고, 이제 최신 연혁본(2015)을 고른다
- 기여: @751836594 (#233, #234, #235)

## [4.15.52] - 2026-12-17

### Fixed

- 판례 생사 확인(`cite_check`)이 끝자리가 빠진 사건번호("2013다6138")를 받으면 사건번호 검색의 전방 일치로 이웃 판례("2013다61381")를 대상으로 잡아, "입력 사건번호와 다른 판례가 특정됨" 경고 한 줄만 붙이고 그 판례의 후속 인용 추적과 생사 판정까지 내던 것을 고쳤다(#231, #232). 판정만 옮겨 쓰면 다른 판례의 생사가 입력 번호의 것으로 읽혔다. 이제 정확히 같은 사건번호가 없으면 `[NOT_FOUND]` 로 멈춘다. 앞부분이 같은 후보는 추적하지 않았다고 밝히고, 후보마다 `legal_analysis(mode="cite_check", caseNumber="2013다61381")` 처럼 그대로 다시 부를 호출을 적는다. 후보가 5건을 넘으면 몇 건 중 몇 건을 적었는지 밝힌다. 실제 법제처 API 에서도 "2013다6138" 은 2013다61381 한 건만 돌려줘 같은 문제가 재현됐다. 인용 검증(`verify_citations`)은 이미 정확 일치만 인정해 두 경로의 기준이 같아졌다
- 사건번호 검색의 쪽 넘기기가 응답이 밝힌 쪽 번호를 보지 않아, 2쪽을 물었는데 1쪽이라고 답한 응답에서 찾은 사건번호도 실존으로 확정하던 것을 고쳤다(#231, #232). 쪽 번호가 어긋난 응답은 어느 쪽인지, 빠진 쪽이 있는지 알 수 없으므로 미확인으로 남기고 사유에 쪽 번호 불일치를 적는다. 법제처 판례·헌재결정례 검색은 1·2쪽 모두 요청한 쪽 번호를 그대로 돌려줘서(2026. 12. 17. 실측) 정상 응답은 지금처럼 확정된다. 2쪽 이후 응답에 쪽 번호가 없으면 1쪽으로 읽혀 미확인이 된다
- 기여: @lawcroach-afk (#231, #232)

### Security

- 의존성 semver 를 7.8.6 으로 올렸다(GHSA-rfgr-cjwv-66j6, 범위 문자열 파싱 ReDoS). 개발용 vite 도 8.4.4 로 올렸다(GHSA-p4f5-76q4-ffq7). `npm audit` 0건

## [4.15.51] - 2026-12-15

### Fixed

- `get_precedent_text(caseNumber)` 와 `cite_check` 가 97헌바26 같은 헌재 사건번호를 판례(prec)에서만 찾아 실존 결정에도 `[NOT_FOUND]` 를 내던 것을 고쳤다(#229, #230). `cite_check` 는 "'해당 데이터 없음'을 사용자에게 명시하세요"까지 붙여, `verify_citations` 가 ✓ 실존으로 내는 결정을 없다고 말하게 했다. 이제 헌재 사건번호는 헌재결정례(detc)에서 찾는다. `get_precedent_text` 는 결정 본문을 주고, `cite_check` 는 실존만 확인하고 후속 인용·변경 여부는 확인하지 않았다고 밝힌다. 헌재결정례 사건번호 조회는 사건번호순(`sort=nasc`)으로 100건씩 3쪽까지 본다. 기본 사건명순에서는 2022헌마1 이 788건 중 711번째여서 `verify_citations` 도 2017헌마1·2014헌마1·2022헌마1 을 조회 한도로 미확인 처리했다
- 사건번호로 판례·헌재 결정을 찾는 `get_precedent_text(caseNumber)`·`cite_check` 가 쪽 한도에 걸리거나 응답이 중간에 비어 후보를 다 보지 못했을 때도 `[NOT_FOUND]` 를 달던 것을 고쳤다. `cite_check` 판례 갈래는 "'해당 데이터 없음'을 사용자에게 명시하세요"와 "부존재로 단정하지 마세요"를 한 응답에 같이 냈다. 이제 `[UNCONFIRMED]` 로 확인한 범위와 이어 볼 방법만 알린다. 후보를 다 보고도 없을 때만 `[NOT_FOUND]` 다
- 헌재결정례가 옛 결정 일부(90헌마1 등)의 종국일자를 "0" 으로 주면 인용 검증이 실존 줄에 "헌법재판소 0" 을, 헌재 결정 검색·본문이 "종국일: 0" 으로 내던 것을 고쳤다. 날짜가 아닌 0 은 비우고 N/A 로 표시한다
- 판례 검색(`search_decisions` domain=precedent)에 "97헌바26" 같은 헌재 사건번호를 주면 판례 DB 에는 늘 0건이라 `[NOT_FOUND]` 와 해석례·법령 검색만 안내하던 것을 고쳤다. 질의·사건번호에 헌재 사건번호가 있으면 헌재결정례 검색(`sort="nasc"`)과 `get_precedent_text(caseNumber)` 를 안내하고, 이 결과로 결정이 없다고 하지 말라고 적는다
- `get_precedent_text(caseNumber)` 에 "헌법재판소 1999. 10. 21. 97헌바26 결정"·"대법원 2018. 10. 30. 선고 2013다61381 판결"처럼 인용 문장을 주면 공백만 지운 문자열로 찾아 `[NOT_FOUND]` 가 나던 것을 고쳤다. 문장에 사건번호가 하나만 있으면 그것으로 찾는다. 둘 이상이면 아래 항목처럼 번호마다 부르라고 안내한다
- 헌재 결정 검색(`search_decisions` domain=constitutional)에 사건번호를 주면 결과가 기본 사건명순이라 정확히 같은 번호가 수백 번째로 밀리던 것을 고쳤다(2022헌마1: 788건 중 711번째). 사건번호를 주고 정렬을 정하지 않으면 사건번호순(`nasc`)으로 묻고, 띄어 쓴 사건번호도 붙여 묻는다. 그 쪽에 정확 일치가 없으면 이어 볼 page 를 알리고 부존재로 단정하지 말라고 적는다
- 헌재결정례 사건번호 조회의 후보를 "전방 일치 후보"라고 적던 것을 "사건번호 검색 후보"로 고쳤다. 헌재결정례는 97헌바26 으로 물으면 2011헌바269·2019헌바26 이 오는 식이라 전방 일치가 아니다. 판례 쪽 표기는 그대로다
- 서버 안내문(기본·공개 디렉터리 두 프로필)과 `docs/API.md`·README 에 결과 라벨의 뜻을 적었다. `[UNCONFIRMED]`·`[UPSTREAM_NO_DATA]` 는 확인을 마치지 못했다는 뜻이라 없다고 답하지 말라고 안내한다. `docs/API.md` 에는 `ErrorCodes` 라벨 전체를 표로 둔다
- 사건번호 하나를 받는 `get_precedent_text(caseNumber)` 에 사건번호를 둘 이상 주면 이어 붙인 문자열로 찾아 `[NOT_FOUND]` 가 나고, `cite_check` 는 첫 번호만 말없이 판정하던 것을 고쳤다. 이제 조회하지 않고 `[INVALID_PARAMETER]` 로 뽑은 사건번호를 모두 밝히고 번호마다 부를 호출을 적는다. 같은 번호가 되풀이되면 하나로 본다. 여러 인용을 한 번에 보는 `verify_citations` 는 그대로다
- CLI 자연어 라우터가 "2013다61381 이랑 97헌바26 아직 유효해?"처럼 판례 생사 질의에 사건번호가 여럿이면 첫 번호만 `cite_check` 로 보내던 것을 고쳤다. 서로 다른 사건번호가 둘 이상이면 문장 전체를 `verify_citations` 로 보낸다. 사건번호가 하나면 지금처럼 `cite_check` 다
- 기여: @hwangx (#229, #230)

## [4.15.50] - 2026-12-15

### Fixed

- 판례 인용 검증이 "대법원 4287민상77 판결"처럼 단기 연도와 옛 사건부호를 쓴 인용을 추출하지 못해 검증 없이 넘기던 것을 고쳤다(#227, #228). 법제처 수록 판례에서 확인한 옛 부호(대법원 민상·형상·행상·민재항·형재항·민항·형항·행항·민특상·민준재·형재·비상·형비상, 고등법원 민공·형공·민재·민·형·행)를 단기 연도(42xx) 바로 뒤에서만 사건번호로 읽는다. "2020 비상 3단계" 같은 서기 연도 뒤 산문은 사건번호로 보지 않는다. 4000 이상 연도는 단기로 보아 서기로 바꾼 뒤 미래 연도인지 판단한다. 판례 검색 보정과 판례 생사 확인 라우팅도 같은 사건번호를 받는다
- 사건번호 검색에서 전방 일치 후보가 첫 쪽을 채우고 정확히 같은 사건번호는 다음 쪽에 있으면 첫 쪽 결과가 0건, `[NOT_FOUND]` 로 끝나던 것을 고쳤다(#226). `totalCount` 는 그 쪽의 정확 일치 건수 그대로 두고, 전방 일치 후보 수·확인한 후보 수·완료 여부·다음 쪽(`caseNumberScan`)을 따로 준다. 후보가 남았으면 `[NOT_FOUND]` 대신 이어 볼 page 를 안내하고 오류로 표시하지 않는다. 판례 인용 검증·판례 생사 확인의 대상 특정·사건번호로 판례 본문 조회·검색 보정이 문장에서 골라낸 사건번호 검색은 100건씩 3쪽까지 넘겨 정확 일치를 찾고, 한도에 걸리거나 응답이 중간에 비면 미확인·NOT_FOUND 사유에 확인한 후보 수와 함께 적는다. 헌재 결정례 확인도 응답이 중간에 비면 "검색되지 않음" 대신 그 사실을 적는다. 헌재 결정례 사건번호 검색의 건수는 전방 일치 후보 수로 표시한다
- 판례 검색 보정이 질의에서 사건번호를 고를 때 4자리 연도만 받아 "96누4671 판결 요지"처럼 2000년 이전 판례의 2자리 연도 인용을 사건번호로 쓰지 못하던 것을 고쳤다. 앞뒤 경계도 없어 "2030도3000명 증가"·"12023다1" 안의 숫자를 사건번호로 읽던 것도 같이 고쳤다. 이제 인용 검증과 같은 사건번호 추출 규칙(`extractCaseNumbers`)과 띄어 쓴 사건번호 붙이기(`compactCaseNumbers`)를 쓴다. 2자리 연도 사건번호는 지금처럼 실존 불가로 단정하지 않는다
- 기여: @mccalpink (#228)

## [4.15.49] - 2026-12-13

### Fixed

- 판례 인용 검증이 사건 연도가 미래인지 볼 때 서버 시간대의 연도를 써서, 해외 시간대 서버에서는 한국 1월 1일 0~9시에 올해 사건번호("2027다1")를 실존 불가로 판정하던 것을 고쳤다(#222). 이제 한국 시간 기준 연도로 본다
- "제3조의2제1항"처럼 가지번호 뒤에 항이 오면 "제"·공백을 먼저 지워 "3조의21항"이 되고 가지번호까지 항으로 지워져 제3조로 조회하던 것을 고쳤다(#223). 항·호·목을 먼저 떼어 제3조의2로 조회한다. "제3조의2 제 1 항"처럼 띄어 쓴 꼴도 같다
- 긴 응답을 자를 때 자른 자리 바로 앞 마침표("3.5" 의 "3.")를 문장 끝으로 보던 것을 고쳤다(#224). 마침표 다음 글자를 원문에서 보고, 소수점·"제1.2" 는 문장 끝으로 보지 않는다
- `FALLBACK_SHARED_EGRESS` 에 "10.0.0.0/8/16" 처럼 빗금이 둘 이상인 값이 있으면 뒤를 버리고 "/8" 로 받아 면제 대역이 넓어지던 것을 고쳤다(#225). 이제 시작할 때 설정 오류로 멈춘다
- 기여: @sarankumar1325 (#222~#225)

## [4.15.48] - 2026-12-13

### Fixed

- 법제처 API 가 `Retry-After` 를 초 대신 RFC 9110 날짜 꼴("Wed, 21 Oct 2015 07:28:00 GMT")로 보내면 값을 무시하고 0.3~0.45초 백오프로 곧바로 다시 요청하던 것을 고쳤다(#221). 이제 그 시각까지 기다렸다가 다시 요청하고, 대기는 기존 숫자 꼴과 같이 30초를 넘지 않는다. 가짜 서버로 확인했다: 3초 뒤 날짜는 약 2.7~3초 뒤 재요청, 2100년 날짜는 30초 뒤 재요청, 지난 날짜·날짜가 아닌 값·음수는 지금처럼 백오프로 재요청
- 기여: @sarankumar1325 (#221)

## [4.15.45] - 2026-12-09

### Fixed

- 인용 검증(`verify_citations`)이 인용문의 소수점("1.5배"·"12.5퍼센트")을 문장 끝으로 보고 잘라 수량 대조를 건너뛰던 것을 고쳤다(#197, #198). 원문 "2배"를 "1.5배"로, "100분의 10"을 "12.5퍼센트"로 옮기면 이제 NUMBER_MISMATCH 로 경고한다. "2016. 1. 6."처럼 점 뒤에 빈칸이 오면 지금처럼 끊는다
- 인용 검증이 인용문의 날짜("2025년 3월 2일")를 형량·기간 수량으로 읽어 맞는 인용에도 NUMBER_MISMATCH 를 내던 것을 고쳤다(#199, #200). 네 자리 연도에 월이 붙은 꼴만 날짜로 보고, 연도 없는 "3월"(옛 법령의 3개월)과 "1년 6월" 형량은 그대로 견준다

## [4.15.44] - 2026-12-08

### Fixed

- 인용 검증(`verify_citations`)이 분자에 자릿수 말이 붙은 분수 "1천분의 1백"을 "1천분의 1"(0.1%)로 읽던 것을 고쳤다(#195). 이제 "1천분의 100"과 같은 10%로 읽어, 원문 "10퍼센트"를 "1천분의 1백"으로 옮기면 통과하고 원문 "1천분의 1"을 "1천분의 1백"으로 옮기면 NUMBER_MISMATCH 로 경고한다. 분자 뒤 "만"은 "2분의 1만 인정"처럼 조사로 쓰이므로 자릿수로 읽지 않는다

## [4.15.43] - 2026-12-06

### Fixed

- 인용 검증(`verify_citations`)이 "3분의 2"·"1천분의 15"·"삼분의 이" 같은 분수를 비율로 읽어 인용 수량과 견준다(#192, #193). 원문 "3분의 2 이상"을 "2분의 1 이상"으로 옮겨 적어도 실존으로 통과하던 것은 NUMBER_MISMATCH 로 경고하고, 원문 "100분의 50"을 "50퍼센트"로 옮긴 것은 같은 값으로 보아 경고하지 않는다. "30분의 휴게시간"·"구분의 일부"·"삼분의 이상"은 분수로 읽지 않는다

## [4.15.42] - 2026-12-03

### Changed

- 별표 파서 kordoc 4.25.40 → 4.25.41. PDF 를 파싱하는 동안 쪽 사이에서 이벤트 루프에 차례를 넘긴다(210쪽 PDF 가장 긴 멈춤 3,419ms → 101ms). 별표 파싱은 4.15.40 부터 자식 프로세스에서 하므로 서버 응답에는 이미 영향이 없었고, 자식 프로세스도 시간 상한 안에서 더 고르게 돈다
- `verify:package` 가 `build/lib/annex-parse-child.js` 가 패키지에 들었는지 확인한다. 빠지면 별표 파싱이 조용히 같은 프로세스로 돌아가 서버를 다시 막을 수 있다

## [4.15.41] - 2026-12-03

### Changed

- 별표 파서 kordoc 4.24.25 → 4.25.40. 실제 법령 별표 231건(HWP 116·PDF 115, 법제처 별표 목록에서 받음)을 두 판으로 파싱해 견주었다: 모두 성공, 파싱 시간 합계 5.8초 → 3.9초, 태그·공백을 뺀 본문 글자 51만 7천 자 중 다른 글자 4자(한 건). 나머지 차이는 표기뿐이다(표 칸 줄바꿈 `<br>` 일부가 공백으로, 목록 안 "1)" 같은 번호를 마크다운 번호로 읽지 않게 "1\\)" 로 적음, 7건). PDF 글층 엔진이 kordoc 에 내장돼 pdfjs 의존이 빠졌다

## [4.15.40] - 2026-12-03

### Fixed

- `get_annexes`: 별표 파일(HWP·HWPX·PDF) 파싱을 자식 프로세스에서 하고 끝나면 내린다. 같은 프로세스에서 파싱하면 큰 별표 한 건에 RSS 가 150~350MB 늘고 내려오지 않았다. 4.15.39 의 `[heavy]` 기록(2026-12-02) 6건이 모두 `get_annexes` 였고(+89~209MB, 최고 845MB), 운영 law 프로세스가 상한 896MB 에 걸려 재시작하면서 진행 중 요청이 502 로 끊겼다. 같은 PDF 를 두 번 파싱한 뒤 본 프로세스 RSS: 같은 프로세스 539MB, 자식 프로세스 45MB(로컬), 운영 이미지에서 57MB. 워커 스레드는 끝내도 RSS 가 남아(398MB) 쓰지 않았다. 자식은 한 번에 하나만 띄우고 90초 안에 끝나지 않으면 내린다. 소스 직접 실행·시험에서는 전처럼 같은 프로세스에서 파싱한다
- `verify_citations`: 자릿수 말이 여러 번 붙은 금액("1억 5천만원", "3천500만원")을 앞 덩어리만 읽어 "150,000,000원" 인용을 `NUMBER_MISMATCH` 로 경고하던 것을 고쳤다. 같은 값이면 통과하고, 다른 금액(200,000,000원)은 전처럼 경고한다 (#191, @lawcroach-afk)

## [4.15.39] - 2026-12-02

### Added

- HTTP 모드에서 요청 하나가 프로세스 메모리(RSS)를 `MCP_HEAVY_RSS_MB`(기본 64, 0 이면 끔) 넘게 올리면 `[heavy] rss +N MB → 합계 ms=… tools=…` 한 줄을 남긴다. 도구 이름만 적고 인자 값은 적지 않는다. 운영 통합 호스트에서 law 프로세스 RSS 가 요청 하나 뒤 504 → 850MB 처럼 계단으로 올라 상한(896MB)에 걸려 하루 세 번 재시작했고(2026-12-01, 재시작마다 진행 중 요청 수십~수백 건이 502), 어느 도구가 올리는지 기록이 없었다

### Security

- MCP SDK 하위 의존성 cross-spawn 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m, Windows 에서 배치 파일 실행 시 명령 주입)

## [4.15.38] - 2026-11-30

### Fixed

- `get_annexes`: 별표와 별지(서식)가 같은 번호를 쓰고 법제처가 둘 다 별표종류 `서식` 으로 주는 조례에서 별표를 어느 방식으로 요청해도 별지가 나오던 것을 고쳤다(안성시 주차장 설치 및 관리조례 `bylSeq 000400` → [별지 제4호서식]). 후보가 여럿이면 6자리 `bylSeq` 와 정확히 맞는 항목을 먼저 고르고, 그래도 못 가르면 제목의 별표·별지 표기로 가른다. 서울특별시 건축 조례처럼 별표·별지가 같은 `bylSeq` 를 쓰는 경우는 전과 같다 (#188, @jflowerk)

## [4.15.37] - 2026-11-30

### Fixed

- 큰 행정규칙 하나가 서버를 1분 넘게 멈추던 것을 고쳤다. 별표의 상자 그림 표를 줄마다 CDATA 로 싼 행정규칙(중소기업자간 경쟁제품 직접생산 확인기준, XML 387만 자·CDATA 8만 7천 개)을 xmldom 으로 읽으면 파싱 끝 정리 단계가 O(n²) 으로 돌아 이벤트 루프를 막았다. 운영 서버는 30분에 열 번 응답 없음으로 재시작했고, 파싱이 끝나지 않아 캐시에도 못 들어가 재시도마다 다시 멈췄다. 행정규칙 본문은 DOM 없이 필요한 태그의 글만 한 번 훑어 뽑는다(같은 문서 21.7초 → 34ms, 행정규칙 32건 결과 동일). 신구대조·조문 연혁처럼 큰 본문을 DOM 으로 읽는 곳은 이웃 CDATA 를 하나로 합친 뒤 읽는다

## [4.15.36] - 2026-11-30

### Added

- 서버 키 대체 사용(자체 키 없는 호출)에 접속 IP별 24시간 몫 `FALLBACK_PER_IP_DAILY` 를 더했다. 분당 몫만으로는 한 IP 가 하루 내내 보내 일일 총량을 혼자 다 쓸 수 있었다(2026-11-30 운영 서버의 일일 총량이 17시간 만에 차서 키 없는 호출이 전부 429). 사용자 여럿이 같은 IP 로 오는 공용 출구(claude.ai 커넥터)는 `FALLBACK_SHARED_EGRESS` 로 빼고 세기만 한다
- 서버 키를 많이 쓴 IP 10개를 한 시간마다 `[fallback] 24h top:` 로그로 남긴다

## [4.15.35] - 2026-11-28

### Fixed

- `search_precedents` 의 `refLaw`(4.15.34): 검색어와 함께 넘기면 법제처가 둘을 엉뚱하게 섞었다(「해고」+근로기준법 → 1970년 판례 1건). 참조 법령이 있으면 법제처에는 참조 법령만 넘기고(근로기준법 3,141건, 법제처 law-mcp 와 같은 건수·같은 앞 3건), 검색어는 받아 온 100건의 사건명에서 거른다

## [4.15.34] - 2026-11-28

법제처 law-mcp 대조(4.15.31)에서 남긴 차이를 더 채웠다.

### Added

- 판례 `search_precedents` 의 `refLaw`(참조 법령명, 법제처 판례 목록 JO), `get_precedent_text` 의 `court`(같은 사건번호가 여러 법원에 있을 때)
- `legal_research` time_travel: `date`(그날 시행된 판과 그 직전 판 비교, 이번 개정으로 무엇이 바뀌었나), `toDate` 를 비우면 오늘
- `search_law` 의 `page`, `get_law_text` 목차의 `offset`·`limit`(조 기준, 장 머리는 그 장 첫 조와 함께)
- `get_ordinance` 의 `full`: 20조 넘는 조례도 목차 대신 전 조문. 자연어 「조례 전문 보여줘」 도 full 로 간다

## [4.15.33] - 2026-11-28

### Fixed

- `ordinance_radar` 조별 대조를 옛 판 본문 비교에서 오늘 시행본의 개정 표시 비교로 바꿨다. 인용한 근거법 조·항에 조례 조·항의 마지막 개정일보다 늦은 「<개정 …>」·「삭제 <…>」 표시가 있으면 그 날짜와 함께 알린다. 옛 판을 받지 않아 법령당 전문 한 번이면 되고 「못 봄」이 없어진다. 4.15.32 는 기준일이 오래된 인용(광진구 주차장 조례 제15조③ <신설 2014. 5. 14.>)의 옛 판을 상한 때문에 받지 못해 주차장법 제12조제6항 2026. 2. 27. 삭제를 놓쳤다

## [4.15.32] - 2026-11-28

### Fixed

- `ordinance_radar` 조별 대조(4.15.31) 운영 실측 보강: 조례 본문의 맨 「시행규칙 제N조」 를 근거법 시행규칙으로 읽고(광진구 주차장 조례 제15조 「시행규칙 제6조제5항」), 기준일을 항마다 그 항의 개정 표시로 잡는다(제15조③ <신설 2014. 5. 14.> 은 다른 항이 2023 에 고쳐져도 2014 판과 맞댄다). 법령당 옛 판 넷, 요청당 전문 열넷까지 받아 「못 봄」을 줄였다(인용 27건 중 못 봄 16)

## [4.15.31] - 2026-11-28

법제처 law-mcp(`https://www.law.go.kr/lawmcp`, 1.0.0+20261126)와 인자·동작 수준으로 다시 대조했다. 4.15.28 의 대조는 도구 이름 수준이라 얕았다. 같은 입력으로 두 서버를 13쌍 불러 나온 버그를 고치고 빠진 도구를 넣었다.

### Fixed

- 판례 기간 필터: 선고일 범위를 법제처에 넘긴다(`prncYd`). 종전엔 받아 온 한 페이지 안에서만 걸러, 오래된 기간을 물으면 최신 판례가 다 걸러지고 「기간 밖 대체 결과」만 남았다(손해배상·대법원·2015년: 법제처 98건, 우리 0건)
- `verify_citations`: 본문이 「삭제 <날짜>」 뿐인 조문을 실존으로 판정하던 것을 `[DELETED]` 로(형법 제241조). 인용 바로 뒤 문장의 형량·기간·금액·비율이 조문 원문에 없으면 `[NUMBER_MISMATCH]`(「제250조 … 3년 이상」). 「5천만원」과 「5,000만 원」은 같은 값으로 본다
- `get_penalties`: 첫 데이터 행에 번호가 없는 부과기준 별표에서 그 아래 가·나·다 금액 행이 떨어져 나가던 것(자동차관리법 시행령 별표 3 이전등록 지연 10만원·1일 1만원 가산·50만원). `duty` 조 전문을 함께 싣고, 벌칙 장 밖의 과징금·이행강제금 조도 벌칙 조로 본다
- `get_three_tier`: 앞 5개 조만 보여 그 뒤 조는 받을 방법이 없던 것. `jo` 로 한 조를 고르고 `lawName` 으로 바로 조회한다. 나머지 조 번호를 알린다. 파싱 결과를 캐시해 조를 바꿔 봐도 다시 받지 않는다
- `compare_old_new`: 조 라벨을 조 머리에서만 뽑는다(호 줄이 본문에 인용된 「제43조」나 「조문 2」로 찍혔다). 항·호 줄은 앞 조에 딸리고, `<P>` 태그를 걷고, 30쌍에서 자르지 않는다. `jo`·`lawName`
- `ordinance_radar`: 날짜 선후만 보던 것에 조별 대조를 더했다. 조례 조가 인용한 근거법 조(「법」·법·영·같은 법 시행령)를 그 조례 조의 마지막 개정일 시행판과 오늘 시행판에서 맞대 삭제·문구 변경을 알린다(광진구 주차장 조례 제15조③ → 주차장법 제12조제6항 2026.2.27 삭제 같은 꼴). 근거법 전문은 판마다 한 번, 요청당 열넷 판까지
- `get_law_tree` 설명을 실제 동작(위임조문 연결 트리)에 맞췄다. 편·장·절 목차는 `get_law_text` 를 jo 없이

### Added

- `search_law_text`: 조문 본문에 낱말이 나오는 법령 목록(이름에 없는 낱말로 찾기)
- `search_articles_in_law`: 한 법령 안에서 낱말이 나오는 조문과 발췌(`titleOnly`)
- `get_upcoming_changes`: 시행예정 개정 목록과, 가장 이른 시행일(또는 `efYd`)에 바뀌는 조·항·호 줄(오늘 문구 대 그날 문구). 개정 날짜 표시만 바뀐 줄은 뺀다
- `get_delegated_ordinances`: 법령이 조례로 정하도록 위임한 조(위임 문구)와 그 법령에 연결된 조례 조문(`region`·`jo`)
- `compare_ordinance_with_law`: 조례 조문과 그 조가 인용한 근거법 조문(오늘 시행본)을 나란히
- `explain_legal_term`: 일상어↔법령용어, 용어 뜻, 쓰인 조문을 한 번에
- `search_ai_law`: 행마다 `get_law_text(lawId, jo)` 식별자, `terms`(쟁점 법률용어) 결과를 앞에
- 이름으로 바로 조회: `get_law_text`·`get_three_tier`·`compare_old_new` 의 `lawName`, `get_ordinance` 의 `query`(조례명)·숫자만 준 `jo`, `get_precedent_text` 의 `caseNumber`(사건번호)
- `get_law_text` 목차에 편·장·절 머리, `search_ordinance` 의 `kind`·`bodySearch`·`page`·`sort`, `applicable_law` 의 `jo` 에 항·호(「제44조제1항제2호」)

## [4.15.30] - 2026-11-28

### Added

- 찾기 쉬운 생활법령정보 Open API 직접 연동(`EASYLAW_SERVICE_KEY`·`EASYLAW_REFERER`). 서비스키는 HTTP 헤더 SERVICE-KEY 로, 키에 등록한 도메인은 Referer·Origin 으로 보낸다(없으면 「요청 도메인: null」로 거절)
  - `search_life_law`: 키가 있으면 키워드 통합검색을 직접 불러 생활분야·관심규정해설·백문백답·대법원판례·헌재·행정심판·법령해석례·생활조례 10분류를 싣고, 항목마다 본문 전문 식별값을 붙인다. 직접 검색이 비면 공개 생활법령 MCP 로 검색어를 줄여 찾고 그 검색어로 다시 직접 받는다. 키가 없으면 종전처럼 공개 MCP
  - `search_life_law` 의 `region`: 지자체 조례를 쉬운 말로 풀어 쓴 생활조례 해설에서 그 지자체 것만(검색어가 0건이면 낱말 하나씩 다시 찾음). `lang`: 외국어 생활법령 목록(영어·중국어·베트남어 등 12개 언어)
  - `get_life_law`: 본문 전문. `qa` 백문백답 답변과 관련 법령·관련 해설, `guide` 관심규정해설, `bylaw` 생활조례 해설, `foreign` 외국어 생활법령(`withKorean` 으로 한국어 원문 함께)
  - 실호출: 「임금명세서를 안 주면 어떻게 되나요?」 → 생활분야 임금·관심규정해설·백문백답, 「출산 지원금」+연천군 → 출산장려금 해설(첫째아 100만원 …), 영어 목록 35건

## [4.15.29] - 2026-11-28

### Security

- `hono`·`@hono/node-server`(MCP SDK 의존) 보안 권고 대응: overrides 하한을 `hono ^4.13.16`·`@hono/node-server ^2.1.6` 으로 올려 4.13.23·2.1.11 로 고정했다(경로 기반 접근 통제 우회, WebSocket 업그레이드 중 ECONNRESET 로 프로세스 종료 등 moderate 6건). 릴리스 때 도는 GitHub 「Publish npm package」 워크플로가 `npm audit` 에서 4.15.25 부터 실패하고 있었다(npm 게시는 로컬 정규 경로로 이미 됨). `npm audit` 0건

## [4.15.28] - 2026-11-28

법제처 law-mcp(`https://www.law.go.kr/lawmcp`)와 같은 질문으로 대조해 남은 차이를 고쳤다.

### Added

- `get_penalties`: 법을 어기면 받는 제재. 벌칙 장 조문(벌칙·과태료·양벌규정)에서 의무 조문(`duty`)을 지목한 항·호만 골라 싣고, 시행령의 과태료·과징금·범칙금 부과기준 별표에서 그 조가 나오는 행 묶음(머리 행 「사.」와 딸린 「1)」 행)을 표 머리와 함께 낸다. 처분근거 체인은 별표 목록과 벌칙 장 전체만 실어 「임금명세서를 안 주면 과태료 얼마」에 금액 행이 없었다. `duty` 없이 부르면 「…를 위반한」 나열에서 뽑은 의무 조문 → 벌칙 위치 목록을 낸다
  - 「제78조부터 제80조까지」·「제32조(제6호는 제외한다)부터 제34조까지」 범위를 펼치고, 「민법」 제767조 같은 다른 법 인용은 뺀다. 별표는 HTML 표(병합 머리)와 GFM 표를 모두 읽고, 묶음 머리 번호 꼴(1.·3의2. 또는 가.)을 첫 행으로 정한다
  - 실호출: 근로기준법 duty 48 → 제116조제2항제2호 + 시행령 별표 7 「임금명세서를 교부하지 않은 경우 30·50·100만원」, 도로교통법 duty 33 → 별표 6·7·8·10 주정차 행
- `get_law_system_tree` 에 자치법규: 법령체계도 응답에 이미 있던 단계별 조례·규칙(주차장법 1,072건)을 건수·제목별 건수로 싣고, `region`(예: 「광진구」·「서울특별시 광진구」)을 주면 그 지자체 조례·규칙을 자치법규일련번호와 함께 낸다. 「서울특별시」는 서울시 자체 자치법규만(자치구 제외)
- `legal_research` 의 `terms`: 법령명 없는 일상 질문의 쟁점을 법률용어로 바꾼 말 2~4개. 기반 법령 의미검색에 질문보다 앞 순위로 쓴다(「회사가 갑자기 그만두래요」 → 원문만으로는 고용보험법, terms 「부당해고」로 근로기준법). 서버 안내문에 쓰는 법을 적었다

### Fixed

- 법령 검색 마지막 폴백이 「…법」으로 끝나는 일반 낱말을 법령명으로 검색하던 것. 「외국인 근로자 고용 허가 받는 방법」이 「방법」으로 검색돼 진폐의 예방과 진폐근로자의 보호 등에 관한 법률을 골랐다. 방법·불법·위법·수법 등과 「신청방법」 류를 낱말 전체로 거른다(꼬리로 거르면 결핵예방법·국세징수법·국적법 같은 실제 법령명을 버린다). 이제 외국인근로자의 고용 등에 관한 법률을 고른다
- `get_law_info`·`get_penalties` 를 법령명으로 부르면 법령ID 로 본문을 받는다. MST 로 받으면 그 공포본의 시행예정 시점 본문이 왔다(도로교통법 MST 291133 → 시행 2027-04-14)

## [4.15.27] - 2026-11-28

### Added

- `get_law_info`: 법령 기본정보 카드(조문 없음). 소관부처와 대표 전화, 업무별 담당부서와 연락처, 공포·시행일, 한 공포본 안에서 시행일이 다른 조문(조문별 시행일), 이번 공포본의 제개정이유, 시행예정 개정을 한 번에 낸다. 법령 본문 응답에 이미 있던 값인데 `get_law_text` 는 이름·공포일·시행일만 냈다. `lawName`·`mst`·`lawId` 중 하나, `includeReason`(기본 true). 미노출 도구이며 서버 안내문과 `discover_tools` 「법령조회」(별칭 담당부서·전화번호·제개정이유)에 넣었다
  - 법제처 원문의 제개정이유 끝 「<법제처 제공>」(「<법체저 제공>」 오타 포함)은 뺀다

### Fixed

- 체인(`legal_research` 처분근거·법체계 등)이 법령명 없는 일상 질문에서 엉뚱한 기반 법령을 고르던 것. 「임금명세서를 안 주면 과태료 얼마」는 아동ㆍ청소년의 성보호에 관한 법률, 「음식점 영업정지 근거」는 건강기능식품에 관한 법률을 골랐다. 의미검색 1위 조문의 법령을 그대로 썼기 때문이다. 이제 질문 끝의 구어 꼬리(「얼마야」·「어떻게 되나요」·「있나요」)와 낱말 뒤 목적격 조사를 떼고 의미검색을 10건 받아, 시행령·시행규칙을 모법으로 묶은 법령별 점수(순위 k 는 1/k, 규정·규칙으로 끝나는 하위법령은 반)로 고른다
  - 일상 질문 32개(법령을 정해 둔 질문) 기반 법령 정답 22 → 26, 나빠진 질문 0. 고친 질문: 임금명세서 과태료 → 근로기준법, 음식점 영업정지 → 식품위생법, 자동차 정기검사 과태료 → 자동차관리법
  - 남은 것: 「외국인 근로자 고용 허가 받는 방법」은 의미검색 전 단계(질문 원문 법령명 검색)가 진폐의 예방과 진폐근로자의 보호 등에 관한 법률을 고른다(종전과 같음)

## [4.15.26] - 2026-11-28

### Added

- `search_life_law`: 찾기 쉬운 생활법령정보(easylaw.go.kr, 법제처)의 쉬운 말 해설 검색. 일상 질문을 그대로 넣으면 생활분야·관심규정해설·백문백답·관련 판례·헌재 결정례의 발췌와 원문 링크를 낸다. 백문백답은 질문과 답, 판례는 판시사항과 요지를 나눠 싣고, 백문백답 법령명 결과에는 관련 법령을 붙인다. `keywords`(같은 뜻의 다른 표현 2~4개)·`maxItems`(분류별 1~10건)
  - 법제처가 2026. 11. 23. 공개한 생활법령 MCP(`https://open.easylaw.go.kr/mcp`, 인증키 없음)의 검색 도구를 호출한다. 원본 Open API(`open.easylaw.go.kr:8181`)는 기관별 인증키와 8181 포트가 필요하다
  - 법령 본문·판례·조례는 종전 도구가 맡고, 이 도구는 국민 눈높이 해설을 더한다. 문자열 검색이라 결과가 없으면 `[NOT_FOUND]` 와 함께 다른 표현으로 다시 찾으라고 안내한다
  - 미노출 도구다(`execute_tool` 경유). 서버 안내문·`discover_tools` 카테고리 「생활법령」(별칭 생활법률·백문백답·easylaw 등)에 넣었다
  - 시험 6건(실응답 모양의 SSE·분류별 필드·keywords 전달·결과 없음·도구 오류·JSON 본문). 실제 호출 확인: 「월급을 못 받았는데 어떻게 해야 하나요?」 → 백문백답 「통상임금」·관심규정해설·대법원 2007다90760

## [4.15.25] - 2026-11-21

### Fixed

- `get_law_text`: 조문 번호 없이 본문만 있는 법령(단문 대통령령 등)의 본문이 빠지고 경고 없이 정상 응답으로 끝났다(#185). 법제처는 이런 법령의 본문 전체를 `조문여부: "전문"` 단위 하나(조문번호 "0", 객체 하나)로 주는데, 장·절 머리를 빼는 처리가 이 단위까지 버렸다. 이제 조문 단위가 하나도 없는 법령은 "전문" 단위를 본문으로 낸다(조문이 있는 법령은 종전처럼 장·절 머리를 건너뛴다). 응답에 조문단위가 있는데 본문으로 바꾼 것이 없으면 `[EMPTY_BODY]` 와 `isError` 로 알린다. 실측 「이자제한법 제2조제1항의 최고이자율에 관한 규정」(MST 230727·법령ID 010468)에서 「최고이자율은 연 20퍼센트로 한다」 본문이 나온다
  - `get_batch_articles`·`get_article_detail`·`verify_citations` 에도 `조문여부 === "조문"` 단위만 보는 같은 판정이 있다. 이번 수정은 `get_law_text` 전체 조회만 다룬다

## [4.15.24] - 2026-11-17

### Added

- 서버 키 폴백에 클라이언트(접속 IP)별 몫 `FALLBACK_PER_IP_RPM`·`FALLBACK_PER_IP_BURST`(기본 0 = 끔). 공유 토큰버킷 앞에서 IP마다 따로 세고, 이 몫에서 거부된 요청은 공유 토큰을 쓰지 않는다. 공유 분당·일일 한도가 거부하면 뺀 몫을 돌려준다. 429 본문에 「이 클라이언트가 몫을 넘었다」와 몫 크기, 대기 초, 본인 키 안내를 싣는다
  - 2026-11-17 13:33 KST 실측: IP 하나(UA `omp/18.22.0`)가 1분에 POST 1,146건을 보내 공유 몫(분당 240)을 다 쓰고, 같은 분에 다른 무키 사용자도 429를 받았다(그날 429 976건 중 819건이 이 IP). 같은 날 claude.ai·OpenAI egress IP는 IP 하나당 분당 최대 36·56건이라 운영값은 60으로 둔다(gomdori-mcp `LAW_FALLBACK_PER_IP_RPM`)
  - 판정은 `src/lib/fallback-gate.ts` 로 옮겼다. 키별 버킷은 다 찬 것부터 5분마다 지우고, 키 수 상한(5만)을 둔다

### Changed

- 옛 원격 주소 `korean-law-mcp.fly.dev/mcp` 는 2026. 11. 17.부터 법령을 조회하지 않고 새 주소(`https://mcp.gomdori.app/law`) 안내만 돌려준다(README·문서)

## [4.15.23] - 2026-11-03

### Fixed

- 인용 검증: 항으로 나뉘지 않은 조문(민법 제750조처럼 한 문장인 조문, 민법 제777조처럼 호만 있는 조문)에 항을 붙인 인용을 `⚠ … 확인 실패 (API 응답 형식 이상)`으로 넘겼다. 법제처 응답은 이런 조문에 항 필드가 없거나 항번호 없는 항 객체에 호만 담는데, 이를 응답 이상으로 읽었다. 이제 제2항 이상은 `✗ [NOT_FOUND] 제N항 없음 (항으로 나뉘지 않은 조문)`, 제1항은 조문이 있으므로 `⚠` 로 '제1항' 없이 인용하라고 안내한다. 항번호가 있는데 읽지 못한 경우와 `조문내용`에 ①이 보이는데 항 필드가 빠진 응답은 종전대로 응답 이상 `⚠`(✗로 단정하지 않는다)
- README 인용 검증 예시를 실제로 나올 법한 전세 상담 답변(주택임대차보호법 제7조 제3항·제8조 제4항)의 실측 결과로 바꿨다

## [4.15.22] - 2026-11-03

### Added

- `search_decisions`·`get_decision_text` 에 행정안전부 법령해석 `mois` 도메인 추가 (#182). 지방세(취득세·재산세 등) 실무 기준인 행안부 회신(지방세운영과·지방세특례제도과 등, `moisCgmExpc`, 4,184건)이다. 종전 `interpretation` 의 "행정안전부 - …" 건은 행안부가 질의한 **법제처** 해석례라 다른 자료다. 관세청·고용노동부와 응답 구조가 같아 같은 핸들러를 쓰고, `options.search=2` 로 본문검색(실측 "생애최초" 안건명 6건 → 본문 8건), 목록·본문에 `안건번호`(예: 지방세특례제도과-1963)를 싣는다. moel 처럼 회답·이유를 축약하지 않는다
- 중앙부처 1차 해석 `ministry` 도메인 — `options.ministry`(부처 코드 `molit`·`moef`… 또는 부처명 「국토교통부」, 옛 이름 「기획재정부」·「환경부」·「특허청」도 받음)로 법제처 OPEN API 의 39개 부처 `<코드>CgmExpc` 를 고른다(open.law.go.kr 활용가이드 목록, 2026-11-03 39개 전부 목록 응답 확인). 부처를 빠뜨리거나 틀리면 API 를 부르지 않고 코드 목록을 돌려준다
  - 재정경제부(`moef`)는 국세청처럼 법제처 본문이 없고 상세링크가 taxlaw 다. 검색 결과에 `본문조회ID(ntstDcmId)` 를 싣고, 그 ID 로 국세청 본문 경로를 탄다(실측 재산세제과-245 요지·회신·본문). 법제처 일련번호만 주면 `[NOT_SUPPORTED]` 로 무엇을 넘길지 안내한다
- 라우팅: "취득세·재산세·지방(소득)세·등록면허세·주민세 + 해석/질의/회신", "행안부 유권해석" → `mois`. 지금까지는 세목 패턴이 지방세까지 국세청(`nts`)으로 보냈다(실측 "취득세" 국세청 103건 vs 행안부 1,036건). 「국세청 취득세」처럼 국세청을 명시하면 종전대로 `nts`

## [4.15.21] - 2026-11-01

### Fixed

- 대비표(#181): 쉼표를 붙인 후단("…할 수 있다. 이 경우, …")을 지우면 `<후단 삭제>` 표지가 없고 남은 어미에 밑줄이 그어졌다(지방공무원법 제29조의4①) — 후단 문형이 "이 경우 " 만 받았다. "이 경우," 도 후단으로 뗀다
- 대비표(#181): 호·목을 끼워 번호만 밀린 단위(내용·자손 그대로)를 같은 번호끼리 짝지어 내용 개정으로 표시하고 마지막 번호를 `<신  설>`로 적었다. 번호만 밀린 호·목은 내용으로 짝짓고 법제업무편람대로 `2.·3. (생  략)` ↔ `3.·4. (현행 제2호 및 제3호와 같음)`, 새 호만 `<신  설>`. 항은 법제처 신구법비교 실측대로 종전처럼 번호끼리 짝짓는다
- 대비표(#181): `② ∼ ⑩ (현행과 같음)`처럼 범위 끝이 현행보다 길면 범위를 통째로 빼 멀쩡한 항이 `<삭  제>`로 나갔다. 현행 마지막 번호까지로 줄이고 알린다

## [4.15.20] - 2026-11-01

### Fixed

- 대비표 개정안 칸에서 개정 부분이 문장 끝 마침표 바로 앞에서 끝나고 그 뒤에 단서·후단이 신설되면 마침표가 줄표(`-`)로 바뀌었다(#180, 건축법 제79조⑤ "…실시하여야 한다- 다만," · 제80조⑤ "…부과ㆍ징수하여야 한다- 이 경우"). 마침표만 남은 같은 부분 조각은 앞 글자를 몰라 문장 끝으로 보지 못했다 — 앞 조각의 끝 글자를 넘겨 판정한다. 마크다운·HWPX 저장본 모두

## [4.15.19] - 2026-10-31

### Fixed

- 대비표 HWPX 본문을 왼쪽 정렬로. 개정안 칸의 줄표 덩어리는 한 단어라 통째로 다음 줄로 넘어가는데, 양쪽 정렬이면 남은 짧은 줄이 「설   및   공동주택」·「- - - -」처럼 벌어졌다(한글 화면 확인). 한글 본문은 글자 단위 줄바꿈이라 왼쪽 정렬이어도 줄이 꽉 찬다

## [4.15.18] - 2026-10-31

### Changed

- `legal_analysis` 의 설명·제목에 사용자가 실제로 쓰는 낱말 「신구조문대비표」를 넣었다. 4.15.17 을 Claude 데스크탑으로 시연하니 Claude 가 「신구조문대비표」로 도구를 검색했는데 0건이었다 — 설명에는 「신·구조문대비표」(가운뎃점)·「신구대비표」만 있었다. 낱말이 노출 설명에 있는지 게이트 테스트로 막는다

### Fixed

- 대비표 HWPX 저장 경로의 `~`(예: `~/Desktop/대비표.hwpx`)를 홈 디렉터리로 푼다. 종전에는 셸이 아닌 실행에서 현재 디렉터리 아래 `~` 폴더를 만들었다

## [4.15.17] - 2026-10-31

### Changed

- 신·구조문대비표를 노출 도구 `legal_analysis(mode="amendment_table")`로 부른다(노출 10개 유지, `amendment_table` 직접 호출·execute_tool 도 그대로). 4.15.16 을 Claude 데스크탑으로 시연하니 Claude 가 대비표를 "직접 쓸 수 있는 글"로 보고 숨은 도구를 찾지 않았다 — 도구 검색은 「법령 조문 전문 조회」뿐이었고, 조문만 받아 표를 손으로 만들다 줄표를 틀렸다. 노출 도구 설명에 대비표 표기 규칙과 "규칙대로 계산한 결과"임을 적었다
- 채팅용 표의 밑줄을 굵은 글씨(`**…**`)로. claude.ai 는 `<u>` 를 그리지 않아 Claude 가 표를 굵은 글씨로 다시 쓰며 틀렸다. 글자와 괄호가 맞붙은 경계(`제65조(**승무정원**)`)는 괄호를 굵은 범위 밖으로 뺀다(CommonMark 강조 규칙). HWPX 는 진짜 밑줄 그대로
- 테스트 1,415건 통과

## [4.15.16] - 2026-10-31

### Added

- `amendment_table`(execute_tool 경유): 일부개정안 신·구조문대비표 작성. 개정 조문 전문을 주면 현행 조문을 법제처에서 조회해 대조한다 — 바뀐 부분 밑줄, 개정안 칸의 같은 부분 `----`, 같은 항·호 `(생  략)`/`(현행과 같음)` 묶음, `<신  설>`·`<삭  제>`·`<단서 신설>`·`<후단 신설>`, 제목 변경은 `(제목)` 밑줄. 조례·행정규칙은 `currentText` 로 현행 원문을 받는다. 로컬 실행(STDIO·CLI)에서는 `outputPath` 로 한글(.hwpx) 파일을 쓴다(법제업무편람 서식: 한양신명조 14pt, 줄 간격 180%, 조·항·호·목 내어 쓰기, 쪽마다 머리행 반복). 원격(HTTP)에서는 파일을 쓰지 않는다
  - 표기 규칙은 법제처 신구법비교 원문으로 맞췄다: 193개 법령의 실제 대비표 3,795쌍. 밑줄 단위(어절, 끼워 넣기는 앞 어절을 붙잡음, 끝 조사는 밑줄 밖)는 93개 법령 838쌍으로 고르고 다른 100개 법령 624쌍에서 확인했다(글자 F1 0.947)
  - 종단 검증: 옛 판·새 판 조문으로 대비표를 다시 만들어 공식 대비표와 조문 단위로 대조 — 처음 보는 100개 법령 433조문에서 완전 일치 67.7%, 줄·묶음·신설/삭제 배치(구조) 불일치 3.9%. 나머지 차이는 밑줄 폭(작성자 재량)이다
  - 개정안에 바뀌지 않는 항·호를 `② ∼ ⑤ (현행과 같음)`·`1.·2. (현행과 같음)`처럼 줄여 쓰면 현행에서 채운다. 바뀐 항만 적어 나머지가 `<삭  제>`로 잡히면 "확인할 점"에 알린다
- `currentText` 도 본문(`text`)과 같은 5만 자 인자 상한을 쓴다

## [4.15.15] - 2026-10-31

### Changed

- 별표 파서 kordoc 4.24.8 → 4.24.25(고정 판 유지). 별표 파싱에 닿는 것은 PDF 표 수정이다: 쪽에서 갈린 행의 띠를 앞 행에 합쳐 빈 행이 하나 더 생기던 것, 표 위 "(단위 : …)" 줄을 표 첫 행으로 붙이던 것. 나머지는 렌더·패치·OCR 쪽이라 이 서버는 쓰지 않는다. 쓰는 API(`parse(buffer, { ocr: false })`, `ParseResult`·`FileType`)는 그대로다
  - 실제 별표 3건(소방시설법 시행령 별표 4·별표 10 HWP, 광진구 지방공무원 복무 조례 별표 5 HWPX)을 4.24.8 과 4.24.25 로 뽑아 바이트 단위로 같았다. 선택 의존성 없이 설치한 환경의 별표 파싱(`verify:annex-runtime`) 통과

### Security

- `@hono/node-server` 2.1.1 → 2.1.5(GHSA-rmxm-3fg6-px4f, `serveStatic` 경로 이중 디코딩, moderate). MCP SDK 를 통해 들어오는 하위 의존성이다. `npm audit` 1건 → 0건
- 테스트 1,380건 통과

## [4.15.14] - 2026-10-26

### Security

- 알려진 의존성 취약점 10건(high 5·moderate 5)을 0건으로. 외부 보안 점검에서 "하위 패키지 kordoc 이 zod 3.25.76(고위험)을 쓴다"는 지적을 받았다.
  - kordoc 4.18.2 → 4.24.8(고정 판 유지). kordoc 4.24.8 은 zod 4 로 옮겨 zod 3 을 더 끌고 오지 않는다. 쓰는 API(`parse(buffer, { ocr: false })`, `ParseResult`·`FileType` 타입)는 그대로이고, 선택 의존성 없이 설치한 환경의 별표 파싱(`verify:annex-runtime`)을 통과했다
  - zod 4.6.2 → 4.6.7(GHSA-mrhx-c7xc-m3w5, 4.6.6 미만 대상)
  - 개발용 vitest 4.1.11 → 4.1.12(@vitest/mocker 권고 2건), 하위 의존성 body-parser·fast-uri·hono·ip-address·markdown-it·vite 를 `npm audit fix` 로 수정판으로
  - 테스트 1,380건 통과, `npm audit` 0건

## [4.15.13] - 2026-10-25

### Changed

- Claude Code 플러그인(`.claude-plugin/plugin.json`)의 MCP 서버를 로컬 `npx korean-law-mcp@X.Y.Z` 에서 공개 서버 `https://mcp.gomdori.app/law`(type http)로 바꿨다. Claude 플러그인 디렉터리가 4.15.10·4.15.12 를 "고정 npx 실행·lockfile 설치" 사유로 정책 보류했고, 원격 연결이면 두 사유가 없다. 같은 주소를 MCP 커넥터로도 제출했다
  - 키는 `apikey: ${user_config.api_key}` 헤더로 보낸다. `api_key` 는 선택(기본 빈 값)이고 비우면 공용 한도로 동작한다
  - 실측(claude -p --plugin-dir): 키 설정 없이 search_law → get_law_text 정상. 같은 주소의 claude.ai 커넥터가 이미 있으면 Claude Code 가 플러그인 쪽 서버를 중복으로 보고 띄우지 않는다(도구는 한 벌만 보임)
  - `privacyPolicyUrl`(https://pubax.org/law/privacy/) 추가. `verify:package` 는 npx 고정 대신 원격 주소를 확인한다
  - 로컬 설치(`npx korean-law-mcp setup`)는 그대로다

## [4.15.12] - 2026-10-25

### Changed

- 도구 설명·인자 설명에서 다른 도구를 부르는 안내를 뺐다(Claude 커넥터 디렉터리 정책: 도구 설명에 다른 도구·모델 동작 지시 금지). 빠진 안내 6곳(`search_law_bulk`·`applicable_law`·`legal_research` 사용 조건·`discover_tools`→`execute_tool` 순서·`search_law` 식별자 획득·`search_ordinance` 일련번호)은 initialize 의 `instructions`(`lib/tool-profiles` 의 `SERVER_INSTRUCTIONS`)로 옮겼다
  - `tool-registry.gate.test.ts` 가 노출 도구 설명·인자 설명에 다른 도구 이름이 들어가면 막는다(자기 enum 값은 예외)
  - 전후 비교(claude -p, 같은 질문 4개: 조문 조회·행위시법·여러 법령 개정 확인·조세심판 결정례): 고르는 도구와 순서가 같았고, 4.15.12 가 두 질문에서 호출 1회 적었다

## [4.15.11] - 2026-10-25

### Added

- 노출 도구 10개에 사람용 제목을 붙였다: tools/list 의 `title` 과 `annotations.title`(예: `search_law` → "법령 검색", `legal_analysis` → "인용 검증·법령 분석"). Claude 커넥터 디렉터리가 모든 도구에 제목을 요구한다. 목록은 `lib/tool-profiles` 의 `TOOL_TITLES` 한 곳에 두고, 빠진 도구는 `tool-registry.gate.test.ts` 가 잡는다
- 공개 서버 개인정보처리방침: https://pubax.org/law/privacy/

## [4.15.10] - 2026-10-24

### Added

- 국세청 법령해석(`nts`) 본문 조회 (#178). 법제처 OPEN API 는 목록만 주지만, 검색 결과 상세링크의 `ntstDcmId`(국세법령정보시스템 문서 ID, 18자리)로 판례 폴백과 같은 taxlaw action 을 불러 본문을 받는다. `get_decision_text(domain="nts", id=<ntstDcmId 또는 상세링크 URL>)`
  - 해석례는 판례와 달리 둘로 나뉘어 온다: `ntstDcmCntn` = 회신, 편집기 HTML = 사실관계·질의·관련법령. 판례 폴백처럼 하나만 고르면 회신이 빠지므로 요지·회신·본문을 따로 싣는다
  - 실측: 서면-2021-법규기본-5629(회신 + 본문 3,660자), 서면-2021-징세-6702(회신 "기존해석례 … 참조"), 2007년 서면1팀-328. 없는 ID 는 HTTP 200 + `dcmDVO: null` 이라 `[NOT_FOUND]`
  - 출처를 "국세법령정보시스템 공개 페이지(법제처 OPEN API 아님) — 원문 대조 권장"으로 표기하고 원문 링크를 붙인다
  - 법제처 일련번호는 `ntstDcmId` 로 바꿀 길이 없어 종전처럼 `[NOT_SUPPORTED]` 를 내되, 이제 무엇을 넘기면 되는지 안내한다. taxlaw 외 호스트 링크는 호출하지 않는다
- `search_decisions(domain="nts")` 결과에 `본문조회ID(ntstDcmId)` 줄 추가

## [4.15.9] - 2026-10-15

### Added

- `search_decisions`·`get_decision_text` 에 노동 행정 도메인 3종 추가 — 법제처 OPEN API 가 이미 제공하지만 이 서버에서 닿지 않던 자료다
  - `moel`: 고용노동부 법령해석(질의회시, `moelCgmExpc`, 9,636건). 관세청·국세청 1차 해석과 응답 구조가 같아 같은 핸들러를 쓴다. 목록·본문에 `안건번호`(예: 근로기준정책과-2668)를 싣고, `options.search=2` 로 본문검색. 회답·이유가 곧 해석 본문이라 해석례처럼 계단식 축약하지 않는다
  - `iaciac`: 산업재해보상보험재심사위원회 결정문(934건). 목록 제목 태그가 `<사건>` 이라 기존 위원회 파서가 "(제목 없음)"으로 그리던 것을 읽는다. 본문에 사건분류(대>중>소)·원처분기관·쟁점·청구취지를 싣는다
  - `eiac`: 고용보험심사위원회 결정문(118건). 본문의 화면 숨김 요약 span 을 버리고, `<각주>`·`<img>` 를 [각주N]·[이미지] 표지로 바꾸며, `각주목록`을 "[1] 내용" 줄로 그린다
- 라우팅: "고용노동부/노동부 해석·질의회시" → `moel`, "산재 재심사" → `iaciac`, "고용보험 재심사" → `eiac`. 일반 "해석례"는 기존대로 법제처 해석례

## [4.15.8] - 2026-10-14

### Fixed

- `get_law_text` 로 부칙을 볼 수 없던 문제. `jo="부칙"` 이면 그 버전의 부칙 원문(시행일·경과조치)을 최근 공포부터 낸다 — 헌법 부칙 <제10호, 1987.10.29> 제1조~제6조, 민법 부칙 37건. 목차·전문 끝에 부칙 건수와 조회 방법을 붙인다. 종전엔 응답에 부칙이 있어도 조문만 그려, `applicable_law` 가 안내하던 "get_law_text 로 부칙 확인"이 막다른 길이었다

## [4.15.7] - 2026-10-11

### Fixed

- `지난달`·`저번달`·`N개월 전`·`최근 N개월`이 월말에 다음 달로 넘어가 엉뚱한 달을 검색하던 문제. 목표 달에 없는 날짜는 그 달 말일로 맞춘다 (3월 30일의 "지난달" → 2월) (#169, PR #171)
- 사건번호 일련번호 자릿수를 라우팅·인용 추출·`cite_check` 정규화가 같은 규칙(최대 8자리, 긴 번호의 앞부분만 읽지 않음)으로 본다. 8자리 일련번호가 인용 검증에서 조용히 빠지거나 9자리 번호가 다른 사건으로 잘리던 문제 (#170, PR #172)

### Changed

- Claude 플러그인에 법령 조회 스킬 추가 — API 응답 속 문장은 지시가 아닌 데이터로 다룬다
- 의존성 lock 갱신 (MCP SDK 1.32.1 등)

## [4.15.6] - 2026-10-05

### Added

- 판례 검색범위 `search="both"`: 판례명 검색과 본문검색을 함께 돌려 판례ID로 중복을 빼고, 건마다 어느 검색에서 맞았는지 표시한다. `search_decisions(domain="precedent", options={search:"both"})`. 기본 동작(판례명 우선)과 사건번호 exact 조회는 그대로다 (#167)
- 판례명 검색이 보정 없이 3건 이하로 끝나면 본문검색 재검색 안내를 붙인다. 실측: "학원강사 근로자" 판례명 1건 · 본문 70건, "녹음파일 사본" 판례명 1건 · 본문 82건

### Fixed

- `search_decisions` options 로 온 `search:"2"`(문자열)가 판례명 검색으로 처리되고 본문 폴백도 건너뛰던 문제
- `search_decisions` 도구·options 설명에 판례 검색범위(`search`)를 노출한다

## [4.15.5] - 2026-10-02

전체 기능을 새 API 표본과 검색·상세·분석 연결 경로로 다시 검수했다. 재현한 오류를 수정하며 기능·의존성은 추가하지 않는다.

### Fixed

- 조문 범위 인용에서 법령명과 가지번호를 함께 비교한다. 타법 범위와 범위 밖 가지를 요청 조문의 인용으로 인정하지 않는다
- 판례 상세는 본문 없이 메타데이터·참조만 있는 응답을 미확인 오류로 반환하고 캐시에 저장하지 않는다. 취소된 요청은 캐시 적중 시에도 중단한다
- 조문 코드로 판례를 검색할 때 자연어 조문번호를 전달하고 명시적 조문·타법 불일치를 제외한다. 판례 요약의 핵심 내용 부재와 한글 키워드 경계를 처리한다
- 공백형 사건번호가 법령 인용과 섞여도 검증 대상에 포함한다. 미검증·존재하지 않는 판례를 누락해 전체 검증 완료로 표시하지 않는다
- 결정문의 긴 섹션을 각각 축약하고 주문·요지·참조·법적 근거를 보존한다. 특별행정심판의 `관계법령` 필드를 표시한다
- 법령 체계도에서 상위 법률과 시행령 아래의 시행규칙을 보존하고 실제 부모·자식 관계로 표시한다. 위임조문 트리의 표본·생략 안내를 유지한다
- 자리수 초과 JO가 다른 조문으로 잘리지 않도록 본문·상세·연혁에서 검증한다. 별표 가지 코드가 무번호 단일 항목으로 대체되지 않게 한다. 연계 목록의 설명과 실제 반환 대상, 조회 페이지 내 필터 한계를 일치시킨다
- 과거 시행본 조회가 빈 응답일 때 시행일이 다른 MST 본문으로 대체해 시점 비교를 확정하지 않는다
- 생활법령의 조문번호와 한글 개정 주석을 보존하고 용어 상세의 HTML 엔터티를 해독한다. 해석례·자치법규 공식 링크 경로를 바로잡는다
- MCP 직접·프록시 호출에서 인자로 제공한 인증키를 출력 마스킹에 포함한다. CLI 출력·오류도 마스킹하고 공통 입력 길이 제한을 적용한다

검수 범위·재현·검증 기록: [전체 기능 재검수](docs/PRODUCTION-REVIEW-3-2026-10-02.md).

## [4.15.4] - 2026-10-02

전체 기능의 구현과 호출 경로를 검수했다. 노출 도구·입력 계약·의존성은 유지하며 재현한 오류를 수정한다.

### Fixed

- 판례 인용 추적은 공백이 포함된 2·4자리 연도 사건번호를 정규화한다. 사건번호 검색 결과가 대상과 다르면 다른 판례로 대체하지 않는다
- HTML 판례 복구에서 다음 hop 전에 이전 본문을 취소한다. 요약은 참조조문·전문·이유 섹션 경계를 지키고, 본문 중 메타데이터로 원래 사건 정보를 덮지 않는다
- 조문 상세·연혁·배치·행위시법은 JO 코드와 가지번호를 정확히 선택한다. 요청 조문이 전부 없으면 오류로 반환한다
- 별표 번호가 알려진 단일 항목이 요청 번호와 다르면 반환하지 않는다. 별표 정본·부칙 보조 조회의 취소와 호출 예산 소진을 전파한다
- 행정규칙 연혁의 현행·시행예정·폐지 표기를 실제 시행일 기준으로 판정한다
- 인용조문 3단비교(`knd=1`)의 실제 응답 루트와 하위 조문 목록을 처리한다. 장·절 헤더를 제외하고 법률 본문과 연결된 하위 조문을 표시한다
- 대량 법령 검색의 마지막 배치에서도 취소를 전파한다. 부분매칭 후보를 요청 법령의 변경 없음으로 확정하지 않는다
- 조세심판·관세·소청·특별행정심판·기관 규정·조약·영문법령의 배열·wrapped 필드를 보존한다. 개인정보위·권익위 의결서 봉투와 노동위 판정 필드를 처리하고 기관 규정의 실제 기본정보를 표시한다. 노동위 등록일은 결정일과 구분한다
- 통합 상세 조회의 명시적 ID를 options가 덮지 못하게 한다. 영문법령 공포일을 시행일로, 편·장·절 헤더를 조문으로 표시하지 않는다
- 인용 검증 상한을 넘긴 법령·판례를 미검증으로 집계하고 전체 검증 표시를 하지 않는다. 취소 후 새 검증을 시작하거나 성공 결과를 반환하지 않는다
- 조례 정비 레이더는 날짜가 불명확하면 반영 완료로 판단하지 않는다. `같은 법`은 앞에서 명시된 법령에 연결하고 무관한 시행령을 만들지 않는다
- 시점 비교는 달력 날짜를 검증하고 역방향 비교의 전부개정 경고를 보존한다. 조문 비교에서 한글 개정 주석을 보존한다
- 문서 위험 분석의 내부 500자 조문 절단을 제거해 조문 뒤쪽의 위험 문구도 분석한다. 출력 발췌·조문 수 상한은 유지한다
- 시나리오의 일시 조회 실패를 누락하지 않고 실패 섹션으로 표시한다. 경쟁법 분쟁 준비는 공정위 검색·상세 경로를 사용한다
- HTTP CORS에 MCP 프로토콜·지원 키 헤더를 허용하고 중복 OC 쿼리를 거부한다. 이미 취소된 fetch는 호출·예산 차감 전에 중단한다. 용어 매핑 폴백에서 명시적 키를 유지한다
- 공식 법령·자치법규 링크의 경로와 식별자를 바로잡고 URL 인자를 인코딩한다. 영문 링크는 확인 가능한 영문법령 검색 화면으로 제공한다
- CLI boolean 옵션을 보존하고 완전한 JSON 입력에 중복 필수 플래그를 요구하지 않는다. JSON의 API 키를 사용하고 텍스트 도구 목록에도 카테고리 필터를 적용한다

검수 범위·재현·검증 기록: [전체 기능 프로덕션 리뷰](docs/PRODUCTION-REVIEW-2-2026-10-02.md).

## [4.15.3] - 2026-10-02

프로덕션 조회 경로의 정확성·실행 한도·메모리 사용을 점검했다. 기능 추가 없이 버그 수정과 성능 개선만 반영한다.

### Fixed

- 사건번호만 입력한 판례 검색은 해당 사건을 우선 조회한다. 번호 접두가 같은 다른 사건을 제외하고, 명시적 본문검색(`search=2`)은 인용 검색을 유지한다
- 판례 fallback 관련성은 개별 판례에서 검증한다. 서로 다른 판례의 키워드를 합쳐 통과시키지 않으며, 요청 기간 밖 결과도 검증한다
- 판례 상세·검증·근거 조회는 취소와 호출 예산 소진을 전파한다. 취소 뒤 HTML 복구나 다른 검색어 재시도를 시작하지 않는다
- 판례 인용 추적은 정확한 대상 사건을 우선한다. 부분 입력으로 특정한 사건은 그 사건번호로 후속 판결을 검색하고, 정밀 스캔을 끄면 변경·폐기 여부를 미확정으로 표시한다. 사건번호 접두가 같은 다른 판례를 변경 신호로 오인하지 않는다
- 판례·헌재·행정심판·위원회 결정문·법령해석례의 배열과 `#text`/`_` JSON 필드를 본문·메타데이터에서 보존한다
- 업스트림 헤더 수신 뒤 검사와 본문 읽기에도 전체 데드라인을 적용한다. 본문이 조금씩 계속 오는 경우도 한도를 넘기지 않는다. 취소·HTTP 오류·안티봇 복구에서 본문 정리 완료를 기다리며 멈추지 않는다
- 행위시법 비교는 같은 MST의 서로 다른 시행일 슬라이스도 대조하고 목 본문을 보존한다. 존재하지 않는 달력 날짜는 거부한다
- 조문 조회는 업스트림이 JO 조건을 무시해도 요청 조문만 반환한다. 복수 조문 조회의 숫자 조문번호와 마지막 처리 중 취소를 처리한다
- 조문 개정 이력은 정확히 일치하는 법령이 없으면 다른 법령의 첫 검색 결과를 채택하지 않는다
- 별표 번호의 숫자·가지 경계를 확인한다. 별표 1에 10/1의2, 1의2에 1의20/1~5 묶음이 선택되지 않는다
- 체인 갈래 완료·실패 시 취소 리스너를 해제한다. CLI JSON 응답은 상세 조회 실패를 `isError`와 종료 코드에 반영한다

### Performance

- 판례의 파싱된 원문을 전용 20건 캐시에 보관한다. full/축약 조회와 인용 추적이 공유하며, 같은 판례의 JSON 파싱과 상세 재요청을 줄인다. 원시 JSON 사본은 보관하지 않는다
- 복수 조문 조회 안에서 동일 법령의 진행 중 전문 조회를 공유한다. 동일 법령 동시 2회 요청은 업스트림 1회로 처리하고, 완료 후 진행 중 참조를 해제한다
- 상태 코드가 이미 오류인 HTTP 응답은 본문을 읽고 버퍼링하지 않고 취소한다

검토 범위와 회귀 검증 근거: [프로덕션 리뷰](docs/PRODUCTION-REVIEW-2026-10-02.md).

## [4.15.2] - 2026-10-01

최근 릴리스(4.14.0~4.15.1)를 다시 감사해 조용히 틀린 답을 내거나 느려지던 곳을 고쳤다. 노출 도구와 인자는 그대로다. 테스트 1119 통과.

### Fixed

- **도구 출력의 다음 단계 안내**: 판례 검색 결과가 `get_precedent_text` 처럼 도구 목록에 없는 도구를 부르라고 안내해, 도구 호출이 약한
  모델은 거기서 멈췄다. 22곳을 `get_decision_text(domain="precedent")` 같은 노출 도구나 `execute_tool(tool_name, params)` 형식으로 바꾸고,
  같은 실수를 막는 게이트 테스트(`tool-hints.gate.test.ts`)를 넣었다. 없는 도구 `compare_law` 안내도 고쳤다
- **판례 본문의 `<br/>`**: 판시사항·판결요지·전문에 줄바꿈 태그가 그대로 나왔다(616245: 77개). 줄바꿈으로 편다. 전문 축약이 날짜
  ("2020. 12. 28.") 중간에서 끊기거나 꼬리가 ". "로 시작하던 경계도 고쳤다
- **본문 캐시 키**: mst 와 lawId 를 한 공간에 둬서 같은 숫자의 다른 법령이 캐시에서 나갔다(001706: mst=사방사업법, lawId=민법).
  HTTP 모드에선 다른 이용자 응답까지 오염됐다
- **`get_law_text` 기준일 보정**: 503·타임아웃에도 보정을 돌아 시도와 시간이 두 배였다(무응답 90초). 보정은 그 시행일 버전이 없을 때만
  한다. 일시 장애 재시도를 되살리고, 보정한 버전에 조문이 없으면 그 사실을, 기준일에 이미 폐지된 법령은 폐지일과 직전 버전을,
  보정 결과가 현행·시행예정이면 그렇다고 밝힌다
- **행정규칙 기준일 버전**: 시행일이 가장 늦은 본을 골라, 먼저 발령되고 늦게 시행된 개정본이 뒤 발령본을 덮었다(스프링클러설비의
  화재안전기준 2014.1.1.: 삭제된 30층 이상 조항이 살아 있었다). 시행 중인 것 가운데 나중 발령본을 고른다
- **폐지 후 같은 이름으로 재제정된 법령**: 법령ID 계보가 신법만 줘서 근로기준법 1995.5.1.을 "시행 전"이라 답했다. applicable_law·
  time_travel·get_annexes(date)·get_law_text(efYd)·search_historical_law 가 동명 구법 연혁까지 본다
- **`get_historical_law`**: 시행일이 아닌 efYd 에 4회 재시도 뒤 오류였다. 확인 1회 뒤 그 MST 본문으로 물러선다. 0 채움 없는 법령ID
  (1638)로 계보가 비던 것도 고쳤다
- **체인 시간 한도**: 기반 법령 탐색이 늦으면 이미 받은 AI·해석례·판례까지 버렸다(full_research 111자). 판례 상세가 늦으면 받은 검색
  목록까지 빠졌다. 받은 섹션은 싣고 못 받은 자리만 표시한다. 시간 한도 밖이던 document_review 와 get_law_statistics 도 같은 한도
  (`MCP_CHAIN_DEADLINE_MS`)를 따른다
- **인용 검증**: 옛 법령명 인용에서 호출 예산이 바닥나면 이미 검증한 인용까지 응답 전체가 오류로 바뀌었다. 폐지 법령 탐색은 예산 소진을
  "없음"으로 삼켜 지어낸 법령으로 단정했다. 지어낸 법령명이 많은 문서에선 실재 인용 검증이 예산에 밀렸다. 특정되는 법령의 인용부터 검증한다
- **행정규칙 부분 조회**: 편이 있는 규칙(금융투자업규정)에서 장 조회가 다른 편의 같은 번호 장을 섞었다. `chapter:"제4편 제3장"` 처럼
  편을 가리고, 겹치면 후보를 보여 준다. keyword 가 부칙·별표를 안 보고 "없음"으로 단정하던 것, 발췌가 앞 2,500자 고정이라 매칭 줄이
  안 보이던 것, 응답 한도를 낮추면 page 사이가 영구히 빠지던 것, 신구대조 폴백이 일시 오류를 "데이터 없음"으로 말하던 것을 고쳤다

### Changed

- **kordoc 4.18.2 고정**: 범위 지정(^)이라 lockfile 없이 설치하는 배포 이미지가 검증 안 한 최신판을 받았다. 정확한 버전으로 고정한다
  (별표 550건 코퍼스 출력이 4.17.0 과 같음). PDF 자동 OCR 은 끈다. OCR 모델이 깔린 환경에서만 파일당 최대 7초·메모리 2배로 결과가 갈렸다

### Performance

- 행정규칙 캐시에 원문 XML 대신 파싱한 문서를 둔다. 큰 규칙(보험업감독업무시행세칙)의 캐시 적중 조회가 1초대에서 1ms 이하로
- 판례 원문을 캐시해 같은 판례 상세를 한 번만 받는다. 같은 기준일로 조문 여러 개를 볼 때 법령 계보를 다시 받지 않는다

## [4.15.1] - 2026-09-30

별표를 원본 한글 문서에서 보이는 모습대로 읽는다(kordoc 4.17.0). 노출 도구와 인자는 그대로다. 테스트 1042 통과.

### Changed

- **별표 본문 = 원본의 보이는 모습**: 법제처 별표 272건 중 103건이 본문 전체를 테두리가 안 보이는 틀 표에 담아, 별표 한 장이 통째로
  거대한 HTML 표로 나왔다(대기환경보전법 시행령 [별표 8]: 17열 29행 한 장). 이제 선이 없는 틀은 문단으로, 선이 보이는 부분만 표로 낸다.
  같은 별표가 소제목 사이 표 5개로 나온다. 칸 두 개와 가로선으로 조립한 분수는 수식이다(할부거래법 시행령 [별표 1]
  "A=P×r× $\frac{(1+r)^{n}}{(1+r)^{n}-1}$"). 원본에서 보이는 표 346개 기준 표 완전 일치: HWP 원본 66 → **346**, 법제처 PDF 56 → **335**.
  위·아래첨자(㎡·H₂O)를 살리고, 목차 점선 탭 뒤 글이 잘리던 것도 고쳤다
- 묶음 별표의 "[별표 N]" 제목이 표 칸이 아니라 제목 줄로 나와 `extractBundledSection` 이 표 구조에 덜 기댄다

### Fixed

- **`get_law_text` 의 `efYd` 안내**: "그 법령에 실재하는 시행일이어야 하고 기준일을 넣으면 NOT_FOUND" 라고 안내해, 4.15.0 부터 하는 기준일
  보정과 어긋났다. 건축허가일·사건일 같은 기준일을 넣으면 그날 시행 버전으로 보정한다고 고쳤다. 버전을 못 찾았을 때 안내에
  `legal_analysis(mode="applicable_law")` 를 더했다

## [4.15.0] - 2026-09-28

연혁(시점) 조회를 다시 설계했다. 제명이 바뀐 법령은 바뀌기 전 연혁이 통째로 빠져, 소방시설처럼 법령명이 여러 번 바뀐 분야에서
과거 기준일 질문에 "시행 전"이라는 오답이 나왔다. 법령ID 계보로 버전을 특정하도록 바꾸고, 같은 방식을 별표·행정규칙까지 넓혔다.
노출 도구는 그대로 10개다(기존 도구에 선택 인자만 추가). 구 4.14.2 와 같은 17개 시나리오를 나란히 실행한 값을 적는다. 테스트 989 → **1042**.

### Added

- **법령ID 계보 연혁**: `lawSearch.do?target=eflaw&LID=<법령ID>` 한 번으로 이름과 무관하게 전 시행 버전을 받는다(시행 슬라이스 단위).
  `search_historical_law`·`legal_analysis(applicable_law)`·`legal_research(amendment_track, time_travel)` 가 이 계보를 쓴다.
  실측: 「소방시설 설치 및 관리에 관한 법률 시행령」 연혁 9건 → **79건**(제명 변천 3단계 병기), 8개 법령 대조에서 lsHistory 행을 모두 포함하고
  분리시행 슬라이스를 더 담았다(소득세법 시행령 +78). 계보를 못 잡으면 종전 이름 일치 연혁으로 물러선다
- **`get_annexes` 의 `date`(기준일)**: 그날 시행 중이던 버전의 별표·서식을 준다. 건축허가·착공·처분 시점의 설치기준·과태료표처럼
  과거 기준이 필요한 질문용. 분리시행이면 시행일별로 다른 별표 파일을 고른다(실측: 같은 MST 의 2015.1.8.판·4.7.판 별표5가 다르다).
  시점마다 별표 번호가 달라지므로(2015년 시행령 별표5 → 현행 별표4) 응답에 당시 법령명과 현행 명칭을 함께 적는다
- **행정규칙의 기준일 판단**: `legal_analysis(applicable_law)` 가 법령이 아닌 이름을 받으면 행정규칙 발령 연혁(행정규칙ID 계보)에서
  기준일 시행 버전을 특정한다. 「스프링클러설비의 화재안전기준(NFSC 103)」은 2004년부터 2022.12.1. 「화재안전성능기준(NFPC 103)」
  까지 한 계보(ID 35312)다. 발령·시행 순서가 엇갈린 구간(2013년 제2013-18호·21호)은 본문에 미시행 개정이 섞일 수 있음을 알린다.
  NFPC 버전이면 세부 기술기준이 NFTC 로 분리됐음을, 화재안전기준이면 「소방시설 설치 및 관리에 관한 법률」 제13조(강화된 기준의
  적용 특례)를 함께 안내한다
- **`search_admin_rule` 의 `history`**: 행정규칙ID별 발령 연혁표(옛 명칭 시절까지). 검색 결과에 시행일을 싣고, `display` 를 업스트림에도
  넘긴다(종전엔 기본 20건만 받아 잘랐다)
- **`search_law` 의 옛 법령명 안내**: 옛 이름으로 찾으면 현행 명칭·법령ID·MST 를 알린다(종전: "정확매칭 없음"만)

### Fixed

- **`get_law_text` 의 시행일 아닌 `efYd`**: "조회 기준일"로 오늘·사건일을 넣으면 NOT_FOUND 였다(#160 계열). 이제 그날 시행 중이던 버전으로
  보정하고 그 사실을 첫 줄에 밝힌다. 조문(jo)까지 붙으면 법제처가 HTML 안내 페이지를 고정으로 줘서 재시도 4회(3.1초) 뒤 오류였던 경로도
  확인 1회로 끊고 보정한다. NOT_FOUND 안내가 lawId 를 `mst=` 로 적던 것도 고쳤다
- **`verify_citations` 가 개명된 법령을 "폐지"로 판정**: 옛 이름 인용이 연혁에만 잡히면 폐지로 보았고, 폐지 판정이 접두 일치로 다른 법령
  (「… 법률」 대신 그 시행규칙)을 집었다. 폐지 판정은 이름 완전일치 우선(하위법령 꼬리 제외)으로, 같은 법령ID에 이름이 다른 현행이 있으면
  **제명 변경**으로 보고 옛 이름 시절 마지막 버전에서 조문 실존을 확인한다
- **`verify_citations` 의 법령명 추출**: "민법 제751조와 민법 제756조"의 두 번째가 "조와 민법"으로 잡혔다. 역추적 창을 직전 인용 뒤로 자른다
- **`get_article_history`**: 응답 행은 법령 버전이고 조문이 바뀐 버전에만 기록이 붙는데 한 쪽(20행)만 받았다. 소방시설법 시행령 제11조가
  "총 58건"에 1건만 보였다. 조문을 지정하면 100행 단위로 전 버전을 받아 **5건**을 모두 싣고, 머리말을 "버전 N개 중 변경 M건"으로 적는다
- **화재안전기술기준(NFTC)식 본문**: "제N조" 없이 "2.7.3" 절 번호로 된 행정규칙에서 `get_admin_rule` 의 jo·keyword 가 "keyword 를 쓰세요"라는
  막다른 안내를 냈다. 절 번호 조회(`jo: "2.7.3"`, 하위 절 포함)와 절 단위 키워드 검색을 지원한다
- `get_admin_rule`: 머리말에 시행일·제개정구분을 싣고 연혁본이면 "현행 아님"을 표시한다. 본문 속 이미지 표(`<img>`)는 표식과 원문 링크로 바꾼다
- `applicable_law`: 기준일 이후 전부개정이 끼면 같은 조번호 현행 비교가 다른 조문끼리의 비교가 되므로, 비교를 생략하고 이유를 밝힌다.
  당시 법령명이 지금과 다르면 인용은 당시 이름으로 하라고 적는다
- 계보의 폐지 행(예: 소방법 2004.5.30. 타법폐지)은 시행 중 버전으로 보지 않는다. 폐지 뒤 기준일은 "이미 폐지", 연혁 목록은 `[폐지]` 로 표시한다
- 계보 조회가 실패해 이름 일치 연혁으로 물러서면 그 사실을 밝히고, 옛 이름으로 들어온 경우 마지막 버전을 현행이라 단정하지 않는다
- 기준일 보정·행정규칙 본문 조회가 공개 도구를 거치며 예산 소진·요청 취소를 "시행일 없음"·"당시 미신설"로 바꾸던 경로를 올리도록 고쳤다
- "오늘"을 한국 시각으로 계산한다(UTC 로 셈하면 시행일 당일 오전 9시 전까지 새 버전이 시행예정으로 보였다)
- 법령명 해석이 입력이 더 긴 쪽의 느슨한 일치를 받지 않는다: 「개인정보 보호법 위반에 대한 과징금 부과기준」(고시)이 개인정보 보호법으로 풀리던 것

### Performance

- **업스트림 본문 기본 한도 2/8 MiB → 8/24 MiB**: 법령 전문 JSON 이 흔히 2 MiB 를 넘어(도로교통법 시행규칙 3.7 MB) npm 로컬 사용자만
  `get_annexes` 가 정본 조회에 실패하고 낡을 수 있는 인덱스 링크로 떨어졌다. 통합 호스트 런처 값과 맞췄다.
  자체 HTTP 호스팅에서 메모리가 작은 VM(256MB 등)이면 요청 하나가 최대 24 MiB 본문을 받을 수 있으니 `MCP_MAX_TOTAL_UPSTREAM_BODY_BYTES` 로 낮출 수 있다
- **별표단위 목록 캐시(MST·시행일별 6시간)**: 별표 하나 보려고 호출마다 법령 전문을 받았다. 같은 별표 재호출 2.4초·5회 → **0.8초·4회**
- **3단비교 렌더 캐시(1시간)**: 조문 필터가 없는 응답(관세법 1.98 MB)을 체인마다 다시 받았다. 처분근거 체인 14회 → 12회.
  옛 MST 를 줘도 늘 현행 3단비교가 오므로 시행령·시행규칙 개정을 넘기지 않게 1시간만 둔다
- **법령 검색 폴백 단계 공유·캐시**: 부가어 제거·법령명 추출 단계의 검색어도 요청 안에서 한 번만 치고 캐시한다. 캐시 키에서 max 를 뺐다.
  앞 단계가 장애로 빠진 채 뒤 단계로 얻은 결과는 전역 캐시에 넣지 않는다(일시 장애 한 번이 한 시간 동안 검색을 열화시키던 기존 문제)
- `verify_citations`: 법령명 앞머리가 될 수 없는 꼬리 후보("관한 법률"·"및 안전관리에 관한 법률")를 거르고 폐지 확인을 병렬로. 혼합 인용 2.1초 → 1.7초
- `applicable_law`: 부칙 조회를 조문 조회와 겹쳐 띄운다. 도로교통법 기준일 판단 1.36초 → **0.88초**
- `full_research`: 판례·해석례 상세가 기반 법령 탐색을 기다리지 않는다(1.44초 → 1.13초). `action_basis`: 질의에 법령명이 없으면 의미검색을
  처음부터 함께 띄운다(약 0.2초). `procedure_detail`: 하위법령이 없을 때 모법 별표를 두 번 받던 것 제거. `cite_check`: 후속 인용 검색을 먼저 출발.
  별표 목록 2쪽 이후를 병렬로 받는다

## 이전 판

- [4.0.0 ~ 4.14.2](docs/changelog/4.0-4.14.md)
- [3.5.5 이전](docs/changelog/1.x-3.x.md)
