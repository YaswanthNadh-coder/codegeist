# Known Limits & Platform Caveats

1. **Local Node.js vs `@forge/cli` Engine Check**:
   - `@forge/cli@16.x` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`. On environments running older Node builds (such as Node `v24.13.0`), `npx forge lint` exits on the Node version check.
   - **Mitigation**: `test/unit/manifestWiring.test.js` runs `@forge/manifest`'s official `validate(false, 'manifest.yml')` schema/resource/skill validator directly inside `npm test`. Run `forge lint` and `forge deploy` from Node `>=24.22.1` or `22.23.4+`.

2. **`app.rovo` Manifest Metadata Block**:
   - `app.rovo` (`tag: decision`, `description`, `keywords: [decisions, adr, context]`) is configured in `manifest.yml` and passes live `forge lint` (`@forge/cli@16.2.0`) with **No issues found**.
   - Local npm `@forge/manifest@13.10.0` (and `13.11.0`) JSON schema lags behind Atlassian's live schema (`app should NOT have additional property 'rovo'`), so `test/unit/manifestWiring.test.js` explicitly validates `app.rovo` field bounds while filtering only that exact stale schema message. Remove the filter once `@forge/manifest` includes `AppSchema.properties.rovo`.

3. **Rovo Requires a Paid/Trial or Forge Demo Site**:
   - Standard **Jira Free** sites do not include Rovo Chat, Rovo Agents, or AI features. To test `Decision Historian` and Rovo Search, install Precedent on a Standard/Premium/Enterprise site (or trial) or provision a free 90-day Forge Demo site with `forge site provision` + `forge install --demo-site`.

4. **Multi-App Compatibility (`app.compatibility`) Upgrade Note**:
   - `manifest.yml` declares `jira: { required: true }` and `confluence: { required: false }` so Jira and Confluence share one installation, one KVS store, one Rovo agent, and one MCP endpoint.
   - If an older version was previously installed separately on Confluence on the same site, uninstall the standalone Confluence installation first so KVS storage is not split across two installations.

5. **Teamwork Graph Permission Model (`replicatesPermissions: false`)**:
   - Decisions ingested into Teamwork Graph use `ATLASSIAN_WORKSPACE` visibility. To prevent permission leakage from restricted projects, **zero projects/spaces are enabled by default**, admins must explicitly allow-list projects/spaces in **Precedent settings**, `rationale` is never sent to the graph, and text is sanitized by `src/core/sanitize.js`.

6. **Graph Connector Icons**:
   - `manifest.yml` references bundled local SVGs (`resource:app-icons;icon-light.svg` / `icon-dark.svg`), which passed `forge lint`, `forge deploy`, and live connector installation on `one-atlas-f7b8c.atlassian.net` with zero external egress. If a specific tenant or Marketplace review requires public HTTPS PNG URLs, host `assets/icon-light.png` and `assets/icon-dark.png` over HTTPS and update `graph:connector.icons`.

7. **Confluence Triggers & `ignoreSelf`**:
   - Forge manifest validation forbids `filter.ignoreSelf` on Confluence triggers. `confluencePageChanged` and `confluenceCommentCreated` check `event?.selfGenerated` in runtime code instead.

8. **Teamwork Graph Query Consumption (P2)**:
   - `src/integrations/teamworkGraphQuery.js` implements a defensive `probeTeamworkGraph()` wrapper (`api.asUser().requestTeamworkGraph`), which degrades gracefully if `read:graph:jira` scopes or persisted query keys are not provisioned on the site.

9. **Product Event Trigger Latency**:
   - Jira and Confluence product triggers are delivered asynchronously by Atlassian (typically a few seconds to ~3 minutes). Manual recording in the Issue Panel and Rovo actions are immediate.

10. **English-Only Heuristic Detection & Proper-Noun Proposals**:
    - `src/core/detect.js` heuristic cue phrases are English-only.
    - A conversational cue (e.g., `"We decided to..."`) paired with a capitalized product name and no other structural signal can still produce a `proposed` decision; however, `proposed` decisions are never pushed into Teamwork Graph (`GRAPH_STATUSES` only allows `accepted`, `superseded`, `reversed`).

11. **`@forge/kvs` List Query Limit (`<= 100`) & Scan Cap (`maxItems = 500`)**:
    - Atlassian's KVS API rejects list queries with `limit > 100` (`LIST_QUERY_LIMIT_EXCEEDED`). All store queries (`src/store/conflicts.js`, `src/store/decisions.js`, `src/store/dismissals.js`) stay at `.limit(100)` with cursor pagination where needed.
    - `listAllDecisionsWithMeta` / `adminResolver` / `reconcileScheduled` scan up to 500 decisions to fit within Forge execution budgets; when hit, `decisionsTruncated: true` is logged (`store.decisions.truncated`) and surfaced in **Precedent settings**.

12. **Sample Data Isolation**:
    - The 10 `[Sample]` decisions loaded via **Load sample data** set `sample: true` and are strictly excluded from Teamwork Graph ingestion (`isGraphEligible` returns `false`), even when `accepted` and in an allow-listed project.

13. **Tier 2 Deferred Scope**:
    - Tier 0 (`T0-1`..`T0-6`) and Tier 1 (`T1-1`..`T1-4`) are implemented. Tier 2 items (Jira dashboard gadget, Confluence "Publish as ADR", content byline, Bitbucket integration, and Teamwork Graph query consumer) remain deferred because they introduce new manifest scopes/modules requiring reinstall and admin re-consent.

14. **Free Marketplace Listing & Single-App Jira Installation**:
    - Atlassian Marketplace rejects `app.compatibility` with `required: true` on Free listings (`Required products can only be specified for PAID_VIA_ATLASSIAN apps`), and Forge forbids removing `compatibility` once deployed on an app ID. To keep Precedent **Free** for Marketplace and judges with zero billing/tax barriers, `782594c7-d764-48d6-b4db-98d099f8a1ff` (`Precedent`) omits `app.compatibility`. Install on **Jira Cloud only** so every module shares one KVS store, one **Decision Historian** agent, and one MCP endpoint.
