# Korean Law MCP

> **Scope** This tool provides general information about Korean law. Search results and citation checks are not professional legal advice. For advice about a specific case, check the original sources and consult a qualified lawyer.

**42 APIs compressed into 10 tools.** Search and retrieve Korean statutes, precedents, administrative rules, ordinances, treaties and legal interpretations (including the National Tax Service) from your AI assistant or terminal, and **check the legal citations in AI answers against the original text**.

[![npm version](https://img.shields.io/npm/v/korean-law-mcp.svg)](https://www.npmjs.com/package/korean-law-mcp)
[![npm downloads](https://img.shields.io/npm/dm/korean-law-mcp.svg)](https://www.npmjs.com/package/korean-law-mcp)
[![GitHub stars](https://img.shields.io/github/stars/chrisryugj/korean-law-mcp?style=flat)](https://github.com/chrisryugj/korean-law-mcp/stargazers)
[![MCP 1.27](https://img.shields.io/badge/MCP-1.27-blue)](https://modelcontextprotocol.io)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue)](https://www.typescriptlang.org/)
[![MCP Registry](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.modelcontextprotocol.io%2Fv0%2Fservers%3Fsearch%3Dio.github.chrisryugj%2Fkorean-law-mcp%26version%3Dlatest&query=%24.servers%5B0%5D.server.version&label=MCP%20Registry&color=blue)](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.chrisryugj/korean-law-mcp)

<a href="https://jocohunt.com/p/5lkkxp3x" target="_blank" rel="noopener" title="조코헌트 주간 1등 Top 1 위너">
  <img
    src="https://jocohunt.com/images/badges/weekly-light.svg"
    alt="조코헌트 주간 1등 Top 1 위너"
    style="width: 250px; height: auto;"
  />
</a>

MCP server and CLI for Korea's official legal database (법제처 Open API). Works with Claude.ai, Claude Desktop, Claude Code, ChatGPT, Cursor, Windsurf, Zed and any MCP-compatible client.

[한국어](./README.md)

> **Legacy endpoint shutdown (2026-11-17)** The remote server moved to a public cloud in Korea. Since **2026-11-17** `https://korean-law-mcp.fly.dev/mcp` no longer looks up laws and only returns a notice with the new address. Please re-register your connector or config with `https://mcp.gomdori.app/law` (keep your own key as `?oc=YOUR_KEY`). Tools and usage are unchanged.

- ⚖️ **Straight from the official source**: statutes, precedents, administrative rules, ordinances, treaties and interpretations, with **23 decision domains**, all fetched from 법제처. Past versions of a law and the successors of repealed statutes are covered too.
- ✅ **Citation check for AI answers**: verifies that the articles and case numbers in an answer exist and that their titles match the 법제처 database. [Actual output](#verification-and-analysis)
- 🧩 **Listed in the official ChatGPT plugin directory**: install **Korean Law** from the Plugins menu in ChatGPT and use it without a server URL or API key. [How to use it](#chatgpt-plugin)
- 📈 **About 1.65 million requests a day on the hosted server**: `mcp.gomdori.app` (all five MCP servers combined, measured over 9 days from 2026-11-02 to 11-10, connection requests included). Korean Law MCP accounts for about 85% (October 2026 sample).

If this saves you time, a GitHub ⭐ helps others find it.

[![Korean Law MCP: watch the demo](./docs/video-intro.jpg)](https://www.youtube.com/watch?v=gmkuOqIV3dc&list=PLZ5V5-sP3E6Q)

<sub>▶ Click to play on YouTube. Narration is in Korean.</sub>

| Connect to Claude | Connect to ChatGPT |
|:---:|:---:|
| [![Connect to Claude](./docs/video-claude.jpg)](https://www.youtube.com/watch?v=KaUKLOH7290&list=PLZ5V5-sP3E6Q) | [![Connect to ChatGPT](./docs/video-gpt.jpg)](https://www.youtube.com/watch?v=-qMk-ajW-GQ&list=PLZ5V5-sP3E6Q) |

**Contents**: [Quick Start](#quick-start) · [Usage Examples](#usage-examples) · [Tool Structure](#tool-structure-10-tools) · [Hosted server](#hosted-server) · [Recent updates](#recent-updates) · [FAQ](#faq) · [Documentation](#documentation)

---

## Quick Start

Listed on the official MCP Registry: [`io.github.chrisryugj/korean-law-mcp`](https://registry.modelcontextprotocol.io/v0/servers?search=io.github.chrisryugj/korean-law-mcp)

| Where | How | Install |
|-------|-----|---------|
| Claude.ai on the web | Add `https://mcp.gomdori.app/law?oc=YOUR_KEY` as a connector ([Option 2](#option-2-claudeai-on-the-web-no-install)) | None |
| Claude Code | Two plugin commands ([Option 1](#option-1-claude-code-plugin-easiest)) | None |
| VS Code, Cursor | Buttons below | None |
| ChatGPT | Install **Korean Law** from the plugin directory ([how to use it](#chatgpt-plugin)) | None |
| ChatGPT with your own API key | Plugins › Add › Custom MCP server ([Option 3](#option-3-desktop-apps-remote-server-no-install), [video](https://youtu.be/-qMk-ajW-GQ)) | None |
| Claude Desktop, Windsurf, Zed, Continue | Add the URL to the config file ([Option 3](#option-3-desktop-apps-remote-server-no-install)) | Node.js for Claude Desktop only |
| Your own machine (no hosted server) | `npx korean-law-mcp setup` ([Option 4](#option-4-local-install)) | Node.js 20.19+ |
| Terminal | `korean-law "민법 제1조"` ([Option 5](#option-5-cli)) | Node.js 20.19+ |

[![Install in VS Code](https://img.shields.io/badge/VS_Code-Install_korean--law-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://insiders.vscode.dev/redirect/mcp/install?name=korean-law&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Fmcp.gomdori.app%2Flaw%22%7D) [![Install in Cursor](https://img.shields.io/badge/Cursor-Install_korean--law-000000?style=flat-square&logo=cursor&logoColor=white)](https://cursor.com/en/install-mcp?name=korean-law&config=eyJ1cmwiOiJodHRwczovL21jcC5nb21kb3JpLmFwcC9sYXcifQ%3D%3D)

<sub>The VS Code and Cursor buttons connect without a key on a shared quota. Add `?oc=YOUR_KEY` to the URL to use your own.</sub>

### ChatGPT plugin

The server is listed in the ChatGPT plugin directory as **Korean Law**. You don't enter a server URL or an API key; lookups run on a shared quota.

1. Open **Plugins** in the ChatGPT sidebar (web, desktop or mobile), or go to [chatgpt.com/plugins](https://chatgpt.com/plugins).
2. Search for **Korean Law**, select it and choose **Install plugin**.
3. In a chat, type `@Korean Law`, pick the plugin and ask. You can also pick it from **+** or **Plugins** in the message box.

| Task | Example question |
|---|---|
| Read a current article | `@Korean Law Show me the current text of 근로기준법 제74조` |
| Read an article as of a past date | `@Korean Law What did 도로교통법 제44조 say on 10 May 2023?` |
| Check whether a precedent still stands | `@Korean Law Is 대법원 2007다27670 still good law? List later decisions that cite it` |
| Check citations in an answer | `@Korean Law Check whether the statutes cited in this answer exist` |

Remove names, phone numbers and other personal data from any text you submit for checking. Whether you can install the plugin depends on your plan, region and workspace settings ([OpenAI help](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt)). If you can't, or if you want lookups to count against your own API key, connect the custom MCP server described under [Option 3](#option-3-desktop-apps-remote-server-no-install).

### Step 0: Get an API key (free, 1 minute)

This is the **법제처 Open API key (OC)**. Options that use the hosted server (1 to 3) also work without one on a shared quota; local installs (Options 4 and 5) need it.

Go to the [법제처 Open API page](https://open.law.go.kr/LSO/openApi/guideList.do) → sign up and log in → **"Open API 사용 신청"** (apply) → fill in the form and you get a key (e.g. `honggildong`). Use that key in the configs below.

### Option 1: Claude Code plugin (easiest)

Run these two commands in [Claude Code](https://claude.com/claude-code). The plugin uses the shared quota and never asks for a personal API key.

```
/plugin marketplace add chrisryugj/korean-law-mcp
/plugin install korean-law@korean-law-marketplace
```

Try asking for Article 74 of the Labor Standards Act. At each permission prompt, review the tool name and the data it will send. Approve only the call needed for your request. Update with `/plugin marketplace update korean-law-marketplace`.

> The plugin connects to `https://mcp.gomdori.app/law`. To run locally with your own key, see [Option 4](#option-4-local-install).

<details>
<summary>If install fails with <code>Permission denied (publickey)</code></summary>

The installer tried to clone over SSH and you have no SSH key registered (common for first-time Git users). Either:

1. **Force HTTPS (simplest, recommended):** run this, then retry `/plugin install`. It is safe to leave in place afterwards (HTTPS clone always works)
   ```bash
   git config --global url."https://github.com/".insteadOf "git@github.com:"
   ```
2. **Create and register an SSH key:** if you plan to use SSH regularly
   ```bash
   ssh-keygen -t ed25519 -C "your-email@example.com"   # press Enter 3 times
   cat ~/.ssh/id_ed25519.pub                            # copy the output
   ```
   Paste the public key into [GitHub → Settings → SSH and GPG keys → New SSH key](https://github.com/settings/keys).

</details>

### Option 2: Claude.ai on the web (no install)

Requires a Claude Pro/Max/Team/Enterprise plan (Free allows only one connector).

1. Log in to [claude.ai](https://claude.ai) → your name at the bottom of the sidebar → **Settings** → **Connectors**
2. **Add custom connector** → name `korean-law` (anything works), URL below (replace `honggildong` with your own key from Step 0)

   ```
   https://mcp.gomdori.app/law?oc=honggildong
   ```

3. Select **Add**, then ask for Article 74 of the Labor Standards Act in a chat.
4. At each permission prompt, check the query and article number. This example uses `search_law` to find the statute and `get_law_text` to read the article. Decline unrelated calls.

> To change the connector URL, delete it and add it again. No profile selection needed (10 tools cover all 42 APIs); an existing `?profile=lite&oc=...` URL keeps working.

### Option 3: Desktop apps (remote server, no install)

Add the URL to the app's config file and restart the app.

| Client | Config File |
|--------|------------|
| Claude Desktop | `%APPDATA%\Claude\claude_desktop_config.json` (Win) / `~/Library/Application Support/Claude/claude_desktop_config.json` (Mac) |
| Cursor | `.cursor/mcp.json` |
| Windsurf | `.windsurf/mcp.json` |
| Continue | `~/.continue/config.json` |
| Zed | `~/.config/zed/settings.json` |

**Claude Desktop** does not support remote HTTP MCP servers directly. Use the `mcp-remote` adapter (requires [Node.js](https://nodejs.org) 18+ for `npx`):

```json
{
  "mcpServers": {
    "korean-law": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://mcp.gomdori.app/law?oc=your-api-key"]
    }
  }
}
```

**Cursor, Windsurf and other clients with native remote HTTP support** use the URL directly:

```json
{
  "mcpServers": {
    "korean-law": {
      "url": "https://mcp.gomdori.app/law?oc=your-api-key"
    }
  }
}
```

> If other MCP servers are already configured, add only the `"korean-law": { ... }` entry inside `"mcpServers"`.

**ChatGPT with your own API key**: in the left sidebar open "Plugins" › "Add" › "Create custom MCP server", set the URL to `https://mcp.gomdori.app/law?oc=YOUR_KEY` and authentication to "No authentication". [Connection video](https://youtu.be/-qMk-ajW-GQ) (in Korean)

### Option 4: Local install

Runs on your machine and queries 법제처 directly, without the hosted server. Requires [Node.js](https://nodejs.org) 20.19+ (22.12+ recommended).

**Auto setup (recommended):**

```bash
npx --ignore-scripts --omit=optional korean-law-mcp setup
```

The interactive wizard handles API key input, client selection and config file registration. Supports Claude Desktop, Claude Code, Cursor, VS Code, Windsurf, Gemini CLI, Zed and Antigravity. Project-folder configs (Claude Code `.mcp.json`, VS Code `.vscode/mcp.json`) may be committed to git, so the key is not written in plain text: Claude Code gets a `${LAW_OC}` reference (add `export LAW_OC=your-key` to your shell profile), and VS Code prompts for the key on first run.

**Manual setup:**

```bash
npm install --ignore-scripts --omit=optional -g korean-law-mcp
```

Add this to your MCP client config, then restart the app:

```json
{
  "mcpServers": {
    "korean-law": {
      "command": "korean-law-mcp",
      "env": {
        "LAW_OC": "your-api-key"
      }
    }
  }
}
```

Corporate and air-gapped network settings (HTTP calls, NTS server certificates and proxies), Docker, and the defaults and environment variables for HTTP deployments are in [Self-hosting and corporate networks](docs/SELF-HOSTING-EN.md).

### Option 5: CLI

```bash
npm install --ignore-scripts --omit=optional -g korean-law-mcp
export LAW_OC=your-api-key               # Mac/Linux
set LAW_OC=your-api-key                  # Windows CMD
$env:LAW_OC="your-api-key"              # Windows PowerShell

korean-law "민법 제1조"                  # natural-language query
korean-law search_law --query "관세법"
korean-law get_law_text --mst 160001 --jo "제38조"
korean-law search_precedents --query "부당해고"
korean-law list                          # all tools
korean-law list --category 판례          # filter by category
korean-law help search_law               # tool help
```

### API key delivery (priority order)

| Method | Example | Notes |
|--------|---------|-------|
| URL query | `?oc=your-key` | Simplest for web clients. Applies to the whole session |
| HTTP header | `apikey: your-key` | Also supports `law-oc`, `x-api-key`, `Authorization: Bearer` |
| Environment variable | `LAW_OC=your-key` | Local install (Options 4, 5) |
| Tool parameter | `apiKey: "your-key"` | Per-tool override |

> Without a key, the hosted server falls back to a shared server key under a limit shared by all keyless users. Sending your own key bypasses that limit (free signup: https://open.law.go.kr).

---

## Usage Examples

### Basic lookups

```
User: "관세법 제38조 알려줘"
→ search_law("관세법") → get_law_text(mst, jo="제38조")

User: "화관법 최근 개정 비교"
→ "화관법" → "화학물질관리법" auto-resolved → legal_research(task="amendment_track")

User: "근로기준법 제74조 해석례"
→ search_decisions(domain="interpretation", query="근로기준법 제74조") → get_decision_text(domain="interpretation", id)

User: "산업안전보건법 별표1 내용"
→ get_annexes("산업안전보건법 별표1") → HWPX download → Markdown table
```

Abbreviations are expanded even when combined with other words: `화관법 시행령` → `화학물질관리법 시행령`, `중처법 제4조 책임자` → `중대재해 처벌 등에 관한 법률 제4조 책임자`.

### Natural-language scenarios

Ask in natural language and the matching extra analysis is included automatically. Scenarios are detected from query keywords or set explicitly with the `scenario` parameter.

| Ask this | Get this |
|----------|---------|
| "Food Sanitation Act penalty reduction possible?" | Penalty schedule (1st/2nd/3rd offense) + penalty clauses + appeal cases where penalties were reduced + amendment history |
| "Import customs FTA check" | Customs Act + customs interpretations + FTA treaties + tariff tables + tax tribunal rulings |
| "Building Act permit procedure" | Legal basis (Act → Decree → Rule) + fees/forms + admin rules + local ordinance exceptions + interpretations |
| "Building Act impact analysis" | Subordinate laws + nationwide ordinances affected + related admin rules |
| "National Health Insurance Act delegation" | Delegated provisions whose implementing decrees haven't been created yet |
| "Parking ordinance compliance check" | Constitutional Court decisions + admin appeal cancellations + parent law basis |
| "Labor Standards Act amendment timeline" | Old/new comparison + article history + precedents/interpretations mapped chronologically |

Every result ends with suggested follow-up queries.

### Verification and analysis

| Feature | Ask this | What it does |
|---------|----------|--------------|
| `verify_citations` | Paste an AI-written legal answer | Checks cited articles, annexes (별표), forms (별지 서식) and precedents against the 법제처 DB: exists ✓ / missing ✗ (with valid range) / wrong title `[CONTENT_MISMATCH]` / title only partly matches (shortened or particle differs) `[TITLE_PARTIAL]` / deleted article, paragraph, item, annex or form `[DELETED]` / wrong penalty or amount `[NUMBER_MISMATCH]` / repealed `⌛ REPEALED`. Annexes and forms are matched by number and kind against the law's annex list; items inside an annex are not read (use `get_annexes`) |
| `cite_check` | "2007다27670 아직 유효해?" | Back-traces later decisions citing the case via full-text search and detects en banc overruling language ("…변경하기로 한다"), a Korean citator |
| `applicable_law` | "2023.5.10 당시 도로교통법 제44조" | Pins the version in force on that date (MST) → the article as it read then → diff with current → transitional provisions from later addenda. Handles former titles and administrative rules (notices) |
| `impact_map` | "민법 제103조 인용한 판례" | Reverse search across precedents, constitutional decisions, interpretations, admin appeals and ordinances + forward citations + a mermaid graph |
| `amendment_table` | Paste the proposed article text | Amendment comparison table (신·구조문대비표): the current text is fetched and compared, changes underlined, unchanged runs `----`, `(생  략)`, `<신  설>`; local runs save a Hangul (.hwpx) file |
| `time_travel` | "개인정보보호법 2020-01-01 vs 2025-11-01" | Article-level diff between two points in time: added (+) / removed (-) / changed (△). With only `date`, compares the versions before and after the amendment that took effect that day |
| `action_plan` | "전세금 못 받았어" | General information on common issues, remedies, agencies and deadlines, forms, and precautions |
| `ordinance_radar` | "광진구 주차장 조례" | Extracts the parent statutes from the ordinance's Article 1 (Purpose), compares their current enforcement dates with the ordinance's, and flags ones to review |

Actual `verify_citations` output:

```
"Housing Lease Protection Act Art. 3-2(2) … Art. 6-3(1) … Art. 7(3) caps increases at 5% … Art. 8(4)"

✓ 주택임대차보호법 제3조의2(보증금의 회수) 제2항 실존            (Art. 3-2(2) exists)
✓ 주택임대차보호법 제6조의3(계약갱신 요구 등) 제1항 실존        (Art. 6-3(1) exists)
✗ 주택임대차보호법 제7조(차임 등의 증감청구권) · [NOT_FOUND] 제3항 없음 (최대 제2항)   (Art. 7 has only 2 paragraphs)
✗ 주택임대차보호법 제8조(보증금 중 일정액의 보호) · [NOT_FOUND] 제4항 없음 (최대 제3항)  (Art. 8 has only 3 paragraphs)
```

### Handy options

| To do this | Call |
|------------|------|
| Read the addenda (effective dates, transitional provisions) | `get_law_text(mst, jo="부칙")` |
| Text as of a given date | `get_law_text(mst, efYd=<date>)`: a non-effective date (today, an incident date) resolves to the version in force that day |
| The annex in force on a date | `get_annexes(lawName, date)` |
| Title + full-text precedent search | `search_decisions(domain="precedent", options={search:"both"})` |
| Part of a long administrative rule | `get_admin_rule` with `jo:"제9-5조"`, `chapter:"제9장"`, `keyword:"해외직접투자"`, or `page:2` |
| Monitor many statutes for changes | `execute_tool(tool_name="search_law_bulk")`: an array of names plus `previous={law_id: previous_MST}` returns only statutes whose MST changed |
| Amendment comparison table | `legal_analysis(mode="amendment_table")`: statute name + proposed article text. For ordinances pass `currentText`; local runs save a Hangul (.hwpx) file with `outputPath` |
| Uncondensed decision text | `get_decision_text(..., full=true)` |

---

## Tool Structure (10 tools)

10 tools are advertised. The former 8 `chain_*` tools are `task` values of `legal_research`, and the 5 analysis features are `mode` values of `legal_analysis`. Other specialized tools stay reachable via `discover_tools` → `execute_tool`, and calling the old tool names directly still works. All advertised tools are read-only.

| Category | Tool | Description |
|----------|------|-------------|
| **Research** (1) | `legal_research` | Multi-step legal research: pick one of 8 `task` values |
| **Analysis** (1) | `legal_analysis` | Verification, analysis and comparison tables: pick one of 5 `mode` values |
| **Law** (3) | `search_law` | Search statutes → get lawId, MST |
| | `get_law_text` | Full article text retrieval (`jo="부칙"` for addenda) |
| | `get_annexes` | Annex/form retrieval (fee tables, rate tables, forms; `date` for the version in force that day) |
| **Ordinance** (1) | `ordinance_radar` | Ordinance revision radar: auto-diffs the parent statutes a local ordinance cites |
| **Unified** (2) | `search_decisions` | **23 domain** unified search (precedents, interpretations, tax tribunal, customs, NTS, MOEL, MOIS interpretations, central-ministry interpretations (39 ministries), constitutional court, admin appeals, FTC, PIPC, NLRC, industrial-accident review, employment-insurance review, ACR, appeal review, ACR special, school rules, public corps, public institutions, treaties, English law) |
| | `get_decision_text` | **23 domain** full text retrieval |
| **Meta** (2) | `discover_tools` | Search specialized tools (terms, annexes, history, comparison, etc.) |
| | `execute_tool` | Execute a discovered specialized tool |

### `legal_research` tasks (formerly chain_*)

| task | Description | Scenario extensions |
|------|-------------|---------------------|
| `full_research` (default) | Full research (AI search → statutes → precedents → interpretations) | `customs`: customs & clearance / `action_plan`: five-step guide |
| `law_system` | Legal hierarchy (three-tier comparison, delegation) | `delegation`: delegated-legislation watch / `impact`: impact analysis |
| `action_basis` | Legal basis for permits and dispositions | `penalty`: dispositions & penalties |
| `dispute_prep` | Dispute preparation (objections, litigation, tribunals) | `domain`: tax/labor/privacy/competition |
| `amendment_track` | Amendment tracking (old/new comparison, history) | `timeline`: chronological timeline / `time_travel`: two-date diff (`date`: before and after that day's amendment) |
| `ordinance_compare` | Ordinance comparison (parent law → ordinances nationwide) | `compliance`: parent-law conformity |
| `procedure_detail` | Procedures, fees and forms | `manual`: civil-servant handling manual |
| `document_review` | Contract / terms risk analysis (`text` required) | none |

### `legal_analysis` modes

| mode | Description | Required |
|------|-------------|----------|
| `verify_citations` | Hallucination guard: cited articles, annexes, forms and precedents exist, article and annex titles match, cited articles and annexes are not deleted, and penalties or amounts in the citing sentence match the article | `text` |
| `cite_check` | Precedent citator: later citations back-traced, overruling detected | `caseNumber` |
| `applicable_law` | Point-in-time law: version in force on a date + transitional provisions; former titles and administrative rules too | `lawName`, `date` |
| `impact_map` | Article impact graph: citing precedents, interpretations, ordinances + mermaid | `lawName`, `jo` |
| `amendment_table` | Amendment comparison table: proposed articles compared with the current text; local runs save a Hangul (.hwpx) file | `lawName`, `amendments` |

Full tool reference: [docs/API.md](docs/API.md).

### Features

- **42 APIs → 10 tools**: statutes, precedents, admin rules, ordinances, constitutional decisions, tax rulings, customs interpretations, NTS interpretations, treaties, institutional rules, legal terminology
- **MCP + CLI**: the same tools from an AI app or your terminal
- **Korean legal handling**: auto-resolves abbreviations (`화관법` → `화학물질관리법`), converts article numbers (`제38조` ↔ `003800`), visualizes 3-tier delegation
- **Currency checks**: `[현행]` / `⚠️[연혁-과거버전]` labels in search results, pending amendments and renames shown alongside, repealed statutes point to the repeal reason and successor regulation
- **Point-in-time across renames**: versions are chained by statute ID, so lookups reach the years before a law was renamed
- **Failures are never reported as "not found"**: lookup failures, maintenance pages and exhausted budgets carry explicit markers such as `[NOT_FOUND]`. A case-number lookup that could not check every candidate is marked `[UNCONFIRMED]`, never reported as absent
- **Annex extraction**: downloads HWPX/HWP/PDF/XLSX/DOCX annexes and converts them to Markdown ([kordoc](https://github.com/chrisryugj/kordoc) engine)
- **8 chains + 9 scenarios**: situation-specific analysis added automatically (penalty reduction, customs clearance, delegated legislation, etc.)
- **Caching**: 1-hour search cache, 24-hour article cache

---

## Hosted server

`https://mcp.gomdori.app/law` is the hosted server you can use without installing anything.

- **Traffic**: about 1.65 million MCP requests a day (all five MCP servers combined, measured over 9 days from 2026-11-02 to 11-10). Request counts include connection requests and differ from user or question counts.
- **Location**: runs on a public cloud in Korea since 2026-11-16. The legacy `korean-law-mcp.fly.dev/mcp` only returns a moved notice since 2026-11-17.
- **Limits**: without a key, requests go through a shared quota (per minute and per day); with your own key, lookups use your own quota.
- **Policies**: [Privacy policy](https://pubax.org/law/privacy/) · [Terms of service](https://pubax.org/law/terms/) (Korean)

---

## Recent updates

Current version **v4.15.81**. All numbers come from the measurements recorded in the [CHANGELOG](CHANGELOG.md).

| Version | What changed | Measured change |
|---------|--------------|-----------------|
| 4.15.81 | `verify_citations` resolves the short names a text defines for itself, such as `(이하 "법"이라 한다)`, and reads names in double corner or lenticular brackets and phrases such as `이 기준`. | `법 제29조` in a text that cites two acts and defines the short name: name not found → Personal Information Protection Act, Art. 29 |
| 4.15.80 | `compare_old_new` also lists the annexes and forms changed by the same amendment. Treaty search accepts country codes such as `US` and `JP`. | Environmental Impact Assessment Act Decree, 2026-08-18: no amendment found → Annex 9. Korea-US social security agreement: 222 unrelated results → 1 |
| 4.15.79 | English statutes can be read by article number, and notices published only as attachments are read from the file. Links in search results open the public Korea Law Information Center page. | Labor Standards Act, English Article 74: not found → shown. 2027 minimum wage notice: link only → amounts included |
| 4.15.78 | Decision search looks in the full text when no title matches, and everyday-law questions are retried with fewer words. They no longer fail when the public everyday-law server is down. | Constitutional Court search: "낙태" 0 → 15 results, "표현의 자유" 0 → 1,082 |
| 4.15.77 | Contract review flags termination at will, one-sided price increases, clauses that bar objections, forfeited deposits and waived key money. Time comparison shows only the article named in the question. | Time comparison for Article 74 of the Labor Standards Act: 16,187 → 4,395 characters |
| 4.15.76 | Penalty lookups no longer read articles of other acts as duties, and the ordinance check also covers acts cited in the body. | Article numbers that do not exist in the act, across the penalty provisions of 80 acts: 20 → 1 |
| 4.15.75 | Keep search terms and request text out of server logs. | Connection failures record the host name only, malformed requests the error type. |
| 4.15.74 | Declare DRF response types and timestamp each attempt. | Request at most 100 history rows per page. |
| 4.15.73 | Check agency dates and parameters before dispatch. | Current IDs and date-only change lookups remain valid. |
| 4.15.72 | Share concurrent reads and protect queued cloud calls. | Unchanged upstream ceiling, cancelled slots reclaimed |
| 4.15.71 | Allow ordinary calls to wait through a directory burst. | Shared queue up to 16 requests, up to 3 seconds |
| 4.15.70 | Hold upcoming shared tokens for queued directory calls and show direct tool names in follow-ups. | Up to 10 calls for up to 2 seconds |
| 4.15.69 | **Reuse source responses for one hour for identical lookups.** Fewer requests reach the public source, and kept data stays available while access is blocked. | 10 identical lookups: 10 requests → 1 |
| 4.15.68 | **Limit all requests sent to the public source per minute, server-wide.** Own-key calls and retries count too; extra requests wait their turn. | No limit → 1,000 per minute |
| 4.15.67 | Exclude discovery and comparisons with supplied text from the source quota. | Clarify seven public tool definitions |
| 4.15.66 | Pause requests when the public source explicitly restricts access. | One recovery probe after 60 seconds |
| 4.15.65 | The OpenAI endpoint now offers ordinance comparisons, amendment tables and document review. | Hosted tools 28 → 106 |
| 4.15.64 | When a search limited to a date range (precedents, tax tribunal, customs interpretations, treaties) finds nothing, the reply names the range and says how to search again without it. | Search tools that mention the date range: **0 → 4 of 4** |
| 4.15.63 | When the source restricts access and returns a notice page instead of data, tools report a failed lookup (`[UPSTREAM_NO_DATA]`) instead of "not found". While the source cannot be reached, calls answer at once instead of waiting more than 40 seconds each. | 29 lookups given the notice page, reported as "not found": **27 → 0** · third call while the source is unreachable: **45.0 s → 0.0 s** |
| 4.15.62 | Searches whose keywords contain a middle dot (·) now find ordinances, precedents, interpretations, committee decisions, annexes, terms and treaties (the source returns zero rows for that character, which was reported as "not found"). `verify_citations` checks cited ordinances and administrative rules (훈령·예규·고시) against their text, and cited annexes and forms against the annex list of the law. Long law names are no longer cut at the front. | 13 tool calls with a middle dot, answered "not found": **12 → 1** · Article 1 of 40 real ordinances: ✗ 31, ⚠ 9 → **✓ 40** · `「name」 제1조` for all 5,655 laws in force, resolved to the right law: **4,633 → 5,655** · 13 annex citations in the answer key: unread → **✓ 10, ⚠ 3** |
| 4.15.61 | `verify_citations` compares article titles character by character: titles that differ only in spacing or middle dots match, shortened titles or titles with a particle dropped get ⚠ `[TITLE_PARTIAL]`, and titles containing words absent from the real title get ✗. A title parenthesis right after the article number followed by a paragraph ("Art. 21 (title) para. 1") is now compared with the article title, deleted paragraphs and items get ✗ `[DELETED]`, and the repealed Budget and Accounts Act (예산회계법) gets ⌛ repealed. When a text names only one Act, the abbreviations "법", "영" and "시행령" are read as that Act and its decree. | Citation evaluation, same 89 parts against live 법제처 responses, 52 mismatches excluding 12 "amended after writing": ✗/⌛ flagged **36 → 45**, all **52 flagged** with the 7 ⚠ partial titles · correct citations reported as mismatches **0 → 0** · "law name extraction failed" **118 → 90 lines** |
| 4.15.60 | `verify_citations` no longer reports a condition note in parentheses ("(only where applicable)") or a crime name ("(의사낙태죄)") as an article-title mismatch, and an enumeration with an unbracketed article title ("Art. 12 confidentiality, Art. 15") keeps the law name of the preceding citation. Law names preceded by long runs of sentence words are searched from the shortest candidate, using fewer source lookups. | Six interpretation citations that hit the lookup limit: **47 → 12 lookups** · correct citations reported as mismatches (evaluation d045, d063) **2 → 0** |
| 4.15.59 | `verify_citations` now reads citations at the start of a table cell (law name in the previous cell of the row), after a definition or article-title parenthesis, and "같은 영" (the same decree), "같은 조 제2항" (paragraph 2 of the same article) and "같은 항 제5호". "같은 법" (the same Act) now resolves to an Act named only in brackets without an article number. An explanatory parenthesis after a cited paragraph or item is no longer reported as a title mismatch, and the old rate notation "연 5푼" reads as 5 percent. `get_penalties` expands article ranges with branch numbers such as 44-2 to 44-4 and drops ranges of another Act. | Evaluation answers re-split into the same 89 parts: "law name extraction failed" **186 → 119 lines** · cited articles whose law, article, paragraph and item all match an answer line **486 → 528 of 588** |
| 4.15.58 | `search_decisions` adds the result metadata `_meta.emptyConfirmed: true` only when the source explicitly reports zero results on the first page, so a real empty result can be told apart from a failed or partial response. The text output is unchanged. | Confirmed-empty signal: none → **7 decision domains** |
| 4.15.57 | `verify_citations` now checks the cited item (호), including branch items such as 15-2. Enumerated articles ("Art. 393 and 394") take the law name of the preceding citation, and paragraph lists within one article ("para. 1 and 2") are checked too. An API-key authentication failure is no longer reported as a missing article. | Non-existent items, 6 cases: **VERIFIED → ✗ for all 6** · second article in a list: ⚠ law name not found → **verified** |
| 4.15.56 | Case-number searches for precedents and Constitutional Court decisions no longer count a response whose page differs from the requested page, and report the search as incomplete with a hint to retry the same page. | Page 1 returned for page 2: `complete: true`, `[NOT_FOUND]` → **`complete: false`, `pageMismatch`** |
| 4.15.55 | Search, term and annex lookups called by other tools now report an exhausted execution budget or a cancellation instead of saying nothing was found. A `jo` article selector with a paragraph tail such as "제10조의2 제1항" now filters to that article, and a selector that cannot be read as an article is rejected instead of showing everything. 503 and 404 responses received after the anti-bot hop are retried | "제10조의2 제1항": filter ignored (all articles) → **제10조의2 only** |
| 4.15.54 | In ordinance checks and citation checks, "같은 법" after a cited ordinance enforcement rule now refers to the preceding statute, and no "undefined 시행령" is built when there is none. Amendment tables keep trailing whitespace on each side separately | "같은 법 시행령 제8조": "…조례 시행령" → **"주차장법 시행령"** |
| 4.15.53 | The per-client daily share of the shared key fallback now applies to a client's first batch and to batches after its 24-hour window resets. A batch too large to ever pass is rejected with a request to split it instead of a retry time. Paragraphs ㉑ to ㊿ are read as paragraph numbers by penalty lookup, applicable-law and ordinance checks, and repealed laws are found when only the interpunct differs | Duty paragraph ㉑: 제0항 → **제21항** |
| 4.15.52 | Precedent status checks (`cite_check`) no longer follow a neighboring precedent when the case number is missing its last digit. They stop at `[NOT_FOUND]` and list each prefix candidate only as a call to run again. Citation checks leave a lookup unconfirmed when the response page number differs from the requested page | "2013다6138": followed neighbor 2013다61381 → **`[NOT_FOUND]` plus re-query calls** |
| 4.15.51 | Constitutional Court case numbers such as 97헌바26 are now looked up in the Constitutional Court decision database by precedent text lookup and precedent status checks. Those lookups ask in case-number order, and when not every candidate could be checked they answer `[UNCONFIRMED]` instead of saying the decision does not exist | 8 real Constitutional Court decisions: precedent text lookup 0 → **8** |
| 4.15.50 | Citations with Dangun-calendar years and old case codes ("대법원 4287민상77 판결") and two-digit-year case numbers ("96누4671") are now read by citation checks and search correction. Case number searches check later pages when prefix-only matches fill the first page | Exact match on page 2: 0 hits → **1 hit** |
| 4.15.49 | An article with a branch number followed by a clause ("제3조의2제1항") now resolves to 제3조의2. Case years are judged in Korean time, and long responses are no longer cut at a decimal point | "제3조의2제1항": looked up 제3조 → **looks up 제3조의2** |
| 4.15.48 | When the 법제처 API sends `Retry-After` as an HTTP date instead of seconds, the server now waits until that time before retrying. The wait is still capped at 30 seconds | HTTP-date `Retry-After`: retried after 0.3 to 0.45 s → **waits until that time (30 s cap)** |
| 4.15.47 | Current statute lookups use the law ID to avoid selecting a future effective date from the same promulgation. |
| 4.15.46 | The OpenAI submission endpoint `/law/openai` lists 28 individual operations. Existing clients can continue using `/law`. |
| 4.15.45 | Citation checks no longer cut a quote at a decimal point ("1.5배") and skip the quantity check, and no longer read a date ("2025년 3월 2일") as a sentence length or period and flag a correct quote | Reported cases misjudged: 3 (2 decimals, 1 date) → **all 3 judged correctly** |
| 4.15.44 | Citation checks no longer read a fraction whose numerator carries a place word ("1천분의 1백") as "1천분의 1". The same ratio no longer warns, and a ratio 100 times off no longer passes | 4 reported cases: 2 misjudged → **all 4 judged correctly** |
| 4.15.43 | Citation checks now read fractions such as "3분의 2" as ratios and compare them with the quoted amount. Quoting "3분의 2 이상" as "2분의 1 이상" used to pass and now warns; quoting "100분의 50" as "50퍼센트" is treated as the same value | 3 fraction cases from the report: pass or false alarm → **judged correctly** |
| 4.15.42 | Updates the annex parser to kordoc 4.25.41, which yields between PDF pages. Package verification now checks that the annex child-process script is packed | Longest stall on a 210-page PDF: 3,419 ms → **101 ms** |
| 4.15.41 | Updates the annex parser to kordoc 4.25.40. 231 real annexes parsed with both versions give the same body text | 231 annexes: 5.8 s → **3.9 s** · 4 differing characters out of 517,000 |
| 4.15.40 | Parses annex files in a separate process that exits afterwards. One large annex raised server memory by hundreds of MB and caused the production memory-cap restarts. Citation checks now treat "1억 5천만원" and "150,000,000원" as the same amount | Server memory after parsing one PDF twice: 539 MB → **45 MB** |
| 4.15.39 | Logs one line naming the tool when a single request raises server memory sharply (argument values are not logged), to find what drives the production memory-cap restarts | Threshold 64 MB (`MCP_HEAVY_RSS_MB`) |

Earlier versions: see [CHANGELOG.md](CHANGELOG.md). Milestones:

- **v4.15.16**: amendment comparison tables; on 433 articles from 100 unseen laws, **67.7%** identical to the official tables (3.9% structural mismatch)
- **v4.14.1**: single-article lookup 3.1s → 0.24s (13×); a 15-citation check went from ✓0 to ✓15
- **v4.13.0**: compliance-register monitoring from 98 `search_law` calls → 1–2 `search_law_bulk` calls
- **v4.4.0**: exposed tools 19 → 9, tool-list context ~15.1KB → ~7.2KB (52% smaller)
- **v3.4.0**: precedent / constitutional / admin-appeal responses use 74% fewer tokens on average

---

## Why this exists

South Korea has **1,600+ active laws**, **10,000+ administrative rules**, and a precedent system spanning the Supreme Court, Constitutional Court, tax tribunals and customs rulings. All of it lives on one government site, [법제처](https://www.law.go.kr), which is hard to use from a program.

This project wraps that entire legal system into **10 tools** that any AI assistant or script can call. Built by a Korean civil servant who got tired of manually searching 법제처 for the hundredth time.

## FAQ

**How do I search Korean statutes and court precedents from Claude or ChatGPT?**
In ChatGPT, [install Korean Law](#chatgpt-plugin) from the plugin directory. In Claude.ai, add `https://mcp.gomdori.app/law?oc=YOUR_KEY` as a custom connector. For other apps see the table in [Quick Start](#quick-start).

**Is it free?**
Yes. The code is MIT-licensed, and the 법제처 Open API key it needs is free ([Step 0](#step-0-get-an-api-key-free-1-minute)).

**Can it catch legal citations an LLM made up?**
`legal_analysis(mode="verify_citations")` checks the statute articles and case numbers cited in a text against the official 법제처 source, for existence and for content. `mode="cite_check"` tells whether a precedent is still good law.

**What does it cover?**
Statutes, precedents, administrative rules, local ordinances, treaties and legal interpretations (including the National Tax Service), plus annexes and forms. It also resolves past versions of a law and points repealed statutes to their successors.

## Documentation

- [docs/API.md](docs/API.md): tool reference
- [docs/SELF-HOSTING-EN.md](docs/SELF-HOSTING-EN.md): self-hosting and corporate networks (HTTP calls, certificates and proxies, Docker, environment variables)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): system design
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md): development guide
- [CHANGELOG.md](CHANGELOG.md): release history

## Star History

<a href="https://star-history.dera.page/#chrisryugj/korean-law-mcp&type=timeline&legend=bottom-right">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&theme=dark&legend=top-left" />
    <source media="(prefers-color-scheme: light)" srcset="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&legend=top-left" />
    <img alt="Star History Chart" src="https://star-history.dera.page/svg?repos=chrisryugj/korean-law-mcp&type=timeline&legend=top-left" />
  </picture>
</a>

## Data sources

Statute, precedent, administrative-rule, ordinance, treaty and interpretation texts come from the **법제처 National Law Information Center OPEN API** (https://open.law.go.kr/). National Tax Service interpretations use the NTS legal information system.

For any decision that needs legal force, always check the original text at the National Law Information Center. This tool may process and summarize what it retrieves.

Each user must obtain their own API key (`LAW_OC`) from 법제처; a key may be used only by the person it was issued to.

## Credits

- [법제처](https://www.law.go.kr) Open API: Korea's official legal database
- [Anthropic](https://anthropic.com): Model Context Protocol
- [kordoc](https://github.com/chrisryugj/kordoc): HWP/HWPX parser (same author)

## License

[MIT](./LICENSE)

Third-party implementation references and data-source notices: see [NOTICE](./NOTICE).

---

<sub>Made by a Korean civil servant @ 광진구청 AI동호회 AI.Do</sub>
