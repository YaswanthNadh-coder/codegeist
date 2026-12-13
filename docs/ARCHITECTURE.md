# Precedent Architecture

Precedent is a 100% Forge-hosted ("Runs on Atlassian") decision memory system with zero external hosting and zero external egress (`permissions.external` is absent).

```
Jira / Confluence Events ──► Triggers ──► Allow-List Gate ──► Heuristic Detector (core/detect.js)
                                 │                                    │
                                 ▼                                    ▼
                     Conflict Check (core/conflicts.js)       Forge KVS (store/decisions.js)
                                 │                                    │
                                 ▼                                    ▼ (async queue)
                      Issue Panel / Auto-Comment          graphIngestConsumer ──► Teamwork Graph
                                                                      ▲               │
Rovo Agent ("Decision Historian") ──► actions ──► core/ + store/ ─────┘               ▼
External AI Agents (Claude Code / Cursor) ──► rovo:mcp ──► actions             Rovo Search / Chat
```

## Layers
- **`src/core/`**: Pure business logic (`detect.js`, `similarity.js`, `conflicts.js`, `decisionModel.js`, `sanitize.js`, `briefing.js`, `permissions.js`, `config.js`).
- **`src/store/`**: Forge KVS persistence (`decisions.js`, `dismissals.js`, `seq.js`, `ingestState.js`).
- **`src/integrations/`**: Atlassian product REST clients (`jira.js`, `confluence.js`), Teamwork Graph object mapper/ingestor (`graph.js`), and optional TWG GraphQL probe (`teamworkGraphQuery.js`).
- **`src/handlers/`**:
  - `triggers/`: `jiraCommentCreated.js`, `jiraIssueChanged.js`, `confluencePageChanged.js`, `confluenceCommentCreated.js`
  - `actions/`: 8 shared Forge actions powering both `rovo:agent` and `rovo:mcp`
  - `resolvers/`: `issuePanelResolver.js`, `globalPageResolver.js`, `adminResolver.js`
  - `graph/`: `onConnectionChange.js`
  - `async/`: `enqueueIngest.js`, `graphIngestConsumer.js`, `reconcileScheduled.js`
- **`src/frontend/`**: Native UI Kit (`@forge/react`) Issue Panel, Global Decision Ledger, and Admin Settings pages.
