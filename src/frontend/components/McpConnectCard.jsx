import React from 'react';
import {
  Box,
  Code,
  CodeBlock,
  Heading,
  Inline,
  Lozenge,
  Stack,
  Tag,
  TagGroup,
  Text,
  xcss,
} from '@forge/react';

const cardStyle = xcss({
  padding: 'space.300',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
});

const dividerRow = xcss({
  paddingBlockStart: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

/**
 * Displays the Atlassian MCP server endpoint, copy-ready client configuration snippets,
 * setup steps, and example prompts for Claude Code and Cursor.
 *
 * @param {{
 *   mcpInfo: {
 *     url: string,
 *     claudeCli: string,
 *     cursorConfig: string,
 *     tools: string[]
 *   } | null
 * }} props
 */
export function McpConnectCard({ mcpInfo }) {
  if (!mcpInfo?.url) return null;

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
          <Stack space="space.050">
            <Heading as="h3" size="small">
              Connect external AI agents (Atlassian MCP)
            </Heading>
            <Text size="small" color="color.text.subtle">
              Expose Precedent tools directly to Claude Code, Cursor, or Claude Desktop over OAuth
              2.1 with your Jira permissions.
            </Text>
          </Stack>
          <Lozenge appearance="new">MCP Ready</Lozenge>
        </Inline>

        <Stack space="space.050">
          <Text size="small" weight="semibold">
            MCP endpoint URL
          </Text>
          <Code>{mcpInfo.url}</Code>
        </Stack>

        <Stack space="space.075">
          <Text size="small" weight="semibold">
            Claude Code CLI
          </Text>
          <CodeBlock
            language="shell"
            text={mcpInfo.claudeCli}
            showLineNumbers={false}
            shouldWrapLongLines
          />
        </Stack>

        <Stack space="space.075">
          <Text size="small" weight="semibold">
            Cursor / Claude Desktop (.cursor/mcp.json)
          </Text>
          <CodeBlock
            language="json"
            text={mcpInfo.cursorConfig}
            showLineNumbers={false}
            shouldWrapLongLines
          />
        </Stack>

        <Box xcss={dividerRow}>
          <Stack space="space.075">
            <Text size="small" weight="semibold">
              Setup steps
            </Text>
            <Text size="small">
              1. Open <Text as="strong">Atlassian Administration → Connected apps → Precedent</Text>{' '}
              and enable <Text as="strong">External MCP client access</Text>.
            </Text>
            <Text size="small">
              2. Connect Claude Code or Cursor using the snippet above and complete the OAuth
              consent prompt.
            </Text>
            <Text size="small">
              3. Run your first prompt below (decisions recorded by MCP enter the Review queue as
              Proposed).
            </Text>
          </Stack>
        </Box>

        <Box xcss={dividerRow}>
          <Stack space="space.075">
            <Text size="small" weight="semibold">
              Example prompts
            </Text>
            <Text size="small" color="color.text.subtle">
              • &ldquo;Brief me on PAY-12 before I start coding.&rdquo;
            </Text>
            <Text size="small" color="color.text.subtle">
              • &ldquo;Has the team already decided on caching?&rdquo;
            </Text>
            <Text size="small" color="color.text.subtle">
              • &ldquo;Who should review changes to the ledger service?&rdquo;
            </Text>
          </Stack>
        </Box>

        {mcpInfo.tools?.length ? (
          <Stack space="space.050">
            <Text size="small" color="color.text.subtle">
              Exposed MCP tools ({mcpInfo.tools.length})
            </Text>
            <TagGroup>
              {mcpInfo.tools.map((t) => (
                <Tag key={t} text={t} />
              ))}
            </TagGroup>
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}
