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

---

## Fix & Verification Log (F1–F9, 13 Dec 2026)

- **F1 (`7cd4f63`) — Resilient Briefing JQL (`src/core/briefing.js`)**:
  - *Before*: `test/unit/briefingResilience.test.js` **failed 2 / passed 1** (`buildRelatedIssuesJqls is not a function`; HTTP 400 uncaught error on `issuetype in (Incident, Bug)`).
  - *After*: Replaced with `buildRelatedIssuesJqls` (never names `issuetype`/`priority`) + per-query `fetchRelatedIssues` try/catch; `briefingResilience.test.js` **3/3 passed**.
- **F2 (`a36a1e8`) — Heuristic Decision Detection (`src/core/detect.js`)**:
  - *Before*: `test/unit/detectRegression.test.js` **failed 6 / passed 6** (false positives on lunch/pizza/meet/outdated-ADR; missed `"Agreed: we will go with Kafka..."`; non-trimmed title `"After discussion..."`).
  - *After*: Added corroboration cap, predicate historical reference & cue-sentence question penalties, `will_go_with`/`agreed_prefix` cues, and `trimTitleSentence()`; `detectRegression.test.js` **12/12 passed** and all 31 `detect.test.js` tests remained green.
- **F3 (`f4d41a7`) — Graph Ingest Loop Prevention (`src/store/decisions.js`, `src/handlers/async/graphIngestConsumer.js`)**:
  - *Before*: `test/unit/graphReingest.test.js` **failed 1/1** (`expected 2 to be 1` — `updateDecision` bumped `seq` on ingest bookkeeping, causing `reconcileScheduled` to re-queue infinitely).
  - *After*: Added `setGraphState()` (no `seq`/`updatedAt` bump); `graphReingest.test.js` **passed** with 0 hourly re-queues.
- **F4 (`0b96b9b`) — Reviewed-Only Graph Eligibility (`src/core/graphEligibility.js` & callers)**:
  - *Before*: `test/unit/graphEligibility.test.js` missing module and `graphReingest.test.js` **failed 1 / passed 1** (consumer ingested unreviewed `proposed` decision).
  - *After*: Added `GRAPH_STATUSES` (`accepted`, `superseded`, `reversed`), `isGraphEligible`, and `partitionForGraph`; **18/18** `graphEligibility` tests and **2/2** `graphReingest` tests passed.
- **F5 (`2a0181d`) — Graph Deletion on Ineligibility (`src/integrations/graph.js`, consumer, reconciler, resolvers, `onConnectionChange`)**:
  - *Before*: `test/unit/graphRemoval.test.js` **failed 5/5** (`deleteObjectsByExternalId` never called; `graphIngestion=false` skipped removals; `DELETED` left `graph.ingested=true`).
  - *After*: Added `deleteDecisionsFromGraph`, `recordRemovalResult`, `computeRemovalsOnConfigChange`, and removal triggers across resolvers/reconciler/connector delete; `graphRemoval.test.js` **5/5 passed**.
- **F6 (`83a4a09`) — No Fake Fallback Graph URLs (`src/integrations/graph.js`)**:
  - *Before*: `test/unit/graphMapper.test.js` **failed 2 / passed 2** (`toGraphObject` emitted `https://atlassian.net/browse/...` when no site URL was available).
  - *After*: Removed fake default URL; `toGraphObject` returns `null` without resolvable URL and `ingestDecisions` marks unmapped IDs as `rejectedIds` (`no_site_url`); `graphMapper.test.js` **4/4 passed**.
- **F7 (`fc2382b` + live check) — `app.rovo` Metadata Check & Deploy Checklist (`scripts/check-rovo-metadata.mjs`, `docs/DEPLOY_CHECKLIST.md`, `manifest.yml`)**:
  - Live `forge lint` (`@forge/cli@16.2.0` on Node `v26.15.1`) accepted `app.rovo` (`tag: preced`, 6/8 chars; `description`, 60/100 chars; `keywords`, 19/50 chars) along with `read:confluence-content.summary` and `read:graph:issue:jira` with **No issues found** (0 errors, 0 warnings).
  - Updated `test/unit/manifestWiring.test.js` to assert `app.rovo` constraints explicitly and allow only the stale `"app should NOT have additional property 'rovo'"` error from npm `@forge/manifest@13.10.0` (verified also absent from `13.11.0`).
