import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const root = path.resolve(import.meta.dirname, '..');
const manifestPath = path.join(root, 'manifest.yml');
const outPath = path.join(root, 'src', 'generated', 'appInfo.js');

const manifest = yaml.load(fs.readFileSync(manifestPath, 'utf8'));
const appAri = String(manifest?.app?.id || '');
const match = appAri.match(/ari:cloud:ecosystem::app\/([a-zA-Z0-9-]+)/);
const appId = match?.[1] || '';

if (!appId) {
  console.error('Could not parse app UUID from manifest.yml app.id');
  process.exit(1);
}

const tools = Array.isArray(manifest?.modules?.['rovo:mcp']?.[0]?.tools)
  ? manifest.modules['rovo:mcp'][0].tools.map(String)
  : [];

fs.mkdirSync(path.dirname(outPath), { recursive: true });
const contents = `/**
 * @fileoverview Generated from manifest.yml by scripts/gen-app-info.mjs.
 * Do not edit manually; run \`npm run predeploy\` after changing manifest.yml.
 */

export const APP_ID = ${JSON.stringify(appId)};
export const MCP_TOOLS = Object.freeze(${JSON.stringify(tools)});
`;

fs.writeFileSync(outPath, contents, 'utf8');
console.log(`Generated src/generated/appInfo.js (APP_ID=${appId}, ${tools.length} MCP tools).`);
