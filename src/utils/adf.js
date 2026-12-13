/**
 * @fileoverview Utilities for Atlassian Document Format (ADF), Confluence storage XHTML,
 * and issue-key extraction.
 */

const ISSUE_KEY_REGEX = /\b([A-Z][A-Z0-9_]{1,19}-\d+)\b/g;

/**
 * Extracts unique Jira issue keys (e.g. PAY-123) from plain text.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function extractIssueKeys(text) {
  if (!text || typeof text !== 'string') return [];
  const matches = text.match(ISSUE_KEY_REGEX);
  if (!matches) return [];
  return [...new Set(matches)];
}

/**
 * Recursively converts an Atlassian Document Format (ADF) node or string into plain text.
 * Preserves line breaks across paragraphs, headings, list items, panels, and table rows.
 *
 * @param {unknown} node
 * @returns {string}
 */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(adfToText).filter(Boolean).join('\n');
  }
  if (typeof node !== 'object') return '';

  const type = /** @type {{ type?: string }} */ (node).type;
  const text = /** @type {{ text?: string }} */ (node).text;
  const attrs = /** @type {{ attrs?: Record<string, unknown> }} */ (node).attrs;
  const content = /** @type {{ content?: unknown[] }} */ (node).content;

  if (type === 'text') {
    return typeof text === 'string' ? text : '';
  }
  if (type === 'hardBreak') {
    return '\n';
  }
  if (type === 'mention') {
    const mentionText = typeof attrs?.text === 'string' ? attrs.text : '';
    return mentionText || '@user';
  }
  if (type === 'emoji') {
    return typeof attrs?.shortName === 'string' ? attrs.shortName : '';
  }
  if (type === 'status') {
    return typeof attrs?.text === 'string' ? `[${attrs.text}]` : '';
  }
  if (type === 'inlineCard' || type === 'blockCard') {
    return typeof attrs?.url === 'string' ? attrs.url : '';
  }

  const children = Array.isArray(content) ? content : [];

  if (type === 'paragraph' || type === 'heading' || type === 'codeBlock') {
    const inline = children.map(adfToText).join('');
    return inline.trim();
  }
  if (type === 'listItem') {
    const itemText = children.map(adfToText).filter(Boolean).join(' ').trim();
    return itemText ? `- ${itemText}` : '';
  }
  if (type === 'tableRow') {
    return children.map(adfToText).filter(Boolean).join(' | ');
  }
  if (type === 'tableCell' || type === 'tableHeader') {
    return children.map(adfToText).filter(Boolean).join(' ').trim();
  }

  return children
    .map(adfToText)
    .filter(Boolean)
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Converts Confluence storage format (XHTML) into readable plain text,
 * extracting Jira macro issue keys where present.
 *
 * @param {string} storage
 * @returns {string}
 */
export function confluenceStorageToText(storage) {
  if (!storage || typeof storage !== 'string') return '';

  let text = storage;

  // Preserve Jira issue macro keys as inline text
  text = text.replace(
    /<ac:structured-macro[^>]*ac:name=["']jira["'][^>]*>[\s\S]*?<ac:parameter[^>]*ac:name=["']key["'][^>]*>([^<]+)<\/ac:parameter>[\s\S]*?<\/ac:structured-macro>/gi,
    (_m, key) => ` ${key.trim()} `
  );

  // Add newlines around block elements
  text = text.replace(/<\/(p|h[1-6]|li|tr|div|blockquote|pre)>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<li[^>]*>/gi, '- ');
  text = text.replace(/<\/t[dh]>/gi, ' | ');

  // Strip remaining XML/HTML tags
  text = text.replace(/<[^>]+>/g, ' ');

  // Decode common HTML entities
  text = text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");

  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * Wraps plain text into a minimal Atlassian Document Format (ADF) v1 document
 * suitable for Jira Cloud REST API v3 comments.
 *
 * @param {string} text
 * @returns {{ type: 'doc', version: 1, content: Array<Record<string, unknown>> }}
 */
export function textToAdf(text) {
  const lines = String(text || '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const paragraphs = (lines.length ? lines : ['']).map((line) => ({
    type: 'paragraph',
    content: line ? [{ type: 'text', text: line }] : [],
  }));

  return {
    type: 'doc',
    version: 1,
    content: paragraphs,
  };
}
