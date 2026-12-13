# Demo Video Script (< 4:45)

*On-screen callouts: show each bonus prize name cleanly in the corner whenever demonstrated.*

- **0:00 – 0:25 | Problem Hook**
  - Title card: *Precedent — Decision Memory for Humans & AI Agents*.
  - Voiceover: AI coding agents and new engineers move fast, but the *why* behind past architecture choices gets buried in old Jira comments and Confluence threads — leading to repeated mistakes and contradictory tickets.

- **0:25 – 1:10 | Automatic Capture (Core Jira/Confluence)**
  - Open Jira issue `PAY-1` in an allow-listed project (`PAY`).
  - Post comment: *"We decided to use Postgres, not DynamoDB, because we need strict ACID transactions for the ledger."*
  - Show the **Precedent** Jira Issue Panel automatically surfacing the captured **Accepted** decision with source link and rationale.

- **1:10 – 1:50 | Conflict Detection & Human-in-the-Loop Banner**
  - Open contradicting ticket `PAY-13`: *"Create DynamoDB table for ledger transaction items."*
  - Highlight the **Possible conflict** warning banner explaining the matched rejected term (`dynamodb`) and overlap (`ledger`), with **Confirm conflict** and **Dismiss** buttons.
  - Also briefly show the **Work Briefing** drawer (`Prior Attempts`, `Incidents`, `Open Questions`, `Who to Ask`) and **Decision Ledger** global page.

- **1:50 – 2:40 | Rovo Agent (`Decision Historian`) [Bonus: Rovo / Assignable Agents]**
  - Open Rovo Chat and select **Decision Historian**.
  - Ask: *"Why did we drop DynamoDB, and does PAY-13 conflict with anything?"*
  - Show the agent invoking `search-decisions` and `check-decision-conflicts`, citing exact decision titles, links, and framing the conflict as *possible*.

- **2:40 – 3:30 | External AI Agent over MCP (`rovo:mcp`) [Bonus: Atlassian MCP]**
  - Switch to Claude Code / Cursor connected to `https://mcp.atlassian.com/forge/<appId>`.
  - Run a prompt: *"Before I implement PAY-13, call `get-work-briefing` for PAY-13 and summarize decisions, conflicts, and prior incidents."*
  - Show the live MCP tool invocation returning the structured briefing directly in the IDE.

- **3:30 – 4:00 | Teamwork Graph & Rovo Search (`graph:connector`) [Bonus: Teamwork Graph]**
  - Open **Precedent settings** (`jira:adminPage`) showing allow-list guardrails, PII sanitization, and graph ingestion counts.
  - Open Rovo Search and search `"Postgres ledger"`, showing the ingested `atlassian:document` decision object linking back to Jira.

- **4:00 – 4:45 | Architecture & Wrap-Up**
  - Show architecture diagram (`Runs on Atlassian`, zero egress, Forge KVS + async `@forge/events` queue + 8 shared actions + UI Kit).
  - Recap bonus integrations and close.
