# Security & Privacy

## Zero Egress ("Runs on Atlassian")
- `manifest.yml` declares **no** `permissions.external` entries. All compute, storage (`@forge/kvs`), async queues (`@forge/events`), UI, Rovo agent, MCP server, and Teamwork Graph ingestion execute inside Atlassian Forge.

## Permission Enforcement
1. **Caller-scoped reads (`asUser()`)**: Every interactive action, MCP tool, Issue Panel load, and Global Ledger query calls Jira/Confluence APIs with `api.asUser()` and filters stored decisions through `filterViewableDecisions()` (`src/core/permissions.js`) so users never see decisions sourced from issues or pages they lack access to.
2. **Allow-list gate (Deny by default)**: Background triggers and Teamwork Graph ingestion process **no** projects or spaces until an admin explicitly allow-lists them on **Precedent settings** (`jira:adminPage`).

## PII & Secret Sanitization (`src/core/sanitize.js`)
- Before any decision is pushed to Teamwork Graph or written to structured logs:
  - Email addresses are replaced with `[redacted-email]`
  - Bearer/Basic auth headers and known API token prefixes (`ATATT`, `ghp_`, `xoxb-`, `AKIA`, `sk-`) are replaced with `[redacted-secret]` / `[redacted-token]`
  - Long numeric identifiers (10–19 digits) and URL query token parameters are redacted
  - `rationale` and `decidedBy` account IDs are **never** included in Teamwork Graph payloads (`sanitizeDecisionForGraph`).

## Secrets Hygiene
- `.env` is gitignored and used solely by local developer scripts in `scripts/`. No credentials or tokens are ever bundled into Forge deployments.
