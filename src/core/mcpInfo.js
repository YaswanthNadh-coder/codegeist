/**
 * @fileoverview Pure builder for Precedent's Atlassian MCP endpoint URL and client config snippets.
 */

import { APP_ID, MCP_TOOLS } from '../generated/appInfo.js';

/**
 * Extracts a bare Forge app UUID from an ARI string or returns the input unchanged.
 *
 * @param {string | undefined | null} raw
 * @returns {string}
 */
export function extractAppUuid(raw) {
  const str = String(raw || '').trim();
  const match = str.match(/ari:cloud:ecosystem::app\/([a-zA-Z0-9-]+)/);
  return match?.[1] || str;
}

/**
 * Builds MCP endpoint metadata and copy-ready setup snippets for Claude Code & Cursor.
 *
 * @param {{ appId?: string, tools?: readonly string[] }} [options]
 */
export function buildMcpInfo({ appId = APP_ID, tools = MCP_TOOLS } = {}) {
  const uuid = extractAppUuid(appId) || APP_ID;
  const url = `https://mcp.atlassian.com/forge/${uuid}`;
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        precedent: {
          url,
        },
      },
    },
    null,
    2
  );
  return {
    appId: uuid,
    url,
    claudeCli: `claude mcp add --transport http precedent ${url}`,
    cursorConfig,
    tools: [...tools],
  };
}
