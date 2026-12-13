# Precedent

**Decision memory for humans and AI agents.** *Atlassian Codegeist 2026 submission (Apps for Software Teams).*

Precedent captures engineering and product decisions directly inside Jira and Confluence, warns teams when new work appears to contradict an active decision, and exposes structured decision context and work briefings to Rovo Agents, Rovo Search (via Teamwork Graph), and external AI coding agents (Claude Code, Cursor) over Atlassian MCP.

## Core Surfaces
- **Capture**: Deterministic heuristic decision detection on Jira comments/issues and Confluence pages/comments (zero LLM cost), plus manual recording in the Jira Issue Panel and agent-assisted capture via `record-decision`.
- **Warn**: Candidate conflict detection using BM25/TF-IDF similarity + reversal-cue analysis, displayed as a **Possible conflict** banner with **Confirm conflict** and **Dismiss** actions (and optional auto-comment).
- **Serve**:
  - **Jira UI Kit**: Issue Panel (`jira:issuePanel`), Global Decision Ledger (`jira:globalPage`), Admin Settings (`jira:adminPage`).
  - **Rovo Agent & Skill**: `Decision Historian` (`rovo:agent`) + `precedent-briefing` (`rovo:skill`) + 8 shared `action` modules.
  - **Atlassian MCP (`rovo:mcp`)**: Exposes `get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, and `record-decision` at `https://mcp.atlassian.com/forge/<appId>`.
  - **Teamwork Graph (`graph:connector`)**: Syncs sanitized `atlassian:document` decision objects linked to Jira work items (`issueIdOrKeys`).

## Quick Start (Local Validation & Deployment)
1. Install dependencies: `npm install`
2. Run ESLint + Vitest suite + manifest schema check: `npm run check`
3. Register & deploy on Node `^22.23.4 || ^24.22.1 || >=26.12.1`:
   ```bash
   forge login
   forge register
   forge lint
   forge deploy
   forge install
   ```
4. Print MCP client config snippet: `node scripts/print-client-config.mjs`
5. Seed demo project (`PAY`) & Confluence pages using `.env`: `node scripts/seed-demo.mjs`

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Design Decisions](docs/DECISIONS.md)
- [Verified APIs](docs/VERIFIED_APIS.md)
- [Known Limits](docs/KNOWN_LIMITS.md)
- [Security & Privacy](docs/SECURITY_PRIVACY.md)
- [Teamwork Graph Connector Docs](docs/CONNECTOR_DOCS.md)
- [Judge Instructions](docs/JUDGE_INSTRUCTIONS.md)
- [Demo Script](docs/DEMO_SCRIPT.md)
- [Codegeist Submission & Bonus Mapping](docs/SUBMISSION.md)
