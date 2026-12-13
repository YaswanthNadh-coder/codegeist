# AGENTS.md — Precedent Coding Agent Rules & Cheat-Sheet

## Operating Rules (Non-Negotiable)
1. **Verify APIs & manifest shapes** against Atlassian docs / Forge schema before relying on assumptions. Record verified findings in `docs/VERIFIED_APIS.md`.
2. **Run `npx forge lint`** after every `manifest.yml` change. Commit after every working step.
3. **No external hosting, no egress, no secrets in the repo.** Everything runs on Forge ("Runs on Atlassian"). Keep `permissions.external` absent unless explicitly approved.
4. **Plain JavaScript (ESM) + JSDoc.** No TypeScript build tooling.
5. **Prefer UI Kit (`@forge/react`)** over Custom UI.
6. **Degrade gracefully** on Preview/EAP features and note gaps in `docs/KNOWN_LIMITS.md`. Never fake data in production code paths. Demo data lives only in `scripts/`.
7. **Autonomous decisions:** Record architectural/design choices in `docs/DECISIONS.md`. Only ask the human for items in Section 14 (dev site, `forge login`, `forge register`, hosted icon URLs, Rovo/MCP admin toggles, Marketplace, YouTube/Devpost).

## Commands Cheat-Sheet
- `npm test` — Run Vitest unit suite
- `npm run lint` — Run ESLint across `src/`, `test/`, `scripts/`
- `npx forge lint` — Validate `manifest.yml` and Forge module wiring
- `npm run check` — Run lint + unit tests
- `node scripts/print-client-config.mjs` — Print MCP endpoint URL and client config snippets
- `node scripts/seed-demo.mjs` — Seed demo Jira project & Confluence pages (requires `.env`)
- `node scripts/reset-demo.mjs` — Clean up demo issues/pages created by `seed-demo.mjs`
