import React from 'react';
import { Box, Button, Heading, Inline, Lozenge, Stack, Text, xcss } from '@forge/react';
import { computeChecklist } from '../../core/checklist.js';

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

/**
 * Shared live, context-aware setup checklist rendered on Admin settings and Ledger Health.
 *
 * @param {{
 *   allowedProjectsCount?: number,
 *   allowedProjects?: string[],
 *   totalDecisions?: number,
 *   sampleCount?: number,
 *   graphConnected?: boolean,
 *   manualFlags?: { mcpEnabled?: boolean, agentTried?: boolean },
 *   surface?: 'admin' | 'ledger',
 *   onToggleFlag?: (key: string, value: boolean) => void
 * }} props
 */
export function SetupChecklist({
  allowedProjectsCount = 0,
  allowedProjects,
  totalDecisions = 0,
  sampleCount = 0,
  graphConnected = false,
  manualFlags = {},
  surface = 'ledger',
  onToggleFlag,
}) {
  const effectiveAllowed = Array.isArray(allowedProjects)
    ? allowedProjects
    : Array.from({ length: allowedProjectsCount }, (_, i) => `P${i}`);

  const { steps, completedCount, totalCount, requiredDone, requiredTotal } = computeChecklist({
    config: { allowedProjects: effectiveAllowed },
    totalDecisions,
    sampleCount,
    graphConnected,
    manualFlags,
    surface,
  });

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.150">
        <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
          <Heading as="h3" size="small">
            Setup checklist
          </Heading>
          <Inline space="space.075" alignBlock="center">
            <Lozenge appearance={requiredDone === requiredTotal ? 'success' : 'inprogress'}>
              {completedCount}/{totalCount} complete
            </Lozenge>
            <Text size="small" color="color.text.subtle">
              ({requiredDone}/{requiredTotal} required)
            </Text>
          </Inline>
        </Inline>

        <Stack space="space.150">
          {steps.map((step, idx) => (
            <Box key={step.key} xcss={idx === 0 ? undefined : rowDivider}>
              <Inline space="space.150" alignBlock="start" spread="space-between" shouldWrap>
                <Box xcss={labelCol}>
                  <Stack space="space.025">
                    <Text weight="semibold" size="small">
                      {step.title}
                    </Text>
                    <Text size="small" color="color.text.subtle">
                      {step.description}
                    </Text>
                  </Stack>
                </Box>
                <Inline space="space.100" alignBlock="center">
                  <Lozenge
                    appearance={step.done ? 'success' : step.required ? 'inprogress' : 'default'}
                  >
                    {step.badge}
                  </Lozenge>
                  {step.manualKey && onToggleFlag ? (
                    <Button
                      appearance="subtle"
                      spacing="compact"
                      onClick={() => onToggleFlag(step.manualKey, !step.done)}
                    >
                      {step.done ? 'Undo' : 'Mark as done'}
                    </Button>
                  ) : null}
                </Inline>
              </Inline>
            </Box>
          ))}
        </Stack>
      </Stack>
    </Box>
  );
}
