# Verified APIs & Manifest Findings

Every entry below was verified directly against Atlassian developer documentation and the installed Forge SDK/manifest packages (`@forge/manifest@13.10.0`, `@forge/kvs@2.1.4`, `@forge/teamwork-graph@5.4.2`, `@forge/events@3.0.12`, `@forge/api@8.6.0`, `@forge/react@12.6.1`, `@forge/resolver@2.0.2`, `@forge/cli@16.1.0`) on **13 Dec 2026**.

## 1. Forge Runtime & CLI Version
- **Supported runtimes in `@forge/manifest@13.10.0` (`manifest-schema.json`)**: `nodejs20.x`, `nodejs22.x`, `nodejs24.x`, `nodejs26.x`. Using `nodejs22.x`.
- **`@forge/cli@16.1.0` Node engine requirement**: `^22.23.4 || ^24.22.1 || >=26.12.1`. (Local workstation currently runs `v24.13.0`, so `@forge/manifest.validate()` runs directly in Node tests while `forge` CLI commands require upgrading Node to `>=24.22.1` or `22.23.4+`.)

## 2. Product Event Triggers
- **Jira events**: `avi:jira:commented:issue`, `avi:jira:created:issue`, `avi:jira:updated:issue`. Supports `filter.ignoreSelf: true` and `filter.expression`.
- **Confluence events**: `avi:confluence:created:page`, `avi:confluence:updated:page`, `avi:confluence:created:comment`.
- **Gotcha verified by `@forge/manifest.validate()`**: `filter.ignoreSelf` works **only** with Jira triggers; declaring it on Confluence triggers fails manifest validation. Confluence handlers check `event?.selfGenerated` in JS instead.
- **Bitbucket events**: `avi:bitbucket:push:repository`, `avi:bitbucket:created:commit-comment` exist, deferred to P2 per scope priority.

## 3. Storage (`@forge/kvs@2.1.4`)
- Verified methods in `@forge/kvs/out/kvs.d.ts` and `interfaces/kvs.d.ts`:
  - `kvs.get(key)`, `kvs.set(key, value)`, `kvs.delete(key)`, `kvs.batchGet(items)`, `kvs.batchSet(items)`, `kvs.batchDelete(items)`
  - `kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(n).cursor(c).getMany()`
  - `kvs.entity(entityName)` for custom entities declared under `app.storage.entities`.
- Limits verified: key max 500 chars, value max 240 KiB, max 100 query conditions, max 20 entities / 7 indexes per entity.

## 4. `rovo:agent`, `rovo:skill`, & `action`
- `action` required properties (`manifest-schema.json`): `key`, `function`, `description` (1–255 chars), `actionVerb` (`GET` | `CREATE` | `UPDATE` | `DELETE` | `TRIGGER`).
- `ActionInput` scalar `type` enum (`CoreActionIOType`): `'boolean' | 'integer' | 'number' | 'string'` (no array type; `decidedByAccountIds` is modeled as comma-separated `string`). `required: true` on action inputs (`get-work-briefing.issueKey`, `search-decisions.query`, `record-decision.title`, `record-decision.summary`, `supersede-decision.decisionId`) passes `@forge/manifest.validate()`.
- `rovo:agent`: required `key`, `name` (<=30 chars), `prompt` (supports `resource:<resource-key>;<relative-path>`), optional `description` (<=255), `conversationStarters` (items <=85), `actions[]`, `skills[]`.
- `rovo:skill` (`manifest-schema.json`): required `key`, `source: { dir }`, optional `dependencies: { tools: [] }`.
  - **Gotcha verified by `@forge/manifest.validate()`**: `allowed-tools` in `SKILL.md` frontmatter **must be a space-delimited string**, not a YAML array, and `SKILL.md` should document every tool listed in `dependencies.tools`.
- **Function key length constraint**: `@forge/manifest` enforces **<= 23 characters** on function module keys (`confCommentCreated` instead of `confluenceCommentCreated`).

