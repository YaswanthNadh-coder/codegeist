import React from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Link,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  ProgressBar,
  Stack,
  Tag,
  TagGroup,
  Text,
  Tooltip,
  xcss,
} from '@forge/react';
import { formatRelative } from '../../utils/format.js';
import { StatusLozenge } from './StatusLozenge.jsx';

const metaBox = xcss({
  padding: 'space.150',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.large',
});

const sectionDivider = xcss({
  paddingBlockStart: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

const DETECTION_LABEL = {
  heuristic: 'Automatic detection (heuristic)',
  agent: 'AI agent extraction',
  manual: 'Recorded manually',
};

/**
 * Full decision inspection modal with rationale, confidence bar, deciders,
 * supersession chain, Teamwork Graph sync status, and review actions.
 *
 * @param {{
 *   decision: Record<string, any> | null,
 *   busy?: boolean,
 *   onClose: () => void,
 *   onAccept: (decisionId: string) => void,
 *   onSupersede: (decision: Record<string, any>) => void,
 *   onDismiss: (decisionId: string) => void
 * }} props
 */
export function DecisionDetailModal({
  decision,
  busy = false,
  onClose,
  onAccept,
  onSupersede,
  onDismiss,
}) {
  if (!decision) {
    return <ModalTransition>{null}</ModalTransition>;
  }

  const confidenceVal =
    typeof decision.confidence === 'number' && Number.isFinite(decision.confidence)
      ? Math.max(0, Math.min(1, decision.confidence))
      : 1;
  const confidencePct = Math.round(confidenceVal * 100);
  const canAccept = decision.status === 'proposed';
  const canSupersede = decision.status !== 'superseded' && decision.status !== 'dismissed';
  const canDismiss = decision.status !== 'dismissed';

  return (
    <ModalTransition>
      <Modal onClose={onClose} width="large">
        <ModalHeader>
          <ModalTitle>{decision.title}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <Stack space="space.200">
            <Inline space="space.100" alignBlock="center" shouldWrap>
              <StatusLozenge status={decision.status} />
              {decision.scope?.projectKey ? <Lozenge>{decision.scope.projectKey}</Lozenge> : null}
              <Lozenge appearance={decision.graph?.ingested ? 'success' : 'default'}>
                {decision.graph?.ingested ? 'Synced to graph' : 'Not in graph'}
              </Lozenge>
            </Inline>

            <Stack space="space.050">
              <Heading as="h4" size="xxsmall">
                Summary
              </Heading>
              <Text>{decision.summary}</Text>
            </Stack>

            <Stack space="space.050">
              <Heading as="h4" size="xxsmall">
                Rationale
              </Heading>
              {decision.rationale ? (
                <Text>{decision.rationale}</Text>
              ) : (
                <Text color="color.text.subtle">No rationale recorded.</Text>
              )}
            </Stack>

            <Box xcss={metaBox}>
              <Stack space="space.100">
                <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
                  <Text size="small" color="color.text.subtle">
                    Detection method
                  </Text>
                  <Text size="small" weight="semibold">
                    {DETECTION_LABEL[decision.detection] || decision.detection || 'Recorded manually'}
                  </Text>
                </Inline>

                <Stack space="space.050">
                  <Inline space="space.150" alignBlock="center" spread="space-between">
                    <Text size="small" color="color.text.subtle">
                      Detection confidence
                    </Text>
                    <Text size="small" weight="semibold">
                      {confidencePct}%
                    </Text>
                  </Inline>
                  <ProgressBar
                    value={confidenceVal}
                    appearance={confidenceVal >= 0.7 ? 'success' : 'default'}
                    ariaLabel={`Detection confidence ${confidencePct} percent`}
                  />
                </Stack>

                <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
                  <Text size="small" color="color.text.subtle">
                    Recorded date
                  </Text>
                  {decision.decidedAt ? (
                    <Tooltip content={String(decision.decidedAt)}>
                      <Text size="small">{formatRelative(String(decision.decidedAt))}</Text>
                    </Tooltip>
                  ) : (
                    <Text size="small">—</Text>
                  )}
                </Inline>

                {decision.source?.url ? (
                  <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
                    <Text size="small" color="color.text.subtle">
                      Source
                    </Text>
                    <Link href={decision.source.url} openNewTab>
                      {decision.source.issueKey || decision.source.spaceKey || 'Open source'}
                    </Link>
                  </Inline>
                ) : null}

                {decision.cues?.length ? (
                  <Stack space="space.050">
                    <Text size="small" color="color.text.subtle">
                      Why detected (matched cues)
                    </Text>
                    <TagGroup>
                      {decision.cues.slice(0, 8).map((cue) => (
                        <Tag key={cue} text={cue} />
                      ))}
                    </TagGroup>
                  </Stack>
                ) : null}

                {decision.snippet ? (
                  <Stack space="space.025">
                    <Text size="small" color="color.text.subtle">
                      Source snippet
                    </Text>
                    <Text size="small">&ldquo;{decision.snippet}&rdquo;</Text>
                  </Stack>
                ) : null}

                {decision.dismissReason ? (
                  <Stack space="space.025">
                    <Text size="small" color="color.text.subtle">
                      Dismissal reason
                    </Text>
                    <Text size="small">{decision.dismissReason}</Text>
                  </Stack>
                ) : null}
              </Stack>
            </Box>

            {decision.decidedBy?.length || decision.deciderNames?.length ? (
              <Box xcss={sectionDivider}>
                <Stack space="space.075">
                  <Heading as="h4" size="xxsmall">
                    Decided by
                  </Heading>
                  <Inline space="space.100" alignBlock="center" shouldWrap>
                    {(decision.deciderNames?.length
                      ? decision.deciderNames
                      : decision.decidedBy.map(() => 'Unknown user')
                    ).map((name, idx) => (
                      <Lozenge key={`${name}-${idx}`}>{name}</Lozenge>
                    ))}
                  </Inline>
                </Stack>
              </Box>
            ) : null}

            {decision.supersedes || decision.supersededBy ? (
              <Box xcss={sectionDivider}>
                <Stack space="space.075">
                  <Heading as="h4" size="xxsmall">
                    Supersession chain
                  </Heading>
                  {decision.supersedes ? (
                    <Text size="small">
                      Supersedes:{' '}
                      <Text as="strong">{decision.supersedesTitle || decision.supersedes}</Text>
                    </Text>
                  ) : null}
                  {decision.supersededBy ? (
                    <Text size="small">
                      Superseded by:{' '}
                      <Text as="strong">
                        {decision.supersededByTitle || decision.supersededBy}
                      </Text>
                    </Text>
                  ) : null}
                </Stack>
              </Box>
            ) : null}

            {decision.relatedIssueKeys?.length ? (
              <Box xcss={sectionDivider}>
                <Stack space="space.075">
                  <Heading as="h4" size="xxsmall">
                    Related issues
                  </Heading>
                  <TagGroup>
                    {decision.relatedIssueKeys.slice(0, 12).map((key) => (
                      <Tag key={key} text={key} />
                    ))}
                  </TagGroup>
                </Stack>
              </Box>
            ) : null}
          </Stack>
        </ModalBody>
        <ModalFooter>
          <Button appearance="subtle" onClick={onClose} isDisabled={busy}>
            Close
          </Button>
          {canDismiss ? (
            <Button appearance="subtle" isDisabled={busy} onClick={() => onDismiss(decision.id)}>
              Dismiss
            </Button>
          ) : null}
          {canSupersede ? (
            <Button isDisabled={busy} onClick={() => onSupersede(decision)}>
              Supersede
            </Button>
          ) : null}
          {canAccept ? (
            <Button appearance="primary" isDisabled={busy} onClick={() => onAccept(decision.id)}>
              Accept decision
            </Button>
          ) : null}
        </ModalFooter>
      </Modal>
    </ModalTransition>
  );
}
