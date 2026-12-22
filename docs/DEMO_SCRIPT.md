# Demo Video Script (< 4:45)

*On-screen callouts: show each bonus prize name cleanly in the corner whenever demonstrated.*

- **0:00 – 0:25 | Problem Hook**
  - Title card: *Precedent — Decision Memory for Humans & AI Agents*.
  - Voiceover: AI coding agents and new engineers move fast, but the *why* behind past architecture choices gets buried in old Jira comments and Confluence threads — leading to repeated mistakes and contradictory tickets.

- **0:25 – 1:10 | Automatic Capture & Review Queue (Core Jira/Confluence)**
  - Open Jira issue `PAY-1` in an allow-listed project (`PAY`).
  - Record or comment: *"We decided to use Postgres, not DynamoDB, because we need strict ACID transactions for the ledger."*
  - Briefly show **Apps → Decision Ledger**: **Decisions** (`Synced to graph: 1`), **Review queue** (cues/snippet, edit-before-accept, bulk review), **Conflicts**, **Activity & Health** (setup checklist & 4-source Triggers table), and **Test detection & conflicts**.

- **1:10 – 1:50 | Conflict Detection & Human-in-the-Loop Banner**
  - Open contradicting ticket `PAY-13`: *"Create DynamoDB table for ledger transaction items."*
  - Click the **Apps icon (`⊞+`)** next to the title → **Precedent** panel.
  - Highlight the **`Possible conflict (100% match)`** banner explaining the rejected term (`dynamodb`) and reversal cue (`instead of`), tags, **Confirm conflict**, **Dismiss**, and **Briefing** (`PAY-17`/`PAY-18` incidents, `Who to Ask`).

- **1:50 – 2:40 | Rovo Agent (`Decision Historian`) [Bonus: Rovo / Assignable Agents]**
  - Open **Ask Rovo → Browse agents → Decision Historian**.
  - Show `"Record a decision on PAY-1: ..."` triggering Rovo's **Please review** confirmation card (saving `proposed` first for human review).
  - Then ask `"Brief me on PAY-13 before I start coding."` — show **Critical Conflict** citing accepted `PAY-1` (PostgreSQL / ACID rationale) and related incident `PAY-17`.

- **2:40 – 3:30 | External AI Agent over MCP (`rovo:mcp`) [Bonus: Atlassian MCP]**
  - Switch to **MCP Inspector** (`npx @modelcontextprotocol/inspector`) — or VS Code / Claude Code / Cursor — connected via Atlassian OAuth 2.1 to `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff`.
  - Show all 6 exposed tools and execute `check-decision-conflicts` on `PAY-13`, returning `score: 1`, `decisionStatus: "accepted"`, and `matchedTerms: ["dynamodb", "ledger", "postgres", "storage", "transaction"]`.

- **3:30 – 4:00 | Teamwork Graph & Rovo Search (`graph:connector`) [Bonus: Teamwork Graph]**
  - Open **Settings → Marketplace apps → Precedent settings** (`jira:adminPage`) showing allow-list guardrails, **Setup checklist**, connected status, and **Run backfill now** (`Queued 1 of 1`).
  - Open Rovo Search and search `"Postgres ledger"`, showing the ingested `atlassian:document` decision object linking back to Jira.

- **4:00 – 4:45 | Architecture & Wrap-Up**
  - Show architecture summary (`Runs on Atlassian`, zero egress, zero runtime API keys, multi-app compatibility sharing one KVS store across Jira + Confluence, async `@forge/events` queue, 8 shared actions, UI Kit).
  - Recap all 4 bonus integrations and close.