- **F8 (`3815bcf`) — Display Names, Supersede Validation, Required Action Inputs (`src/integrations/jira.js`, `src/core/briefing.js`, actions, `manifest.yml`)**:
  - *Before*: `test/unit/f8Correctness.test.js` **failed 3/3** (raw `accountId` returned as `displayName`; self-supersede and non-existent `newDecisionId` accepted).
  - *After*: Added `getUserDisplayNames` (`/rest/api/3/user/bulk`), `'Unknown user'` fallback + enrichment, supersede ID checks, and `required: true` on required action inputs; `f8Correctness.test.js` **3/3 passed** and `@forge/manifest.validate()` passed.
- **F9 (`0d31262`) — KVS Index Retry & Visible Truncation (`src/store/decisions.js`, `adminResolver.js`, `admin-page`)**:
  - *Before*: `test/unit/kvsScale.test.js` **failed 2/2** (`addToIndex` & `listAllDecisionsWithMeta` missing).
  - *After*: Added verify-and-retry loop in `addToIndex` and `listAllDecisionsWithMeta` truncation flags surfaced in `getAdminState` and Admin UI; `kvsScale.test.js` **2/2 passed**.

### Final Automated Suite Summary (`npx vitest run --reporter=verbose`)
- **Test Files**: 15 passed (15)
- **Tests**: 108 passed (108), 0 failed
- **Duration**: 7.76s (ESLint clean across `src`, `test`, `scripts`)

---

## Live Bug Audit & UI Redesign (21 Dec 2026)

- **CJS/ESM Webpack Interop Crash (`resolver_out_namespaceObject is not a constructor`)**:
  - *Root cause*: `package.json` uses `"type": "module"`, while `@forge/resolver@2.0.2` and `@forge/api@8.6.0` are CommonJS. Because `src/index.js` eagerly imports all handlers, `import Resolver from '@forge/resolver'` + `new Resolver()` in `issuePanelResolver.js:24:18` crashed **every** Forge function invocation on initialization.
  - *Fix*: Switched all 3 resolvers (`issuePanelResolver.js`, `globalPageResolver.js`, `adminResolver.js`) to the named export `makeResolver({...})`, and switched `src/integrations/{jira,confluence,teamworkGraphQuery}.js` from default `import api from '@forge/api'` to named `asApp`, `asUser`, and `route` imports.
- **Resolver Authorization & Degraded Confluence Status**:
  - Added shared `canUserViewDecision()` in `src/core/permissions.js` and enforced it on `globalPageResolver` (`supersedeDecision`, `dismissDecision`), `issuePanelResolver` (`confirmConflict`, `dismissConflict`), and `actions/supersedeDecision.js` (`existingReplacement`).
  - `adminResolver` now returns `spacesStatus: 'ok' | 'unavailable'` instead of silently turning HTTP 401 into an empty Confluence space list.
- **Detection & Conflict Precision Fixes (PAY-1..PAY-25 Dry-Run)**:
  - Preserved negative polarity on `Rejected:` leads (`PAY-8`: `"Reject: GraphQL federation for internal microservices"`).
  - Added `truncateWords()` in `src/utils/text.js` for clean word-boundary title truncation (`PAY-3`).
  - Filtered generic modifiers (e.g. `"custom"`, `"retry"`) out of `extractRejectedTerms` (`PAY-14` vs `PAY-6`).
  - Computed conflict similarity from prose only (excluding Jira labels so shared tags like `precedent-demo` never cause false positives), filtered cue/filler tokens, and required real reversal/rejection or strong topical overlap. Dry-run now flags **exactly 3/3** true conflicts (`PAY-13 -> d-1`, `PAY-14 -> d-2`, `PAY-15 -> d-3`) and **0** false positives.
