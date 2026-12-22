# Codegeist 2026 Submission Overview

## Category
**Apps for Software Teams**

## Demo Video
https://youtu.be/_BdXYFTfq-8

## Technology Requirement
Precedent is built entirely on **Atlassian Forge** ("Runs on Atlassian" — `permissions.external` is absent, zero external servers, zero egress, zero runtime API keys), using multi-app compatibility (`jira` required, `confluence` optional) to unify **Jira Cloud** (`jira:issuePanel`, `jira:globalPage`, `jira:adminPage`, Jira triggers & REST v3) and **Confluence Cloud** (Confluence triggers & REST v2) inside one installation with shared UI Kit (`@forge/react`), `@forge/kvs`, `@forge/events`, `@forge/resolver`, `@forge/api`, and `@forge/teamwork-graph` storage and modules.

*Judge longevity*: Precedent does **not** depend on any developer API token at runtime. Every installation uses Forge-managed OAuth (`asApp()` / `asUser()`), native Rovo, and per-user OAuth 2.1 for MCP.

## Bonus Prizes Mapping

### 1. Rovo / Assignable Agents
Precedent implements **Decision Historian** (`rovo:agent` key `decision-historian`) backed by a resource-stored system prompt (`resources/agent/prompts/decision-historian.txt`), a reusable playbook (`rovo:skill` key `precedent-briefing` in `skills/precedent-briefing/SKILL.md`), and 8 Forge `action` modules (`get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, `record-decision`, `supersede-decision`, `list-recent-decisions`). All writes default to `proposed` with Rovo's **Please review** confirmation card; outputs are capped at 50 KB (`src/utils/actionResult.js`).
- **Qualifying files**: `manifest.yml`, `resources/agent/prompts/decision-historian.txt`, `skills/precedent-briefing/SKILL.md`, `src/handlers/actions/*.js`, `src/utils/actionResult.js`, `docs/AGENT_TEST_PROMPTS.md`.

### 2. Atlassian MCP (`rovo:mcp`)
Precedent exposes 6 structured tools (`get-work-briefing`, `search-decisions`, `check-decision-conflicts`, `find-prior-attempts`, `who-to-ask`, `record-decision`) through a `rovo:mcp` module (`precedent-mcp`) at `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff`. External AI clients (MCP Inspector, VS Code, Claude Code, Cursor) authenticate via Atlassian OAuth 2.1 and inherit the invoking user's Jira/Confluence permissions (`asUser()`). Over MCP, `record-decision` is **always** stored as `proposed` for human review.
- **Qualifying files**: `manifest.yml` (`rovo:mcp`), `src/handlers/actions/*.js`, `src/core/permissions.js`, `src/core/mcpInfo.js`, `src/frontend/components/McpConnectCard.jsx`, `scripts/print-client-config.mjs`, `scripts/mcp-smoke-test.mjs`.

### 3. Teamwork Graph (`graph:connector`)
Precedent registers a `graph:connector` module (`precedent-decisions`) using `@forge/teamwork-graph` (`syncFidelity: mirror`, `replicatesPermissions: false`) to project reviewed (`accepted`, `superseded`, `reversed`), non-sample, allow-listed, PII-sanitized decisions as `atlassian:document` objects with `issueIdOrKeys` associations into Atlassian's Teamwork Graph via an async `@forge/events` queue (`graph-ingest-queue`) and hourly reconciler (`reconcileScheduled`), surfacing decisions inside Rovo Search and Chat. Dismissing a decision, removing a project/space from the allow-list, or disabling graph ingestion automatically deletes those objects via `graph.deleteObjectsByExternalId`.
- **Qualifying files**: `manifest.yml` (`graph:connector`, `consumer`, `scheduledTrigger`), `src/core/graphEligibility.js`, `src/integrations/graph.js`, `src/core/sanitize.js`, `src/handlers/graph/onConnectionChange.js`, `src/handlers/async/graphIngestConsumer.js`, `src/handlers/async/reconcileScheduled.js`, `docs/CONNECTOR_DOCS.md`.

### 4. Atlassian Marketplace
Submitted for Marketplace review (`2.0.0`, Free, **Runs on Atlassian**):
- **Listing URL**: https://marketplace.atlassian.com/apps/4257862777
- **Review Ticket**: https://ecosystem.atlassian.net/servicedesk/customer/portal/34/ECOHELP-201427
- Listing metadata and tracking live in `marketplace/listing.md` and `marketplace/review-ticket.md`.

## Verified Quality & Live End-to-End Highlights (`v2.7.0`, `development`)
- **Automated checks**: `npm run check` passing (**26/26 test files, 133/133 unit tests**, ESLint clean); `forge lint` **No issues found**; **Runs on Atlassian** eligible.
- **Live site verification** (`one-atlas-f7b8c.atlassian.net`):
  - Single unified Jira (required) + Confluence installation via `app.compatibility` (`b13ba0aa-1ecc-45bc-abd9-943bd65612fd`).
  - **Issue Panel (`PAY-13`)**: Live **`Possible conflict (100% match)`** banner citing the Postgres decision and matched terms (`dynamodb`, `ledger`, `postgres`, `storage`, `transaction`).
  - **Rovo Agent (`Decision Historian`)**: Verified live `record-decision` **Please review** confirmation card (saving `proposed` first) and `get-work-briefing` flagging the **Critical Conflict** on `PAY-13` alongside incident `PAY-17`.
  - **External MCP (`rovo:mcp`)**: Verified live Atlassian OAuth 2.1 connection in MCP Inspector listing all 6 tools and executing `check-decision-conflicts_development` on `PAY-13` returning `score: 1`.
  - **Teamwork Graph (`graph:connector`)**: Verified `onConnectionChange` (`CREATED`), `graph.ingest.batch_ok` (`Synced to graph: 1`), and **Run backfill now** (`queued: 1, eligible: 1`).
