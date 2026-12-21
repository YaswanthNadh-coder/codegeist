import React, { useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Box,
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Stack,
  Tag,
  TagGroup,
  Text,
  TextArea,
  Textfield,
  xcss,
} from '@forge/react';
import { StatusLozenge } from './StatusLozenge.jsx';

const cardStyle = xcss({
  padding: 'space.250',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
});

const resultBox = xcss({
  padding: 'space.200',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.large',
});

const SAMPLE_TEXT =
  'We decided to use Postgres, not DynamoDB, because we need strict ACID transactions and multi-row ledger invariants.';

/**
 * Interactive dry-run detector sandbox. Calls `testDetection` resolver without writing to KVS.
 */
export function DetectionTester() {
  const [text, setText] = useState(SAMPLE_TEXT);
  const [labels, setLabels] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const handleRun = async () => {
    if (!text.trim()) {
      setError('Paste a comment or ADR snippet to test.');
      return;
    }
    setRunning(true);
    setError('');
    try {
      const res = await invoke('testDetection', { text, labels });
      if (res?.error) {
        setError(res.error);
      } else {
        setResult(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run detection preview.');
    } finally {
      setRunning(false);
    }
  };

  const scoreVal = Math.max(0, Math.min(1, Number(result?.scored?.score || 0)));
  const scorePct = Math.round(scoreVal * 100);
  const thresholdPct = Math.round(Number(result?.threshold || 0.42) * 100);

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Stack space="space.050">
          <Heading as="h3" size="small">
            Test decision detection
          </Heading>
          <Text size="small" color="color.text.subtle">
            Paste any Jira comment or Confluence snippet to preview how Precedent scores and
            extracts it against your saved threshold. Nothing is stored.
          </Text>
        </Stack>

        {error ? (
          <SectionMessage appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        ) : null}

        <Stack space="space.050">
          <Label labelFor="tester-text">Sample text</Label>
          <TextArea
            id="tester-text"
            value={text}
            placeholder="Decision: Standardize on Zod for runtime payload validation…"
            onChange={(e) => setText(e?.target?.value ?? e ?? '')}
          />
        </Stack>

        <Stack space="space.050">
          <Label labelFor="tester-labels">Optional Jira labels (comma-separated)</Label>
          <Textfield
            id="tester-labels"
            value={labels}
            placeholder="decision, adr, architecture"
            onChange={(e) => setLabels(e?.target?.value ?? e ?? '')}
          />
          <HelperMessage>Adding &ldquo;decision&rdquo; or &ldquo;adr&rdquo; counts as an explicit marker.</HelperMessage>
        </Stack>

        <Inline space="space.100" alignBlock="center">
          <Button appearance="primary" isDisabled={running} onClick={handleRun}>
            {running ? 'Testing…' : 'Run detection'}
          </Button>
          <Button
            appearance="subtle"
            isDisabled={running}
            onClick={() => {
              setText(SAMPLE_TEXT);
              setLabels('');
              setResult(null);
              setError('');
            }}
          >
            Reset sample
          </Button>
        </Inline>

        {result ? (
          <Box xcss={resultBox}>
            <Stack space="space.150">
              <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={result.clearsThreshold ? 'success' : 'default'}>
                    {result.clearsThreshold ? 'Captured as decision' : 'Ignored'}
                  </Lozenge>
                  {result.scored?.status ? <StatusLozenge status={result.scored.status} /> : null}
                </Inline>
                <Text size="small" color="color.text.subtle">
                  Threshold: {thresholdPct}%
                </Text>
              </Inline>

              <Stack space="space.050">
                <Inline space="space.100" alignBlock="center" spread="space-between">
                  <Text size="small" weight="semibold">
                    Confidence score
                  </Text>
                  <Text size="small" weight="semibold">
                    {scorePct}%
                  </Text>
                </Inline>
                <ProgressBar
                  value={scoreVal}
                  appearance={result.clearsThreshold ? 'success' : 'default'}
                  ariaLabel={`Confidence score ${scorePct} percent`}
                />
              </Stack>

              {result.extracted ? (
                <Stack space="space.075">
                  <Text size="small">
                    <Text as="strong">Extracted title: </Text>
                    {result.extracted.title}
                  </Text>
                  {result.extracted.rationale ? (
                    <Text size="small">
                      <Text as="strong">Rationale: </Text>
                      {result.extracted.rationale}
                    </Text>
                  ) : null}
                  {result.extracted.rejectedTerms?.length ? (
                    <Text size="small">
                      <Text as="strong">Rejected terms: </Text>
                      {result.extracted.rejectedTerms.join(', ')}
                    </Text>
                  ) : null}
                </Stack>
              ) : (
                <Text size="small" color="color.text.subtle">
                  Did not clear the heuristic threshold ({thresholdPct}%). Try adding a clear cue
                  such as &ldquo;Decision:&rdquo;, &ldquo;We decided to&rdquo;, or &ldquo;/decision&rdquo;.
                </Text>
              )}

              {result.scored?.cues?.length ? (
                <Stack space="space.050">
                  <Text size="small" color="color.text.subtle">
                    Matched signals
                  </Text>
                  <TagGroup>
                    {result.scored.cues.slice(0, 12).map((cue) => (
                      <Tag key={cue} text={cue} />
                    ))}
                  </TagGroup>
                </Stack>
              ) : null}
            </Stack>
          </Box>
        ) : null}
      </Stack>
    </Box>
  );
}