- **UI Kit Redesign (`admin-page`, `global-page`, `issue-panel`, `components/*`)**:
  - Removed duplicate page `<Heading as="h2">` titles where Jira already renders `Precedent settings` and `Decision Ledger` (respecting the host).
  - Fixed full-width stretched `Save settings` button (replaced bare `<ButtonGroup>` inside `<Stack>` with `<Inline>`), constrained Admin form width (`780px`), added diagnostic metric tiles (`elevation.surface.sunken`, `radius.large`), and surfaced Confluence unavailability clearly.
  - Replaced unstyled default `DynamicTable` on Decision Ledger with a single rounded container (`radius.xlarge`), sunken header row, soft dividers, shared column alignment, interactive sort/status quick-filters, pagination, and distinct loading / error+retry / first-use illustrated empty state (`src/frontend/assets/empty-decisions.svg`) / filtered-empty states.
  - Polished Issue Panel `ConflictBanner`, `DecisionCard`, `BriefingView`, `DecisionForm` (preserves input on failure), and sentence-case `StatusLozenge`. Fixed `useProductContext` missing-issueKey infinite spinner.
- **Test Verification**: Added `test/unit/resolverAndQuality.test.js`. `npm run check` passed (**16/16 test files, 116/116 tests**, ESLint clean); `forge lint` returned `No issues found.`

## Ledger Review Queue, Activity & Health, Detection Sandbox (21 Dec 2026)
- Implemented high-impact items 1, 2, 3, and 7 from the Jira pages review plan (zero manifest/scope changes, zero reinstall needed):
  - **Review queue & `acceptDecision`**: Added `acceptDecision` to `globalPageResolver` and `issuePanelResolver` (with `canUserViewDecision()` checks and Teamwork Graph enqueue when eligible), dedicated **Review queue** tab with count badge, and **Accept** button on proposed cards in the Issue Panel.
  - **Activity ring buffer & Health tab**: Added `src/store/activity.js` (bounded 25-event KVS ring buffer with `sanitizeText` PII redaction), `listRecentConflictChecks()` in `src/store/dismissals.js`, trigger/action activity logging, `getLedgerHealth`, and shared `SetupChecklist` across **Precedent settings** and **Activity & Health**.
  - **Interactive detection sandbox**: Added `testDetection` resolver and **Test detection** tab (`DetectionTester.jsx`) to preview heuristic score, matched cues, and extracted fields against the saved threshold with zero KVS writes.
  - **Impact metrics, Record decision, & Detail modal**: Added live impact metric cards (`Total`, `Pending review`, `With rationale`, `Synced to graph`, `Conflicts caught`), **Record decision** button/modal on Ledger, and `DecisionDetailModal` showing full rationale, confidence `ProgressBar`, `<User>` deciders, source link, related issues, and supersession chain.
  - **Deferred** (to avoid scope upgrades/reinstall churn before submission): Jira dashboard gadget (Item 5) and Confluence "Publish as ADR" (Item 6, requires `write:page:confluence`).
- **Verification**: Added `test/unit/ledgerFeatures.test.js`. `npm run check` passed (**17/17 test files, 120/120 tests**, ESLint clean); `forge lint` returned `No issues found.`

## Phase 3 — Tier 0 Verification Log (21 Dec 2026)
- **T0-1 (`b13f2dc`) — Sample Data Loader & Graph Exclusion**:
  - *Before*: `test/unit/sampleData.test.js` **failed 1/1** (`Resolver has no definition for 'loadSampleData'`).
  - *After*: Added `src/demo/sampleDecisions.js`, `src/demo/sampleService.js`, `sample?: boolean` in `decisionModel.js`, graph exclusion in `graphEligibility.js`, `deleteDecision` in `store/decisions.js`, and UI controls on Admin & Ledger empty state. `npm run check` **18/18 files, 122/122 tests passed**.
