import fs from 'node:fs';
import path from 'node:path';

function loadDotEnv() {
  const envPath = path.resolve(import.meta.dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv();

const BASE_URL = (process.env.JIRA_BASE_URL || '').replace(/\/$/, '');
const EMAIL = process.env.JIRA_EMAIL || '';
const TOKEN = process.env.JIRA_API_TOKEN || '';
const PROJECT_KEY = (process.env.JIRA_PROJECT_KEY || 'PAY').toUpperCase();
const SPACE_KEY = (process.env.CONFLUENCE_SPACE_KEY || PROJECT_KEY).toUpperCase();

if (!BASE_URL || !EMAIL || !TOKEN) {
  console.error('Missing JIRA_BASE_URL, JIRA_EMAIL, or JIRA_API_TOKEN in .env');
  process.exit(1);
}

const AUTH_HEADER = `Basic ${Buffer.from(`${EMAIL}:${TOKEN}`).toString('base64')}`;

const DEMO_PAGE_TITLES = new Set([
  'ADR-001: Ledger Database Selection (Postgres vs DynamoDB)',
  'ADR-002: Identity & Enterprise SSO via Auth0 OIDC',
  'Payments Architecture Notes — Dec 2026',
]);

async function apiFetch(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers: {
      Authorization: AUTH_HEADER,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, data: text ? JSON.parse(text) : null };
}

async function resetIssues() {
  const res = await apiFetch('/rest/api/3/search/jql', {
    method: 'POST',
    body: JSON.stringify({
      jql: `project = ${PROJECT_KEY} AND labels = "precedent-demo"`,
      maxResults: 100,
      fields: ['summary'],
    }),
  });
  const issues = res.data?.issues || [];
  for (const issue of issues) {
    const del = await apiFetch(`/rest/api/3/issue/${issue.key}`, { method: 'DELETE' });
    if (del.ok) {
      console.log(`Deleted Jira issue ${issue.key}`);
    } else {
      console.warn(`Failed deleting ${issue.key}: ${del.status}`);
    }
  }
}

async function resetConfluence() {
  const spaceRes = await apiFetch(`/wiki/api/v2/spaces?keys=${SPACE_KEY}`);
  const space = spaceRes.data?.results?.[0];
  if (!space?.id) return;

  const pagesRes = await apiFetch(`/wiki/api/v2/spaces/${space.id}/pages?limit=100`);
  for (const page of pagesRes.data?.results || []) {
    if (!DEMO_PAGE_TITLES.has(page.title)) continue;
    const del = await apiFetch(`/wiki/api/v2/pages/${page.id}`, { method: 'DELETE' });
    if (del.ok) {
      console.log(`Deleted Confluence page: ${page.title}`);
    } else {
      console.warn(`Failed deleting page ${page.id}: ${del.status}`);
    }
  }
}

async function main() {
  await resetIssues();
  await resetConfluence();
  console.log('Demo reset complete.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
