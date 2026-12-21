# Human To-Do List (Release & Submission)

These steps require your credentials, Atlassian site administration UI, or public submission accounts and cannot be completed by the coding agent.

## Credentials / keys
1. **Atlassian API token** (`id.atlassian.com` → Security → API tokens): used for `forge login` and, only for local seed/smoke scripts, `.env` (`JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`, `CONFLUENCE_SPACE_KEY`). Never commit `.env`.
2. **`MCP_OAUTH_TOKEN`** is needed **only** for `scripts/mcp-smoke-test.mjs`; skipping it is fine if you test MCP by connecting Claude Code/Cursor through the normal OAuth consent flow.
3. **No third-party API keys are required** (no Anthropic/OpenAI keys; the Rovo agent does the reasoning; Forge LLMs stay off).

## Deploy
4. `forge deploy -e development` → `forge install --upgrade -e development` (required whenever scopes or modules change). Repeat for `-e production`; the judge install link should point at the environment you want judges to use, and storage/config are **per environment** (re-do allow-list there).
5. On the site: allow-list your project → **Save settings** → reload to confirm it persisted.

## Atlassian Administration (site admin)
6. Connect the **Precedent Decisions** connector under Teamwork Graph; then click **Run backfill now**.
7. Enable **External MCP client access** under Connected apps → Precedent.
8. Make sure Rovo is enabled so **Decision Historian** appears in Rovo → Agents.

## Public assets & links
9. Make the GitHub repo public (`https://github.com/YaswanthNadh-coder/codegeist`); verify `LICENSE` (MIT) is present; host icons at public HTTPS URLs only if the connector requires them (raw GitHub links work; local `resource:` icons are currently configured and keep zero external egress).
10. Verify Support URL (`https://github.com/YaswanthNadh-coder/codegeist/issues`), Privacy Policy URL (`https://github.com/YaswanthNadh-coder/codegeist/blob/main/docs/SECURITY_PRIVACY.md`), and Documentation URL (`https://github.com/YaswanthNadh-coder/codegeist#readme`) for the Marketplace listing.
11. Take 5–6 screenshots (Ledger with sample data, conflict banner, Review queue, Health tab, MCP in Claude Code, Rovo agent chat) into `assets/screenshots/`.

## Submission
12. Generate the installation link ("Start sharing your app" in the developer console) and paste it into `docs/JUDGE_INSTRUCTIONS.md` and `marketplace/review-ticket.md`.
13. Marketplace: create/use a Marketplace partner account, submit the listing for review, paste the listing URL or review ticket. **Start immediately**; the bonus only requires "submitted for listing".
14. Record the demo (<5 min, follow `docs/DEMO_SCRIPT.md`; show each bonus module on screen), upload to YouTube as **Public**.
15. Fill the Devpost form: category *Apps for Software Teams*; tick bonuses (Agents, MCP, Teamwork Graph, Marketplace); paste text from `docs/SUBMISSION.md`; install link; video; repo.
16. Re-read the full Devpost rules for country eligibility and whether one project can win several bonuses.
17. Run live checks L1–L7 plus:
    - (a) sample data loads and removes cleanly;
    - (b) conflict tester finds a conflict;
    - (c) Triggers table shows all four sources after you comment on a Jira issue and edit a Confluence page;
    - (d) agent in Rovo answers `"What decisions affect PAY-1?"`;
    - (e) Claude Code / Cursor calls `get-work-briefing`.
