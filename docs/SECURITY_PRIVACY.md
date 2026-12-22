# Security & Privacy

## Zero Egress ("Runs on Atlassian")
- `manifest.yml` declares **no** `permissions.external` entries. All compute, storage (`@forge/kvs`), async queues (`@forge/events`), UI Kit views, Rovo agent, MCP server, and Teamwork Graph ingestion execute inside Atlassian Forge.
- **No runtime API keys**: Deployed app code (`src/`) contains zero references to `JIRA_API_TOKEN`, `MCP_OAUTH_TOKEN`, or `process.env`. Jira/Confluence API calls use Forge-managed OAuth (`asApp()` / `asUser()`), Rovo runs natively on Atlassian Rovo, and external MCP clients authenticate each user individually via Atlassian OAuth 2.1.

## Permission & Authorization Enforcement
1. **Caller-scoped reads (`asUser()`)**: Every interactive action, MCP tool, Issue Panel load, and Decision Ledger query calls Jira/Confluence APIs with `asUser()` and filters stored decisions through `filterViewableDecisions()` (`src/core/permissions.js`) so users never see decisions sourced from issues or pages they lack access to.
2. **Mutation authorization**: `acceptDecision`, `supersedeDecision`, `dismissDecision`, `bulkReviewDecisions` (per item, capped at 25), `confirmConflict`, and `dismissConflict` enforce `canUserViewDecision()` (and `canUserViewIssue()` on conflict endpoints) before mutating state.
3. **Allow-list gate (Deny by default)**: Background triggers and Teamwork Graph ingestion process **zero** projects or spaces until an admin explicitly allow-lists them in **Precedent settings** (`jira:adminPage`).
4. **Single shared installation (`app.compatibility`)**: Declaring `jira: required` and `confluence: optional` keeps Jira and Confluence data under one site-scoped Forge installation and one permission boundary.

## Agent, MCP & Graph Guardrails
- **Human-in-the-loop writes (`record-decision`)**: Defaults to `status: 'proposed'` (`reviewRequired: true`). Calls arriving over MCP are **always** stored as `proposed` (even if `confirmed: true` is passed); only explicit user confirmation inside Rovo Chat sets `accepted`.
- **Reviewed-only graph ingestion**: Only `accepted`, `superseded`, and `reversed` non-sample decisions (`sample !== true`) in allow-listed projects/spaces are pushed to Teamwork Graph. Unreviewed `proposed` records and `dismissed` records are never ingested, and removing eligibility triggers `graph.deleteObjectsByExternalId`.
- **Output capping & error hygiene (`src/utils/actionResult.js`)**: Action responses are capped at 50 KB (`truncated: true`), and errors return sanitized `{ error, hint }` objects without stack traces.

## PII & Secret Sanitization (`src/core/sanitize.js` & `src/utils/format.js`)
- Before any decision is pushed to Teamwork Graph or written to structured logs or the 25-event activity ring buffer (`src/store/activity.js`):
  - Email addresses are replaced with `[redacted-email]`
  - Bearer/Basic auth headers and known API token prefixes (`ATATT`, `ghp_`, `xoxb-`, `AKIA`, `sk-`) are replaced with `[redacted-secret]` / `[redacted-token]`
  - Long numeric identifiers (10–19 digits) and URL query token parameters are redacted
  - `rationale` and `decidedBy` account IDs are **never** included in Teamwork Graph payloads (`sanitizeDecisionForGraph`)
- UI and agent responses use `displayNameOrFallback()` (`src/utils/format.js`) and bulk display-name lookup (`getUserDisplayNames`) so raw Atlassian `accountId`s are never exposed as display names.

## Secrets Hygiene
- `.env` is gitignored and used solely by local developer scripts in `scripts/`. No credentials or tokens are ever committed or bundled into Forge deployments.
