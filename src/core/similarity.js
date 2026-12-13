/**
 * @fileoverview Pure tokenization, TF-IDF/BM25-inspired weighting, and cosine similarity.
 */

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'been', 'being', 'but', 'by',
  'can', 'could', 'did', 'do', 'does', 'doing', 'done', 'for', 'from', 'had',
  'has', 'have', 'having', 'he', 'her', 'here', 'hers', 'him', 'his', 'how',
  'i', 'if', 'in', 'into', 'is', 'it', 'its', 'just', 'let', 'lets', 'may',
  'me', 'might', 'more', 'most', 'must', 'my', 'no', 'nor', 'not', 'now',
  'of', 'on', 'only', 'or', 'other', 'our', 'ours', 'out', 'over', 'own',
  'same', 'she', 'should', 'so', 'some', 'such', 'than', 'that', 'the',
  'their', 'theirs', 'them', 'then', 'there', 'these', 'they', 'this',
  'those', 'through', 'to', 'too', 'under', 'until', 'up', 'us', 'very',
  'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who',
  'whom', 'why', 'will', 'with', 'would', 'you', 'your', 'yours',
  'also', 'about', 'after', 'all', 'already', 'any', 'because', 'before',
  'between', 'both', 'each', 'either', 'even', 'every', 'get', 'got',
  'make', 'made', 'much', 'need', 'needs', 'new', 'one', 'per', 'please',
  'really', 'see', 'still', 'sure', 'take', 'think', 'use', 'using', 'used',
  'want', 'way', 'well', 'work', 'working', 'yes', 'yet',
]);

const SHORT_TECH_TERMS = new Set(['ai', 'ci', 'cd', 'db', 'go', 'id', 'io', 'ip', 'js', 'ml', 'os', 'pr', 'qa', 's3', 'ts', 'ui', 'ux', 'v1', 'v2', 'v3']);

/**
 * Tokenizes text into normalized lowercase terms, stripping punctuation and stopwords.
 *
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  if (typeof text !== 'string' || !text.trim()) return [];

  const rawTokens = text
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .replace(/[^a-z0-9._-]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[._-]+|[._-]+$/g, ''))
    .filter(Boolean);

  /** @type {string[]} */
  const out = [];
  for (const tok of rawTokens) {
    if (STOPWORDS.has(tok)) continue;
    if (tok.length < 3 && !SHORT_TECH_TERMS.has(tok)) continue;
    if (/^\d+$/.test(tok)) continue;
    out.push(tok);
  }
  return out;
}

/**
 * Builds the top `maxTokens` unique weighted terms from text and optional extra keywords.
 *
 * @param {string} text
 * @param {string[]} [extraKeywords=[]]
 * @param {number} [maxTokens=40]
 * @returns {string[]}
 */
export function buildTokens(text, extraKeywords = [], maxTokens = 40) {
  /** @type {Map<string, number>} */
  const freq = new Map();

  for (const tok of tokenize(text)) {
    freq.set(tok, (freq.get(tok) || 0) + 1);
  }
  for (const kw of extraKeywords || []) {
    for (const tok of tokenize(String(kw))) {
      freq.set(tok, (freq.get(tok) || 0) + 2);
    }
  }

  return [...freq.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTokens)
    .map(([tok]) => tok);
}

/**
 * Builds an IDF weight map across a corpus of token arrays.
 *
 * @param {string[][]} corpusTokens
 * @returns {Map<string, number>}
 */
export function computeIdf(corpusTokens) {
  const docCount = corpusTokens.length;
  /** @type {Map<string, number>} */
  const df = new Map();

  for (const tokens of corpusTokens) {
    const unique = new Set(tokens);
    for (const tok of unique) {
      df.set(tok, (df.get(tok) || 0) + 1);
    }
  }

  /** @type {Map<string, number>} */
  const idf = new Map();
  for (const [tok, count] of df.entries()) {
    idf.set(tok, Math.log((docCount + 1) / (count + 0.5)) + 1);
  }
  return idf;
}

/**
 * Computes BM25-saturated TF-IDF cosine similarity in [0, 1] between two token lists.
 *
 * @param {string[]} tokensA
 * @param {string[]} tokensB
 * @param {Map<string, number>} [idfMap]
 * @returns {{ score: number, matchedTerms: string[] }}
 */
export function similarity(tokensA, tokensB, idfMap) {
  if (!tokensA?.length || !tokensB?.length) {
    return { score: 0, matchedTerms: [] };
  }

  const tfA = toBm25Weights(tokensA, idfMap);
  const tfB = toBm25Weights(tokensB, idfMap);

  let dot = 0;
  let normA = 0;
  let normB = 0;
  /** @type {string[]} */
  const matchedTerms = [];

  for (const [term, wA] of tfA.entries()) {
    normA += wA * wA;
    const wB = tfB.get(term);
    if (wB !== undefined) {
      dot += wA * wB;
      matchedTerms.push(term);
    }
  }

  for (const wB of tfB.values()) {
    normB += wB * wB;
  }

  if (normA === 0 || normB === 0) {
    return { score: 0, matchedTerms: [] };
  }

  const score = Math.min(1, dot / (Math.sqrt(normA) * Math.sqrt(normB)));
  matchedTerms.sort();
  return { score, matchedTerms };
}

/**
 * @param {string[]} tokens
 * @param {Map<string, number>} [idfMap]
 * @returns {Map<string, number>}
 */
function toBm25Weights(tokens, idfMap) {
  const k1 = 1.2;
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const tok of tokens) {
    counts.set(tok, (counts.get(tok) || 0) + 1);
  }

  /** @type {Map<string, number>} */
  const weights = new Map();
  for (const [tok, tf] of counts.entries()) {
    const saturatedTf = (tf * (k1 + 1)) / (tf + k1);
    const idf = idfMap?.get(tok) ?? 1;
    weights.set(tok, saturatedTf * idf);
  }
  return weights;
}
