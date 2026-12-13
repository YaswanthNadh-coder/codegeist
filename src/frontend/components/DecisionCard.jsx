import { Box, Heading, Inline, Link, Stack, Tag, TagGroup, Text, xcss } from '@forge/react';
import { StatusLozenge } from './StatusLozenge.jsx';

const cardStyle = xcss({
  padding: 'space.150',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius',
});

/**
 * Renders a concise decision summary card.
 *
 * @param {{ decision: Record<string, any> }} props
 */
export function DecisionCard({ decision }) {
  const dateLabel = decision.decidedAt ? String(decision.decidedAt).slice(0, 10) : '';
  const sourceLabel = decision.source?.issueKey || decision.source?.spaceKey || decision.source?.type || 'manual';

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center" spread="space-between">
          <Heading as="h4">{decision.title}</Heading>
          <StatusLozenge status={decision.status} />
        </Inline>
        <Text>{decision.summary}</Text>
        {decision.rationale ? (
          <Text>Rationale: {decision.rationale}</Text>
        ) : null}
        <Inline space="space.150" alignBlock="center">
          <Text>
            {sourceLabel}
            {dateLabel ? ` • ${dateLabel}` : ''}
          </Text>
          {decision.source?.url ? (
            <Link href={decision.source.url} openNewTab>
              Open source
            </Link>
          ) : null}
        </Inline>
        {decision.scope?.components?.length ? (
          <TagGroup>
            {decision.scope.components.slice(0, 4).map((comp) => (
              <Tag key={comp} text={comp} />
            ))}
          </TagGroup>
        ) : null}
      </Stack>
    </Box>
  );
}
