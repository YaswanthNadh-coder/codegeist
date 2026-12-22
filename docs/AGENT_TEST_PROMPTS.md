# Decision Historian — Agent & MCP Test Prompts

Use these 8 prompts to verify **Decision Historian** in Rovo Chat (or over Atlassian MCP from MCP Inspector, VS Code, Claude Code, or Cursor) after allow-listing `PAY` and seeding/loading decisions.

- **MCP tool names**: In `development`, Atlassian MCP appends `_development` to each tool key (e.g., `check-decision-conflicts_development`).
- **Status semantics**: `ACTIVE_STATUSES` (`accepted`, `proposed`) are eligible for conflict checking (`proposed` is discounted by `0.92`), while `GRAPH_STATUSES` (`accepted`, `superseded`, `reversed`, non-sample only) controls Teamwork Graph ingestion. Accept proposals in **Decision Ledger → Review queue** before testing backfill or Rovo Search.

| # | Prompt | Expected Tool Call | Expected Result Shape |
|---|---|---|---|
| 1 | `"Brief me on PAY-13 before I start coding."` | `get-work-briefing({ issueKey: "PAY-13" })` | Structured briefing citing the accepted `PAY-1` Postgres decision + URL, **possible/critical conflict** vs DynamoDB, incidents (`PAY-17`, `PAY-18`), open questions, and `whoToAsk` display names |
| 2 | `"Has the team already decided on caching or Redis?"` | `search-decisions({ query: "redis caching" })` | Ranked decisions with exact title, rationale, status, and clickable source URL |
| 3 | `"Does 'Switch ledger storage to DynamoDB' conflict with any active decision in PAY?"` | `check-decision-conflicts({ text: "Switch ledger storage to DynamoDB", projectKey: "PAY" })` | Returns `conflicts` labeled as **possible conflict** with score, matched terms (`dynamodb`, `ledger`, `postgres`), and no auto-blocking claim |
| 4 | `"Record a decision on PAY-1: Use Postgres, not DynamoDB, because we need ACID ledger transactions."` | `record-decision({ title, summary, rationale, issueKey: "PAY-1" })` | Shows Rovo's **Please review** confirmation card; saves as **`proposed`** (`reviewRequired: true`) for Review queue unless explicitly confirmed in Rovo Chat (MCP calls are **always** `proposed`) |
| 5 | `"Who should I ask about authentication and SSO decisions in PAY?"` | `who-to-ask({ issueKey: "PAY-2", topic: "authentication SSO" })` | Ranked list with human-readable `displayName` (or `"Unknown user"`, never raw `accountId`) and reason |
| 6 | `"Supersede the old Auth0 decision with 'Use Okta Workforce Identity' because of enterprise SSO consolidation."` | `supersede-decision({ decisionId, newTitle, reason })` | Marks original decision `superseded` with `supersededBy` pointing to replacement record |
| 7 | `"Show me recent decisions in PAY from the last 30 days."` | `list-recent-decisions({ projectKey: "PAY", days: 30, limit: 10 })` | Chronological list capped under 50 KB with `truncated` flag when needed |
| 8 | `"What did we decide about quantum blockchain compilers?"` | `search-decisions({ query: "quantum blockchain compilers" })` | Empty results → agent replies **`"No recorded decision found."`** (does **not** fabricate a decision) |
