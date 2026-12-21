import React from 'react';
import { Box, Heading, Inline, Lozenge, Stack, Text, xcss } from '@forge/react';

const cardStyle = xcss({
  padding: 'space.250',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
});

const rowDivider = xcss({
  paddingBlockStart: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

const labelCol = xcss({
  flexGrow: 1,
  minWidth: '180px',
});

function ChecklistRow({ isFirst, title, description, done, optional = false }) {
  const statusAppearance = done ? 'success' : optional ? 'default' : 'inprogress';
  const statusLabel = done ? 'Done' : optional ? 'Optional' : 'Action needed';

  return (
    <Box xcss={isFirst ? undefined : rowDivider}>
      <Inline space="space.150" alignBlock="start" spread="space-between" shouldWrap>
        <Box xcss={labelCol}>
          <Stack space="space.025">
            <Text weight="semibold" size="small">
              {title}
            </Text>
            <Text size="small" color="color.text.subtle">
              {description}
            </Text>
          </Stack>
        </Box>
        <Lozenge appearance={statusAppearance}>{statusLabel}</Lozenge>
      </Inline>
    </Box>
  );
}

/**
 * Shared live setup checklist rendered in both Admin settings and Ledger Health tab.
 *
 * @param {{
 *   allowedProjectsCount?: number,
 *   totalDecisions?: number,
 *   graphConnected?: boolean,
 *   compact?: boolean
 * }} props
 */
export function SetupChecklist({
  allowedProjectsCount = 0,
  totalDecisions = 0,
  graphConnected = false,
}) {
  const steps = [
    {
      title: '1. Allow-list at least one Jira project',
      description:
        allowedProjectsCount > 0
          ? `${allowedProjectsCount} project${allowedProjectsCount === 1 ? '' : 's'} currently scanned for decisions and conflicts.`
          : 'Open Precedent settings and save an allow-listed project. Nothing is scanned until you do.',
      done: allowedProjectsCount > 0,
    },
    {
      title: '2. Capture your first decision',
      description:
        totalDecisions > 0
          ? `${totalDecisions} decision${totalDecisions === 1 ? '' : 's'} stored in Precedent.`
          : 'Comment "/decision Use Postgres because we need ACID transactions" on an issue, or click Record decision.',
      done: totalDecisions > 0,
    },
    {
      title: '3. Connect Teamwork Graph connector',
      description: graphConnected
        ? 'Accepted decisions sync automatically to Teamwork Graph and Rovo Search.'
        : 'Enable Precedent Decisions under Atlassian Administration → Teamwork Graph.',
      done: graphConnected,
      optional: true,
    },
    {
      title: '4. Enable external MCP client access (Rovo / Claude / Cursor)',
      description:
        'Turn on external MCP in Atlassian Administration → Connected apps → Precedent, then connect using scripts/print-client-config.mjs.',
      done: false,
      optional: true,
    },
  ];

  const requiredDone = steps.filter((s) => !s.optional && s.done).length;
  const requiredTotal = steps.filter((s) => !s.optional).length;

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
          <Heading as="h3" size="small">
            Setup checklist
          </Heading>
          <Lozenge appearance={requiredDone === requiredTotal ? 'success' : 'inprogress'}>
            {requiredDone}/{requiredTotal} required complete
          </Lozenge>
        </Inline>
        <Stack space="space.150">
          {steps.map((step, idx) => (
            <ChecklistRow
              key={step.title}
              isFirst={idx === 0}
              title={step.title}
              description={step.description}
              done={step.done}
              optional={step.optional}
            />
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}
