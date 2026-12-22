# Precedent Teamwork Graph Connector Documentation

## Overview
The `precedent-decisions` (`graph:connector`) module projects allow-listed engineering and product decisions from Precedent's Forge KVS store into Atlassian's Teamwork Graph as `atlassian:document` objects, enabling discovery in Rovo Search and Rovo Chat.

With `app.compatibility` (`jira: required`, `confluence: optional`), Precedent runs as a single site installation serving both Jira and Confluence from one shared KVS store. Connector icons use bundled local SVGs (`resource:app-icons;icon-light.svg` / `icon-dark.svg`) to preserve zero external egress (**Runs on Atlassian**).

## Connecting the Connector (Atlassian Administration)
1. In Jira, open **Settings (gear) → Marketplace apps → Precedent settings**, allow-list at least one Jira project (e.g., `PAY`) and optionally a Confluence space, keep **Sync accepted decisions to Teamwork Graph** enabled, and click **Save settings**.
2. Open **[admin.atlassian.com](https://admin.atlassian.com)** → select your site → **Site settings → Connected apps**.
3. Expand **Precedent Decision Memory** → click **View app details** → open the **Connections** tab.
4. Under **Teamwork Graph connectors**, click **Connect** next to **Precedent Decisions**, review the permissions/sync summary, and click **Install**.
5. *(Optional)* Return to **Precedent settings** and click **Run backfill now** to queue any existing eligible decisions immediately.

## Data Ingested
Each ingested decision (`src/integrations/graph.js`) sends:
- `id`: `precedent:decision:<uuid>`
- `displayName`: `Decision: <title>` (<=120 chars)
- `description` & `content.text`: sanitized short summary (<=480 chars, PII/tokens stripped by `src/core/sanitize.js`)
- `url`: deep link to the source Jira issue, comment, or Confluence page
- `atlassian:document.labels`: `['decision', <status>, <projectKey>]`
- `associations`: `issueIdOrKeys` linking the decision to related Jira issue keys

## Data Explicitly NOT Ingested
- Decision `rationale` (kept exclusively in Forge KVS)
- Raw Jira/Confluence comment threads or full page bodies
- User account IDs (`decidedBy`), email addresses, API tokens, or HR/financial/health regulated fields
- Any `[Sample]` decisions loaded by the sample-data helper (`sample: true`)
- Any data from projects or spaces not explicitly allow-listed by a Jira admin in **Precedent settings**

## Permissions Model
- `capabilities.replicatesPermissions: false`
- Ingested `atlassian:document` objects use `ATLASSIAN_WORKSPACE` access control.
- To prevent unintended exposure of restricted projects, **zero projects/spaces are enabled by default**. Administrators opt in specific projects/spaces in **Precedent settings** and can disable graph ingestion at any time.

## Sync, Eligibility, Activity & Deletion Behavior
- **Reviewed-only, non-sample eligibility (`src/core/graphEligibility.js`)**: Only decisions with status `accepted`, `superseded`, or `reversed` (`GRAPH_STATUSES`) and `sample !== true` in an allow-listed project/space are ingested when graph ingestion is enabled. Unreviewed `proposed` heuristic guesses, `dismissed` decisions, and `[Sample]` records are **never** ingested.
- **Incremental sync**: Eligible new/updated decisions are queued via `@forge/events` (`graph-ingest-queue`) and sent in batches of up to 50 via `graph.setObjects()` with monotonic `updateSequenceNumber`.
- **Automatic deletion (`syncFidelity: mirror`)**: When a previously ingested decision is `dismissed`, its project/space is removed from the admin allow-list, or the **graph ingestion** toggle is turned off, Precedent calls `graph.deleteObjectsByExternalId({ objectType: 'atlassian:document', ... })` in batches of <=50 (within the 100 externalIds/request limit) and clears `graph.ingested`. Failed deletions remain queued for hourly reconciliation.
- **Backfill**: When a connection is `CREATED` (`onConnectionChange`), or when an admin clicks **Run backfill now**, all eligible allow-listed decisions are queued with `operationType: 'BACKFILL'`.
- **Observability**: `onConnectionChange` records `graph_connection` events (`CREATED`, `UPDATED`, `DELETED`) in **Decision Ledger → Activity & Health** alongside per-source trigger timestamps (`precedent:last-seen:v1`).
- **Reconciliation**: `reconcile-hourly` retries rejected/pending ingests and deletions, and auto-dismisses stale low-confidence proposals (>30 days).
- **Connector deletion**: Removing the connector in Atlassian Administration fires `onConnectionChange` (`DELETED`); Atlassian automatically deletes ingested connector data from Teamwork Graph while Precedent clears local connection state and resets `graph.ingested = false` on all stored decisions so a future reconnect triggers a clean backfill.
