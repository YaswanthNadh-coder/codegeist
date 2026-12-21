# Judge Instructions

## 1. Installation
- **Forge Installation Link**: https://developer.atlassian.com/console/install/87057632-0302-408b-841f-8cbf6a6a4ecb?signature=AYABeICeRay6faUzcyTvCoCi3zQAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBnE6NFW3OKv%2FMjcMs9lP0EAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOCPavY1rxt3KqbShwIBEIA7YfOFpCfr3jC3AAWsk3vcGISRJppzjFqibp4IeMiS4nNa7YECYrzTCQSFK2P0RGC%2BtpdrewCCNOEeXM4AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHLwl2ASsMgrSy%2FBGywKDxjAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMg25rwSUzSn34ZLHKAgEQgDtI%2BWdJDv5brei4ci8zApQ6ThRD0dMHsbvLsdAy1LAVjhDDCYpbWYDcVV9F5mRX5Zzhd2aLRPxTg9pRwQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAeEansp1eS%2F70EHTZyoCQjgAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAy1ab07XG4lPLEg2zUCARCAOx7bE4wpEmdMbKxLEPnSPm4emhbCz9URHFcjYgemxVSiZNbVrug%2BxAD1mZ5sAdxLTFlB42DLyePqBKEwAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIIV4qflBQKTFr5wS%2B5J39L%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLPsRsmlGU0SfXdho4TgXTMfLP%2BwTzTPqFf7OFE3YqhPTE9sYHIEqxCMCbNTXUw0rxg49qWWg%2FTNtVKcmKIoG%2FT0X0%3D&product=jira&product=confluence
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
