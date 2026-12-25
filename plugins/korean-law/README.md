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
| 여러 자료를 함께 조사하기 | `legal_research` |
| 인용이 실제로 있는지, 어느 시점의 법령이 적용되는지 확인하기 | `legal_analysis` |
| 상위 법령이 바뀐 조례 찾기 | `ordinance_radar` |
| 조약, 영문 법령, 심판례 같은 나머지 조회 도구를 이름으로 찾아 쓰기 | `discover_tools`, `execute_tool` |

모든 도구는 공개 자료를 읽기만 합니다. 파일을 저장하거나 글을 게시하거나 자료를 지우는 도구는 없습니다.

## 전송하는 내용

- 도구를 호출하면 검색어, 법령 이름, 조문 번호, 대조할 글이 원격 서버 `https://mcp.gomdori.app/law`로 전송됩니다. 여러 사용자가 이 서버의 조회 한도를 함께 씁니다.
- 서버는 답을 찾으려고 검색어를 공공기관의 공개 자료 서버에 보냅니다. 법령과 판례는 법제처(law.go.kr), 국세 판례와 해석은 국세법령정보시스템(taxlaw.nts.go.kr), 생활법령 해설은 찾기 쉬운 생활법령정보(open.easylaw.go.kr)에서 조회합니다.
- 접속 기록, 보관 기간, 삭제 요청 방법은 [개인정보처리방침](https://pubax.org/law/privacy/)에 있습니다.
- 이름, 연락처, 비공개 사건 정보는 질문에 넣지 마세요.
- 권한 요청이 표시되면 도구와 전송할 내용을 확인하고 필요한 호출만 허용하세요. 거절한 도구의 자료는 확인할 수 없습니다.

## 문제가 생기면

- 결과가 없으면 법령의 정식 이름과 조문 번호를 확인해 다시 질문하세요.
- 확인을 마치지 못했다는 안내가 나오면 자료가 없다고 판단하지 말고 잠시 뒤 다시 조회하세요.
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
| Research a question across several sources | `legal_research` |
| Check that a citation exists, or which version of a law applied on a date | `legal_analysis` |
| Find local ordinances whose parent law has changed | `ordinance_radar` |
| Find and use the remaining lookup tools by name, such as treaties, English translations and tribunal decisions | `discover_tools`, `execute_tool` |

Every tool only reads public sources. None of them saves files, publishes text or deletes data.

### What it sends

- Each tool call sends the search terms, statute names, article numbers or text to verify to `https://mcp.gomdori.app/law`. All users share this server's lookup quota.
- To answer, the server sends the search terms to public Korean government sources: the Ministry of Government Legislation (law.go.kr) for statutes and decisions, the National Tax Law Information System (taxlaw.nts.go.kr) for tax decisions and interpretations, and Easy to Find, Practical Law (open.easylaw.go.kr) for plain-language guides.
- The [privacy policy](https://pubax.org/law/privacy/) covers access logs, retention and deletion requests.
- Leave out names, contact details and confidential case information.
- At each permission prompt, check the tool and the data it will send. Approve only the call needed for your request.

### Troubleshooting

- If nothing is found, check the official statute name and article number and ask again.
- If the answer says a check did not finish, do not treat it as proof that a source does not exist. Try again later.
- If the shared quota is reached, wait a little and retry.
- Lookups fail while the Ministry's service is under maintenance. The original texts are at [law.go.kr](https://www.law.go.kr).
- Report problems on [GitHub](https://github.com/chrisryugj/korean-law-mcp/issues) with the question and time, without personal information.
