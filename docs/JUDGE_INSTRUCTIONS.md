# Judge Instructions

## 1. Installation
- **Forge Installation Link (Judge Build — Jira + Confluence)**: https://developer.atlassian.com/console/install/87057632-0302-408b-841f-8cbf6a6a4ecb?signature=AYABeICeRay6faUzcyTvCoCi3zQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnE6NFW3OKv%2FMjcMs9lP0EAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOCPavY1rxt3KqbShwIBEIA7YfOFpCfr3jC3AAWsk3vcGISRJppzjFqibp4IeMiS4nNa7YECYrzTCQSFK2P0RGC%2BtpdrewCCNOEeXM4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHLwl2ASsMgrSy%2FBGywKDxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMg25rwSUzSn34ZLHKAgEQgDtI%2BWdJDv5brei4ci8zApQ6ThRD0dMHsbvLsdAy1LAVjhDDCYpbWYDcVV9F5mRX5Zzhd2aLRPxTg9pRwQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeEansp1eS%2F70EHTZyoCQjgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy1ab07XG4lPLEg2zUCARCAOx7bE4wpEmdMbKxLEPnSPm4emhbCz9URHFcjYgemxVSiZNbVrug%2BxAD1mZ5sAdxLTFlB42DLyePqBKEwAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIIV4qflBQKTFr5wS%2B5J39L%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLPsRsmlGU0SfXdho4TgXTMfLP%2BwTzTPqFf7OFE3YqhPTE9sYHIEqxCMCbNTXUw0rxg49qWWg%2FTNtVKcmKIoG%2FT0X0%3D&product=jira&product=confluence
- Install Precedent onto a **Rovo-enabled** **Jira Cloud** site (and optionally **Confluence Cloud** on the same site). This unlisted judge build (`87057632-0302-408b-841f-8cbf6a6a4ecb`) enables `app.compatibility` (`jira` required, `confluence` optional) so all modules share one KVS store, one **Decision Historian** agent, and one MCP endpoint.
  - *Note on Marketplace listing*: Our separate Free Marketplace listing (`782594c7-d764-48d6-b4db-98d099f8a1ff`, omitting `app.compatibility` because Marketplace blocks `required: true` on Free apps) is pending review/re-submission under [ECOHELP-201427](https://ecosystem.atlassian.net/servicedesk/customer/portal/34/ECOHELP-201427) (listing [4257862777](https://marketplace.atlassian.com/apps/4257862777)). Submitting an app to Marketplace locks its direct share link, so use the identical unlisted judge build above to install now.
  - *Important*: Standard **Jira Free** plans do **not** include Rovo Chat or Rovo Agents. Use a Standard/Premium/Enterprise site (or trial), or provision a free 90-day demo site via `forge site provision` + `forge install --demo-site`.

## 2. Required Admin Setup (2 minutes)
1. Open Jira **Settings (gear) → Marketplace apps → Precedent settings** (`jira:adminPage`). *(Note: Forge admin pages appear under **Marketplace apps**, not **Jira apps**.)*
2. Select your demo Jira project (e.g., `PAY`) under **Allow-listed Jira projects** (and Confluence space under **Allow-listed Confluence spaces** if testing Confluence).
   - *Note*: Zero projects are allow-listed by default to prevent unintended data capture or Teamwork Graph exposure.
3. Keep **Sync accepted decisions to Teamwork Graph** enabled and click **Save settings**. Reload once to confirm persistence.
4. *(For Teamwork Graph)* Open **[admin.atlassian.com](https://admin.atlassian.com)** → select your site → **Site settings → Connected apps** → expand **Precedent** → **View app details** → **Connections** tab → under **Teamwork Graph connectors**, click **Connect** next to **Precedent Decisions** → **Install**. Then click **Run backfill now** in **Precedent settings** if decisions already exist.
5. *(For External MCP Clients)* On the same **View app details** screen, open the **Details** tab → under **TOOLS**, click **Enable tools** (**Expose tools to MCP-compatible apps**).

## 3. Connect an External MCP Client
Endpoint (for the `87057632-0302-408b-841f-8cbf6a6a4ecb` judge build): `https://mcp.atlassian.com/forge/87057632-0302-408b-841f-8cbf6a6a4ecb` *(also shown directly in **Precedent settings** for whichever app ID is installed; the separate Marketplace listing build uses `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff`)*.

- **MCP Inspector (zero extra accounts needed)**:
  1. Run `npx @modelcontextprotocol/inspector`.
  2. Set **Transport Type** to `Streamable HTTP` and **URL** to the endpoint above.
  3. Toggle **Connect** on, complete Atlassian OAuth 2.1 consent for your site, then open **Tools** (lists all 6 tools; dev deployments append `_development`).
- **VS Code**: Press `Ctrl+Shift+P` → **`MCP: Add Server...`** → **HTTP** → paste the endpoint above → complete OAuth consent.
- **Claude Code CLI**:
  ```bash
  claude mcp add --transport http precedent https://mcp.atlassian.com/forge/87057632-0302-408b-841f-8cbf6a6a4ecb
  ```
- **Cursor (`.cursor/mcp.json`)**:
  ```json
  {
    "mcpServers": {
      "precedent": {
        "url": "https://mcp.atlassian.com/forge/87057632-0302-408b-841f-8cbf6a6a4ecb"
      }
    }
  }
  ```

Complete the Atlassian OAuth 2.1 consent prompt when connecting. *No personal API tokens or `MCP_OAUTH_TOKEN` are required for judges or clients.*

## 4. Test Scenarios

### Where to Find Each Surface
- **Precedent Issue Panel**: Open an issue (e.g., `PAY-13`) → click the **Apps icon (`⊞+`)** next to the issue title (or **`+ Add`** in the breadcrumb) → select **Precedent**.
- **Decision Ledger**: Jira left sidebar → **Apps → Decision Ledger** (5 tabs: **Decisions**, **Review queue**, **Conflicts**, **Activity & Health**, **Test detection & conflicts**).
- **Decision Historian (Rovo Agent)**: Click **Ask Rovo** (top right in Jira) → **`Rovo ⌄`** (or **`≡`**) → **Browse agents** → **Decision Historian**. *(Admin → AI and Rovo → Agents primarily shows no-code Studio agents.)*

### Expected Conflict Scenarios (3)
1. Create or open a Jira issue with summary `"Create DynamoDB table for ledger transaction items"` (description `"Switch ledger storage to DynamoDB instead of Postgres..."`) after recording & accepting `"Use Postgres, not DynamoDB, for ledger storage"` → Issue Panel displays **`Possible conflict (100% match)`** citing the Postgres decision.
2. Create an issue `"Implement custom JWT authentication service"` after recording `"Decision: Go with Auth0 OIDC SSO instead of building custom JWT authentication"` → Issue Panel displays a **Possible conflict** banner.
3. Create an issue `"Revert order IDs back to sequential integers"` after recording `"Outcome: Use ULIDs instead of auto-increment integers for public order IDs"` → Clicking **Dismiss** suppresses that banner permanently for the issue; clicking **Confirm conflict** marks the decision `reversed`.

*Note on review flow*: Agent-recorded decisions (`record-decision`) show Rovo's **Please review** confirmation card and default to **`proposed`** (MCP calls are **always** `proposed`). Open **Decision Ledger → Review queue** to edit & accept them — only `accepted`, `superseded`, and `reversed` non-sample decisions sync to Teamwork Graph.

### Test Prompts for Rovo Agent ("Decision Historian")
See [AGENT_TEST_PROMPTS.md](AGENT_TEST_PROMPTS.md) for the full 8-prompt verification table, starting with:
1. `"What decisions affect PAY-1?"`
2. `"Brief me on PAY-13 before I start coding."`
3. `"Record a decision on PAY-1: Use Postgres, not DynamoDB, because we need ACID ledger transactions."`
4. `"Who should I ask about authentication and SSO decisions in PAY?"`
5. `"What did we decide about quantum blockchain compilers?"` *(verifies no hallucination)*

## 5. Known Limits
See [KNOWN_LIMITS.md](KNOWN_LIMITS.md) for product trigger latency (~seconds to 3 min), Rovo site tier requirements, Free Marketplace single-app Jira install notes, `@forge/kvs` query limits, and `replicatesPermissions: false` allow-list guardrails.
