# Architecture & Design Decisions

## ADR-001: Forge KVS Key-Value + Secondary Indexes vs Manifest Custom Entities
- **Context**: `store/decisions.js` needs fast lookups by `projectKey`, `issueKey`, source dedupe key (`commentId`/`pageId`), and prefix scans for ledger/reconciliation.
- **Decision**: Use `@forge/kvs` standard key-value APIs (`kvs.get`, `kvs.set`, `kvs.batchGet`, `kvs.query().where('key', WhereConditions.beginsWith(...))`) with explicit index records (`idx:proj:<key>`, `idx:issue:<key>`, `idx:src:<hash>`) rather than `app.storage.entities`.
- **Rationale**: Zero extra manifest schema provisioning constraints, simple atomic index updates, `batchGet` hydration in chunks of 25, and easy unit-test mocking, while staying well within KVS's 240 KiB per-value limit.

## ADR-002: Two-Tier Decision Detection Without Paid Forge LLMs
- **Context**: Calling Forge-hosted LLMs on every Jira/Confluence comment incurs per-token cost and latency.
- **Decision**: Run a deterministic heuristic scorer/extractor (`src/core/detect.js`) on background triggers, and expose `record-decision` for Rovo Agent (`Decision Historian`) and external MCP clients to perform high-precision extraction when invoked by users.
- **Rationale**: Zero LLM billing cost to the app, deterministic unit-testable heuristics (52 unit tests), and clear human/agent confirmation UX.

## ADR-003: Always Present Conflicts as "Possible Conflict" with Confirm / Dismiss
- **Context**: Keyword/BM25 similarity + reversal-cue detection can surface subtle edge cases or intentional refactors.
- **Decision**: Never auto-block issues or state certainty. Every candidate above `0.35` is labeled `"Possible conflict"`, shows matched terms and reason, and gives **Confirm conflict** (marks decision `reversed` and links issue) and **Dismiss** (suppresses `(issueKey, decisionId)` pair permanently in KVS).

## ADR-004: Deny-by-Default Project & Space Allow-List Before Capture or Graph Sync
- **Context**: Teamwork Graph connectors with `replicatesPermissions: false` expose ingested objects workspace-wide.
- **Decision**: Default `allowedProjects: []` and `allowedSpaces: []`. Background triggers and graph ingestion skip all unapproved projects/spaces, and all interactive queries (panel, ledger, actions, MCP) re-check `asUser()` visibility via `src/core/permissions.js`.

## ADR-005: Plain JavaScript (ESM) + JSDoc + UI Kit (`@forge/react`)
- **Context**: Maximize build velocity, zero TypeScript transpile overhead, native Atlassian Design System rendering.
- **Decision**: `"type": "module"` ESM across `src/`, `test/`, `scripts/`, JSDoc type annotations, and `@forge/react` UI Kit 2 (`render: native`) for Issue Panel, Global Page, and Admin Page.
