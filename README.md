# Korean Law MCP

> **이용 범위** 이 도구는 일반적인 법령 정보를 제공합니다. 조회 결과와 인용 검증은 개별 사건에 대한 법률 자문이 아닙니다. 구체적인 판단이 필요하면 원문을 확인하고 변호사와 상담하세요.

**법제처 42개 API를 10개 도구로.** 법령·판례·행정규칙·자치법규·조약·해석례(국세청 포함)를 AI 어시스턴트와 터미널에서 조회하고, **AI 답변의 법령 인용을 원문과 대조**합니다.

[![npm version](https://img.shields.io/npm/v/korean-law-mcp.svg)](https://www.npmjs.com/package/korean-law-mcp)
[![npm downloads](https://img.shields.io/npm/dm/korean-law-mcp.svg)](https://www.npmjs.com/package/korean-law-mcp)
[![GitHub stars](https://img.shields.io/github/stars/chrisryugj/korean-law-mcp?style=flat)](https://github.com/chrisryugj/korean-law-mcp/stargazers)
[![MCP 1.27](https://img.shields.io/badge/MCP-1.27-blue)](https://modelcontextprotocol.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![MCP Registry](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0%2Fservers%3Fsearch%3Dio.github.chrisryugj%2Fkorean-law-mcp%26version%3Dlatest&query=%24.servers%5B0%5D.server.version&label=MCP%20Registry&color=blue)](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.chrisryugj/korean-law-mcp)

<a href="https://jocohunt.com/p/5lkkxp3x" target="_blank" rel="noopener" title="조코헌트 주간 1등 Top 1 위너">
  <img
    src="https://jocohunt.com/images/badges/weekly-light.svg"
    alt="조코헌트 주간 1등 Top 1 위너"
    style="width: 250px; height: auto;"
  />
</a>

법제처 Open API 기반 MCP 서버와 CLI입니다. Claude.ai·Claude Desktop·Claude Code·ChatGPT·Cursor·Windsurf·Zed 등 MCP를 지원하는 곳에서 씁니다.

[English](./README-EN.md)

> **옛 주소 종료 안내 (2026. 11. 17.)** 원격 서버를 국내 공공 클라우드로 옮겼습니다. `https://korean-law-mcp.fly.dev/mcp` 는 **2026. 11. 17.** 부터 법령을 조회하지 않고 새 주소 안내만 돌려줍니다. 커넥터·설정의 주소를 `https://mcp.gomdori.app/law` 로 바꿔 다시 등록해 주세요(본인 키는 그대로 `?oc=본인키`). 도구와 사용법은 같습니다.

- ⚖️ **법령 원문 그대로**: 법령·판례·행정규칙·자치법규·조약·해석례, 판례류 **23개 도메인**을 법제처 원문에서 조회합니다. 과거 시점 조문과 폐지 법령의 후속 규정까지 찾습니다.
- ✅ **AI 답변 인용 검증**: 답변 속 조문·판례 번호가 실제로 있는지, 제목이 맞는지 법제처 DB와 대조합니다. [실제 결과](#검증분석-기능)
- 🧩 **ChatGPT 공식 플러그인 디렉터리 등재**: ChatGPT 플러그인 메뉴에서 **Korean Law**를 설치하면 서버 주소나 인증키 없이 씁니다. [사용법](#chatgpt-공식-플러그인)
- 📈 **공개 서버 하루 평균 약 165만 건 요청**: `mcp.gomdori.app`(MCP 5종 합계, 2026. 11. 2.~10. 9일 실측, 연결 과정 요청 포함). 그중 법령 MCP가 약 85%(2026. 10. 표본)입니다.

쓸모 있었다면 GitHub ⭐ 하나 눌러주세요. 다른 사람이 이 도구를 찾는 데 도움이 됩니다.

[![국가법령정보 MCP 활용하기: 영상 보기](./docs/video-intro.jpg)](https://www.youtube.com/watch?v=gmkuOqIV3dc&list=PLZ5V5-sP3E6Q)

<sub>▶ 누르면 유튜브에서 재생됩니다.</sub>

| Claude에 연결하기 | ChatGPT에 연결하기 |
|:---:|:---:|
| [![Claude에 법령MCP 연결하기](./docs/video-claude.jpg)](https://www.youtube.com/watch?v=KaUKLOH7290&list=PLZ5V5-sP3E6Q) | [![GPT에 법령MCP 연결하기](./docs/video-gpt.jpg)](https://www.youtube.com/watch?v=-qMk-ajW-GQ&list=PLZ5V5-sP3E6Q) |

다른 분들이 만든 연결 영상과 활용 영상은 [영상](#영상) 목록에 있습니다.

**목차**: [설치 및 사용법](#설치-및-사용법) · [사용 예시](#사용-예시) · [도구 구조](#도구-구조-10개) · [공개 서버](#공개-서버) · [최근 업데이트](#최근-업데이트) · [자주 묻는 질문](#자주-묻는-질문) · [문서](#문서)

---

## 설치 및 사용법

공식 MCP 레지스트리 등록: [`io.github.chrisryugj/korean-law-mcp`](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.chrisryugj/korean-law-mcp)

| 쓰는 곳 | 방법 | 설치 |
|---------|------|------|
| Claude.ai 웹 | 커넥터에 `https://mcp.gomdori.app/law?oc=본인키` 추가 ([방법 2](#방법-2-claudeai-웹에서-바로-사용-설치-없음)) | 없음 |
| Claude Code | 플러그인 명령 두 줄 ([방법 1](#방법-1-claude-code-플러그인-한-줄-설치-가장-쉬움-)) | 없음 |
| VS Code·Cursor | 아래 단추 | 없음 |
| ChatGPT | 플러그인 디렉터리에서 **Korean Law** 설치 ([사용법](#chatgpt-공식-플러그인)) | 없음 |
| ChatGPT(본인 인증키 사용) | 플러그인 › 추가 › 맞춤형 MCP 서버 ([방법 3](#방법-3-ai-데스크톱-앱에서-사용-설치-없음) 아래, [영상](https://youtu.be/-qMk-ajW-GQ)) | 없음 |
| Claude Desktop·Windsurf·Zed | 설정 파일에 주소 추가 ([방법 3](#방법-3-ai-데스크톱-앱에서-사용-설치-없음)) | Claude Desktop만 Node.js |
| 내 컴퓨터(서버를 거치지 않음) | `npx korean-law-mcp setup` ([방법 4](#방법-4-내-컴퓨터에-직접-설치-오프라인-가능)) | Node.js 20.19 이상 |
| 터미널 | `korean-law "민법 제1조"` ([방법 5](#방법-5-터미널cli에서-직접-사용)) | Node.js 20.19 이상 |

[![VS Code에 설치](https://img.shields.io/badge/VS_Code-법령MCP_연결-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=korean-law&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fmcp.gomdori.app%2Flaw%22%7D) [![Cursor에 설치](https://img.shields.io/badge/Cursor-법령MCP_연결-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=korean-law&config=eyJ1cmwiOiJodHRwczovL21jcC5nb21kb3JpLmFwcC9sYXcifQ%3D%3D)

<sub>VS Code·Cursor 단추는 키 없이 공용 한도로 연결합니다. 본인 키는 주소 끝에 `?oc=본인키`를 붙입니다.</sub>

### ChatGPT 공식 플러그인

ChatGPT 플러그인 디렉터리에 **Korean Law**로 등재돼 있습니다. 서버 주소와 인증키를 입력하지 않으며 공용 한도로 조회합니다.

1. ChatGPT 왼쪽 메뉴에서 **플러그인**을 엽니다(웹·데스크톱·모바일). 주소는 [chatgpt.com/plugins](https://chatgpt.com/plugins)입니다.
2. **Korean Law**를 검색해 선택하고 **플러그인 설치**를 누릅니다.
3. 대화에 `@Korean Law`를 입력해 고른 뒤 질문합니다. 입력창의 **+**나 **플러그인**에서 골라도 됩니다.

| 하고 싶은 일 | 질문 예시 |
|---|---|
| 현행 조문 읽기 | `@Korean Law 근로기준법 제74조 현행 조문 알려줘` |
| 과거 시점 조문 찾기 | `@Korean Law 2023년 5월 10일 당시 도로교통법 제44조는 어땠어?` |
| 판례가 아직 유효한지 확인 | `@Korean Law 대법원 2007다27670 판례 아직 유효해? 인용한 후속 판례도 보여줘` |
| 답변 속 인용 검증 | `@Korean Law 이 답변의 법령 인용이 실제로 있는지 검증해줘` |

검증할 글은 이름·연락처 같은 개인정보를 지우고 넣으세요. 설치 단추는 요금제·지역·회사 계정 설정에 따라 보이지 않을 수 있습니다([OpenAI 도움말](https://help.openai.com/ko-kr/articles/20001256-plugins-in-chatgpt)). 그때나 본인 인증키의 한도로 조회하려면 [방법 3](#방법-3-ai-데스크톱-앱에서-사용-설치-없음) 아래의 맞춤형 MCP 서버로 연결하세요.

### 0단계: API 키 발급 (무료, 1분)

**법제처 Open API 인증키(OC)**입니다. 공개 서버를 쓰는 방법(1~3)은 키 없이도 공용 한도로 동작하고, 로컬 설치(방법 4·5)는 키가 꼭 있어야 합니다.

[법제처 Open API 신청 페이지](https://open.law.go.kr/LSO/openApi/guideList.do) 접속 → 회원가입·로그인 → **「Open API 사용 신청」** → 신청서를 쓰면 **인증키(OC)**가 나옵니다(예: `honggildong`). 아래 설정에 이 키를 씁니다.

### 방법 1: Claude Code 플러그인 (한 줄 설치, 가장 쉬움) ⚡

[Claude Code](https://claude.com/claude-code)에서 아래 두 명령을 실행하세요. 플러그인은 공용 한도로 작동하며 개인 API 키를 요청하지 않습니다.

```
/plugin marketplace add chrisryugj/korean-law-mcp
/plugin install korean-law@korean-law-marketplace
```

설치 후 「근로기준법 제74조를 찾아 줘」라고 물어보세요. 권한 요청이 표시되면 도구 이름과 전송할 내용을 확인하고 해당 조회에 필요한 호출만 허용하세요. 새 버전은 `/plugin marketplace update korean-law-marketplace`로 받습니다.

> 플러그인은 공개 서버 `https://mcp.gomdori.app/law`에 연결합니다. 개인 키로 직접 실행하려면 [방법 4](#방법-4-내-컴퓨터에-직접-설치-오프라인-가능)를 쓰세요.

<details>
<summary>설치 중 <code>Permission denied (publickey)</code> 오류가 나면</summary>

설치기가 GitHub에 SSH로 접속했는데 SSH 키가 없는 경우입니다(처음 Git을 쓰는 사람에게 자주 생김). 둘 중 하나로 해결합니다.

1. **HTTPS로 우회 (가장 간단, 추천):** 아래 명령 뒤 다시 `/plugin install`. 그대로 둬도 괜찮습니다(HTTPS clone은 늘 동작)
   ```bash
   git config --global url."https://github.com/".insteadOf "git@github.com:"
   ```
2. **SSH 키 만들어 등록:** SSH를 자주 쓸 예정이라면
   ```bash
   ssh-keygen -t ed25519 -C "your-email@example.com"   # 엔터 3번
   cat ~/.ssh/id_ed25519.pub                            # 출력 복사
   ```
   복사한 공개키를 [GitHub → Settings → SSH and GPG keys → New SSH key](https://github.com/settings/keys)에 붙여 넣습니다.

</details>

### 방법 2: Claude.ai 웹에서 바로 사용 (설치 없음)

주소 하나만 넣으면 됩니다. Claude Pro·Max·Team·Enterprise 요금제가 필요합니다(Free는 커넥터 1개만).

1. [claude.ai](https://claude.ai) 로그인 → 왼쪽 사이드바 아래 **본인 이름** → **설정** → **커넥터**
2. **커스텀 커넥터 추가** → 이름 `korean-law`(아무거나 가능), URL은 아래 주소(`honggildong`을 **본인 인증키**로)

   ```
   https://mcp.gomdori.app/law?oc=honggildong
   ```

3. **추가**를 누른 뒤 채팅에서 「근로기준법 제74조를 찾아 줘」라고 물어보세요.
4. 권한 요청이 표시되면 검색어와 조문 번호를 확인하세요. 법령 검색에는 `search_law`, 조문 조회에는 `get_law_text`를 사용합니다. 요청과 무관한 호출은 거절하세요.

> 커넥터 URL을 바꾸려면 지우고 다시 추가합니다. 프로필 선택은 필요 없고(10개 도구가 42개 API 전체를 다룸), 기존 `?profile=lite&oc=...` 주소도 그대로 동작합니다.

### 방법 3: AI 데스크톱 앱에서 사용 (설치 없음)

설정 파일에 주소를 넣고 앱을 다시 시작합니다.

| 앱 | Windows | Mac |
|----|---------|-----|
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` | `~/Library/Application Support/Claude/claude_desktop_config.json` |
| Cursor | 프로젝트 폴더 안 `.cursor/mcp.json` | 프로젝트 폴더 안 `.cursor/mcp.json` |
| Windsurf | 프로젝트 폴더 안 `.windsurf/mcp.json` | 프로젝트 폴더 안 `.windsurf/mcp.json` |
| Zed | `~/.config/zed/settings.json` | `~/.config/zed/settings.json` |

**Claude Desktop**은 원격 HTTP MCP 서버를 바로 연결하지 못해 `mcp-remote` 어댑터를 거칩니다([Node.js](https://nodejs.org) 18 이상, `npx`용).

```json
{
  "mcpServers": {
    "korean-law": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.gomdori.app/law?oc=honggildong"]
    }
  }
}
```

**Cursor·Windsurf 등 원격 HTTP를 지원하는 앱**은 주소를 바로 씁니다.

```json
{
  "mcpServers": {
    "korean-law": {
      "url": "https://mcp.gomdori.app/law?oc=honggildong"
    }
  }
}
```

> 다른 MCP 서버가 이미 있으면 `"mcpServers": { ... }` 안에 `"korean-law": { ... }` 부분만 더합니다.

**ChatGPT**에서 본인 인증키를 쓰려면 왼쪽 「플러그인」 › 「추가」 › 「맞춤형 MCP 서버 만들기」에서 연결 주소 `https://mcp.gomdori.app/law?oc=본인키`, 인증 「인증 없음」으로 만듭니다. [연결 영상](https://youtu.be/-qMk-ajW-GQ)

### 방법 4: 내 컴퓨터에 직접 설치 (오프라인 가능)

공개 서버를 거치지 않고 내 컴퓨터에서 법제처로 바로 조회합니다. [Node.js](https://nodejs.org) 20.19 이상(22.12 이상 권장)이 필요합니다.

**자동 설치 (추천):**

```bash
npx --ignore-scripts --omit=optional korean-law-mcp setup
```

설치 마법사가 API 키 입력, AI 클라이언트 선택, 설정 파일 등록을 차례로 처리합니다. Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Gemini CLI, Zed, Antigravity를 지원합니다. 현재 폴더에 쓰는 설정(Claude Code `.mcp.json`, VS Code `.vscode/mcp.json`)은 git에 커밋될 수 있어 키를 평문으로 넣지 않습니다. Claude Code는 `${LAW_OC}` 참조를 넣으니 셸 설정에 `export LAW_OC=발급받은키`를 추가하고, VS Code는 처음 실행할 때 키를 묻습니다.

**수동 설치:**

```bash
npm install --ignore-scripts --omit=optional -g korean-law-mcp
```

AI 앱 설정 파일에 아래 내용을 넣고(`honggildong`을 본인 인증키로) 앱을 다시 시작합니다.

```json
{
  "mcpServers": {
    "korean-law": {
      "command": "korean-law-mcp",
      "env": {
        "LAW_OC": "honggildong"
      }
    }
  }
}
```

사내망·폐쇄망 설정(HTTP 호출, 국세청 서버 인증서·프록시), Docker, 서버로 공개할 때의 기본값과 환경 변수는 [직접 운영·사내망 설정](docs/SELF-HOSTING.md)에 있습니다.

### 방법 5: 터미널(CLI)에서 직접 사용

```bash
# 설치
npm install --ignore-scripts --omit=optional -g korean-law-mcp

# 인증키 설정 (honggildong을 본인 키로)
export LAW_OC=honggildong        # Mac/Linux
set LAW_OC=honggildong           # Windows CMD
$env:LAW_OC="honggildong"       # Windows PowerShell

# 사용 예시
korean-law "민법 제1조"                    # 자연어로 바로 조회
korean-law search_law --query "관세법"     # 도구 직접 호출
korean-law list                            # 전체 도구 목록
korean-law list --category 판례            # 카테고리별 필터
korean-law help search_law                 # 도구별 도움말
```

### API 키 전달 방법 정리

위에서부터 먼저 적용합니다.

| 방법 | 사용법 | 언제 쓰나 |
|------|--------|-----------|
| URL에 포함 | 주소 끝에 `?oc=내키` | 웹 클라이언트에서 가장 간편 |
| HTTP 헤더 | `apikey: 내키` (`law-oc`·`x-api-key`·`Authorization: Bearer`도 받음) | 프로그램으로 연동할 때 |
| 환경 변수 | `LAW_OC=내키` | 로컬 설치(방법 4·5) |
| 도구 파라미터 | `apiKey: "내키"` | 특정 요청만 다른 키를 쓸 때 |

> 키 없이 공개 서버를 쓰면 키 없는 사용자 전원이 나눠 쓰는 서버 키 한도를 거칩니다. 자체 키를 넘기면 이 한도와 상관없습니다(무료 발급: https://open.law.go.kr).

---

## 사용 예시

### 기본 조회

```
"관세법 제38조 알려줘"
→ search_law("관세법") → MST 획득 → get_law_text(mst, jo="제38조")

"화관법 최근 개정 비교"
→ "화관법" → "화학물질관리법" 자동 변환 → legal_research(task="amendment_track")

"근로기준법 제74조 해석례"
→ search_decisions(domain="interpretation", query="근로기준법 제74조") → get_decision_text(domain="interpretation", id)

"산업안전보건법 별표1 내용 알려줘"
→ get_annexes(lawName="산업안전보건법 별표1") → HWPX 파일 받기 → 표·글 Markdown 변환
```

약칭이 다른 말과 붙어도 풀어서 검색합니다: `화관법 시행령` → `화학물질관리법 시행령`, `중처법 제4조 책임자` → `중대재해 처벌 등에 관한 법률 제4조 책임자`.

### 자연어로 복합 분석 (시나리오)

자연어로 물으면 질문에 맞는 추가 분석을 자동으로 함께 보여 줍니다. 시나리오는 질문의 낱말에서 자동으로 찾거나 `scenario` 파라미터로 지정합니다.

| 이렇게 물으면 | 이런 결과 |
|---------------|-----------|
| 「식품위생법 영업정지 과태료 감경 가능?」 | 처분 기준표(1·2·3차 금액) + 벌칙 조항 + 감경된 행정심판 사례 + 개정 이력 |
| 「수입 통관 FTA 적용 확인」 | 관세법 + 관세청 유권해석 + FTA 조약 원문 + 세율 별표 + 조세심판원 판결 |
| 「건축법 허가 절차」 | 법률 → 시행령 → 시행규칙 근거 + 수수료·서식 + 훈령·예규·고시 + 조례 특칙 + 유권해석 |
| 「건축법 영향도 분석」 | 하위법령 + 영향받는 전국 자치법규 + 관련 행정규칙 |
| 「국민건강보험법 위임입법」 | 「시행령으로 정한다」 조항 중 아직 시행령이 없는 것 |
| 「주차 조례 상위법 적합성」 | 헌재 위헌 결정 + 행정심판 취소 사례 + 상위법 근거 대조 |
| 「근로기준법 개정이력 타임라인」 | 신구대조표 + 조문별 개정 이력 + 판례·해석례 시간순 정리 |

모든 결과 끝에 **이어서 할 수 있는 조회**를 제안합니다.

### 검증·분석 기능

| 기능 | 이렇게 물으면 | 하는 일 |
|------|---------------|---------|
| `verify_citations` | AI가 쓴 법률 답변 붙여 넣기 | 인용 조문·별표·서식·판례를 법제처 DB와 대조: 실존 ✓ / 없음 ✗(존재 범위 제시) / 제목 불일치 `[CONTENT_MISMATCH]` / 제목 일부만 같음(줄임·조사 차이) `[TITLE_PARTIAL]` / 삭제 조·항·호·별표·서식 `[DELETED]` / 형량·금액 불일치 `[NUMBER_MISMATCH]` / 폐지 `⌛ REPEALED`. 별표·서식은 그 법령의 별표 목록과 번호·종류를 대조하고 별표 안 호·목은 보지 않는다(`get_annexes` 로 본문 확인) |
| `cite_check` | 「2007다27670 아직 유효해?」 | 그 사건번호를 인용한 후속 판례를 본문 검색으로 거슬러 찾고, 전원합의체의 변경·폐기 선언(「…변경하기로 한다」)을 감지 |
| `applicable_law` | 「2023.5.10 당시 도로교통법 제44조」 | 기준일 시행 버전(MST) 특정 → 그 시점 조문 → 현행 비교 → 이후 개정 부칙의 적용례·경과조치 발췌. 옛 법령명·고시도 처리 |
| `impact_map` | 「민법 제103조 인용한 판례」 | 판례·헌재·해석례·행정심판·자치법규 역방향 탐색 + 인용 법령 정방향 + mermaid 그래프 |
| `amendment_table` | 개정할 조문 전문 붙여 넣기 | 신·구조문대비표: 현행을 자동으로 대조해 바뀐 곳 밑줄, 같은 부분 `----`, `(생  략)`·`<신  설>`. 로컬 실행은 한글(.hwpx) 저장 |
| `time_travel` | 「개인정보보호법 2020-01-01 vs 2025-11-01」 | 두 시점 본문을 조문 단위로 비교: 추가(+)·삭제(-)·변경(△). `date` 하나만 주면 그날 시행된 개정 전후를 비교 |
| `action_plan` | 「전세금 못 받았어」 | 일반적인 쟁점, 관련 제도, 담당 기관과 기한, 서류와 양식, 유의 사항을 안내합니다 |
| `ordinance_radar` | 「광진구 주차장 조례」 | 조례 제1조(목적)에서 근거 상위법을 찾아 상위법 현행 시행일과 조례 시행일을 대조하고 정비 검토 대상 표시 |

`verify_citations` 실제 결과 예시:

```
"주택임대차보호법 제3조의2 제2항 … 같은 법 제6조의3 제1항 … 제7조 제3항에 따라 5%를 넘지 못하고 … 제8조 제4항"

✓ 주택임대차보호법 제3조의2(보증금의 회수) 제2항 실존
✓ 주택임대차보호법 제6조의3(계약갱신 요구 등) 제1항 실존
✗ 주택임대차보호법 제7조(차임 등의 증감청구권) · [NOT_FOUND] 제3항 없음 (최대 제2항)
✗ 주택임대차보호법 제8조(보증금 중 일정액의 보호) · [NOT_FOUND] 제4항 없음 (최대 제3항)
```

### 자주 쓰는 옵션

| 하고 싶은 일 | 호출 |
|--------------|------|
| 부칙(시행일·경과조치) 보기 | `get_law_text(mst, jo="부칙")` |
| 특정 날짜 기준 본문 | `get_law_text(mst, efYd=기준일)`: 시행일이 아닌 날짜(오늘·사건일)도 그날 시행 버전으로 보정 |
| 그날 시행 중이던 별표 | `get_annexes(lawName, date)` |
| 판례명·본문 검색 함께 | `search_decisions(domain="precedent", options={search:"both"})` |
| 긴 행정규칙의 일부만 | `get_admin_rule`의 `jo:"제9-5조"`·`chapter:"제9장"`·`keyword:"해외직접투자"`·`page:2` |
| 법령 여러 건 변경 감시 | `execute_tool(tool_name="search_law_bulk")`: 법령명 배열 + `previous={법령ID: 직전 MST}`이면 MST가 바뀐 법령만 반환 |
| 개정안 신·구조문대비표 | `legal_analysis(mode="amendment_table")`: 법령명 + 개정 조문 전문. 조례는 `currentText`, 로컬 실행은 `outputPath`로 한글(.hwpx) 저장 |
| 판례 전문(축약 해제) | `get_decision_text(..., full=true)` |

---

## 도구 구조 (10개)

노출 도구는 10개입니다. `chain_*` 8개는 `legal_research`의 `task`로, 분석 기능 5개는 `legal_analysis`의 `mode`로 묶었습니다. 나머지 전문 도구는 `discover_tools` → `execute_tool`로 쓰며, 기존 도구명 직접 호출도 하위 호환으로 동작합니다. 모든 노출 도구는 조회 전용입니다.

| 구분 | 도구 | 설명 |
|------|------|------|
| **리서치** (1) | `legal_research` | 다단계 법령 리서치: `task` 8종 (아래 표) |
| **정밀분석** (1) | `legal_analysis` | 검증·분석·대비표: `mode` 5종 (아래 표) |
| **법령** (3) | `search_law` | 법령 검색 → lawId, MST 획득 |
| | `get_law_text` | 조문 전문 조회(`jo="부칙"`으로 부칙) |
| | `get_annexes` | 별표·서식 조회(금액표·요율표·별지서식, `date`로 그날 시행 버전의 별표) |
| **자치법규** (1) | `ordinance_radar` | 조례 정비 레이더: 근거 상위법 개정 자동 대조 |
| **통합** (2) | `search_decisions` | **23개 도메인** 통합 검색(판례·헌재·조세심판·관세·국세청·고용노동부·행정안전부 해석·중앙부처 1차 해석(39개 부처)·공정위·노동위·산재보험재심사·고용보험심사·해석례·행심·개인정보위·권익위·소청심사·학칙·공사공단·공공기관·조약·영문법령) |
| | `get_decision_text` | **23개 도메인** 전문 조회 |
| **메타** (2) | `discover_tools` | 전문 도구 검색(용어·별표·이력·비교 등) |
| | `execute_tool` | 전문 도구 실행 |

### `legal_research` task 8종 (옛 chain_*)

| task | 설명 | 시나리오 확장 |
|------|------|-------------|
| `full_research` (기본) | 종합 리서치(AI 검색 → 법령 → 판례 → 해석) | `customs`: 관세·통관 종합 / `action_plan`: 5단계 안내 |
| `law_system` | 법체계 분석(3단 비교, 위임 구조) | `delegation`: 위임입법 감시 / `impact`: 영향도 분석 |
| `action_basis` | 처분 근거 확인(허가·인가·처분) | `penalty`: 처분·벌칙 기준 종합 |
| `dispute_prep` | 쟁송 대비(불복·소송·심판) | `domain`: tax/labor/privacy/competition |
| `amendment_track` | 개정 추적(신구 대조, 연혁) | `timeline`: 시계열 타임라인 / `time_travel`: 두 시점 자동 비교(`date`: 그날 개정 전후) |
| `ordinance_compare` | 조례 비교(상위법 → 전국 조례) | `compliance`: 상위법 적합성 검증 |
| `procedure_detail` | 절차·비용·서식 안내 | `manual`: 공무원 처리 매뉴얼 |
| `document_review` | 계약서·약관 리스크 분석(`text` 필수) | 없음 |

### `legal_analysis` mode 5종

| mode | 설명 | 필수 파라미터 |
|------|------|-------------|
| `verify_citations` | LLM 환각 방지: 인용 조문·별표·서식·판례 실존, 조문·별표 제목 일치, 삭제 조문·별표, 인용 문장의 형량·금액이 조문과 맞는지 검증 | `text` |
| `cite_check` | 판례 생사 확인: 후속 인용 역추적 + 변경·폐기 감지(한국형 Citator) | `caseNumber` |
| `applicable_law` | 행위시법 판단: 시점 적용 버전 + 부칙 경과규정 발췌. 옛 법령명·행정규칙(고시)도 | `lawName`, `date` |
| `impact_map` | 조문 영향 그래프: 인용 판례·해석·자치법규 역방향 탐색 + mermaid | `lawName`, `jo` |
| `amendment_table` | 신·구조문대비표: 개정 조문 → 현행 자동 대조, 로컬 실행은 한글(.hwpx) 저장 | `lawName`, `amendments` |

전체 도구 상세는 [docs/API.md](docs/API.md)에 있습니다.

### 주요 특징

- **42개 API → 10개 도구**: 법령, 판례, 행정규칙, 자치법규, 헌재 결정, 조세심판, 관세 해석, 국세청 해석례, 조약, 학칙·공단·공공기관 규정, 법령용어
- **MCP + CLI**: AI 앱과 터미널에서 같은 도구를 씁니다
- **법률 도메인 처리**: 약칭 자동 인식(`화관법` → `화학물질관리법`), 조문 번호 변환(`제38조` ↔ `003800`), 3단 위임 구조 시각화
- **현행성 안내**: 검색 결과에 `[현행]`/`⚠️[연혁-과거버전]` 표시, 시행예정 개정·제명 변경을 함께 보여 주고, 폐지 법령은 폐지 사유와 후속 통합 규정을 안내
- **과거 시점 그대로**: 법령ID로 버전을 이어 법령명이 바뀌기 전 시절까지 조회
- **실패를 「없음」으로 답하지 않음**: 조회 실패·점검 페이지·예산 초과는 `[NOT_FOUND]` 등 명시 표시로 구분. 끝까지 확인하지 못한 사건번호 조회는 `[UNCONFIRMED]` 로 표시해 부존재와 가른다
- **별표·별지서식 본문 추출**: HWPX·HWP·PDF·XLSX·DOCX를 자동 변환([kordoc](https://github.com/chrisryugj/kordoc) 엔진)
- **8개 체인 + 9개 시나리오**: 기본 체인에 상황별 확장 분석 자동 추가(과태료 감경, 관세 통관, 위임입법 감시 등)
- **캐시**: 검색 1시간, 조문 24시간

---

## 공개 서버

`https://mcp.gomdori.app/law`는 설치 없이 쓰는 공개 서버입니다.

- **이용량**: 하루 평균 약 165만 건의 MCP 요청(MCP 5종 합계, 2026. 11. 2.~10. 9일 실측). 요청 수는 연결 과정 요청을 포함하며 이용자 수나 질문 수와 다릅니다.
- **위치**: 2026. 11. 16.부터 국내 공공 클라우드에서 동작합니다. 옛 주소 `korean-law-mcp.fly.dev/mcp`는 2026. 11. 17.부터 새 주소 안내만 돌려줍니다.
- **한도**: 키 없이 쓰면 공용 한도(분당·하루)를 거치고, 본인 키를 넣으면 본인 한도로 조회합니다.
- **정책**: [개인정보처리방침](https://pubax.org/law/privacy/) · [이용약관](https://pubax.org/law/terms/)

---

## 최근 업데이트

현재 버전 **v4.15.81**. 수치는 모두 [CHANGELOG](CHANGELOG.md)의 실측 기록에서 옮겼습니다.

| 버전 | 바뀐 점 | 변화 |
|------|---------|------|
| 4.15.81 | 인용 확인(`verify_citations`)이 `(이하 "법"이라 한다)` 처럼 글에서 정한 줄임말을 법령 이름으로 바꿔 확인합니다. 겹낫표와 겹꺾쇠로 적은 이름, `이 기준`·`본 조례` 도 읽습니다. | 줄임말을 정의하고 법률을 둘 이상 든 글의 `법 제29조`: 법령명 추출 실패 → 개인정보 보호법 제29조 |
| 4.15.80 | 신구법 대조(`compare_old_new`)가 함께 바뀐 별표·서식을 개정문에서 찾아 적습니다. 조약 검색의 국가코드를 `US`, `JP` 로 줘도 찾습니다. | 환경영향평가법 시행령 2026. 8. 18. 개정: 개정 이력 없음 → 별표 9, 한미 사회보장 협정: 상관없는 222건 → 1건 |
| 4.15.79 | 영문 법령을 조 번호로 보고, 첨부파일로만 있는 고시의 본문을 읽습니다. 검색 결과의 링크가 국가법령정보센터 페이지로 열립니다. | 근로기준법 영문 제74조: 찾지 못함 → 나옴, 2027년 최저임금 고시: 링크만 → 금액까지 |
| 4.15.78 | 결정례 검색이 제목에서 찾지 못하면 본문까지 찾고, 생활법률 질문은 낱말을 줄여 다시 찾습니다. 공개 생활법령 서버가 멈춰도 오류로 끝나지 않습니다. | 헌재 결정례 "낙태" 0건 → 15건, "표현의 자유" 0건 → 1,082건 |
| 4.15.77 | 계약서 검토가 사유 없는 해지, 일방 증액, 이의 제기 금지, 보증금 몰수, 권리금 포기 조항을 찾고, 시점 비교는 질문에 적은 조만 보여 줍니다. | 근로기준법 제74조 시점 비교 답변 16,187자 → 4,395자 |
| 4.15.76 | 벌칙 조회가 다른 법의 조문을 의무 조문으로 읽지 않고, 조례 점검이 본문에서 인용한 법령도 확인합니다. | 법률 80건의 벌칙 조문에서 그 법에 없는 조 번호 20곳 → 1곳 |
| 4.15.75 | 서버 로그에 검색어와 요청 내용을 남기지 않습니다. | 연결 실패는 호스트 이름만, 잘못된 요청은 오류 종류만 기록 |
| 4.15.74 | 법제처 요청에 응답 형식과 전송 시각을 표시합니다. | 법령 연혁은 페이지당 최대 100건씩 조회 |
| 4.15.73 | 날짜와 검색 조건을 법제처로 보내기 전에 검증합니다. | 현행 법령 ID와 날짜만으로 하는 변경 이력 조회 지원 |
| 4.15.72 | 중복 조회를 줄이고 대기 순서에 따라 공용 한도를 배정합니다. | 법제처 전송 상한 유지, 취소된 요청의 대기 자리 회수 |
| 4.15.71 | GPT 요청이 몰려도 일반 조회가 다음 처리 순서를 기다릴 수 있습니다. | 공용 대기 최대 16건, 최대 3초 |
| 4.15.70 | 공용 한도가 찼을 때 GPT 조회 순서를 보장하고, 후속 안내에는 GPT에서 직접 호출할 도구 이름을 표시합니다. | 동시 대기 최대 10건, 대기 시간 최대 2초 |
| 4.15.69 | **받아 둔 법제처 응답을 1시간 동안 같은 조회에 다시 사용합니다.** 법제처로 나가는 요청이 줄고, 접속이 막힌 동안에도 받아 둔 자료는 답합니다. | 같은 조회 10번의 요청 10건 → 1건 |
| 4.15.68 | **법제처로 보내는 요청에 서버 전체 분당 상한을 둡니다.** 자체 키 호출과 재시도까지 모두 포함하고, 넘치면 차례를 기다립니다. | 분당 상한 없음 → 1,000건 |
| 4.15.67 | 도구 검색과 원문을 모두 입력한 대비표 작성은 공용 조회 한도를 쓰지 않습니다. | OpenAI 도구 7개의 설명과 입력 항목 정정 |
| 4.15.66 | 법제처가 IP 접근 제한을 알리면 해당 호스트로 조회를 잠시 중단합니다. | 60초 뒤 복구 확인 요청 1건 |
| 4.15.65 | OpenAI에서 조례 비교, 개정안 대비표 작성, 문서 검토 등 전문 기능을 직접 사용합니다. | 서버에 등록된 OpenAI 도구 28개 → 106개 |
| 4.15.64 | 날짜를 정해 찾은 판례·조세심판·관세 해석·조약 검색이 0건이면, 날짜 조건 때문일 수 있다는 것과 그 조건만 빼고 다시 찾는 법을 알립니다. | 날짜 조건을 알리는 검색 도구 **4개 중 0개 → 4개** |
| 4.15.63 | 법제처가 접속을 제한하며 자료 대신 안내 페이지를 줄 때 "판례 없음"으로 답하지 않고 조회 실패(`[UPSTREAM_NO_DATA]`)로 알립니다. 법제처에 접속되지 않는 동안에는 호출마다 40초 넘게 기다리지 않고 바로 알립니다. | 안내 페이지를 받은 조회 29가지 중 "없음" **27 → 0** · 접속이 막힌 동안 셋째 호출의 응답 **45.0초 → 0.0초** |
| 4.15.62 | 검색어에 가운뎃점(·)이 들어도 자치법규·판례·해석례·위원회 결정·별표·용어·조약을 찾습니다(법제처 검색이 이 글자에 0건을 주어 "없음"으로 답하던 것). `verify_citations` 가 조례·규칙과 훈령·예규·고시 인용을 그 규정 본문과 대조하고, 별표·서식 인용을 그 법령의 별표 목록과 대조합니다. 긴 법령명을 앞에서 자르지 않습니다. | 가운뎃점이 든 도구 호출 13가지 중 "없음" **12 → 1** · 실제 조례·규칙 40건의 제1조: ✗ 31·⚠ 9 → **✓ 40** · 현행 법령 5,655개의 `「이름」 제1조` 판정 **4,633 → 5,655** · 평가 정답표의 별표 인용 13건: 못 읽음 → **✓ 10·⚠ 3** |
| 4.15.61 | `verify_citations` 가 조 제목을 글자로 대조합니다: 띄어쓰기·가운뎃점만 다르면 일치, 줄이거나 조사를 뺀 제목은 ⚠ `[TITLE_PARTIAL]`, 실제 제목에 없는 글이 든 제목은 ✗. 조 번호 바로 뒤 제목 괄호에 항을 이어 쓴 인용("제21조(처분의 통지)제1항")도 조 제목과 대조하고, 삭제된 항·호는 ✗ `[DELETED]`, 폐지된 「예산회계법」 은 ⌛ 폐지로 냅니다. 글에 나온 법률이 하나뿐이면 "법"·"영"·"시행령" 줄임말을 그 법률·시행령으로 읽습니다. | 법령 맞춤 평가 89개 부분(실제 법제처 응답), "작성 뒤 개정" 12건을 뺀 어긋남 52건: ✗·⌛ 표시 **36 → 45건**, ⚠ 제목 일부 7건을 더해 **52건 모두 표시** · 맞는 인용을 어긋남으로 낸 것 **0 → 0** · "법령명 추출 실패" **118 → 90줄** |
| 4.15.60 | `verify_citations` 가 조건을 적은 메모 괄호("(해당하는 경우에만)")와 죄명 괄호("(의사낙태죄)")를 조 제목과 다르다고 하지 않고, 괄호 없는 조 제목을 끼운 나열("제12조 비밀보장, 제15조")도 앞 인용의 법령명으로 판정합니다. 법령명 앞에 문장 낱말이 길게 붙은 인용은 짧은 후보부터 검색해 법제처 조회를 덜 씁니다. | 조회 한도에 걸리던 해석례 인용 6건: 조회 **47 → 12번** · 맞는 인용을 어긋남으로 낸 줄(평가 d045·d063) **2 → 0** |
| 4.15.59 | `verify_citations` 가 표 칸 첫머리 인용(같은 행 앞 칸의 법령명), 정의 괄호·조 제목 괄호 뒤 인용, "같은 영"·"같은 조 제2항"·"같은 항 제5호" 를 읽고, "같은 법" 이 조 번호 없이 낫표로만 든 법률을 가리키면 그 법률로 읽습니다. 항·호 뒤 풀이 괄호를 조 제목과 다르다고 하지 않고, 옛 이율 "연 5푼" 을 5퍼센트로 읽습니다. `get_penalties` 는 "제44조의2부터 제44조의4까지" 같은 가지번호 범위를 펼치고 다른 법의 범위를 뺍니다. | 법령 맞춤 평가 답을 같은 89개 부분으로 다시 나눈 대조: "법령명 추출 실패" **186 → 119줄** · 정답 인용 588개 중 법령명·조·항·호가 맞는 답 **486 → 528개** |
| 4.15.58 | `search_decisions` 가 첫 쪽에서 법제처가 0건이라고 분명히 답한 검색에만 결과 메타데이터 `_meta.emptyConfirmed: true` 를 붙입니다. 응답·파싱 실패나 뒤쪽 페이지의 0건과 구분할 수 있습니다. 본문 텍스트는 그대로입니다. | 확인된 0건 신호: 없음 → **판례·해석례·헌재·조세심판·행정심판 등 7갈래** |
| 4.15.57 | `verify_citations` 가 인용한 호까지 확인합니다(가지 호 "제15호의2" 포함). "제393조 및 제394조"처럼 나열한 조는 앞 인용의 법령명으로 판정하고, 같은 조의 "제1항 및 제2항"도 검사합니다. 키 인증 실패 응답을 "해당 조문 없음"으로 판정하지 않습니다. | 없는 호 6건: **VERIFIED → ✗ 6건** · 나열 둘째 조: ⚠ 법령명 추출 실패 → **판정** |
| 4.15.56 | 판례·헌재결정례 사건번호 검색에서 요청한 쪽과 다른 쪽이 오면 그 응답을 확인 건수에 넣지 않고, 검색이 끝나지 않았다고 알립니다. 같은 page 를 다시 조회하라고 안내합니다. | 2쪽 요청에 1쪽 반복: `complete: true`·`[NOT_FOUND]` → **`complete: false`·`pageMismatch`** |
| 4.15.55 | 다른 도구가 부르는 검색·용어·별표 조회가 실행 예산 소진·취소를 "찾지 못했습니다"로 바꾸지 않고 그대로 알립니다. 조를 고르는 `jo` 에 "제10조의2 제1항"처럼 항이 붙어도 그 조로 거르고, 조로 읽지 못하는 입력은 전체를 보여주지 않고 오류로 알립니다. 안티봇 우회 뒤 받은 503·404 도 재시도합니다 | "제10조의2 제1항" 지목: 조 필터 무시(전체) → **제10조의2만** |
| 4.15.54 | 조례 대조·인용 검증에서 조례 시행규칙을 인용한 뒤의 "같은 법"이 앞의 법률을 가리킵니다. 앞에 법률이 없으면 "undefined 시행령"을 만들지 않습니다. 신·구조문대비표는 조사 앞뒤 공백을 양쪽에서 따로 지킵니다 | "같은 법 시행령 제8조": "…조례 시행령" → **"주차장법 시행령"** |
| 4.15.53 | 서버 키 폴백의 클라이언트별 하루 몫이 첫 요청·하루가 지난 뒤 배치에도 걸립니다. 기다려도 통과할 수 없는 큰 배치는 재시도 시각 대신 나눠 보내라고 안내합니다. ㉑~㊿ 항을 벌칙 대조·행위시법·조례 대조가 항 번호로 읽고, 가운뎃점 표기만 다른 폐지 법령 이름도 찾습니다 | "제116조제㉑항" 의무 조문: 제0항 → **제21항** |
| 4.15.52 | 판례 생사 확인(`cite_check`)은 끝자리가 빠진 사건번호에 이웃 판례를 대신 추적하지 않고 `[NOT_FOUND]` 로 멈춥니다. 앞부분이 같은 후보는 그대로 다시 부를 호출로만 안내합니다. 인용 검증은 응답 쪽 번호가 요청과 다르면 실존을 확정하지 않고 미확인으로 남깁니다 | "2013다6138": 이웃 판례 2013다61381 추적 → **`[NOT_FOUND]` + 재조회 안내** |
| 4.15.51 | 97헌바26 같은 헌재 사건번호를 판례 본문 조회·판례 생사 확인이 헌재결정례에서 찾습니다. 헌재 사건번호 조회는 사건번호순으로 묻고, 후보를 다 보지 못하면 없다고 하지 않고 `[UNCONFIRMED]` 로 알립니다 | 실존 헌재 결정 8건: 판례 본문 조회 0건 → **8건** |
| 4.15.50 | "대법원 4287민상77 판결"처럼 단기 연도·옛 사건부호를 쓴 인용과 "96누4671" 같은 2자리 연도 사건번호도 검증·검색 보정에서 읽습니다. 사건번호 검색은 앞부분만 같은 후보가 첫 쪽을 채워도 다음 쪽까지 확인합니다 | 정확 일치가 2쪽에 있을 때: 0건 → **1건** |
| 4.15.49 | "제3조의2제1항"처럼 가지번호 뒤에 항이 와도 제3조의2로 조회합니다. 판례 연도는 한국 시간으로 판정하고, 긴 응답은 소수점에서 자르지 않습니다 | "제3조의2제1항": 제3조 조회 → **제3조의2 조회** |
| 4.15.48 | 법제처 API 가 `Retry-After` 를 초 대신 날짜("Wed, 21 Oct 2015 07:28:00 GMT")로 보내도 그 시각까지 기다렸다가 다시 요청합니다. 대기는 지금처럼 30초를 넘지 않습니다 | 날짜 꼴 `Retry-After`: 0.3~0.45초 만에 재요청 → **그 시각까지 대기(30초 상한)** |
| 4.15.47 | 현행 조문 조회에는 법령ID를 안내합니다. 같은 법령일련번호에 시행일이 여럿일 때 시행 예정본을 현행본으로 잘못 읽는 문제를 줄였습니다. |
| 4.15.46 | OpenAI 제출용 `/law/openai`에서 법령과 판례 조회 등 28개 기능을 개별 도구로 제공합니다. 기존 `/law`는 그대로 사용할 수 있습니다. |
| 4.15.45 | 인용 검증이 인용문의 소수("1.5배")를 소수점에서 잘라 수량을 못 견주던 것과, 날짜("2025년 3월 2일")를 형량으로 읽어 맞는 인용을 경고하던 것을 고쳤습니다 | 제보 재현 오판 3건(소수 2·날짜 1) → **3건 모두 바르게 판정** |
| 4.15.44 | 인용 검증이 분자에 자릿수 말이 붙은 분수("1천분의 1백")를 "1천분의 1"로 읽던 것을 고쳤습니다. 같은 비율을 다르다고 경고하고, 100배 다른 비율은 통과시키던 오판이 없어집니다 | 제보 재현 4건 중 오판 2건 → **4건 모두 바르게 판정** |
| 4.15.43 | 인용 검증이 "3분의 2" 같은 분수를 비율로 읽어 인용 수량과 견줍니다. 원문 "3분의 2 이상"을 "2분의 1 이상"으로 옮겨도 통과하던 것을 경고하고, "100분의 50"을 "50퍼센트"로 옮긴 것은 같은 값으로 봅니다 | 분수 인용 오기 3건(재현 표): 통과·오탐 → **바르게 판정** |
| 4.15.42 | 별표 파서 kordoc 을 4.25.41 로 올렸습니다. 큰 PDF 를 읽는 동안에도 쪽 사이에서 다른 일을 처리합니다. 배포 검사가 별표 파싱 자식 프로세스 파일이 패키지에 있는지 확인합니다 | 210쪽 PDF 가장 긴 멈춤 3,419ms → **101ms** |
| 4.15.41 | 별표 파서 kordoc 을 4.25.40 으로 올렸습니다. 실제 별표 231건을 두 판으로 견주어 본문 글자가 같은 것을 확인했습니다 | 별표 231건 파싱 5.8초 → **3.9초** · 본문 51만 7천 자 중 차이 4자 |
| 4.15.40 | 별표 파일 파싱을 따로 띄운 프로세스에서 하고 끝나면 내립니다. 큰 별표 한 건에 서버 메모리가 수백MB씩 늘어 운영 서버가 메모리 한도로 재시작하던 원인입니다. 인용 검증은 "1억 5천만원"과 "150,000,000원"을 같은 금액으로 봅니다 | 같은 PDF 두 번 파싱 뒤 서버 메모리 539MB → **45MB** |
| 4.15.39 | 요청 하나가 서버 메모리를 크게 올리면 어느 도구였는지 한 줄 기록을 남깁니다(인자 값은 남기지 않음). 운영 서버가 메모리 한도로 재시작하는 원인을 찾기 위한 기록입니다 | 기록 문턱 64MB(`MCP_HEAVY_RSS_MB`) |

이전 버전 전체 내역은 [CHANGELOG.md](CHANGELOG.md)에 있습니다. 대표 이정표:

- **v4.15.16**: 신·구조문대비표 작성, 처음 보는 100개 법령 433조문에서 공식 대비표와 완전 일치 **67.7%**(구조 불일치 3.9%)
- **v4.14.1**: 조문 1개 조회 3.1초 → 0.24초(13배), 인용 15건 검증 ✓0 → ✓15
- **v4.13.0**: 준법 등록부 감시 `search_law` 98회 호출 → `search_law_bulk` 1~2회
- **v4.4.0**: 노출 도구 19개 → 9개, 도구 목록 컨텍스트 약 15.1KB → 약 7.2KB(52% 감축)
- **v3.4.0**: 판례·헌재·행심 응답 토큰 평균 74% 감축

---

## 왜 만들었나

대한민국에는 **1,600개 이상의 현행 법률**, **10,000개 이상의 행정규칙**, 그리고 대법원·헌법재판소·조세심판원·관세청까지 이어지는 방대한 판례 체계가 있습니다. 모두 [법제처](https://www.law.go.kr) 한 사이트에 있지만, 프로그램에서 쓰기는 어렵습니다.

이 프로젝트는 그 법령 체계 전체를 **10개 도구**로 감싸 AI 어시스턴트나 스크립트가 바로 부를 수 있게 합니다. 법제처를 수백 번 손으로 검색하다 지친 공무원이 만들었습니다.

## 자주 묻는 질문

**Q. Claude·ChatGPT에서 한국 법령·판례를 검색하려면?**
ChatGPT에서는 플러그인 디렉터리에서 [Korean Law를 설치](#chatgpt-공식-플러그인)합니다. Claude.ai는 커넥터 주소 `https://mcp.gomdori.app/law?oc=본인키`를 넣으면 되고, 그 밖의 앱은 [설치 및 사용법](#설치-및-사용법)의 표를 보세요.

**Q. 무료인가요?**
MIT 라이선스 오픈소스입니다. 필요한 법제처 Open API 인증키도 무료로 발급됩니다([0단계](#0단계-api-키-발급-무료-1분)).

**Q. AI가 지어낸 조문·판례를 걸러낼 수 있나요?**
`legal_analysis(mode="verify_citations")`가 답변 속 법령 조문과 판례 번호를 법제처 원문과 대조해 실존 여부와 내용 일치를 확인합니다. 판례가 아직 유효한지는 `mode="cite_check"`로 봅니다.

**Q. 어디까지 조회되나요?**
법령, 판례, 행정규칙, 자치법규(조례·규칙), 조약, 법령해석례(국세청 포함)와 별표·서식입니다. 과거 시점 법령과 폐지 법령의 후속 규정도 찾습니다.

## 문서

- [docs/API.md](docs/API.md): 도구 레퍼런스
- [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md): 직접 운영·사내망 설정(HTTP 호출, 인증서·프록시, Docker, 환경 변수)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): 시스템 설계
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): 개발 가이드
- [CHANGELOG.md](CHANGELOG.md): 버전별 변경 내역

## 영상

만든 사람 채널 [딴짓하는 류주임](https://www.youtube.com/@chris_gomdori) · [법령 · 조례 영상 모아 보기](https://www.youtube.com/playlist?list=PLZ5V5-sP3E6Q)

- [AI가 법령 원문으로 답하게: 국가법령정보 MCP](https://youtu.be/gmkuOqIV3dc)
- [Claude에 국가법령정보 MCP 연결하기](https://youtu.be/KaUKLOH7290)
- [ChatGPT에 국가법령정보 MCP 연결하기](https://youtu.be/-qMk-ajW-GQ)
- [클로드(Claude)에 국가법령정보 MCP 연결하기, 주소 하나](https://youtu.be/wJXQFv9w20U)
- [Codex에 법령·통계·한글 문서 MCP 연결하기](https://youtu.be/12V5HomyZf8)
- [조례에서 꼭 해야 하는 일 6개, 법제처 원문으로 1분 11초](https://youtu.be/Dg_25wDoUVU)
- [법령 개정안 신구조문대비표, 한글 파일로 만들기](https://youtu.be/7OOmmcaJTJA)

다른 분들이 만든 영상(2026. 12. 18. 유튜브 검색 기준, 설명란에 이 저장소 주소가 있는 영상)

- 코드깎는노인: [나만의 인공지능 AI 변호사를 가져보세요](https://youtu.be/GX0qaErlZuY)
- 사짜들의 AI: [회계·공시·법령 MCP 3종 연결하기 | 회계위키·OpenDart·KoreanLaw](https://youtu.be/y8TPy7E1YjU)
- AI싱크클럽: [내용증명 작성, 클로드로 더 이상 고민하지 마세요 | Claude x Korean Law MCP 실전](https://youtu.be/z-cxE0yus4g)
- 최건TV: [국가법령정보 MCP 완벽 정리: 클로드·챗GPT 연결법](https://youtu.be/-8mCaV99hB8)
- 고상철TV: [클로드에 한국 법령 MCP 연결하기 (법제처 인증키부터)](https://youtu.be/H7AdwBYwxzw)
- 고상철TV: [챗GPT에 한국 법령 MCP 연결하기 (플러그인·인증 없음 설정)](https://youtu.be/7uKEb6teDlQ)
- 고상철TV: [바뀐 법, AI에게 30초 만에 확인하세요 | 법령 MCP 개정 비교편](https://youtu.be/JNbCL0Z1lhE)
- Janmin: [클로드에 법령 MCP 연결하기 | Korean-Law MCP 설치 튜토리얼 (웹·앱·Claude Code)](https://youtu.be/aJdma3_COqU)
- 강성희: [법제처 MCP 클로드 연결법 | 조례 별표 감면 기준, AI로 찾고 원문 대조까지](https://youtu.be/8u79eTGKg7g)
- 영리치 TV: [AI가 법 조문을 지어낸다면? 한국법령 MCP 클로드·챗GPT 한 번에 연결하기](https://youtu.be/NGiJTsIDsEs)
- 코중사: [공인중개사 분쟁 상황에 쓰는 법령 MCP 세팅](https://youtu.be/VQLb2deNa_I)
- LOADING_: [[Product Review] korean-law-mcp](https://youtu.be/IuRiks_ETX4)

빠진 영상이 있으면 이슈로 알려 주세요.

## Star History

<a href="https://star-history.dera.page/#chrisryugj/korean-law-mcp&type=timeline&legend=bottom-right">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&legend=top-left" />
    <img alt="Star History Chart" src="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&legend=top-left" />
  </picture>
</a>

## 데이터 출처

법령·판례·행정규칙·자치법규·조약·해석례 본문은 **법제처 국가법령정보센터 OPEN API**(https://open.law.go.kr/)에서 조회합니다. 국세청 해석례는 국세법령정보시스템을 씁니다.

법적 효력이 필요한 판단에는 반드시 국가법령정보센터 원문을 확인하세요. 이 도구는 조회 결과를 가공·요약할 수 있습니다.

API 인증키(`LAW_OC`)는 법제처에서 **각자 발급**받아야 하며, 발급받은 본인만 쓸 수 있습니다.

## 라이선스

[MIT](./LICENSE)

제3자 구현 참조 및 데이터 출처 고지는 [NOTICE](./NOTICE)를 참조하세요.

---

<sub>Made by 류주임 @ 광진구청 AI동호회 AI.Do</sub>
