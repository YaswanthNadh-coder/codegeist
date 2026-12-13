import { Box, Heading, Link, Stack, Text, xcss } from '@forge/react';

const sectionStyle = xcss({
  padding: 'space.150',
  backgroundColor: 'color.background.neutral',
  borderRadius: 'border.radius',
});

/**
 * Renders an issue's work briefing (prior attempts, incidents, open questions, who to ask).
 *
 * @param {{ briefing: Record<string, any> | null }} props
 */
export function BriefingView({ briefing }) {
  if (!briefing) return null;

  return (
    <Box xcss={sectionStyle}>
      <Stack space="space.150">
        <Heading as="h3">Work Briefing for {briefing.issue?.key}</Heading>

        <Stack space="space.050">
          <Heading as="h4">Prior Attempts ({briefing.priorAttempts?.length || 0})</Heading>
          {briefing.priorAttempts?.length ? (
            briefing.priorAttempts.map((item) => (
              <Text key={item.key}>
                •{' '}
                {item.url ? (
                  <Link href={item.url} openNewTab>
                    {item.key}
                  </Link>
                ) : (
                  item.key
                )}
                : {item.summary} ({item.reason || item.resolution || item.status})
              </Text>
            ))
          ) : (
            <Text>No prior Won&apos;t Do / reverted attempts found in this area.</Text>
          )}
        </Stack>

        <Stack space="space.050">
          <Heading as="h4">Related Incidents ({briefing.incidents?.length || 0})</Heading>
          {briefing.incidents?.length ? (
            briefing.incidents.map((inc) => (
              <Text key={inc.key}>
                •{' '}
                {inc.url ? (
                  <Link href={inc.url} openNewTab>
                    {inc.key}
                  </Link>
                ) : (
                  inc.key
                )}
                : {inc.summary} [{inc.priority || inc.issueType}]
              </Text>
            ))
          ) : (
            <Text>No related high-severity incidents in the last 180 days.</Text>
          )}
        </Stack>

        <Stack space="space.050">
          <Heading as="h4">Open Questions ({briefing.openQuestions?.length || 0})</Heading>
          {briefing.openQuestions?.length ? (
            briefing.openQuestions.map((q) => (
              <Text key={q.commentId || q.text}>
                • {q.author}: &quot;{q.text}&quot;
              </Text>
            ))
          ) : (
            <Text>No unresolved questions in the last 30 days.</Text>
          )}
        </Stack>

        <Stack space="space.050">
          <Heading as="h4">Who to Ask ({briefing.whoToAsk?.length || 0})</Heading>
          {briefing.whoToAsk?.length ? (
            briefing.whoToAsk.map((person) => (
              <Text key={person.accountId}>
                • {person.displayName} — {person.reason}
              </Text>
            ))
          ) : (
            <Text>No historical contributors identified yet.</Text>
          )}
        </Stack>
      </Stack>
    </Box>
  );
}
