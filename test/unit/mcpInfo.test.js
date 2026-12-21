import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const manifest = yaml.load(fs.readFileSync(path.join(ROOT, 'manifest.yml'), 'utf8'));
const expectedUuid = String(manifest.app.id).split('/').pop();
const expectedTools = manifest.modules['rovo:mcp'][0].tools;

describe('T0-3: MCP info helper and generated appInfo consistency', () => {
  it('matches manifest app.id and rovo:mcp tools and builds valid MCP URL & snippets', async () => {
    const { APP_ID, MCP_TOOLS } = await import('../../src/generated/appInfo.js');
    const { buildMcpInfo } = await import('../../src/core/mcpInfo.js');

    expect(APP_ID).toBe(expectedUuid);
    expect(MCP_TOOLS).toEqual(expectedTools);

    const info = buildMcpInfo({ appId: APP_ID, tools: MCP_TOOLS });
    expect(info.url).toBe(`https://mcp.atlassian.com/forge/${expectedUuid}`);
    expect(info.claudeCli).toBe(
      `claude mcp add --transport http precedent https://mcp.atlassian.com/forge/${expectedUuid}`
    );
    expect(JSON.parse(info.cursorConfig)).toEqual({
      mcpServers: { precedent: { url: info.url } },
    });
    expect(info.tools).toEqual(expectedTools);
  });
});
