# Judge Instructions

## 1. Installation
- **Forge Installation Link**: `<PASTE_FORGE_SHARING_LINK_HERE>`
- Install Precedent onto a Jira Cloud (and optionally Confluence Cloud) site with Rovo enabled.

## 2. Required Admin Setup (2 minutes)
1. Open **Jira Administration → Apps → Precedent settings** (`jira:adminPage`).
2. Select your demo Jira project (e.g., `PAY`) under **Allow-listed Jira projects** (and Confluence space under **Allow-listed Confluence spaces** if testing Confluence).
   - *Note*: By default, zero projects are allow-listed to prevent unintended data capture or Teamwork Graph exposure.
3. Keep **Ingest allow-listed decisions into Teamwork Graph** enabled and click **Save settings**.
4. *(For Teamwork Graph)* In **Atlassian Administration → Apps → Sites → `<your-site>` → Connected apps / Teamwork Graph**, activate the **Precedent Decisions** connector (or click **Run backfill now** in Precedent settings afterward).
5. *(For External MCP Clients)* In **Atlassian Administration → Apps → Sites → `<your-site>` → Connected apps → Precedent**, toggle **External MCP client access** ON.

## 3. Connect an External MCP Client (Claude Code / Cursor)
Run `node scripts/print-client-config.mjs` (or copy straight from **Precedent settings**) for the endpoint `https://mcp.atlassian.com/forge/87057632-0302-408b-841f-8cbf6a6a4ecb`.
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
Complete the Atlassian OAuth 2.1 consent prompt when connecting.

## 4. Test Scenarios

### Expected Conflict Scenarios (3)
1. Create or open a Jira issue with summary `"Create DynamoDB table for ledger transaction items"` after recording `"We decided to use Postgres, not DynamoDB, because we need ACID transactions"` → Issue Panel displays a **Possible conflict** banner citing the Postgres decision.
2. Create an issue `"Implement custom JWT authentication service"` after recording `"Decision: Go with Auth0 OIDC SSO instead of building custom JWT authentication"` → Issue Panel displays a **Possible conflict** banner.
3. Create an issue `"Revert order IDs back to sequential integers"` after recording `"Outcome: Use ULIDs instead of auto-increment integers for public order IDs"` → Clicking **Dismiss** suppresses that banner permanently for the issue; clicking **Confirm conflict** marks the decision `reversed`.

### 5 Test Prompts for Rovo Agent ("Decision Historian")
1. `"Why did we choose Postgres instead of DynamoDB?"`
2. `"Brief me on PAY-13 before I start coding."`
3. `"Does PAY-13 conflict with any earlier architecture decisions?"`
4. `"Who should I ask about authentication and SSO decisions?"`
5. `"Record a decision on PAY-1: Use Stripe Billing over Chargebee to minimize PCI scope."`

## 5. Known Limits
See [KNOWN_LIMITS.md](KNOWN_LIMITS.md) for product trigger latency (~seconds to 3 min), CLI Node version notes, and `replicatesPermissions: false` allow-list guardrails.
