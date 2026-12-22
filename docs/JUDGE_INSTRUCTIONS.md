# Judge Instructions

## 1. Installation
- **Forge Installation Link**: https://developer.atlassian.com/console/install/782594c7-d764-48d6-b4db-98d099f8a1ff?signature=AYABeP1H2DPr2AvfBvdKLe870a0AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBgb9Gk5aGrNTNIsLpHU5ixQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDLDJgUBYaugLBUbuAAIBEIA77wi4DJVTGK%2FU2FdShtMR%2Bvqxni4S8OuttHfUfxJ7AdlQotVp56UhqrDZetcyViFYZfqzyJ3KCZa%2BjGQAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgE777NFbzbbYYzFlZlF9xDRAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMVgkY1VzL1O1mbhU4AgEQgDs%2BOO7jGURifDkh7NjFG001csh%2BxT05B8gzYAl18jBqJOYor9YfPYTtA2s%2BXG0VyYM5z4UC1hdrikySEQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAd5S6ocdzQ940yw9f0zXxSUAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzEYH82RQKaIW%2BzKXcCARCAO3%2BqQkt639CwGj0b1JoSxyZyLdAVyZmZQeTTcGkSaIRwAg9Xv8sLuGfV%2F3CI3pnp14v2GxejNX70prWeAgAAAAAMAAAQAAAAAAAAAAAAAAAAAGl6SMa%2FBXujNFJDzvUEWhX%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIUpk1dw19VH6q5Qn5%2BRvRUyfpOOlmAIi%2B76Dy%2FuJb38dT6JqWedOe1d0AfR3aEJVPeE0XROrcnAirPU56EMeFmjrc%3D&product=jira
- Install Precedent onto a **Rovo-enabled** **Jira Cloud** site *(install on **Jira only** so all modules share one KVS store, one **Decision Historian** agent, and one MCP endpoint — see [KNOWN_LIMITS.md](KNOWN_LIMITS.md))*.
  - *Important*: Standard **Jira Free** plans do **not** include Rovo Chat or Rovo Agents. Use a Standard/Premium/Enterprise site (or trial), or provision a free 90-day demo site via `forge site provision` + `forge install --demo-site`.

## 2. Required Admin Setup (2 minutes)
1. Open Jira **Settings (gear) → Marketplace apps → Precedent settings** (`jira:adminPage`). *(Note: Forge admin pages appear under **Marketplace apps**, not **Jira apps**.)*
2. Select your demo Jira project (e.g., `PAY`) under **Allow-listed Jira projects** (and Confluence space under **Allow-listed Confluence spaces** if testing Confluence).
   - *Note*: Zero projects are allow-listed by default to prevent unintended data capture or Teamwork Graph exposure.
3. Keep **Sync accepted decisions to Teamwork Graph** enabled and click **Save settings**. Reload once to confirm persistence.
4. *(For Teamwork Graph)* Open **[admin.atlassian.com](https://admin.atlassian.com)** → select your site → **Site settings → Connected apps** → expand **Precedent** → **View app details** → **Connections** tab → under **Teamwork Graph connectors**, click **Connect** next to **Precedent Decisions** → **Install**. Then click **Run backfill now** in **Precedent settings** if decisions already exist.
5. *(For External MCP Clients)* On the same **View app details** screen, open the **Details** tab → under **TOOLS**, click **Enable tools** (**Expose tools to MCP-compatible apps**).

## 3. Connect an External MCP Client
Endpoint: `https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff` (also printed by `node scripts/print-client-config.mjs` and shown in **Precedent settings**).

- **MCP Inspector (zero extra accounts needed)**:
  1. Run `npx @modelcontextprotocol/inspector`.
  2. Set **Transport Type** to `Streamable HTTP` and **URL** to the endpoint above.
  3. Toggle **Connect** on, complete Atlassian OAuth 2.1 consent for your site, then open **Tools** (lists all 6 tools; dev deployments append `_development`).
- **VS Code**: Press `Ctrl+Shift+P` → **`MCP: Add Server...`** → **HTTP** → paste the endpoint above → complete OAuth consent.
- **Claude Code CLI**:
  ```bash
  claude mcp add --transport http precedent https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff
  ```
- **Cursor (`.cursor/mcp.json`)**:
  ```json
  {
    "mcpServers": {
      "precedent": {
        "url": "https://mcp.atlassian.com/forge/782594c7-d764-48d6-b4db-98d099f8a1ff"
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