- **T0-2 (`0b5dac9`) — Conflict Tester**:
  - *Before*: `test/unit/conflictTester.test.js` **failed 1/1** (`Resolver has no definition for 'testConflicts'`).
  - *After*: Added `testConflicts` resolver (permission-filtered, plain-English matched explanation) and `ConflictTester.jsx` in renamed **Test detection & conflicts** tab. `npm run check` **19/19 files, 123/123 tests passed**.
- **T0-3 (`a62924f`) — MCP Connect Card & Generated `appInfo`**:
  - *Before*: `test/unit/mcpInfo.test.js` **failed 1/1** (`Cannot find module '../../src/generated/appInfo.js'`).
  - *After*: Added `scripts/gen-app-info.mjs` (`predeploy`), `src/generated/appInfo.js`, `src/core/mcpInfo.js`, `adminResolver.getMcpInfo` (`getAppContext().appAri` + fallback), and `McpConnectCard.jsx`. `npm run check` **20/20 files, 124/124 tests passed**.
- **T0-4 (`ae0b2ad`) — Truthful Context-Aware Setup Checklist**:
  - *Before*: `test/unit/checklist.test.js` **failed 1/1** (`Cannot find module '../../src/core/checklist.js'`).
  - *After*: Added `src/core/checklist.js`, `src/store/checklist.js` (`precedent:checklist:v1`), `setChecklistFlag` on both resolvers, and updated `SetupChecklist.jsx` with `admin`/`ledger` copy and prize badges. `npm run check` **21/21 files, 125/125 tests passed**.
- **T0-5 (`14aecc8`) — Connector Activity & Per-Source Trigger Health**:
  - *Before*: `test/unit/triggerHealth.test.js` **failed 2/2** (`getLastSeenBySource is not a function`; no `graph_connection` events).
  - *After*: Added `precedent:last-seen:v1` independent of the 25-event ring buffer, `onConnectionChange` activity logging, and 4-row Triggers status table + diagnosis message in `HealthPanel.jsx`. Kept `resource:app-icons;*.svg` icons per verified Atlassian docs (zero egress). `npm run check` **22/22 files, 127/127 tests passed**.
- **T0-6 — Release Hygiene**:
  - Updated `app.rovo.tag` to `decision` (8/8 chars), added MIT `LICENSE`, `CHANGELOG.md`, `docs/HUMAN_TODO.md`, updated `README.md`, `marketplace/listing.md`, `docs/SUBMISSION.md`, `docs/JUDGE_INSTRUCTIONS.md`, bumped `package.json` to `1.0.0`.

## Phase 3 — Tier 1 Verification Log (21 Dec 2026)
- **T1-1 (`5cff4b0`) — Persisted Conflicts Store & Ledger Conflicts Tab**:
  - *Before*: `test/unit/openConflicts.test.js` **failed 1/1**.
  - *After*: Added `src/store/conflicts.js` (`conflict:<ISSUE_KEY>:<decisionId>`), wired `jiraIssueChanged.js`, `issuePanelResolver.js`, and `globalPageResolver.js` (`listConflicts` checking both issue and decision visibility, `confirmConflict`, `dismissConflict`, `impactMetrics.conflictsCaught`), plus `ConflictsPanel.jsx` and the **Conflicts** tab (index `2`). `npm run check` **23/23 files, 128/128 tests passed**.
- **T1-2 (`8ade2e8`) — Review Queue Cues/Snippet, Edit-Before-Accept, Reject Reason & Bulk Review**:
  - *Before*: `test/unit/reviewQueue.test.js` **failed 1/1**.
  - *After*: Added `cues`, `snippet` (<=200 chars), and `dismissReason` (<=300 chars) in `decisionModel.js`; populated `cues`/`snippet` across all 4 triggers; upgraded `acceptDecision`/`dismissDecision` and added `bulkReviewDecisions` (max 25, per-item `canUserViewDecision()`); added `ReviewQueuePanel.jsx` and edit/reject modals in `global-page/index.jsx`; displayed cues, snippet, and dismissal reason in `DecisionDetailModal.jsx`. `npm run check` **24/24 files, 129/129 tests passed**.
