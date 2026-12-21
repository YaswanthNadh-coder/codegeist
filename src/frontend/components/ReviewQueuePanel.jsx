import React, { useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Checkbox,
  EmptyState,
  Inline,
  Link,
  Stack,
  Tag,
  TagGroup,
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

const bulkBar = xcss({
  padding: 'space.150',
  backgroundColor: 'elevation.surface.sunken',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.large',
});

const colCheck = xcss({ width: '28px', minWidth: '28px' });
const colDecision = xcss({ flexGrow: 1, minWidth: '240px' });
const colConf = xcss({ width: '88px', minWidth: '88px' });
const colSource = xcss({ width: '104px', minWidth: '104px' });
const colActions = xcss({ width: '240px', minWidth: '240px', textAlign: 'right' });

function formatSourceLabel(source) {
  if (!source) return 'Manual';
  if (source.issueKey) return source.issueKey;
  if (source.spaceKey) return `${source.spaceKey} page`;
  return source.type || 'Manual';
}

/**
 * Review queue tab with "Why detected" cues/snippet, bulk select (max 25),
 * edit-before-accept, and reject-with-reason actions.
 *
 * @param {{
 *   items: Array<Record<string, any>>,
 *   busy: boolean,
 *   onDetails: (decision: Record<string, any>) => void,
 *   onEditAccept: (decision: Record<string, any>) => void,
 *   onReject: (decision: Record<string, any>) => void,
 *   onBulk: (ids: string[], action: 'accept' | 'dismiss') => void
 * }} props
 */
export function ReviewQueuePanel({
  items = [],
  busy = false,
  onDetails,
  onEditAccept,
  onReject,
  onBulk,
}) {
  const [selectedIds, setSelectedIds] = useState([]);

  if (items.length === 0) {
    return (
      <EmptyState
        header="Review queue is empty"
        description="All detected proposals have been reviewed. Only accepted decisions sync to Teamwork Graph."
      />
    );
  }

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id].slice(0, 25)
    );
  };

  const toggleAll = () => {
    if (selectedIds.length === items.slice(0, 25).length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.slice(0, 25).map((d) => d.id));
    }
  };

  const handleBulk = (action) => {
    if (selectedIds.length === 0) return;
    onBulk(selectedIds, action);
    setSelectedIds([]);
  };

  return (
    <Stack space="space.150">
      {selectedIds.length > 0 ? (
        <Box xcss={bulkBar}>
          <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
            <Text size="small" weight="semibold">
              {selectedIds.length} selected (max 25 per batch)
            </Text>
            <Inline space="space.100" alignBlock="center">
              <Button
                appearance="primary"
                spacing="compact"
                isDisabled={busy}
                onClick={() => handleBulk('accept')}
              >
                Accept selected
              </Button>
              <Button
                spacing="compact"
                isDisabled={busy}
                onClick={() => handleBulk('dismiss')}
              >
                Reject selected
              </Button>
              <Button
                appearance="subtle"
                spacing="compact"
                onClick={() => setSelectedIds([])}
              >
                Clear
              </Button>
            </Inline>
          </Inline>
        </Box>
      ) : null}

      <Box xcss={tableContainer}>
        <Box xcss={tableHeaderRow}>
          <Inline space="space.150" alignBlock="center">
            <Box xcss={colCheck}>
              <Checkbox
                label=""
                isChecked={
                  items.length > 0 && selectedIds.length === Math.min(items.length, 25)
                }
                onChange={toggleAll}
              />
            </Box>
            <Box xcss={colDecision}>
              <Text size="small" weight="semibold" color="color.text.subtle">
                Proposed decision &amp; why detected
              </Text>
            </Box>
            <Box xcss={colConf}>
              <Text size="small" weight="semibold" color="color.text.subtle">
                Confidence
              </Text>
            </Box>
            <Box xcss={colSource}>
              <Text size="small" weight="semibold" color="color.text.subtle">
                Source
              </Text>
            </Box>
            <Box xcss={colActions}>
              <Text size="small" weight="semibold" color="color.text.subtle" align="end">
                Review
              </Text>
            </Box>
          </Inline>
        </Box>

        {items.map((d, idx) => (
          <Box key={d.id} xcss={idx === 0 ? rowBase : rowBordered}>
            <Inline space="space.150" alignBlock="start">
              <Box xcss={colCheck}>
                <Checkbox
                  label=""
                  isChecked={selectedIds.includes(d.id)}
                  onChange={() => toggleOne(d.id)}
                />
              </Box>
              <Box xcss={colDecision}>
                <Stack space="space.050">
                  <Text weight="semibold">{d.title}</Text>
                  <Text size="small" color="color.text.subtle" maxLines={2}>
                    {d.summary}
                  </Text>
                  {d.snippet ? (
                    <Text size="small" color="color.text.subtlest">
                      Snippet: &ldquo;{d.snippet}&rdquo;
                    </Text>
                  ) : null}
                  {d.decidedAt ? (
                    <Tooltip content={String(d.decidedAt)}>
                      <Text size="small" color="color.text.subtlest">
                        Detected {formatRelative(String(d.decidedAt))}
                      </Text>
                    </Tooltip>
                  ) : null}
                  {d.cues?.length ? (
                    <TagGroup>
                      {d.cues.slice(0, 5).map((cue) => (
                        <Tag key={cue} text={cue} />
                      ))}
                    </TagGroup>
                  ) : null}
                </Stack>
              </Box>
              <Box xcss={colConf}>
                <Badge>{Math.round((d.confidence ?? 0) * 100)}%</Badge>
              </Box>
              <Box xcss={colSource}>
                {d.source?.url ? (
                  <Link href={d.source.url} openNewTab>
                    {formatSourceLabel(d.source)}
                  </Link>
                ) : (
                  <Text size="small" color="color.text.subtle">
                    {formatSourceLabel(d.source)}
                  </Text>
                )}
              </Box>
              <Box xcss={colActions}>
                <Inline space="space.050" alignInline="end" alignBlock="center">
                  <Button
                    appearance="subtle"
                    spacing="compact"
                    onClick={() => onDetails(d)}
                  >
                    Details
                  </Button>
                  <Button
                    appearance="primary"
                    spacing="compact"
                    isDisabled={busy}
                    onClick={() => onEditAccept(d)}
                  >
                    Edit &amp; accept
                  </Button>
                  <Button
                    appearance="subtle"
                    spacing="compact"
                    isDisabled={busy}
                    onClick={() => onReject(d)}
                  >
                    Reject
                  </Button>
                </Inline>
              </Box>
            </Inline>
          </Box>
        ))}
      </Box>
    </Stack>
  );
}
