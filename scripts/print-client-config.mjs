import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';

const root = path.resolve(import.meta.dirname, '..');
const manifestPath = path.join(root, 'manifest.yml');
const manifest = yaml.load(fs.readFileSync(manifestPath, 'utf8'));

const appAri = String(manifest?.app?.id || '');
const match = appAri.match(/ari:cloud:ecosystem::app\/([a-zA-Z0-9-]+)/);
const appId = match?.[1] || '<app-uuid-missing>';
const isPlaceholder = appId === '00000000-0000-0000-0000-000000000000';
const mcpUrl = `https://mcp.atlassian.com/forge/${appId}`;

console.log('=== Precedent MCP Endpoint & Client Config ===\n');
if (isPlaceholder) {
  console.log(
    'NOTE: manifest.yml still has the placeholder app.id. Run `forge register` first, then re-run this script.\n'
  );
}
console.log(`MCP Server URL: ${mcpUrl}\n`);
console.log('1) Claude Code CLI:');
console.log(`   claude mcp add --transport http precedent ${mcpUrl}\n`);
console.log('2) Cursor / Claude Desktop (.cursor/mcp.json or claude_desktop_config.json):');
console.log(
  JSON.stringify(
    {
      mcpServers: {
        precedent: {
          url: mcpUrl,
        },
      },
    },
    null,
    2
  )
);
console.log(
  '\n3) Admin prerequisite: In Atlassian Administration -> Apps -> Sites -> <site> -> Connected apps -> Precedent, enable external MCP client access.'
);
