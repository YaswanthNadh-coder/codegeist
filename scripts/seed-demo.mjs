import fs from 'node:fs';
import path from 'node:path';

/**
 * Loads key=value pairs from `.env` at repo root into `process.env` without overwriting existing vars.
 */
function loadDotEnv() {
  const envPath = path.resolve(import.meta.dirname, '..', '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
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
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: res.ok, status: res.status, data: json };
}

function toAdf(text) {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  };
}

const DEMO_ISSUES = [
  {
    summary: 'Design payments ledger storage schema',
    description: 'Evaluate persistence options for double-entry payments ledger.',
    issueType: 'Task',
    labels: ['precedent-demo', 'architecture'],
    decisionComment:
      'We decided to use Postgres, not DynamoDB, because we need strict ACID transactions and multi-row ledger invariants.',
  },
  {
    summary: 'Select enterprise SSO & authentication architecture',
    description: 'Choose identity provider for B2B tenant login.',
    issueType: 'Task',
    labels: ['precedent-demo', 'security'],
    decisionComment:
      'Decision: Go with Auth0 OIDC SSO instead of building custom JWT authentication because it cuts SOC2 scope.',
  },
  {
    summary: 'Public order identifier format',
    description: 'Prevent sequential enumeration on public invoice/order URLs.',
    issueType: 'Task',
    labels: ['precedent-demo', 'api'],
    decisionComment:
      'Outcome: Use ULIDs instead of auto-increment integers for public order IDs to prevent volume enumeration while keeping B-tree index locality.',
  },
  {
    summary: 'Runtime payload validation library',
    description: 'Standardize request validation across billing endpoints.',
    issueType: 'Task',
    labels: ['precedent-demo', 'api'],
    decisionComment:
      '/decision Standardize on Zod for runtime payload validation across all payment API boundaries.',
  },
  {
    summary: 'Webhook deduplication and replay guard',
    description: 'Ensure Stripe/bank webhooks are processed idempotently.',
    issueType: 'Task',
    labels: ['precedent-demo', 'reliability'],
    decisionComment:
      '#decision Use Redis Streams with 24h idempotency keys for webhook deduplication and replay protection.',
  },
  {
    summary: 'Async retry mechanism for settlement jobs',
    description: 'Handle transient settlement gateway timeouts.',
    issueType: 'Task',
    labels: ['precedent-demo', 'reliability'],
    decisionComment:
      "Won't build custom retry scheduler; we'll use Forge async events queue instead because it handles backoff natively.",
  },
  {
    summary: 'Static receipt assets delivery and caching',
    description: 'Serve PDF receipts and checkout assets globally.',
    issueType: 'Task',
    labels: ['precedent-demo', 'infra'],
    decisionComment:
      'Approved: Migrate static assets to CloudFront CDN with immutable cache headers due to latency targets.',
  },
  {
    summary: 'Internal service API style review',
    description: 'Evaluate GraphQL federation vs REST JSON.',
    issueType: 'Task',
    labels: ['precedent-demo', 'architecture'],
    decisionComment:
      'Rejected: GraphQL federation for internal microservices due to operational overhead and schema drift.',
  },
  {
    summary: 'Distributed tracing pipeline for workers',
    description: 'Collect trace spans across checkout and settlement workers.',
    issueType: 'Task',
    labels: ['precedent-demo', 'observability'],
    decisionComment:
      'Final choice: Use OpenTelemetry Collector sidecars for trace ingestion across all payment workers.',
  },
  {
    summary: 'Session timeout policy for admin console',
    description: 'Set idle and absolute session lifetimes.',
    issueType: 'Task',
    labels: ['precedent-demo', 'security'],
    decisionComment:
      'Resolution: Keep session TTL at 15 minutes with refresh rotation because of SOC2 compliance.',
  },
  {
    summary: 'Billing subscription engine selection',
    description: 'Choose subscription invoicing vendor.',
    issueType: 'Task',
    labels: ['precedent-demo', 'billing'],
    decisionComment:
      "Let's go with Stripe Billing over Chargebee to minimize PCI scope and consolidate payouts.",
  },
  {
    summary: 'Deprecate legacy v1 XML partner payouts',
    description: 'Sunset XML payout format in favor of JSON v2.',
    issueType: 'Task',
    labels: ['precedent-demo', 'api'],
    decisionComment:
      'We agreed to deprecate the legacy v1 XML endpoint by Q2 and require REST JSON v2 for all partners.',
  },
  // Deliberately contradicting issues (to trigger conflict banner!)
  {
    summary: 'Create DynamoDB table for ledger transaction items',
    description:
      'Switch ledger storage to DynamoDB instead of Postgres for single-digit ms writes on settlement.',
    issueType: 'Story',
    labels: ['precedent-demo', 'database'],
  },
  {
    summary: 'Implement custom JWT authentication service',
    description:
      'Build custom JWT signing and refresh endpoints instead of Auth0 OIDC SSO to save per-MAU cost.',
    issueType: 'Story',
    labels: ['precedent-demo', 'security'],
  },
  {
    summary: 'Revert order IDs back to sequential auto-increment integers',
    description:
      'Drop ULIDs and switch back to sequential integers for public order IDs to simplify support lookups.',
    issueType: 'Story',
    labels: ['precedent-demo', 'api'],
  },
  // Prior attempts & incidents & filler issues (25 total)
  {
    summary: 'Prototype homegrown OAuth token issuer',
    description: 'Attempted custom token rotation service. Closed as Won’t Do in favor of Auth0.',
    issueType: 'Task',
    labels: ['precedent-demo', 'wont-do', 'security'],
  },
  {
    summary: 'Incident: Ledger deadlock during batch settlement',
    description: 'High severity deadlock resolved by serializable Postgres retry policy.',
    issueType: 'Bug',
    labels: ['precedent-demo', 'incident', 'sev1'],
  },
  {
    summary: 'Incident: Webhook duplicate charge spike on timeout',
    description: 'Duplicate webhook delivery caused double-credit before Redis Streams dedupe.',
    issueType: 'Bug',
    labels: ['precedent-demo', 'incident', 'sev2'],
  },
  {
    summary: 'Add invoice PDF footer alignment tests',
    description: 'Visual regression tests for downloadable PDF invoices.',
    issueType: 'Task',
    labels: ['precedent-demo', 'billing'],
  },
  {
    summary: 'Upgrade Node runtime dependencies in settlement worker',
    description: 'Routine dependency bump and security audit.',
    issueType: 'Task',
    labels: ['precedent-demo'],
  },
  {
    summary: 'Document Postgres connection pool tuning',
    description: 'Add PgBouncer sizing notes to ops runbook.',
    issueType: 'Task',
    labels: ['precedent-demo', 'database'],
  },
  {
    summary: 'Audit Stripe webhook signature verification',
    description: 'Verify constant-time HMAC comparison in checkout handler.',
    issueType: 'Task',
    labels: ['precedent-demo', 'security'],
  },
  {
    summary: 'Add OpenTelemetry baggage propagation for tenantId',
    description: 'Propagate tenant context across async event consumers.',
    issueType: 'Task',
    labels: ['precedent-demo', 'observability'],
  },
  {
    summary: 'Compare CloudFront cache hit ratios across regions',
    description: 'Benchmark CDN cache behavior for receipt downloads.',
    issueType: 'Task',
    labels: ['precedent-demo', 'infra'],
  },
  {
    summary: 'Prepare Q2 partner migration guide for REST JSON v2',
    description: 'Draft partner changelog and schema examples.',
    issueType: 'Task',
    labels: ['precedent-demo', 'api'],
  },
];