## 5. `rovo:mcp` & `app.rovo`
- `rovo:mcp` (`manifest-schema.json`): required `key`, `name` (<=30 chars), `tools` (1..50 action keys, each <64 chars).
- Endpoint format: `https://mcp.atlassian.com/forge/<appId>` (OAuth 2.1 consent, off by default until admin enables under Connected apps).
- **`app.rovo` finding**: `@forge/manifest@13.10.0` `AppSchema` has `additionalProperties: false` and does not yet include `rovo` in `AppSchema.properties`. Documented in `docs/KNOWN_LIMITS.md` so `app.rovo` (`tag` <=8 chars, `description` <=100 chars, `keywords` combined <=50 chars) can be added when Atlassian ships the schema update ahead of 5 Jan 2027 enforcement.

## 6. `graph:connector` & `@forge/teamwork-graph@5.4.2`
- `graph:connector` (`manifest-schema.json`): required `key`, `name`, `icons: { light, dark }` (accepts `resource:<key>;<file>` or HTTPS URL), `objectTypes` (includes `atlassian:document`), `datasource: { onConnectionChange: { function } }`, optional `capabilities: { replicatesPermissions, syncFidelity, supportsIncrementalSync }`.
- SDK (`@forge/teamwork-graph/out/types/objects/document.d.ts` & `common.d.ts`):
  - `graph.setObjects({ connectionId, objects, operationType })` returns `{ success, results: { accepted, rejected, validObjects } }`.
  - `graph.deleteObjectsByExternalId({ objectType: 'atlassian:document', externalIds, connectionId })` deletes objects in batches (limit **100 externalIds/request**, **500/min**; Precedent batches at <=50).
  - `atlassian:document` (`DocumentObject`): requires `schemaVersion`, `id`, `updateSequenceNumber`, `displayName`, `url`, `createdAt`, `lastUpdatedAt`, `permissions`, and `'atlassian:document': { type: { category: 'DOCUMENT', mimeType }, content: { mimeType, text }, labels }`.
  - `associations`: `{ updateSequenceNumber, lastUpdatedAt, set: [{ associationType: 'issueIdOrKeys', values: [...] }] }` (up to 500 associations).
  - `permissions` principal types: `'USER' | 'GROUP' | 'EVERYONE' | 'ATLASSIAN_WORKSPACE' | 'CONTAINER'`.
- `onConnectionChange` receives `CREATED`, `UPDATED`, `DELETED` actions. On `DELETED`, Atlassian deletes ingested graph data automatically.

## 7. Querying Teamwork Graph from Forge
- `@forge/api@8.6.0` exposes `api.asUser().requestTeamworkGraph(query, variables)` (and `@forge/bridge` exposes `requestTeamworkGraph` on frontend).
- Dynamic raw `cypherQuery` is deprecated; apps use curated GraphQL queries or pre-registered persisted queries (`customQuery(queryKey, queryParams)`), requiring `read:graph:jira` / `read:graph:confluence` scopes. Implemented optional `probeTeamworkGraph()` that degrades gracefully.

## 8. Granular & Classic OAuth Scopes + Jira/Confluence REST
- Jira REST v3 enhanced search: `POST /rest/api/3/search/jql` with JSON body `{ jql, maxResults, fields }` (returns only IDs unless `fields` is explicitly passed).
- Jira REST v3 bulk user lookup: `GET /rest/api/3/user/bulk?accountId=...` (repeated `accountId` query params; returns `{ values: [{ accountId, displayName, ... }] }`; uses `read:jira-user`).
- Scopes used: `storage:app`, `read:jira-work`, `write:jira-work` (for optional `autoCommentOnConflict`), `read:jira-user`, `read:page:confluence`, `read:comment:confluence`, `read:space:confluence`, `write:object:jira`, `read:object:jira`, `delete:object:jira`.

## 9. Async Events (`@forge/events@3.0.12`)
- `consumer` module: `{ key, queue, function }`, paired with `function` `timeoutSeconds` (1–900s).
- `Queue.push({ body })` / `Queue.push([...])`.
- Triggers return `new InvocationError({ retryAfter, retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST })` on transient 429/5xx errors.

## 10. Forge LLM Usage
- Default: **none**. All background detection uses deterministic heuristics (`src/core/detect.js`) and Rovo Agent / external MCP clients perform LLM reasoning using our structured actions.

