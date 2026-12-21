import React from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { SetupChecklist } from './SetupChecklist.jsx';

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

const colTime = xcss({ width: '132px', minWidth: '132px' });
const colType = xcss({ width: '136px', minWidth: '136px' });
const colSource = xcss({ width: '88px', minWidth: '88px' });
const colOutcome = xcss({ width: '150px', minWidth: '150px' });
const colNote = xcss({ flexGrow: 1, minWidth: '180px' });

const OUTCOME_APPEARANCE = {
  created: 'success',
  accepted: 'success',
  checked_ok: 'success',
  conflicts_found: 'moved',
  superseded: 'moved',
  deduped: 'default',
  below_threshold: 'default',
  skipped_not_allowlisted: 'inprogress',
  dismissed: 'default',
  error: 'removed',
};

function formatTime(iso) {
  if (!iso) return '—';
  const s = String(iso);
  return `${s.slice(5, 10)} ${s.slice(11, 16)} UTC`;
}

/**
 * Activity & Health tab view: live setup checklist, recent conflict checks, and last 20 events.
 *
 * @param {{
 *   health: Record<string, any> | null,
 *   loading: boolean,
 *   error: string,
 *   onRefresh: () => void
 * }} props
 */
export function HealthPanel({ health, loading, error, onRefresh, onToggleFlag }) {
  if (loading && !health) {
    return (
      <Inline space="space.150" alignBlock="center">
        <Spinner size="medium" />
        <Text color="color.text.subtle">Loading health and activity log…</Text>
      </Inline>
    );
  }

  const events = health?.recentActivity || [];
  const conflictChecks = health?.recentConflictChecks || [];
  const cfg = health?.configSummary || {};
  const lastSeen = health?.lastSeenBySource || {};
  const triggerRows = [
    { key: 'jira_comment', label: 'Jira comment', ts: lastSeen.jira_comment || null },
    { key: 'jira_issue', label: 'Jira issue', ts: lastSeen.jira_issue || null },
    { key: 'confluence_page', label: 'Confluence page', ts: lastSeen.confluence_page || null },
    { key: 'confluence_comment', label: 'Confluence comment', ts: lastSeen.confluence_comment || null },
  ];
  const anyTriggerSeen = triggerRows.some((r) => Boolean(r.ts));

  return (
    <Stack space="space.250">
      {error ? (
        <SectionMessage appearance="error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      <SetupChecklist
        surface="ledger"
        allowedProjects={cfg.allowedProjects || []}
        totalDecisions={health?.totalDecisions || 0}
        sampleCount={health?.sampleCount || 0}
        graphConnected={Boolean(health?.ingestState?.connectionId)}
        manualFlags={health?.manualFlags || {}}
        onToggleFlag={onToggleFlag}
      />

      <Stack space="space.150">
        <Heading as="h3" size="small">
          Triggers
        </Heading>
        {!anyTriggerSeen ? (
          <SectionMessage appearance="information" title="No trigger events received yet">
            <Text>
              No events received yet. Post a comment on any issue; it should appear as
              skipped_not_allowlisted or created. If nothing appears, run forge install --upgrade.
            </Text>
          </SectionMessage>
        ) : null}
        <Box xcss={tableContainer}>
          <Box xcss={tableHeaderRow}>
            <Inline space="space.150" alignBlock="center">
              <Box xcss={colType}>
                <Text size="small" weight="semibold" color="color.text.subtle">
                  Source
                </Text>
              </Box>
              <Box xcss={colNote}>
                <Text size="small" weight="semibold" color="color.text.subtle">
                  Last event
                </Text>
              </Box>
              <Box xcss={colOutcome}>
                <Text size="small" weight="semibold" color="color.text.subtle">
                  Status
                </Text>
              </Box>
            </Inline>
          </Box>
          {triggerRows.map((tr, idx) => (
            <Box key={tr.key} xcss={idx === 0 ? rowBase : rowBordered}>
              <Inline space="space.150" alignBlock="center">
                <Box xcss={colType}>
                  <Text size="small" weight="semibold">
                    {tr.label}
                  </Text>
                </Box>
                <Box xcss={colNote}>
                  <Text size="small" color="color.text.subtle">
                    {formatTime(tr.ts)}
                  </Text>
                </Box>
                <Box xcss={colOutcome}>
                  <Lozenge appearance={tr.ts ? 'success' : 'default'}>
                    {tr.ts ? 'Seen' : 'Never seen'}
                  </Lozenge>
                </Box>
              </Inline>
            </Box>
          ))}
        </Box>
      </Stack>

      <Stack space="space.150">
        <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
          <Stack space="space.025">
            <Heading as="h3" size="small">
              Recent activity
            </Heading>
            <Text size="small" color="color.text.subtle">
              Last 20 trigger and decision events. Confirm triggers fire here after posting a Jira
              comment.
            </Text>
          </Stack>
          <Button iconBefore="refresh" isDisabled={loading} onClick={onRefresh}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
        </Inline>

        {events.length > 0 ? (
          <Box xcss={tableContainer}>
            <Box xcss={tableHeaderRow}>
              <Inline space="space.150" alignBlock="center">
                <Box xcss={colTime}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Time
                  </Text>
                </Box>
                <Box xcss={colType}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Event
                  </Text>
                </Box>
                <Box xcss={colSource}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Source
                  </Text>
                </Box>
                <Box xcss={colOutcome}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Outcome
                  </Text>
                </Box>
                <Box xcss={colNote}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Details
                  </Text>
                </Box>
              </Inline>
            </Box>
            {events.map((ev, idx) => (
              <Box key={ev.id} xcss={idx === 0 ? rowBase : rowBordered}>
                <Inline space="space.150" alignBlock="center">
                  <Box xcss={colTime}>
                    <Text size="small" color="color.text.subtle">
                      {formatTime(ev.ts)}
                    </Text>
                  </Box>
                  <Box xcss={colType}>
                    <Text size="small" weight="semibold">
                      {ev.type}
                    </Text>
                  </Box>
                  <Box xcss={colSource}>
                    <Text size="small" color="color.text.subtle">
                      {ev.source || ev.projectKey || '—'}
                    </Text>
                  </Box>
                  <Box xcss={colOutcome}>
                    <Lozenge appearance={OUTCOME_APPEARANCE[ev.outcome] || 'default'}>
                      {ev.outcome.replace(/_/g, ' ')}
                    </Lozenge>
                  </Box>
                  <Box xcss={colNote}>
                    <Text size="small" color="color.text.subtle">
                      {typeof ev.score === 'number' ? `[${Math.round(ev.score * 100)}%] ` : ''}
                      {ev.note || '—'}
                    </Text>
                  </Box>
                </Inline>
              </Box>
            ))}
          </Box>
        ) : (
          <SectionMessage appearance="information" title="No events recorded yet">
            <Text>
              Post a comment or record a decision on an allow-listed project to see trigger events
              and scoring outcomes here.
            </Text>
          </SectionMessage>
        )}
      </Stack>

      {conflictChecks.length > 0 ? (
        <Stack space="space.150">
          <Heading as="h3" size="small">
            Recent conflict checks
          </Heading>
          <Box xcss={tableContainer}>
            <Box xcss={tableHeaderRow}>
              <Inline space="space.150" alignBlock="center">
                <Box xcss={colTime}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Checked
                  </Text>
                </Box>
                <Box xcss={colSource}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Issue
                  </Text>
                </Box>
                <Box xcss={colNote}>
                  <Text size="small" weight="semibold" color="color.text.subtle">
                    Result
                  </Text>
                </Box>
              </Inline>
            </Box>
            {conflictChecks.map((cc, idx) => (
              <Box key={cc.issueKey} xcss={idx === 0 ? rowBase : rowBordered}>
                <Inline space="space.150" alignBlock="center">
                  <Box xcss={colTime}>
                    <Text size="small" color="color.text.subtle">
                      {formatTime(cc.checkedAt)}
                    </Text>
                  </Box>
                  <Box xcss={colSource}>
                    <Text size="small" weight="semibold">
                      {cc.issueKey}
                    </Text>
                  </Box>
                  <Box xcss={colNote}>
                    <Lozenge appearance={cc.conflictCount > 0 ? 'moved' : 'success'}>
                      {cc.conflictCount > 0
                        ? `${cc.conflictCount} possible conflict(s)`
                        : 'Clean'}
                    </Lozenge>
                  </Box>
                </Inline>
              </Box>
            ))}
          </Box>
        </Stack>
      ) : null}
    </Stack>
  );
}
