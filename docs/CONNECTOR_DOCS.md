# Precedent Teamwork Graph Connector Documentation

## Overview
The `precedent-decisions` (`graph:connector`) module projects allow-listed engineering and product decisions from Precedent's Forge KVS store into Atlassian's Teamwork Graph as `atlassian:document` objects, enabling discovery in Rovo Search and Rovo Chat.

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
- Any data from projects or spaces not explicitly allow-listed by a Jira admin in **Precedent settings**

## Permissions Model
- `capabilities.replicatesPermissions: false`
- Ingested `atlassian:document` objects use `ATLASSIAN_WORKSPACE` access control.
- To prevent unintended exposure of restricted projects, **zero projects/spaces are enabled by default**. Administrators opt in specific projects/spaces in **Precedent settings** and can disable graph ingestion at any time.

## Sync, Eligibility & Deletion Behavior
- **Reviewed-only eligibility (`GRAPH_STATUSES`)**: Only decisions with status `accepted`, `superseded`, or `reversed` in an allow-listed project/space are ingested when graph ingestion is enabled. Unreviewed `proposed` heuristic guesses and `dismissed` decisions are **never** ingested.
- **Incremental sync**: Eligible new/updated decisions are queued via `@forge/events` (`graph-ingest-queue`) and sent in batches of up to 50 via `graph.setObjects()` with monotonic `updateSequenceNumber`.
- **Automatic deletion (`syncFidelity: mirror`)**: When a previously ingested decision is `dismissed`, its project/space is removed from the admin allow-list, or the **graph ingestion** toggle is turned off, Precedent calls `graph.deleteObjectsByExternalId({ objectType: 'atlassian:document', ... })` in batches of <=50 (within the 100 externalIds/request limit) and clears `graph.ingested`. Failed deletions remain queued for hourly reconciliation.
- **Backfill**: When a connection is `CREATED` (`onConnectionChange`), or when an admin clicks **Run backfill now**, all eligible allow-listed decisions are queued with `operationType: 'BACKFILL'`.
- **Reconciliation**: `reconcile-hourly` retries rejected/pending ingests and deletions, and auto-dismisses stale low-confidence proposals (>30 days).
- **Connector deletion**: Removing the connector in Atlassian Administration fires `onConnectionChange` (`DELETED`); Atlassian automatically deletes ingested connector data from Teamwork Graph while Precedent clears local connection state and resets `graph.ingested = false` on all stored decisions so a future reconnect triggers a clean backfill.
