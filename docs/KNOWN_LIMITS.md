# Known Limits & Platform Caveats

1. **Local Node.js vs `@forge/cli@16.1.0` Engine Check**:
   - `@forge/cli@16.1.0` requires Node `^22.23.4 || ^24.22.1 || >=26.12.1`. On environments running Node `v24.13.0` (such as the initial build machine), `npx forge lint` exits immediately on the Node version check.
   - **Mitigation**: `test/unit/manifestWiring.test.js` runs `@forge/manifest`'s official `validate(false, 'manifest.yml')` schema/resource/skill validator directly inside `npm test`. Run `forge lint` and `forge deploy` from Node `>=24.22.1` or `22.23.4+`.

2. **`app.rovo` Manifest Metadata Block**:
   - Atlassian docs specify `app.rovo` (`tag` <=8 chars, `description` <=100 chars, `keywords` combined <=50 chars) as required for `rovo:mcp`/`rovo:skill` starting 5 Jan 2027.
   - `@forge/manifest@13.10.0`'s bundled `AppSchema` (`additionalProperties: false`) does not yet define `rovo`. Adding `app.rovo` now fails local schema validation. Upgrade `@forge/cli` / `@forge/manifest` before 5 Jan 2027 and add:
     ```yaml
     app:
       rovo:
         tag: preced
         description: Decision memory, briefings, and conflict warnings for teams.
         keywords: [decisions, adr, context]
     ```

3. **Teamwork Graph Permission Model (`replicatesPermissions: false`)**:
   - Decisions ingested into Teamwork Graph use `ATLASSIAN_WORKSPACE` visibility. To prevent permission leakage from restricted projects, **zero projects/spaces are enabled by default**, admins must explicitly allow-list projects/spaces in **Precedent settings**, `rationale` is never sent to the graph, and text is sanitized by `src/core/sanitize.js`.

4. **Graph Connector Icons**:
   - Currently `manifest.yml` references local SVGs (`resource:app-icons;icon-light.svg` / `icon-dark.svg`), which passes `@forge/manifest.validate()`. If the Atlassian Administration UI or Marketplace requires public HTTPS PNG URLs on your tenant, host `assets/icon-light.png` and `assets/icon-dark.png` over HTTPS and update `graph:connector.icons`.

5. **Confluence Triggers & `ignoreSelf`**:
   - Forge manifest validation forbids `filter.ignoreSelf` on Confluence triggers. `confluencePageChanged` and `confluenceCommentCreated` check `event?.selfGenerated` in runtime code instead.

6. **Teamwork Graph Query Consumption (P2)**:
   - `src/integrations/teamworkGraphQuery.js` implements a defensive `probeTeamworkGraph()` wrapper (`api.asUser().requestTeamworkGraph`), which degrades gracefully if `read:graph:jira` scopes or persisted query keys are not provisioned on the site.

7. **Product Event Trigger Latency**:
   - Jira and Confluence product triggers are delivered asynchronously by Atlassian (typically a few seconds to ~3 minutes). Manual recording in the Issue Panel and Rovo actions are immediate.

8. **English-Only Heuristic Detection & Proper-Noun Proposals**:
   - `src/core/detect.js` heuristic cue phrases are English-only.
   - A conversational cue (e.g., `"We decided to..."`) paired with a capitalized product name and no other structural signal can still produce a `proposed` decision; however, `proposed` decisions are never pushed into Teamwork Graph (`GRAPH_STATUSES` only allows `accepted`, `superseded`, `reversed`).

9. **KVS Prefix Scan Cap (`maxItems = 500`)**:
   - `listAllDecisionsWithMeta` / `adminResolver` / `reconcileScheduled` scan up to 500 decisions via KVS prefix query to fit within Forge function execution budgets. When the cap is reached, `decisionsTruncated: true` is logged (`store.decisions.truncated`) and surfaced in **Precedent settings**.
