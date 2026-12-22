# Precedent

**Decision memory for humans and AI agents.** *Atlassian Codegeist 2026 submission (Apps for Software Teams).*

Precedent captures engineering and product decisions directly inside Jira and Confluence, warns teams when new work appears to contradict an active decision, and exposes structured decision context and work briefings to Rovo Agents, Rovo Search (via Teamwork Graph), and external AI coding agents (Claude Code, Cursor) over Atlassian MCP.

**100% Runs on Atlassian** — zero external servers, zero egress (`permissions.external` absent), zero third-party LLM keys.

## Core Surfaces
- **Capture**: Deterministic heuristic decision detection on Jira comments/issues and Confluence pages/comments (zero LLM cost), manual recording in the Jira Issue Panel and Decision Ledger, and agent-assisted capture via `record-decision`.
- **Review & Warn**: Dedicated **Review queue** with **Accept** / **Reject**; candidate conflict warnings using prose-only BM25/TF-IDF similarity + reversal-cue analysis with **Confirm conflict** and **Dismiss** actions; plus interactive **Test detection & conflicts** dry-run sandbox.
- **Health & First Run**: Built-in idempotent **Sample data** loader (10 `[Sample]` decisions, never ingested into Teamwork Graph), context-aware **Setup checklist**, per-source **Triggers** health table, and 25-event activity ring buffer.
- **Serve**:
  - **Jira UI Kit**: Issue Panel (`jira:issuePanel`), Global Decision Ledger (`jira:globalPage`), Admin Settings (`jira:adminPage`).
  - **Rovo Agent & Skill**: `Decision Historian` (`rovo:agent`) + `precedent-briefing` (`rovo:skill`) + 8 shared `action` modules.
  - **Atlassian MCP (`rovo:mcp`)**: Exposes `get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, and `record-decision` at `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff`.
  - **Teamwork Graph (`graph:connector`)**: Syncs accepted/superseded/reversed, allow-listed, PII-sanitized `atlassian:document` decision objects linked to Jira work items (`issueIdOrKeys`). Sample decisions are never ingested.

## Quickstart
1. **Install & check locally**:
   ```bash
   npm install
   npm run check
   ```
2. **Deploy & install** (Node `^22.23.4 || ^24.22.1 || >=26.12.1`):
   ```bash
   forge login
   npm run predeploy
   forge lint
   forge deploy -e development
   forge install -e development
   ```
3. **Allow-list a project**: Open **Jira Administration → Apps → Precedent settings**, select a project (e.g. `PAY`), and click **Save settings**.
4. **Add your first decision**: Comment `/decision Use Postgres because we need ACID transactions` on an issue in the allow-listed project — or click **Load sample data** to explore immediately with 10 `[Sample]` records.
5. **Connect Teamwork Graph (optional bonus)**: Activate **Precedent Decisions** under **Atlassian Administration → Teamwork Graph**, then click **Run backfill now**.
6. **Connect External MCP (optional bonus)**: Enable **External MCP client access** under **Atlassian Administration → Connected apps → Precedent**, then copy the snippet from **Precedent settings** (or run `node scripts/print-client-config.mjs`).
7. **Try the Rovo Agent**: Open **Rovo → Agents → Decision Historian** and ask `"What decisions affect PAY-1?"`.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Design Decisions & Test Evidence](docs/DECISIONS.md)
- [Verified APIs & Manifest Findings](docs/VERIFIED_APIS.md)
- [Known Limits](docs/KNOWN_LIMITS.md)
- [Security & Privacy](docs/SECURITY_PRIVACY.md)
- [Teamwork Graph Connector Docs](docs/CONNECTOR_DOCS.md)
- [Judge Instructions](docs/JUDGE_INSTRUCTIONS.md)
- [Human To-Do List](docs/HUMAN_TODO.md)
- [Demo Script](docs/DEMO_SCRIPT.md)
- [Codegeist Submission & Bonus Mapping](docs/SUBMISSION.md)
- [Changelog](CHANGELOG.md)

## Support & License
- **Issues / Support**: https://github.com/YaswanthNadh-coder/codegeist/issues
- **Privacy Policy**: [docs/SECURITY_PRIVACY.md](docs/SECURITY_PRIVACY.md)
- **License**: [MIT](LICENSE)
