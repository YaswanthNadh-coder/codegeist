import {
  Button,
  ButtonGroup,
  Link,
  SectionMessage,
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

  return (
    <SectionMessage
      appearance="warning"
      title={`Possible conflict (${confidencePct}% match): ${conflict.decisionTitle}`}
    >
      <Stack space="space.100">
        <Text>{conflict.reason}</Text>
        {conflict.decisionUrl ? (
          <Text>
            Source decision:{' '}
            <Link href={conflict.decisionUrl} openNewTab>
              {conflict.decisionTitle}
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
        <ButtonGroup>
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
        </ButtonGroup>
      </Stack>
    </SectionMessage>
  );
}