- **T1-3 (`1b748b8`) — Agent/MCP Safety, 50 KB Caps & Prompt Pack**:
  - *Before*: `test/unit/agentSafety.test.js` **failed 2/2**.
  - *After*: Added `src/utils/actionResult.js` (`capActionResult` <=50 KB with `truncated: true`; `actionError` without stack traces) across all 8 action handlers; `actions/recordDecision.js` defaults to `proposed`, ignores `confirmed` over MCP (`isMcpInvocation`), and accepts only when `!isMcp && args.confirmed === true`; updated `manifest.yml` (`confirmed: boolean` input on `record-decision`, `>-` block-scalar action descriptions), `resources/agent/prompts/decision-historian.txt`, and `docs/AGENT_TEST_PROMPTS.md` (8 prompts). `npm run check` **25/25 files, 131/131 tests passed**.
- **T1-4 (`be9dd6c`) — UI Polish Pass (Relative Timestamps, Resolved Deciders, Row Click)**:
  - *Before*: `test/unit/format.test.js` **failed 1/1** (`Cannot find module '../../src/utils/format.js'`).
  - *After*: Added `src/utils/format.js` (`formatRelative`, `displayNameOrFallback`); enriched `globalPageResolver.listDecisions` with `deciderNames` via `getUserDisplayNames`; replaced `<User accountId={...} />` in `DecisionDetailModal.jsx` with resolved name lozenges (`Unknown user` fallback); added `formatRelative` + `<Tooltip content={fullIso}>` across `global-page/index.jsx`, `HealthPanel.jsx`, `ConflictsPanel.jsx`, `ReviewQueuePanel.jsx`, and `DecisionDetailModal.jsx`; made Ledger decision titles clickable via `<Pressable>` to open `DecisionDetailModal`; removed duplicate `Refresh` button inside `HealthPanel.jsx`. `npm run check` **26/26 files, 132/132 tests passed**.

## Multi-App Compatibility Fix (22 Dec 2026)
- Live testing on `one-atlas-f7b8c.atlassian.net` exposed split KVS storage between separate Jira (`b13ba0aa-...`, 1 accepted decision, `get_work_briefing` returned `conflictsCount: 1`) and Confluence (`e8acb34e-...`, 0 decisions) installations, duplicate `Decision Historian` cards, duplicate Connected apps rows, and MCP `check-decision-conflicts` returning `0` conflicts.
- Added `app.compatibility: { jira: { required: true }, confluence: { required: false } }` to `manifest.yml` plus a regression test in `test/unit/manifestWiring.test.js` so Jira and Confluence share a single site installation, single KVS store, single Rovo agent, and single MCP endpoint.

## KVS Conflict Query Limit Fix (22 Dec 2026)
- Live testing of **Decision Ledger → Conflicts** on `one-atlas-f7b8c.atlassian.net` threw `Limit for list query should be below 100, instead received 200` from `src/store/conflicts.js:54` (`@forge/kvs` enforces `limit <= 100` per query call).
- *Before*: Added `n > 100` guard in `test/unit/openConflicts.test.js` mock; failed 1/1 with the exact runtime error.
- *After*: Replaced `.limit(200)` with cursor-paginated `.limit(100)` calls in `listConflictRecords()` (`src/store/conflicts.js`); audited all other `.limit(` calls in `src/` (all already `100`).

## Free Marketplace Listing Switch (`782594c7-...`, 22 Dec 2026)
- Attempting to list the `app.compatibility` app (`87057632-...`) as Free on Atlassian Marketplace failed validation: `Required products can only be specified for PAID_VIA_ATLASSIAN apps`.
- Because Forge forbids removing `app.compatibility` from an already-deployed app ID, registered a fresh Forge app ID (`782594c7-d764-48d6-b4db-98d099f8a1ff`, name `Precedent`) under published Developer Space `YashNadh Labs` without `app.compatibility`, updated `src/generated/appInfo.js`, `manifestWiring.test.js`, and docs/MCP URLs. Judges install cleanly on **Jira Cloud** as a Free app with zero billing/tax walls.
