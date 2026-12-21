/**
 * @fileoverview Ten generic engineering decisions loaded on demand for first-run demos.
 * Every record sets `sample: true` and prefixes its title with `[Sample] `.
 * Sample records are never eligible for Teamwork Graph ingestion.
 */

export const SAMPLE_DECISION_TEMPLATES = [
  {
    key: 'db-postgres',
    title: '[Sample] Use Postgres, not DynamoDB, for primary transactional storage',
    summary:
      'Use Postgres instead of DynamoDB for the core ledger and transactional tables to guarantee ACID invariants.',
    rationale: 'Multi-row balance updates require serializable transactions and relational joins.',
    status: 'accepted',
    keywords: ['postgres', 'dynamodb', 'database', 'ledger', 'transactions'],
  },
  {
    key: 'auth-oidc',
    title: '[Sample] Standardize on OIDC SSO instead of custom JWT authentication',
    summary:
      'Use a managed OIDC identity provider (Auth0) rather than building a custom JWT issuer and refresh service.',
    rationale: 'Reduces security maintenance surface and speeds up SOC2 compliance.',
    status: 'accepted',
    keywords: ['auth0', 'oidc', 'sso', 'jwt', 'authentication'],
  },
  {
    key: 'async-queue',
    title: '[Sample] Use managed async queues for background jobs',
    summary:
      'Run webhook processing and retries on managed async event queues instead of a bespoke cron worker scheduler.',
    rationale: 'Built-in backoff, dead-letter visibility, and lower operational overhead.',
    status: 'accepted',
    keywords: ['queue', 'events', 'async', 'jobs', 'scheduler'],
  },
  {
    key: 'api-versioning',
    title: '[Sample] Require REST JSON v2 and deprecate legacy XML v1',
    summary:
      'Expose new partner endpoints on versioned REST JSON v2 routes and sunset legacy XML v1 contracts.',
    rationale: 'Simplifies schema validation, client SDK generation, and error consistency.',
    status: 'accepted',
    keywords: ['rest', 'json', 'v2', 'xml', 'v1', 'versioning'],
  },
  {
    key: 'feature-flags',
    title: '[Sample] Gate incremental rollouts behind server-side feature flags',
    summary:
      'Ship incomplete user-facing changes behind default-off flags rather than long-lived release branches.',
    rationale: 'Keeps trunk deployable and allows instant rollback without redeployment.',
    status: 'accepted',
    keywords: ['feature', 'flags', 'rollout', 'trunk', 'release'],
  },
  {
    key: 'structured-logging',
    title: '[Sample] Emit structured JSON logs with automatic PII redaction',
    summary:
      'Emit single-line JSON log events containing event name, latency, and outcome while redacting emails and tokens.',
    rationale: 'Makes incident filtering predictable without leaking customer data.',
    status: 'accepted',
    keywords: ['logging', 'json', 'pii', 'redaction', 'observability'],
  },
  {
    key: 'ci-checks',
    title: '[Sample] Require automated lint and unit tests on every pull request',
    summary:
      'Block merges to main unless ESLint and the unit test suite pass cleanly in CI.',
    rationale: 'Catches regressions early without relying on manual checklist reviews.',
    status: 'accepted',
    keywords: ['ci', 'lint', 'tests', 'pull-request', 'merge'],
  },
  {
    key: 'redis-caching',
    title: '[Sample] Use Redis for short-lived read caching and idempotency keys',
    summary:
      'Cache hot read lookups and store 24-hour webhook deduplication keys in Redis instead of polling the primary DB.',
    rationale: 'Absorbs traffic bursts and prevents duplicate side effects on webhook retries.',
    status: 'accepted',
    keywords: ['redis', 'caching', 'cache', 'idempotency', 'webhook'],
  },
  {
    key: 'bounded-retries',
    title: '[Sample] Cap transient retries with exponential backoff and jitter',
    summary:
      'Retry only 429 and 5xx failures up to 3 attempts using exponential backoff; fail fast on 4xx client errors.',
    rationale: 'Prevents retry storms while recovering cleanly from brief downstream blips.',
    status: 'proposed',
    keywords: ['retries', 'backoff', 'jitter', 'resilience', 'timeout'],
  },
  {
    key: 'monorepo-layout',
    title: '[Sample] Keep shared core modules in a single repository',
    summary:
      'Maintain backend handlers, pure domain logic, and UI components in one repo instead of splitting multi-repo packages.',
    rationale: 'Atomic refactors and single CI check across schema changes.',
    status: 'proposed',
    keywords: ['monorepo', 'polyrepo', 'repository', 'modules', 'packages'],
  },
];

/**
 * Builds normalized input payloads for `createOrMergeDecision` scoped to `projectKey`.
 *
 * @param {string} projectKey
 */
export function buildSampleDecisionInputs(projectKey) {
  const normalizedProject = String(projectKey || '').trim().toUpperCase();
  return SAMPLE_DECISION_TEMPLATES.map((tpl) => ({
    title: tpl.title,
    summary: tpl.summary,
    rationale: tpl.rationale,
    status: tpl.status,
    decidedBy: [],
    source: {
      type: 'manual',
      url: '',
    },
    scope: {
      projectKey: normalizedProject,
      components: [],
      labels: ['sample'],
      keywords: tpl.keywords,
    },
    relatedIssueKeys: [],
    confidence: 1,
    detection: 'manual',
    sample: true,
  }));
}
