# Korean Law for Claude

법제처의 공개 법령·판례·조례를 조회하고 인용을 원문과 대조합니다. 결과는 일반적인 법령 정보이며 **법률 자문이 아닙니다**. 개별 사건에 관한 판단은 원문을 확인하고 변호사와 상담하세요.

## 사용 예시

「근로기준법 제74조의 현행 조문과 출처를 보여 줘」라고 물어보세요. `search_law`로 법령을 찾고 `get_law_text`로 해당 조문을 조회합니다.

플러그인은 공용 한도로 원격 서버에 조회 내용을 전송합니다. 개인 API 키가 필요하지 않습니다. 이름, 연락처 등 개인정보는 입력하지 마세요. 권한 요청이 표시될 때마다 도구와 전송할 내용을 확인하고 필요한 호출만 허용하세요. 거절한 도구가 필요한 자료는 확인할 수 없습니다.

## English

Search public Korean statutes, court decisions and ordinances, and check citations against the original sources. Results are general information and **not professional legal advice**. Consult a qualified lawyer about a specific case.

Ask for the current text and source of Article 74 of the Labor Standards Act. The plugin uses `search_law` to find the statute and `get_law_text` to retrieve the article. It sends query data to the hosted service under a shared quota. No personal API key is required. Omit personal information. At each permission prompt, check the tool and the data it will send. Approve only the call needed for your request.
