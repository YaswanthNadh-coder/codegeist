<p align="center">
  <img src="assets/logo-144x144-new.png" alt="Precedent logo" width="88" height="88" />
</p>

<h1 align="center">Precedent</h1>

<p align="center">
  <strong>Decision memory for engineering teams and AI agents.</strong><br/>
  Built 100% on Atlassian Forge &mdash; zero external servers, zero egress, zero third-party LLM keys.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Atlassian%20Forge-Runs%20on%20Atlassian-0052CC?style=flat-square" alt="Runs on Atlassian" />
  <img src="https://img.shields.io/badge/Release-v2.0.0%20(Free)-36B37E?style=flat-square" alt="Release v2.0.0 Free" />
  <img src="https://img.shields.io/badge/Codegeist-2026-6554C0?style=flat-square" alt="Codegeist 2026" />
  <img src="https://img.shields.io/badge/License-MIT-blue?style=flat-square" alt="MIT License" />
</p>

---

**Precedent** captures engineering and product decisions directly inside Jira, warns teams when new issues appear to contradict an accepted decision, and serves grounded briefings to humans, **Rovo Agents**, **Rovo Search** (via Teamwork Graph), and external AI coding agents (**MCP Inspector**, **VS Code**, **Claude Code**, **Cursor**) over Atlassian MCP.

*Submitted to Atlassian Codegeist 2026 under **Apps for Software Teams**.*

