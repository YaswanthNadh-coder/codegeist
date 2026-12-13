import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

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

const root = path.resolve(import.meta.dirname, '..');
const manifest = yaml.load(fs.readFileSync(path.join(root, 'manifest.yml'), 'utf8'));
const appAri = String(manifest?.app?.id || '');
const appId = appAri.match(/ari:cloud:ecosystem::app\/([a-zA-Z0-9-]+)/)?.[1] || '';
const mcpUrl = `https://mcp.atlassian.com/forge/${appId}`;
const token = process.env.MCP_OAUTH_TOKEN || '';

if (!appId || appId === '00000000-0000-0000-0000-000000000000') {
  console.error('manifest.yml still has placeholder app.id. Run `forge register` first.');
  process.exit(1);
}

if (!token) {
  console.log(`MCP endpoint: ${mcpUrl}`);
  console.log(
    'Set MCP_OAUTH_TOKEN in .env to run an authenticated JSON-RPC smoke test, or connect via:'
  );
  console.log(`  claude mcp add --transport http precedent ${mcpUrl}`);
  process.exit(0);
}

async function rpc(method, params = {}, id = 1) {
  const res = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`MCP ${method} failed (${res.status}): ${text}`);
  }
  return JSON.parse(text);
}

const init = await rpc('initialize', {
  protocolVersion: '2025-03-26',
  capabilities: {},
  clientInfo: { name: 'precedent-smoke-test', version: '0.1.0' },
}, 1);
console.log('initialize:', JSON.stringify(init.result || init, null, 2));

const tools = await rpc('tools/list', {}, 2);
console.log('tools/list:', JSON.stringify(tools.result || tools, null, 2));
