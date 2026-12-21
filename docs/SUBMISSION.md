# Codegeist 2026 Submission Overview

## Category
**Apps for Software Teams**

## Technology Requirement
Precedent is built entirely on **Atlassian Forge** ("Runs on Atlassian" — `permissions.external` is absent, zero external servers, zero egress), integrating **Jira Cloud** (`jira:issuePanel`, `jira:globalPage`, `jira:adminPage`, Jira triggers & REST v3) and **Confluence Cloud** (Confluence triggers & REST v2) using UI Kit (`@forge/react`), `@forge/kvs`, `@forge/events`, `@forge/resolver`, `@forge/api`, and `@forge/teamwork-graph`.

## Bonus Prizes Mapping

### 1. Rovo / Assignable Agents
Precedent implements **Decision Historian** (`rovo:agent` key `decision-historian`) backed by a resource-stored system prompt (`resources/agent/prompts/decision-historian.txt`), a reusable playbook (`rovo:skill` key `precedent-briefing` in `skills/precedent-briefing/SKILL.md`), and 8 Forge `action` modules (`get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, `record-decision`, `supersede-decision`, `list-recent-decisions`).
- **Qualifying files**: `manifest.yml`, `resources/agent/prompts/decision-historian.txt`, `skills/precedent-briefing/SKILL.md`, `src/handlers/actions/*.js`.

### 2. Atlassian MCP (`rovo:mcp`)
Precedent exposes 6 structured tools (`get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, `record-decision`) through a `rovo:mcp` module (`precedent-mcp`) at `https://mcp.atlassian.com/forge/87057632-0302-408b-841f-8cbf6a6a4ecb`. External AI coding agents such as Claude Code and Cursor authenticate via OAuth 2.1 and inherit the invoking user's Jira/Confluence permissions (`asUser()`).
- **Qualifying files**: `manifest.yml` (`rovo:mcp`), `src/handlers/actions/*.js`, `src/core/permissions.js`, `scripts/print-client-config.mjs`, `scripts/mcp-smoke-test.mjs`.

### 3. Teamwork Graph (`graph:connector`)
Precedent registers a `graph:connector` module (`precedent-decisions`) using `@forge/teamwork-graph` (`syncFidelity: mirror`) to project reviewed (`accepted`, `superseded`, `reversed`), allow-listed, PII-sanitized decisions as `atlassian:document` objects with `issueIdOrKeys` associations into Atlassian's Teamwork Graph via an async `@forge/events` queue (`graph-ingest-queue`) and hourly reconciler (`reconcileScheduled`), surfacing decisions inside Rovo Search and Chat. Dismissing a decision, removing a project/space from the allow-list, or disabling graph ingestion automatically deletes those objects via `graph.deleteObjectsByExternalId`.
- **Qualifying files**: `manifest.yml` (`graph:connector`, `consumer`, `scheduledTrigger`), `src/core/graphEligibility.js`, `src/integrations/graph.js`, `src/core/sanitize.js`, `src/handlers/graph/onConnectionChange.js`, `src/handlers/async/graphIngestConsumer.js`, `src/handlers/async/reconcileScheduled.js`.

### 4. Atlassian Marketplace
Marketplace listing metadata and review tracking live in `marketplace/listing.md` and `marketplace/review-ticket.md`.
