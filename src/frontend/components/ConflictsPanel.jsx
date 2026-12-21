import React from 'react';
import {
  Badge,
  Box,
  Button,
  EmptyState,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Tooltip,
  xcss,
} from '@forge/react';
import { formatRelative } from '../../utils/format.js';

const tableContainer = xcss({
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
  overflow: 'hidden',
});

const tableHeaderRow = xcss({
  backgroundColor: 'elevation.surface.sunken',
  paddingInline: 'space.200',
  paddingBlock: 'space.150',
  borderBottomColor: 'color.border',
  borderBottomWidth: 'border.width',
  borderBottomStyle: 'solid',
});

const rowBase = xcss({ paddingInline: 'space.200', paddingBlock: 'space.150' });
const rowBordered = xcss({
  paddingInline: 'space.200',
  paddingBlock: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

const colIssue = xcss({ width: '108px', minWidth: '108px' });
const colDecision = xcss({ flexGrow: 1, minWidth: '220px' });
const colScore = xcss({ width: '80px', minWidth: '80px' });
const colStatus = xcss({ width: '104px', minWidth: '104px' });
const colActions = xcss({ width: '164px', minWidth: '164px', textAlign: 'right' });

const STATUS_META = {
  open: { appearance: 'moved', label: 'Open' },
  confirmed: { appearance: 'removed', label: 'Confirmed' },
  dismissed: { appearance: 'default', label: 'Dismissed' },
};

/**
 * Cross-project Conflicts tab rendered inside the Decision Ledger.
 *
 * @param {{
 *   conflicts: Array<Record<string, any>>,
 *   loading: boolean,
 *   busy: boolean,
 *   error: string,
 *   onConfirm: (issueKey: string, decisionId: string) => void,
 *   onDismiss: (issueKey: string, decisionId: string) => void,
 *   onRetry: () => void
 * }} props
 */
export function ConflictsPanel({
  conflicts = [],
  loading = false,
  busy = false,
  error = '',
  onConfirm,
  onDismiss,
  onRetry,
}) {
  if (loading && conflicts.length === 0) {
    return (
      <Inline space="space.150" alignBlock="center">
        <Spinner size="medium" />
        <Text color="color.text.subtle">Loading conflicts…</Text>
      </Inline>
    );
  }

  if (error) {
    return (
      <SectionMessage appearance="error" title="Could not load conflicts">
        <Stack space="space.100">
          <Text>{error}</Text>
          <Button onClick={onRetry}>Retry</Button>
        </Stack>
      </SectionMessage>
    );
  }

  if (conflicts.length === 0) {
    return (
      <EmptyState
        header="No persisted conflicts yet"
        description="When issues created or updated in allow-listed projects contradict an active decision, they appear here for triage."
      />
    );
  }

  return (
    <Box xcss={tableContainer}>
      <Box xcss={tableHeaderRow}>
        <Inline space="space.150" alignBlock="center">
          <Box xcss={colIssue}>
            <Text size="small" weight="semibold" color="color.text.subtle">
              Issue
            </Text>
          </Box>
          <Box xcss={colDecision}>
            <Text size="small" weight="semibold" color="color.text.subtle">
              Conflicting decision &amp; reason
            </Text>
          </Box>
          <Box xcss={colScore}>
            <Text size="small" weight="semibold" color="color.text.subtle">
              Score
            </Text>
          </Box>
          <Box xcss={colStatus}>
            <Text size="small" weight="semibold" color="color.text.subtle">
              Status
            </Text>
          </Box>
          <Box xcss={colActions}>
            <Text size="small" weight="semibold" color="color.text.subtle" align="end">
              Actions
            </Text>
          </Box>
        </Inline>
      </Box>

      {conflicts.map((c, idx) => {
        const meta = STATUS_META[c.status] || { appearance: 'default', label: c.status };
        const ts = c.updatedAt || c.detectedAt || '';
        return (
          <Box key={c.id} xcss={idx === 0 ? rowBase : rowBordered}>
            <Inline space="space.150" alignBlock="center">
              <Box xcss={colIssue}>
                {c.issueUrl ? (
                  <Link href={c.issueUrl} openNewTab>
                    {c.issueKey}
                  </Link>
                ) : (
                  <Text size="small" weight="semibold">
                    {c.issueKey}
                  </Text>
                )}
              </Box>
              <Box xcss={colDecision}>
                <Stack space="space.025">
                  <Text size="small" weight="semibold">
                    {c.decisionTitle || c.decisionId}
                  </Text>
                  <Text size="small" color="color.text.subtle">
                    {c.reason}
                  </Text>
                  {ts ? (
                    <Tooltip content={String(ts)}>
                      <Text size="small" color="color.text.subtlest">
                        {formatRelative(String(ts))}
                      </Text>
                    </Tooltip>
                  ) : null}
                </Stack>
              </Box>
              <Box xcss={colScore}>
                <Badge appearance="important">{Math.round((c.score || 0) * 100)}%</Badge>
              </Box>
              <Box xcss={colStatus}>
                <Lozenge appearance={meta.appearance}>{meta.label}</Lozenge>
              </Box>
              <Box xcss={colActions}>
                {c.status === 'open' ? (
                  <Inline space="space.050" alignInline="end" alignBlock="center">
                    <Button
                      appearance="warning"
                      spacing="compact"
                      isDisabled={busy}
                      onClick={() => onConfirm(c.issueKey, c.decisionId)}
                    >
                      Confirm
                    </Button>
                    <Button
                      appearance="subtle"
                      spacing="compact"
                      isDisabled={busy}
                      onClick={() => onDismiss(c.issueKey, c.decisionId)}
                    >
                      Dismiss
                    </Button>
                  </Inline>
                ) : (
                  <Text size="small" color="color.text.subtlest" align="end">
                    Reviewed
                  </Text>
                )}
              </Box>
            </Inline>
          </Box>
        );
      })}
    </Box>
  );
}
