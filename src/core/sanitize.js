/**
 * @fileoverview PII/secret redaction and safe truncation for logs and graph payloads.
 */

import { truncate, collapseWhitespace } from '../utils/text.js';

const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const BEARER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi;
const KNOWN_TOKEN_RE =
  /\b(ATATT[A-Za-z0-9\-_=]+|gh[pousr]_[A-Za-z0-9_]{12,}|xox[baprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9]{16,})\b/g;
const LONG_SECRET_HEX_RE = /\b[a-f0-9]{32,}\b/gi;
const LONG_DIGITS_RE = /\b\d{10,19}\b/g;
const URL_TOKEN_PARAM_RE = /([?&](?:token|key|secret|auth|password|sig|signature)=)[^&\s]+/gi;

/**
 * Redacts PII (emails, long numeric identifiers) and secret/token patterns from text,
 * then collapses whitespace and truncates to `maxLength`.
 *
 * @param {string | null | undefined} text
 * @param {number} [maxLength=500]
 * @returns {string}
 */
export function sanitizeText(text, maxLength = 500) {
  if (typeof text !== 'string' || !text) return '';

  let clean = text
    .replace(EMAIL_RE, '[redacted-email]')
    .replace(BEARER_RE, '$1 [redacted-token]')
    .replace(KNOWN_TOKEN_RE, '[redacted-secret]')
    .replace(URL_TOKEN_PARAM_RE, '$1[redacted]')
    .replace(LONG_SECRET_HEX_RE, '[redacted-secret]')
    .replace(LONG_DIGITS_RE, '[redacted-number]');

  clean = collapseWhitespace(clean);
  return truncate(clean, maxLength);
}

/**
 * Sanitizes an arbitrary log metadata object, redacting string values and Error messages.
 *
 * @param {Record<string, unknown>} fields
 * @returns {Record<string, unknown>}
 */
export function sanitizeLogFields(fields = {}) {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    if (v == null) continue;
    if (typeof v === 'string') {
      out[k] = sanitizeText(v, 240);
    } else if (v instanceof Error) {
      out[k] = sanitizeText(v.message, 240);
    } else if (typeof v === 'number' || typeof v === 'boolean') {
      out[k] = v;
    } else if (Array.isArray(v)) {
      out[k] = v.slice(0, 10).map((item) => (typeof item === 'string' ? sanitizeText(item, 80) : item));
    }
  }
  return out;
}

/**
 * Produces a graph-safe projection of a Decision.
 * Deliberately omits `rationale`, `decidedBy`, raw comment bodies, and PII.
 *
 * @param {{
 *   id: string,
 *   seq: number,
 *   title: string,
 *   summary: string,
 *   status: string,
 *   decidedAt: string,
 *   updatedAt?: string,
 *   createdAt?: string,
 *   source?: { url?: string, issueKey?: string },
 *   scope?: { projectKey?: string },
 *   relatedIssueKeys?: string[]
 * }} decision
 * @returns {{
 *   id: string,
 *   seq: number,
 *   title: string,
 *   summary: string,
 *   status: string,
 *   projectKey: string,
 *   url: string,
 *   relatedIssueKeys: string[],
 *   createdAt: string,
 *   updatedAt: string
 * }}
 */
export function sanitizeDecisionForGraph(decision) {
  const title = sanitizeText(decision.title, 120);
  const summary = sanitizeText(decision.summary, 480);
  const projectKey = decision.scope?.projectKey || '';
  const related = new Set(decision.relatedIssueKeys || []);
  if (decision.source?.issueKey) {
    related.add(decision.source.issueKey);
  }

  return {
    id: decision.id,
    seq: decision.seq,
    title,
    summary,
    status: decision.status,
    projectKey,
    url: decision.source?.url || '',
    relatedIssueKeys: [...related].slice(0, 50),
    createdAt: decision.createdAt || decision.decidedAt,
    updatedAt: decision.updatedAt || decision.decidedAt,
  };
}
