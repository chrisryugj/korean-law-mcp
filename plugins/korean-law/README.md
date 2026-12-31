# Korean Law for Claude

법제처의 공개 법령·판례·조례를 조회하고 인용을 원문과 대조합니다. 결과는 일반적인 법령 정보이며 **법률 자문이 아닙니다**. 개별 사건에 관한 판단은 원문을 확인하고 변호사와 상담하세요.

로그인과 개인 키 없이 씁니다. 조회는 플러그인 개발자가 운영하는 원격 서버가 처리하고, 사용자 컴퓨터에서 실행되는 프로그램은 없습니다.

## 사용 예시

- "근로기준법 제74조의 현행 조문과 출처를 보여 줘."
- "부당해고 구제신청 기간을 다룬 판례를 찾아 사건번호와 판시사항을 알려 줘."
- "근로기준법 제28조, 민법 제750조, 근로기준법 제999조가 실제로 있는 조문인지 확인해 줘."

## 도구

| 하는 일 | 도구 |
|---|---|
| 법령을 찾아 조문 읽기 | `search_law`, `get_law_text` |
| 별표와 서식 읽기 | `get_annexes` |
| 판례와 해석례를 찾아 읽기 | `search_decisions`, `get_decision_text` |
| 질문과 관련된 법령, 판례, 절차 자료를 함께 모으기. 불복·소송과 관련된 판례와 재결례 모으기, 법령의 개정 이력과 두 날짜의 조문 비교하기, 같은 주제의 조례를 지자체별로 찾고 상위 법령 확인하기, 붙여 넣은 계약서와 약관에서 살펴볼 조항 표시하기 | `legal_research` |
| 인용한 조문과 판례가 실제로 있는지, 판례가 나중에 바뀌었는지, 어느 날짜에 어떤 법령이 적용됐는지, 조문을 어떤 자료가 인용했는지 확인하기. 개정안의 신구조문대비표 만들기 | `legal_analysis` |
| 이름을 지정한 조례의 상위 법령이 그 뒤에 바뀌었는지 확인하기 | `ordinance_radar` |
| 표에 없는 나머지 도구 약 100개를 이름으로 찾아 실행하기. 조약, 영문 법령, 심판례, 벌칙 조회와 계약서 조항 표시가 여기에 들어 있음 | `discover_tools`, `execute_tool` |

모든 도구는 공개 자료와 사용자가 보낸 글을 읽기만 합니다. 파일을 저장하거나 글을 게시하거나 자료를 지우는 도구는 없습니다.

계약서 조항 표시는 미리 정한 규칙과 맞는 문구를 찾아 점수를 매기는 기능입니다. "무효 가능성"이라고 표시된 조항은 원문을 살펴보고 필요하면 변호사와 상담하세요. 계약이 유리한지, 위법한지는 판단하지 않습니다.

## 전송하는 내용

