import { Box, Heading, Inline, Link, Stack, Tag, TagGroup, Text, xcss } from '@forge/react';
import { StatusLozenge } from './StatusLozenge.jsx';

const cardStyle = xcss({
  padding: 'space.150',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.large',
});

const titleColStyle = xcss({
  flexGrow: 1,
  minWidth: '0px',
});

/**
 * Renders a concise decision summary card.
 *
 * @param {{ decision: Record<string, any> }} props
 */
export function DecisionCard({ decision }) {
  const dateLabel = decision.decidedAt ? String(decision.decidedAt).slice(0, 10) : '';
  const sourceLabel =
    decision.source?.issueKey ||
    decision.source?.spaceKey ||
    (decision.source?.type === 'manual' ? 'Manual' : decision.source?.type || 'Manual');

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="start" spread="space-between">
          <Box xcss={titleColStyle}>
            <Heading as="h4" size="xsmall">
              {decision.title}
            </Heading>
          </Box>
          <StatusLozenge status={decision.status} />
        </Inline>

        <Text size="small">{decision.summary}</Text>

        {decision.rationale ? (
          <Text size="small" color="color.text.subtle">
            Rationale: {decision.rationale}
          </Text>
        ) : null}

        <Inline space="space.150" alignBlock="center" shouldWrap spread="space-between">
          <Text size="small" color="color.text.subtlest">
            {sourceLabel}
            {dateLabel ? ` · ${dateLabel}` : ''}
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
