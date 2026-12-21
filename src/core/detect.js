/**
 * @fileoverview Pure deterministic heuristic decision detector and field extractor.
 * Zero Forge dependencies so it can be unit-tested cleanly.
 */

import { extractIssueKeys } from '../utils/adf.js';
import { collapseWhitespace, splitSentences, truncate, truncateWords } from '../utils/text.js';
import { buildTokens } from './similarity.js';

const EXPLICIT_MARKER_RE = /(?:^|\s)(?:\/decision|#decision)\b/i;

const STRONG_CUES = [
  { name: 'we_decided', re: /\bwe(?:'ve| have)?\s+decided\b/i, weight: 0.56 },
  { name: 'decision_prefix', re: /(?:^|\n)\s*(?:#{1,4}\s*)?decision\s*:/im, weight: 0.58 },
  { name: 'resolution_prefix', re: /(?:^|\n)\s*(?:#{1,4}\s*)?resolution\s*:/im, weight: 0.56 },
  { name: 'outcome_prefix', re: /(?:^|\n)\s*(?:#{1,4}\s*)?outcome\s*:/im, weight: 0.54 },
  { name: 'final_choice', re: /\b(?:final\s+choice|chosen\s+approach|final\s+decision)\s*:/i, weight: 0.56 },
  { name: 'adr_heading', re: /\bADR[-_\s]?\d+\b|\bArchitecture\s+Decision\s+Record\b/i, weight: 0.48 },
  { name: 'agreed_to', re: /\b(?:we\s+)?agreed\s+(?:to|on)\b/i, weight: 0.46 },
  { name: 'going_with', re: /\b(?:we(?:'re| are)\s+|let(?:'s| us)\s+)?going\s+with\b/i, weight: 0.44 },
  { name: 'lets_go_with', re: /\blet(?:'s| us)\s+go\s+with\b/i, weight: 0.46 },
  { name: 'settled_on', re: /\b(?:we\s+)?settled\s+on\b/i, weight: 0.46 },
  { name: 'opted_for', re: /\b(?:we\s+)?opted\s+(?:for|to)\b/i, weight: 0.44 },
  { name: 'standardize_on', re: /\b(?:we(?:'ll| will)?\s+)?standardi[sz]e\s+on\b/i, weight: 0.48 },
  { name: 'approved', re: /\bapproved\s*[:\-–]|\bwe\s+approved\b/i, weight: 0.62 },
  { name: 'wont_do', re: /\bwon['’]t\s+(?:do|build|support|implement)\b/i, weight: 0.54 },
  { name: 'we_will_not', re: /\bwe(?:'ll| will)\s+not\s+(?:use|build|support|allow|migrate)\b/i, weight: 0.52 },
  { name: 'rejected', re: /\brejected\s*[:\-–]|\bwe\s+rejected\b/i, weight: 0.56 },
  { name: 'will_go_with', re: /\bwe(?:'ll| will)\s+(?:go|proceed)\s+with\b/i, weight: 0.44 },
  { name: 'agreed_prefix', re: /(?:^|\n)\s*agreed\s*[:\-–]/im, weight: 0.46 },
  { name: 'moving_forward_with', re: /\bmoving\s+forward\s+with\b/i, weight: 0.44 },
  { name: 'status_accepted', re: /(?:^|\n)\s*#{0,4}\s*status\s*\n+\s*(?:accepted|approved)\b/im, weight: 0.34 },
  { name: 'decision_heading', re: /(?:^|\n)\s*#{1,4}\s+decision\b/im, weight: 0.44 },
];

const STRUCTURE_CUES = [
  { name: 'rationale', re: /\b(?:rationale|reasoning|because|due\s+to|so\s+that)\b/i, weight: 0.18 },
  { name: 'options_considered', re: /\b(?:options\s+considered|alternatives|trade[- ]?offs?|pros\s+and\s+cons)\b/i, weight: 0.18 },
  { name: 'negated_alternative', re: /\b(?:not\s+[A-Z0-9][A-Za-z0-9._-]+|instead(?:\s+of)?|rather\s+than|over\s+[A-Z][A-Za-z0-9._-]+|dropped|ruled\s+out)\b/, weight: 0.18 },
];

const NEGATIVE_CUES = [
  { name: 'pure_question', re: /\b(?:should\s+we|what\s+do\s+you\s+think|any\s+thoughts|which\s+one|do\s+you\s+prefer|can\s+we)\b/i, penalty: 0.35 },
  { name: 'open_question_prefix', re: /^\s*(?:open\s+question|question|q)\s*:/im, penalty: 0.45 },
  { name: 'todo_prefix', re: /^\s*(?:todo|action\s+item|fyi|note)\s*:/im, penalty: 0.35 },
  { name: 'hedging', re: /\b(?:maybe|perhaps|might\s+go\s+with|could\s+consider|not\s+sure\s+yet|still\s+pending|pending\s+review|tbd|to\s+be\s+decided)\b/i, penalty: 0.34 },
  { name: 'chatter', re: /^(?:lgtm|looks\s+good|\+1|thanks|thank\s+you|assigned\s+to|merged\s+pr|reproduced\s+(?:the\s+)?bug)\b/i, penalty: 0.4 },
];

const CONVERSATIONAL_CUES = new Set([
  'we_decided',
  'agreed_to',
  'agreed_prefix',
  'going_with',
  'lets_go_with',
  'will_go_with',
  'settled_on',
  'opted_for',
  'standardize_on',
  'moving_forward_with',
]);

const STOP_CAPS = new Set([
  'We', 'I', 'The', 'This', 'That', 'It', 'After', 'Before', 'Today', 'Yesterday', 'Tomorrow',
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
  'Agreed', 'Decision', 'OK', 'Ok',
]);

const HISTORICAL_RE =
  /\b(?:old|previous|earlier|original)\s+(?:adr|decision|doc(?:ument)?|ticket|page)\s+(?:says|said|states|stated|mentions)\b|\b(?:is|was|are|were)\s+(?:now\s+)?(?:outdated|obsolete|superseded)\b|\b(?:being|is\s+being|under)\s+(?:reconsidered|revisited|review)\b|\bnot\s+(?:valid|true)\s+anymore\b/i;

/**
 * True if text names a concrete technical anchor (backticks, ticket key, camelCase,
 * alphanumeric token, ACRONYM, or mid-sentence capitalized proper noun).
 *
 * @param {string} text
 * @returns {boolean}
 */
function hasConcreteAnchor(text) {
  if (
    /`[^`]+`|\b[A-Z][A-Z0-9]+-\d+\b|\b[a-z]+[A-Z][A-Za-z0-9]*\b|\b[A-Za-z]+\d+[A-Za-z0-9]*\b|\b[A-Z]{2,}\b/.test(
      text
    )
  ) {
    return true;
  }
  for (const sentence of text.split(/(?<=[.!?\n])\s+/)) {
    const words = sentence.trim().split(/\s+/).slice(1);
    if (
      words.some((raw) => {
        const w = raw.replace(/[.,;:!?()]+$/g, '');
        return /^[A-Z][A-Za-z0-9.+#-]{2,}$/.test(w) && !STOP_CAPS.has(w);
      })
    ) {
      return true;
    }
  }
  return false;
}

const ACCEPTED_THRESHOLD = 0.7;
const PROPOSED_THRESHOLD = 0.42;

/**
 * Scores a piece of text for likelihood of recording a decision.
 *
 * @param {string} text
 * @param {{
 *   labels?: string[],
 *   isAdrPage?: boolean,
 *   authorRole?: string,
 *   hasDecisionMarker?: boolean
 * }} [meta]
 * @returns {{
 *   isDecision: boolean,
 *   score: number,
 *   status: 'accepted' | 'proposed' | null,
 *   cues: string[],
 *   hasExplicitMarker: boolean
 * }}
 */
export function scoreDecisionText(text, meta = {}) {
  if (typeof text !== 'string' || text.trim().length < 12) {
    return { isDecision: false, score: 0, status: null, cues: [], hasExplicitMarker: false };
  }

  const trimmed = text.trim();
  const labels = Array.isArray(meta.labels) ? meta.labels.map((l) => l.toLowerCase()) : [];
  const hasDecisionLabel = labels.includes('decision') || labels.includes('adr');
  const hasExplicitMarker =
    Boolean(meta.hasDecisionMarker) || EXPLICIT_MARKER_RE.test(trimmed) || hasDecisionLabel;

  let score = 0;
  /** @type {string[]} */
  const cues = [];

  if (hasExplicitMarker) {
    score += 0.55;
    cues.push('explicit_marker');
  }
  if (meta.isAdrPage) {
    score += 0.22;
    cues.push('adr_page');
  }

  let strongHits = 0;
  let hasStructuralStrongCue = false;
  for (const cue of STRONG_CUES) {
    if (cue.re.test(trimmed)) {
      if (!CONVERSATIONAL_CUES.has(cue.name)) hasStructuralStrongCue = true;
      strongHits += 1;
      score += strongHits === 1 ? cue.weight : cue.weight * 0.45;
      cues.push(cue.name);
    }
  }

  let structureHits = 0;
  for (const cue of STRUCTURE_CUES) {
    if (cue.re.test(trimmed)) {
      structureHits += 1;
      score += cue.weight;
      cues.push(cue.name);
    }
  }

  // Only apply author role boost if at least one decision/structure cue matched
  if (
    strongHits > 0 &&
    typeof meta.authorRole === 'string' &&
    /architect|lead|staff|principal|manager|owner/i.test(meta.authorRole)
  ) {
    score += 0.08;
    cues.push('author_role');
  }

  // Apply negative penalties unless explicitly marked
  if (!hasExplicitMarker) {
    for (const neg of NEGATIVE_CUES) {
      if (neg.re.test(trimmed)) {
        score -= neg.penalty;
        cues.push(`penalty:${neg.name}`);
      }
    }

    // Trailing question mark without strong cue is almost never a finalized decision
    if (trimmed.endsWith('?') && strongHits === 0) {
      score -= 0.3;
      cues.push('penalty:trailing_question');
    }

    if (strongHits > 0) {
      const cueSentence =
        splitSentences(trimmed).find((s) => STRONG_CUES.some((c) => c.re.test(s))) || '';
      if (cueSentence.includes('?')) {
        score -= 0.3;
        cues.push('penalty:question_in_cue_sentence');
      }
      if (HISTORICAL_RE.test(trimmed)) {
        score -= 0.45;
        cues.push('penalty:historical_reference');
      }
      if (!hasStructuralStrongCue && structureHits === 0 && !hasConcreteAnchor(trimmed)) {
        score = Math.min(score, PROPOSED_THRESHOLD - 0.05);
        cues.push('cap:no_corroboration');
      }
    }
  }

  const clamped = Math.max(0, Math.min(1, Number(score.toFixed(3))));
  if (clamped < PROPOSED_THRESHOLD) {
    return { isDecision: false, score: clamped, status: null, cues, hasExplicitMarker };
  }

  const status = clamped >= ACCEPTED_THRESHOLD || hasExplicitMarker ? 'accepted' : 'proposed';
  return {
    isDecision: true,
    score: clamped,
    status,
    cues,
    hasExplicitMarker,
  };
}

/**
 * Extracts structured decision fields (`title`, `summary`, `rationale`, `keywords`, `rejectedTerms`)
 * from raw text if `scoreDecisionText` clears the threshold.
 *
 * @param {string} text
 * @param {{
 *   titleHint?: string,
 *   labels?: string[],
 *   isAdrPage?: boolean,
 *   authorRole?: string,
 *   hasDecisionMarker?: boolean
 * }} [meta]
 * @returns {{
 *   title: string,
 *   summary: string,
 *   rationale: string,
 *   keywords: string[],
 *   rejectedTerms: string[],
 *   relatedIssueKeys: string[],
 *   confidence: number,
 *   status: 'accepted' | 'proposed',
 *   cues: string[]
 * } | null}
 */
export function extractDecision(text, meta = {}) {
  const scored = scoreDecisionText(text, meta);
  if (!scored.isDecision || !scored.status) return null;

  const cleaned = text.replace(EXPLICIT_MARKER_RE, ' ').trim();
  const sentences = splitSentences(cleaned);

  const decisionSentence =
    sentences.find((s) => STRONG_CUES.some((c) => c.re.test(s))) ||
    sentences[0] ||
    cleaned;

  const rawTitle = cleanTitleLead(
    meta.titleHint && meta.isAdrPage ? meta.titleHint : trimTitleSentence(decisionSentence)
  );
  const title = truncateWords(collapseWhitespace(rawTitle), 120);

  const rationale = extractRationale(cleaned, sentences);
  const summarySource = sentences.slice(0, 3).join(' ') || cleaned;
  const summary = truncate(collapseWhitespace(summarySource), 500);
  const rejectedTerms = extractRejectedTerms(cleaned);
  const keywords = buildTokens(`${title} ${summary}`, [...rejectedTerms, ...(meta.labels || [])], 15);
  const relatedIssueKeys = extractIssueKeys(cleaned);

  return {
    title,
    summary,
    rationale,
    keywords,
    rejectedTerms,
    relatedIssueKeys,
    confidence: scored.score,
    status: scored.status,
    cues: scored.cues,
  };
}

/**
 * Drops any clause before a conversational cue ("After discussion we decided to ...") and any
 * trailing rationale clause ("... because ...") so the title stays short and imperative.
 *
 * @param {string} sentence
 * @returns {string}
 */
function trimTitleSentence(sentence) {
  let out = sentence;
  for (const cue of STRONG_CUES) {
    if (!CONVERSATIONAL_CUES.has(cue.name)) continue;
    const m = cue.re.exec(out);
    if (m && m.index > 0) {
      out = out.slice(m.index);
      break;
    }
  }
  return out.replace(/\s*(?:,|;|—|-)?\s*\b(?:because|since|due\s+to|so\s+that)\b.*$/i, '');
}

/**
 * Strips leading cue prefixes like "Decision:" or "We decided to" to produce a concise title.
 *
 * @param {string} raw
 * @returns {string}
 */
function cleanTitleLead(raw) {
  const isRejectedLead = /^#{0,4}\s*rejected\s*[:\-–]\s*/i.test(raw);
  let out = raw
    .replace(/^#{1,4}\s*/g, '')
    .replace(/^(?:decision|resolution|outcome|final\s+choice|chosen\s+approach|approved)\s*[:\-–]\s*/i, '')
    .replace(/^rejected\s*[:\-–]\s*/i, '')
    .replace(/^we(?:'ve| have)?\s+decided\s+(?:to\s+|that\s+|on\s+)?/i, '')
    .replace(/^agreed\s*[:\-–]\s*/i, '')
    .replace(/^we(?:'ll| will)\s+(?:go|proceed)\s+with\s+/i, 'Use ')
    .replace(/^(?:we\s+)?agreed\s+(?:to\s+|on\s+)/i, '')
    .replace(/^(?:let(?:'s| us)\s+)?go(?:ing)?\s+with\s+/i, 'Use ')
    .replace(/^(?:we\s+)?settled\s+on\s+/i, 'Use ')
    .replace(/^(?:we\s+)?opted\s+(?:for|to)\s+/i, '')
    .trim();

  if (!out) return raw.trim();
  if (isRejectedLead) {
    return `Reject: ${out}`.replace(/\.+$/, '');
  }
  // Capitalize first letter
  out = out.charAt(0).toUpperCase() + out.slice(1);
  // Strip trailing period for crisp imperative title
  return out.replace(/\.+$/, '');
}

/**
 * Extracts rationale text from explicit headings or "because ..." clauses.
 *
 * @param {string} fullText
 * @param {string[]} sentences
 * @returns {string}
 */
function extractRationale(fullText, sentences) {
  const headingMatch = fullText.match(
    /(?:^|\n)\s*(?:#{1,4}\s*)?(?:rationale|reasoning|why|consequences)\s*[:\n]\s*([^\n#]{10,1000})/i
  );
  if (headingMatch?.[1]) {
    return truncate(collapseWhitespace(headingMatch[1]), 1000);
  }

  const becauseSentences = sentences.filter((s) =>
    /\b(?:because|due\s+to|so\s+that|in\s+order\s+to|avoids?|minimizes?|reduces?)\b/i.test(s)
  );
  if (becauseSentences.length > 0) {
    return truncate(collapseWhitespace(becauseSentences.join(' ')), 1000);
  }
  return '';
}

/**
 * Extracts technology/approach terms explicitly negated in a decision text
 * (e.g. "not DynamoDB", "instead of custom auth", "dropped MongoDB").
 *
 * @param {string} text
 * @returns {string[]}
 */
const GENERIC_REJECTED_TERMS = new Set([
  'custom', 'build', 'building', 'create', 'implement', 'using', 'new', 'old', 'legacy',
  'service', 'services', 'system', 'systems', 'tool', 'tools', 'app', 'api', 'code', 'data',
  'feature', 'solution', 'approach', 'option', 'item', 'work', 'change', 'update', 'support',
  'internal', 'external', 'default', 'basic', 'simple', 'standard', 'manual', 'auto', 'native',
  'local', 'remote', 'global', 'public', 'private', 'static', 'dynamic', 'async', 'sync',
  'retry', 'scheduler', 'table', 'endpoint', 'flow', 'logic', 'layer', 'module', 'handler',
  'worker', 'instead', 'rather', 'also', 'back', 'more', 'less', 'only', 'just', 'very',
  'own', 'homegrown', 'in-house', 'third-party',
]);

export function extractRejectedTerms(text) {
  if (!text) return [];
  const patterns = [
    /\bnot\s+([a-z0-9][a-z0-9._-]{2,}(?:\s+[a-z0-9._-]{2,})?)/gi,
    /\binstead\s+of\s+(?:building\s+|using\s+)?([a-z0-9][a-z0-9._-]{2,}(?:\s+[a-z0-9._-]{2,})?)/gi,
    /\brather\s+than\s+(?:building\s+|using\s+)?([a-z0-9][a-z0-9._-]{2,}(?:\s+[a-z0-9._-]{2,})?)/gi,
    /\bwon['’]t\s+(?:do|build|use|support)\s+([a-z0-9][a-z0-9._-]{2,}(?:\s+[a-z0-9._-]{2,})?)/gi,
    /\b(?:dropped|rejected|ruled\s+out|abandoned)\s+([a-z0-9][a-z0-9._-]{2,}(?:\s+[a-z0-9._-]{2,})?)/gi,
  ];

  const terms = new Set();
  for (const re of patterns) {
    let match;
    while ((match = re.exec(text)) !== null) {
      const phrase = match[1].toLowerCase().trim();
      for (const tok of buildTokens(phrase, [], 4)) {
        if (!GENERIC_REJECTED_TERMS.has(tok)) {
          terms.add(tok);
        }
      }
    }
  }
  return [...terms];
}
