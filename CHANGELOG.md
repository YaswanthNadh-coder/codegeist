# Changelog

All notable changes to Precedent are documented in this file.

## 1.0.0 — 2026-12-21
### Added
- **First-run sample data (T0-1)**: 10 idempotent `[Sample]` engineering decisions (`loadSampleData` / `removeSampleData`) strictly excluded from Teamwork Graph ingestion.
- **Interactive Conflict Tester (T0-2)**: `testConflicts` resolver and `ConflictTester` panel inside the **Test detection & conflicts** tab.
- **Atlassian MCP Connect Card (T0-3)**: `scripts/gen-app-info.mjs`, `src/core/mcpInfo.js`, `adminResolver.getMcpInfo` (runtime `getAppContext().appAri` with generated fallback), and copy-ready Claude Code / Cursor setup snippets in Precedent settings.
- **Truthful Context-Aware Setup Checklist (T0-4)**: `computeChecklist` pure helper, persisted manual checklist toggles (`precedent:checklist:v1`), and required vs bonus-prize badges across Admin and Ledger Health.
- **Connector Activity & Per-Source Trigger Health (T0-5)**: `lastSeenBySource` KVS key independent of the 25-event ring buffer, `onConnectionChange` activity logging, and a 4-row Triggers status table with diagnosis copy.
- **Decision Ledger Review Queue & Health**: Dedicated **Review queue** tab with `acceptDecision`, **Activity & Health** tab, **Test detection** sandbox, top impact metrics, **Record decision** modal, and **Decision Detail Modal**.
- **Release Hygiene (T0-6)**: Meaningful `app.rovo.tag: decision` (8/8 chars), MIT `LICENSE`, `docs/HUMAN_TODO.md`, updated `README.md`, `marketplace/listing.md`, and docs.
- **Persisted Conflicts Tab (T1-1)**: `conflict:<ISSUE_KEY>:<decisionId>` KVS store, permission-filtered `listConflicts` / `confirmConflict` / `dismissConflict` resolvers, and the **Conflicts** tab in Decision Ledger.
- **Upgraded Review Queue (T1-2)**: Matched detection `cues`, source `snippet`, `dismissReason`, edit-before-accept modal, reject-with-reason modal, and bulk review (max 25 per batch).
- **Agent & MCP Safety (T1-3)**: `recordDecision` defaults to `proposed` (always `proposed` over MCP), 50 KB action output capping with structured `{ error, hint }` errors, sharpened action descriptions in `manifest.yml`, and `docs/AGENT_TEST_PROMPTS.md`.
- **UI Polish (T1-4)**: `formatRelative` timestamps with ISO `<Tooltip>` across Ledger tabs, resolved `deciderNames` replacing raw `accountId` `<User>` rendering in `DecisionDetailModal`, clickable decision titles (`<Pressable>`), and removal of the duplicate `Refresh` button in `HealthPanel`.

### Fixed
- Resolved Forge CJS/ESM webpack interop crash (`resolver_out_namespaceObject is not a constructor`) by switching to named `makeResolver({...})` and named `@forge/api` imports (`asApp`, `asUser`, `route`).
- Added missing `import React from 'react'` across all UI Kit components under `src/frontend/components/` and replaced invalid `space.125` tokens with `space.150`.
- Enforced `canUserViewDecision()` on mutation resolvers (`globalPageResolver`, `issuePanelResolver`, `actions/supersedeDecision`).
- Fixed `Rejected:` title inversion, word-boundary title truncation (`truncateWords`), generic rejected-term filtering (`custom`, `retry`), and label-free prose conflict scoring.