const DEMO_PAGES = [
  {
    title: 'ADR-001: Ledger Database Selection (Postgres vs DynamoDB)',
    storage:
      '<h2>Status</h2><p>Accepted</p><h2>Decision</h2><p>We decided to use Postgres, not DynamoDB, for the payments ledger.</p><h2>Rationale</h2><p>ACID transactions and multi-row balance checks are critical for financial correctness.</p>',
  },
  {
    title: 'ADR-002: Identity & Enterprise SSO via Auth0 OIDC',
    storage:
      '<h2>Status</h2><p>Accepted</p><h2>Decision</h2><p>Decision: Standardize on Auth0 OIDC SSO instead of custom JWT authentication.</p><h2>Rationale</h2><p>Reduces security surface and simplifies SOC2 audits.</p>',
  },
  {
    title: 'Payments Architecture Notes — Dec 2026',
    storage:
      '<h2>Summary</h2><p>Outcome: Use ULIDs for public order IDs and Redis Streams for webhook deduplication.</p><p>Open items: verify CloudFront cache TTLs.</p>',
  },
];

async function ensureProject() {
  const check = await apiFetch(`/rest/api/3/project/${PROJECT_KEY}`);
  if (check.ok) {
    console.log(`Project ${PROJECT_KEY} already exists.`);
    return;
  }

  const me = await apiFetch('/rest/api/3/myself');
  const leadAccountId = me.data?.accountId;
  if (!leadAccountId) {
    throw new Error('Could not resolve current user accountId to create project.');
  }

  const created = await apiFetch('/rest/api/3/project', {
    method: 'POST',
    body: JSON.stringify({
      key: PROJECT_KEY,
      name: 'Precedent Payments Demo',
      projectTypeKey: 'software',
      projectTemplateKey: 'com.pyxis.greenhopper.jira:gh-simplified-kanban-classic',
      leadAccountId,
    }),
  });
  if (!created.ok) {
    throw new Error(
      `Failed to create project ${PROJECT_KEY} (${created.status}): ${JSON.stringify(created.data)}`
    );
  }
  console.log(`Created Jira project ${PROJECT_KEY}.`);
}