- 도구를 호출하면 질문이나 검색어, 법령 이름, 조문 번호, 사건번호, 날짜와 확인을 맡긴 글이 원격 서버 `https://mcp.gomdori.app/law`로 전송됩니다. 확인을 맡긴 글은 인용을 대조할 글, 살펴볼 계약서와 약관, 개정안 조문입니다. Claude가 자기 답변의 인용을 확인할 때는 조문이나 판례를 인용한 문장도 전송됩니다. 여러 사용자가 이 서버의 조회 한도를 함께 씁니다.
- 서버는 답을 찾으려고 질문이나 검색어, 법령 이름, 조문 번호, 사건번호, 날짜를 공공기관의 공개 자료 서버에 보냅니다. 글의 인용을 대조할 때는 글 전체가 아니라 인용한 부분을 보내며, 바로 앞에 적힌 단어가 함께 갈 수 있습니다. 법령과 판례는 법제처(law.go.kr), 생활법령 해설은 찾기 쉬운 생활법령정보(open.easylaw.go.kr)에서 조회합니다. 국세 판례와 해석의 본문은 국세법령정보시스템(taxlaw.nts.go.kr)에 문서 번호만 보내 조회합니다.
- 접속 기록, 보관 기간, 삭제 요청 방법은 [개인정보처리방침](https://pubax.org/law/privacy/)에 있습니다.
- 이름, 연락처, 비공개 사건 정보는 질문과 확인을 맡기는 글에 넣지 마세요. 계약서를 붙여 넣을 때는 당사자 정보를 지우고 필요한 조항만 넣으세요.
- 권한 요청이 표시되면 도구와 전송할 내용을 확인하고 필요한 호출만 허용하세요. 거절한 도구의 자료는 확인할 수 없습니다.

## 문제가 생기면

- 결과가 없으면 법령의 정식 이름과 조문 번호를 확인해 다시 질문하세요.
- 확인을 마치지 못했다는 안내가 나오면 자료가 없다고 판단하지 말고 잠시 뒤 다시 조회하세요.
- 인용한 조문이 없거나 삭제됐거나 제목이 다르면 결과 첫머리에 `[HALLUCINATION_DETECTED]`가 나옵니다. 세 번째 예시가 이 경우입니다. 대조는 끝난 것이니 결과에서 어느 인용이 문제인지 확인하세요.
- 조회 한도를 넘었다는 안내가 나오면 잠시 기다렸다가 다시 시도하세요.
- 법제처 점검 중에는 조회가 실패합니다. 급하면 [국가법령정보센터](https://www.law.go.kr)에서 원문을 확인하세요.
- [오류를 신고할 때](https://github.com/chrisryugj/korean-law-mcp/issues)는 개인정보를 빼고 질문과 시각을 적어 주세요.

## English

Search public Korean statutes, court decisions and ordinances, and check citations against the original sources. Results are general information and **not professional legal advice**. Consult a qualified lawyer about a specific case.

No account or personal key is needed. A remote server run by the plugin developer handles each lookup, and no program runs on your computer.

### Examples

- "Show me the current text and source of Article 74 of the Korean Labor Standards Act."
- "Find Korean court decisions on the time limit for an unfair dismissal remedy application, with case numbers."
- "Check whether Article 28 of the Labor Standards Act, Article 750 of the Civil Act and Article 999 of the Labor Standards Act exist."

### Tools

| Task | Tools |
|---|---|
| Find a statute and read an article | `search_law`, `get_law_text` |
| Read annexes and forms | `get_annexes` |
| Find and read court decisions and interpretations | `search_decisions`, `get_decision_text` |
| Gather statutes, decisions and procedures related to a question. Collect decisions for a dispute or appeal, trace how a statute was amended, compare its text on two dates, list ordinances on a topic across local governments with their parent law, and flag clauses to look at in a contract or terms you paste | `legal_research` |
| Check that cited articles and decisions exist, whether a decision was later changed, which version of a law applied on a date, and which sources cite an article. Build a comparison table for a draft amendment | `legal_analysis` |
| Check whether the parent laws of an ordinance you name have changed since | `ordinance_radar` |
| Find and run about 100 further tools by name, including treaties, English translations, tribunal decisions, penalty provisions and contract clause flags | `discover_tools`, `execute_tool` |

Every tool only reads public sources and the text you send. None of them saves files, publishes text or deletes data.

Contract clause flags come from matching the text against fixed rules and adding up a score. Read any clause marked "may be void" yourself and ask a lawyer if needed. The flags do not decide whether a contract is favorable or lawful.

### What it sends

- Each tool call sends your question or search terms, statute names, article numbers, case numbers, dates and any text you ask it to check to `https://mcp.gomdori.app/law`. That text can be a passage with citations, a contract or terms, or draft amendment articles. When Claude checks the citations in its own answer, it also sends the sentences that cite an article or decision. All users share this server's lookup quota.
- To answer, the server sends your question or search terms, statute names, article numbers, case numbers and dates to public Korean government sources: the Ministry of Government Legislation (law.go.kr) for statutes and decisions, and Easy to Find, Practical Law (open.easylaw.go.kr) for plain-language guides. When it checks citations in a passage, it sends the cited part instead of the whole text, and the words just before a citation can go with it. For the text of tax decisions and interpretations it sends only a document number to the National Tax Law Information System (taxlaw.nts.go.kr).
- The [privacy policy](https://pubax.org/law/privacy/) covers access logs, retention and deletion requests.
- Leave names, contact details and confidential case information out of your questions and of any text you ask it to check. Before pasting a contract, remove the parties' details and keep only the clauses you need.
- At each permission prompt, check the tool and the data it will send. Approve only the call needed for your request.

### Troubleshooting

- If nothing is found, check the official statute name and article number and ask again.
- If the answer says a check did not finish, do not treat it as proof that a source does not exist. Try again later.
- The result starts with `[HALLUCINATION_DETECTED]` when a cited article does not exist, was deleted or has a different title, as in the third example. The check itself finished. Read the result to see which citation has the problem.
- If the shared quota is reached, wait a little and retry.
- Lookups fail while the Ministry's service is under maintenance. The original texts are at [law.go.kr](https://www.law.go.kr).
- Report problems on [GitHub](https://github.com/chrisryugj/korean-law-mcp/issues) with the question and time, without personal information.