## 11. CJS/ESM Bundler Interop & UI Kit 2 (`@forge/react@12.6.1`) Findings (21 Dec 2026)
- **Critical**: With `"type": "module"` in `package.json`, Forge's webpack bundler compiles `import Resolver from '@forge/resolver'` (`@forge/resolver@2.0.2`, CJS with `exports.default = Resolver; exports.makeResolver = makeResolver;`) into a namespace object (`resolver_out_namespaceObject`), throwing `TypeError: resolver_out_namespaceObject is not a constructor` at module load. Use the named export `makeResolver({...})` instead, and prefer named imports (`asApp`, `asUser`, `route`) from `@forge/api@8.6.0` rather than default `import api`.
- **UI Kit 2 exports**: `Grid` and `Flex` are **not** exported from `@forge/react@12.6.1` (`ui-kit-components.d.ts`), even though their prop types exist in `@atlaskit/forge-react-types`. Compose aligned layouts with `Box` + `Inline` + `Stack` + `xcss`.
- **`EmptyState` & local SVG assets**: `EmptyStateProps` in `@forge/react@12.6.1` has no `imageUrl` prop. Local SVG imports (`import emptyImg from '../assets/empty-decisions.svg'`) bundle cleanly via Forge Native UI bundler (`<Image src={emptyImg} alt="" />`) with zero external egress.
- **`route` with `URLSearchParams`**: Verified in `@forge/api/out/safeUrl.js` that `parameter instanceof URLSearchParams` serializes via `parameter.toString()` in query mode.

## 12. Phase 3 Tier 0 `[VERIFY]` Results (21 Dec 2026)
- **`getAppContext()` in `@forge/api@8.6.0`**: Verified in `node_modules/@forge/api/out/api/runtime.d.ts` — exported named function returning `appAri: AppAri`. Used in `adminResolver.getMcpInfo` with generated fallback `src/generated/appInfo.js` (`scripts/gen-app-info.mjs`, wired to `npm run predeploy`).
- **`graph:connector.icons` format**: Verified against Atlassian developer docs — both absolute HTTPS URLs and local `resource:<key>;<file>` SVG pointers are supported. Keeping `resource:app-icons;icon-light.svg` / `icon-dark.svg` (accepted by `forge lint` and `forge deploy`) preserves zero external egress / **Runs on Atlassian**.
- **`app.rovo.tag` constraints**: Verified against Atlassian developer docs — max length is **8 characters** (used as `<tag>-<skill-name>` prefix). Updated `preced` → `decision` (8/8 chars, meaningful whole word). `decision-memory` (15 chars) exceeds the limit.
- **`CodeBlockProps` in `@forge/react@12.6.1`**: Verified `text`, `language` (`'shell'`, `'json'`), `showLineNumbers`, `shouldWrapLongLines`.

## 13. Multi-App Compatibility (`app.compatibility`, 22 Dec 2026)
- Verified in `node_modules/@forge/manifest/out/schema/manifest-schema.json`: `app.compatibility` accepts `jira: { required: true }` and `confluence: { required: false }` (`additionalProperties: false`).
- **Live bug discovered on `one-atlas-f7b8c.atlassian.net`**: Without `app.compatibility`, installing Precedent separately on Jira and Confluence produced **two isolated installations with split KVS storage**, two `DEV` entries in Connected apps, two **Decision Historian** cards in Rovo, and MCP Inspector routing `check-decision-conflicts` to the empty KVS (`conflictCount: 0`) while Rovo's `get-work-briefing` returned `conflictsCount: 1`. Adding `app.compatibility` unifies Jira (required) + Confluence (optional) into a single installation sharing KVS storage.

## 14. Marketplace Free Listing Constraint on `app.compatibility` (22 Dec 2026)
- Verified during Marketplace **Create app** submission: Atlassian Marketplace rejects `app.compatibility` with `required: true` on non-`PAID_VIA_ATLASSIAN` apps (`Required products can only be specified for PAID_VIA_ATLASSIAN apps`).
- Verified in Atlassian Forge docs: once `app.compatibility` has been deployed on an app ID (`87057632-...`), it **cannot be removed** from that app ID.
- **Resolution**: Registered fresh Free Forge app ID `782594c7-d764-48d6-b4db-98d099f8a1ff` (`Precedent`) in Developer Space `YashNadh Labs` (`49d2f9a9-da3a-4eeb-85d2-c21c7ee1ce49`) without `app.compatibility`, targeting a single Free Jira Cloud installation (zero billing/tax barriers for Marketplace listing or judges).