| Link | Details |
| --- | --- |
| **Install (Judges)** | [Forge Free Jira install link](docs/JUDGE_INSTRUCTIONS.md#1-installation) *(install on **Jira only**)* |
| **Marketplace Listing** | [marketplace.atlassian.com/apps/4257862777](https://marketplace.atlassian.com/apps/4257862777) *(submitted, pending approval)* |
| **Marketplace Review Ticket** | [ECOHELP-201427](https://ecosystem.atlassian.net/servicedesk/customer/portal/34/ECOHELP-201427) |
| **MCP Endpoint** | `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff` |
| **Demo Video** | *Link coming soon — follow [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)* |

---

## Why Precedent?

Teams decide *why* they chose Postgres over DynamoDB or Auth0 over custom JWT in a Jira comment, then forget about it three sprints later. A new ticket lands asking to build the exact thing the team already ruled out — and AI coding agents have no idea either.

Precedent closes that loop inside Atlassian without paying for external LLM calls or moving data outside your site:

1. **Capture** — Deterministic English-language heuristic detection on allow-listed Jira issues/comments (zero LLM cost), explicit `/decision` and `#decision` markers, manual recording, and agent-assisted `record-decision` (which always lands as `proposed` over MCP for human review).
2. **Warn** — Prose-only BM25/TF-IDF similarity paired with reversal-cue detection and rejected-term extraction flags **possible conflicts** (never auto-blocking) with match score, explanation, matched terms, **Confirm conflict**, and **Dismiss**.
3. **Brief** — Instant **Work Briefings** pull relevant decisions, conflicts, Won't Do / reverted prior attempts, recent high-severity incidents, open questions, and resolved display names for **Who to ask**.
4. **Share with AI** — Built-in **Decision Historian** Rovo Agent, **Teamwork Graph** connector (`Precedent Decisions`), and **Atlassian MCP** server exposing 6 OAuth 2.1 tools scoped to the caller's Jira permissions (`asUser()`).

---

## How It Works

```mermaid
flowchart LR
    Jira["Jira Issues & Comments\n(Allow-listed only)"] --> Detect["Heuristic Detector\n(src/core/detect.js)"]
    Detect --> KVS["Forge KVS\nDecisions + Conflicts + Activity"]
    KVS --> UI["UI Kit 2\nIssue Panel · Decision Ledger · Admin"]
    KVS --> Queue["Async Queue\n(@forge/events)"]
    Queue --> TWG["Teamwork Graph\n(Precedent Decisions)"]
    TWG --> RovoSearch["Rovo Search & Chat"]
    KVS --> Actions["8 Forge Actions\n(asUser() permission checks)"]
    Actions --> Agent["Rovo Agent\n(Decision Historian)"]
    Actions --> MCP["Atlassian MCP\n(6 OAuth 2.1 tools)"]
```

- **Deny by default:** Zero projects are scanned or synced to Teamwork Graph until an admin explicitly allow-lists them in **Precedent settings**.
- **Privacy first:** `rationale`, raw comment bodies, and `decidedBy` account IDs are never sent to Teamwork Graph; `src/core/sanitize.js` redacts emails, tokens, and auth headers before graph ingestion or logging.
- **No external egress:** `permissions.external` is absent from [manifest.yml](manifest.yml); everything runs inside Atlassian Forge (`nodejs22.x`).

---

## Screenshots

| Issue Panel — Possible Conflict (`100%` match) | Issue Panel — Work Briefing |
| :---: | :---: |
| ![Issue panel conflict banner](assets/screenshots/01-issue-panel-conflict.jpg) | ![Issue panel work briefing](assets/screenshots/02-issue-panel-briefing.jpg) |

| Decision Ledger — Conflicts Tab | Decision Ledger — Decisions Table |
| :---: | :---: |
| ![Ledger conflicts tab](assets/screenshots/03-ledger-conflicts.jpg) | ![Ledger decisions table](assets/screenshots/04-ledger-decisions.jpg) |

| Activity & Health — Triggers & Setup Checklist | External MCP (`check-decision-conflicts`) |
| :---: | :---: |
| ![Activity and health tab](assets/screenshots/05-ledger-health.jpg) | ![MCP Inspector conflict result](assets/screenshots/06-mcp-inspector-conflict.jpg) |

<p align="center">
  <img src="assets/screenshots/07-rovo-agent-briefing.jpg" alt="Rovo Decision Historian agent warning about PAY-13 conflict" width="88%" />
  <br/>
  <em>Rovo Agent (<strong>Decision Historian</strong>) warning about the Postgres vs. DynamoDB conflict and citing incident <code>PAY-17</code></em>
</p>

---

## Bonus Modules Included

| Module | Manifest Key | What It Does |
| --- | --- | --- |
| **Rovo Agent & Skill** | `decision-historian` / `precedent-briefing` | Briefs on issues, searches decisions, checks conflicts, identifies who to ask, and proposes new records using Rovo's **Please review** confirmation card. |
| **Atlassian MCP (`rovo:mcp`)** | `precedent-mcp` | Exposes `get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, and `record-decision` over OAuth 2.1. Outputs are capped at 50 KB; `record-decision` is always `proposed` over MCP. |
| **Teamwork Graph (`graph:connector`)** | `precedent-decisions` | Mirrors reviewed (`accepted`, `superseded`, `reversed`), non-sample, sanitized `atlassian:document` objects linked via `issueIdOrKeys`. Dismissing a decision or turning off sync automatically deletes objects from the graph. |
| **Atlassian Marketplace** | `com.yashnadhlabs.precedent` | Submitted as a Free `Runs on Atlassian` app ([listing](https://marketplace.atlassian.com/apps/4257862777), ticket [ECOHELP-201427](https://ecosystem.atlassian.net/servicedesk/customer/portal/34/ECOHELP-201427)). |

---

## Quickstart (For Judges & Admins)

> **Important:** Standard **Jira Free** sites do not include Rovo Chat or Rovo Agents. Use a Jira Standard/Premium/Enterprise site (or trial), or provision a free 90-day Forge demo site with `forge site provision` + `forge install --demo-site`.

1. **Install on Jira only** using the [installation link in Judge Instructions](docs/JUDGE_INSTRUCTIONS.md#1-installation). *(Free Marketplace listings cannot declare multi-app `required: true` compatibility, so installing on Jira alone keeps one shared KVS store, one agent card, and one MCP endpoint — see [docs/KNOWN_LIMITS.md](docs/KNOWN_LIMITS.md).)*
2. **Allow-list a project:** Open Jira **Settings (gear) → Marketplace apps → Precedent settings**, pick your project (e.g. `PAY`), keep **Sync accepted decisions to Teamwork Graph** ON, and click **Save settings**.
3. **Capture or seed a decision:** Comment `/decision Use Postgres, not DynamoDB, because we need ACID transactions` on an issue, record one in **Apps → Decision Ledger**, or click **Load sample data** (loads 10 `[Sample]` records excluded from Teamwork Graph).
4. **Connect Teamwork Graph:** In [admin.atlassian.com](https://admin.atlassian.com) → your site → **Site settings → Connected apps → Precedent → Connections**, click **Connect** next to **Precedent Decisions** → **Install**, then click **Run backfill now** in **Precedent settings**.
5. **Enable External MCP tools:** On the same **Precedent** app details screen → **Details → TOOLS**, click **Enable tools**.
6. **Connect an MCP client** *(no personal API tokens or `MCP_OAUTH_TOKEN` needed)*:
   - **MCP Inspector:** Run `npx @modelcontextprotocol/inspector` → **Streamable HTTP** → `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff` → approve OAuth consent.
   - **Claude Code:**
     ```bash
     claude mcp add --transport http precedent https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff
     ```
   - **Cursor (`.cursor/mcp.json`) / VS Code (`MCP: Add Server...`):** Print snippets anytime with `node scripts/print-client-config.mjs` or copy directly from **Precedent settings**.
7. **Try Rovo:** Open **Ask Rovo → Browse agents → Decision Historian** and ask `"Brief me on PAY-13 before I start coding."`

---

## Local Development

Requires **Node.js `^22.23.4 || ^24.22.1 || >=26.12.1`** for `@forge/cli`.

```bash
npm install
npm run check          # ESLint + Vitest (26 test files, 133 tests)
npm run predeploy      # Regenerates src/generated/appInfo.js from manifest.yml
forge lint             # Validates manifest.yml and Forge wiring
forge deploy -e development
forge install --site your-site.atlassian.net --product jira -e development
```

Optional demo data seeding (uses a local `.env` — never committed, never deployed to Forge):

```bash
cp .env.example .env   # Fill JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN
node scripts/seed-demo.mjs
node scripts/reset-demo.mjs
```

---

## Repository Layout

```text
manifest.yml                  # Forge modules, scopes, Rovo agent/skill/MCP, graph connector
src/
  core/                       # Pure logic: detect, conflicts, briefing, permissions, sanitize, checklist
  demo/                       # Idempotent [Sample] decision loader (never synced to graph)
  frontend/                   # UI Kit 2 (@forge/react): admin-page, global-page, issue-panel, components
  generated/appInfo.js        # Auto-generated APP_ID + MCP tool list (via scripts/gen-app-info.mjs)
  handlers/
    actions/                  # 8 shared Rovo + MCP action handlers (50 KB output cap)
    async/                    # Teamwork Graph async queue consumer & hourly reconciler
    graph/                    # onConnectionChange lifecycle handler
    resolvers/                # adminResolver, globalPageResolver, issuePanelResolver
    triggers/                 # Jira & Confluence event triggers
  integrations/               # @forge/api (Jira/Confluence/TWG query) & @forge/teamwork-graph wrappers
  store/                      # @forge/kvs stores (decisions, conflicts, dismissals, activity, checklist)
  utils/                      # ADF helpers, formatting, errors, logging, action caps
test/unit/                    # 26 Vitest test files (133 tests)
scripts/                      # Demo seed/reset, MCP config printer, Rovo metadata check, appInfo gen
docs/                         # Architecture, decisions, verified APIs, security, judge instructions
```

---

## Documentation

- [Judge Instructions](docs/JUDGE_INSTRUCTIONS.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Design Decisions & Test Evidence](docs/DECISIONS.md)
- [Verified APIs & Manifest Findings](docs/VERIFIED_APIS.md)
- [Known Limits](docs/KNOWN_LIMITS.md)
- [Security & Privacy](docs/SECURITY_PRIVACY.md)
- [Teamwork Graph Connector Docs](docs/CONNECTOR_DOCS.md)
- [Rovo & MCP Test Prompts](docs/AGENT_TEST_PROMPTS.md)
- [Demo Script](docs/DEMO_SCRIPT.md)
- [Codegeist Submission & Bonus Mapping](docs/SUBMISSION.md)
- [Changelog](CHANGELOG.md)

## Support & License

- **Support / Bug reports:** [GitHub Issues](https://github.com/YaswanthNadh-coder/codegeist/issues)
- **Privacy Policy:** [docs/SECURITY_PRIVACY.md](docs/SECURITY_PRIVACY.md)
- **License:** [MIT](LICENSE)
