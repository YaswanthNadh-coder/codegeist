import React from 'react';
import {
  Box,
  Button,
  Inline,
  Link,
  SectionMessage,
  SectionMessageAction,
  Stack,
  Tag,
  TagGroup,
  Text,
} from '@forge/react';

/**
 * Displays a possible conflict warning banner with Confirm and Dismiss actions.
 *
 * @param {{
 *   conflict: {
 *     decisionId: string,
 *     decisionTitle: string,
 *     decisionStatus: string,
 *     decisionUrl?: string,
 *     score: number,
 *     reason: string,
 *     matchedTerms?: string[]
 *   },
 *   busy?: boolean,
 *   onConfirm: (decisionId: string) => void,
 *   onDismiss: (decisionId: string) => void
 * }} props
 */
export function ConflictBanner({ conflict, busy = false, onConfirm, onDismiss }) {
  const confidencePct = Math.round((conflict.score || 0) * 100);
  const actions = conflict.decisionUrl
    ? [
        <SectionMessageAction key="open" href={conflict.decisionUrl}>
          Open decision source
        </SectionMessageAction>,
      ]
    : undefined;

  return (
    <SectionMessage
      appearance="warning"
      title={`Possible conflict (${confidencePct}% match)`}
      actions={actions}
    >
      <Stack space="space.100">
        <Text weight="semibold">{conflict.decisionTitle}</Text>
        <Text color="color.text.subtle">{conflict.reason}</Text>
        {conflict.decisionUrl ? (
          <Text size="small" color="color.text.subtlest">
            Recorded on{' '}
            <Link href={conflict.decisionUrl} openNewTab>
              source thread
            </Link>
          </Text>
        ) : null}
        {conflict.matchedTerms?.length ? (
          <TagGroup>
            {conflict.matchedTerms.slice(0, 6).map((term) => (
              <Tag key={term} text={term} />
            ))}
          </TagGroup>
        ) : null}
        <Box paddingBlockStart="space.050">
          <Inline space="space.100" alignBlock="center" shouldWrap>
            <Button
              appearance="warning"
              isDisabled={busy}
              onClick={() => onConfirm(conflict.decisionId)}
            >
              Confirm conflict
            </Button>
            <Button
              appearance="subtle"
              isDisabled={busy}
              onClick={() => onDismiss(conflict.decisionId)}
            >
              Dismiss
            </Button>
          </Inline>
        </Box>
      </Stack>
    </SectionMessage>
  );
}