async function seedIssues() {
  const existingRes = await apiFetch('/rest/api/3/search/jql', {
    method: 'POST',
    body: JSON.stringify({
      jql: `project = ${PROJECT_KEY} AND labels = "precedent-demo"`,
      maxResults: 100,
      fields: ['summary'],
    }),
  });
  const existingSummaries = new Set(
    (existingRes.data?.issues || []).map((i) => i.fields?.summary)
  );

  const metaRes = await apiFetch(`/rest/api/3/issue/createmeta/${PROJECT_KEY}/issuetypes`);
  const availableTypes = (metaRes.data?.issueTypes || []).map((t) => t.name);
  const fallbackType = availableTypes.includes('Task') ? 'Task' : availableTypes[0] || 'Task';

  let createdCount = 0;
  for (const item of DEMO_ISSUES) {
    if (existingSummaries.has(item.summary)) continue;

    const issueTypeName = availableTypes.includes(item.issueType) ? item.issueType : fallbackType;
    const res = await apiFetch('/rest/api/3/issue', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          project: { key: PROJECT_KEY },
          summary: item.summary,
          description: toAdf(item.description),
          issuetype: { name: issueTypeName },
          labels: item.labels,
        },
      }),
    });

    if (!res.ok) {
      console.warn(`Failed creating "${item.summary}": ${res.status} ${JSON.stringify(res.data)}`);
      continue;
    }

    const issueKey = res.data.key;
    createdCount += 1;
    console.log(`Created ${issueKey}: ${item.summary}`);

    if (item.decisionComment) {
      const cRes = await apiFetch(`/rest/api/3/issue/${issueKey}/comment`, {
        method: 'POST',
        body: JSON.stringify({ body: toAdf(item.decisionComment) }),
      });
      if (!cRes.ok) {
        console.warn(`  Warning: comment failed on ${issueKey}: ${cRes.status}`);
      }
    }
  }
  console.log(`Seeded ${createdCount} new demo Jira issues in ${PROJECT_KEY}.`);
}

async function seedConfluence() {
  const spaceRes = await apiFetch(`/wiki/api/v2/spaces?keys=${SPACE_KEY}`);
  const space = spaceRes.data?.results?.[0];
  if (!space?.id) {
    console.log(`Confluence space ${SPACE_KEY} not found; skipping Confluence demo pages.`);
    return;
  }

  const pagesRes = await apiFetch(`/wiki/api/v2/spaces/${space.id}/pages?limit=100`);
  const existingTitles = new Set((pagesRes.data?.results || []).map((p) => p.title));

  let createdCount = 0;
  for (const page of DEMO_PAGES) {
    if (existingTitles.has(page.title)) continue;
    const res = await apiFetch('/wiki/api/v2/pages', {
      method: 'POST',
      body: JSON.stringify({
        spaceId: space.id,
        status: 'current',
        title: page.title,
        body: {
          representation: 'storage',
          value: page.storage,
        },
      }),
    });
    if (res.ok) {
      createdCount += 1;
      console.log(`Created Confluence page: ${page.title}`);
    } else {
      console.warn(`Failed creating Confluence page "${page.title}": ${res.status}`);
    }
  }
  console.log(`Seeded ${createdCount} Confluence demo pages in ${SPACE_KEY}.`);
}

async function main() {
  await ensureProject();
  await seedIssues();
  await seedConfluence();
  console.log('\nDemo seed complete!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
