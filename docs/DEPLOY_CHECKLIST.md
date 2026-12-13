# Deploy & Live Verification Checklist

## Pre-Deploy Requirements
1. Use Node `^22.23.4 || ^24.22.1 || >=26.12.1` (required by `@forge/cli@16.1.0`).
2. Run `npm ci && npm run check` (expect all unit tests and ESLint passing).

## Register, Deploy & Test `app.rovo` (F7)
1. Run `forge login` and `forge register` (updates `app.id` in `manifest.yml`).
2. Run `node scripts/check-rovo-metadata.mjs`.
3. Copy the printed `app.rovo` block into `manifest.yml`:
   ```yaml
   app:
     rovo:
       tag: preced
       description: Decision memory, briefings, and conflict warnings for teams.
       keywords: [decisions, adr, context]
   ```
4. Run `forge lint` and `forge deploy -e development`:
   - **If accepted**: keep `app.rovo`, update `test/unit/manifestWiring.test.js` if needed, and commit.
   - **If rejected as unknown property**: revert `app.rovo` from `manifest.yml` and record the CLI version and exact error in `docs/KNOWN_LIMITS.md`, then re-run `forge deploy -e development`.

## Install & Configure on Dev Site
1. Run `forge install` (or `forge install --upgrade` if scopes changed) on your Jira + Confluence Cloud dev site.
2. Open **Jira Administration → Apps → Precedent settings**:
   - Allow-list demo Jira project (e.g. `PAY`) and Confluence space (`PAY`).
   - Keep **Ingest allow-listed decisions into Teamwork Graph** enabled and click **Save settings**.
3. In **Atlassian Administration → Apps → Sites → `<site>`**:
   - Connect **Precedent Decisions** under Teamwork Graph connectors.
   - Enable **External MCP client access** under **Connected apps → Precedent**.
4. Run `node scripts/print-client-config.mjs` to configure Claude Code / Cursor.

## Live Verification Scenarios (L1–L7)
Watch `forge logs -e development` while verifying:
- **L1**: In a project without an `Incident` issue type, invoke `get-work-briefing` via Rovo Agent and MCP → returns valid briefing JSON without error.
- **L2**: Post the 4 test comments on an allow-listed issue → Decision Ledger records `Use Postgres instead of DynamoDB` and `Use Kafka for the event bus` (`accepted`), and ignores the lunch and outdated-ADR comments.
- **L3**: Wait for two hourly `reconcile.hourly` runs after ingest → logs show `queuedForIngest: 0` and no repeated `graph.ingest.batch_ok`.
- **L4**: Graph hygiene → `proposed` stays out of Rovo Search; `accepted` appears; `dismissed`, allow-list removal, and `graphIngestion=false` delete from Rovo Search; toggle on + **Run backfill now** restores them.
- **L5**: `app.rovo` `forge lint` / `forge deploy` result recorded.
- **L6**: `who-to-ask` on a decider who never commented shows display name (never raw `accountId`).
- **L7**: External MCP client lists 6 tools and executes `get-work-briefing` respecting caller permissions.
