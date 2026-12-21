import React from 'react';
import { Badge, Box, Heading, Inline, Link, Stack, Text, xcss } from '@forge/react';

const containerStyle = xcss({
  padding: 'space.200',
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.large',
});

const sectionDividerStyle = xcss({
  paddingBlockStart: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

function SectionHeader({ title, count }) {
  return (
    <Inline space="space.100" alignBlock="center">
      <Heading as="h4" size="xxsmall">
        {title}
      </Heading>
      <Badge>{count}</Badge>
    </Inline>
  );
}

/**
 * Renders an issue's work briefing (prior attempts, incidents, open questions, who to ask).
 *
 * @param {{ briefing: Record<string, any> | null }} props
 */
export function BriefingView({ briefing }) {
  if (!briefing) return null;

  const priorAttempts = briefing.priorAttempts || [];
  const incidents = briefing.incidents || [];
  const openQuestions = briefing.openQuestions || [];
  const whoToAsk = briefing.whoToAsk || [];

  return (
    <Box xcss={containerStyle}>
      <Stack space="space.150">
        <Heading as="h3" size="small">
          Work briefing for {briefing.issue?.key}
        </Heading>

        <Stack space="space.075">
          <SectionHeader title="Prior attempts" count={priorAttempts.length} />
          {priorAttempts.length ? (
            priorAttempts.map((item) => (
              <Text key={item.key} size="small">
                {item.url ? (
                  <Link href={item.url} openNewTab>
                    {item.key}
                  </Link>
                ) : (
                  item.key
                )}
                {`: ${item.summary} (${item.reason || item.resolution || item.status})`}
              </Text>
            ))
          ) : (
            <Text size="small" color="color.text.subtle">
              No prior Won&apos;t Do or reverted attempts found in this area.
            </Text>
          )}
        </Stack>

        <Box xcss={sectionDividerStyle}>
          <Stack space="space.075">
            <SectionHeader title="Related incidents" count={incidents.length} />
            {incidents.length ? (
              incidents.map((inc) => (
                <Text key={inc.key} size="small">
                  {inc.url ? (
                    <Link href={inc.url} openNewTab>
                      {inc.key}
                    </Link>
                  ) : (
                    inc.key
                  )}
                  {`: ${inc.summary} (${inc.priority || inc.issueType})`}
                </Text>
              ))
            ) : (
              <Text size="small" color="color.text.subtle">
                No related high-severity incidents in the last 180 days.
              </Text>
            )}
          </Stack>
        </Box>

        <Box xcss={sectionDividerStyle}>
          <Stack space="space.075">
            <SectionHeader title="Open questions" count={openQuestions.length} />
            {openQuestions.length ? (
              openQuestions.map((q) => (
                <Text key={q.commentId || q.text} size="small">
                  {q.author}: &ldquo;{q.text}&rdquo;
                </Text>
              ))
            ) : (
              <Text size="small" color="color.text.subtle">
                No unresolved questions in the last 30 days.
              </Text>
            )}
          </Stack>
        </Box>

        <Box xcss={sectionDividerStyle}>
          <Stack space="space.075">
            <SectionHeader title="Who to ask" count={whoToAsk.length} />
            {whoToAsk.length ? (
              whoToAsk.map((person) => (
                <Text key={person.accountId} size="small">
                  <Text as="strong">{person.displayName}</Text> — {person.reason}
                </Text>
              ))
            ) : (
              <Text size="small" color="color.text.subtle">
                No historical contributors identified yet.
              </Text>
            )}
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
