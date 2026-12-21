import React, { useMemo, useState } from 'react';
import { invoke } from '@forge/bridge';
import {
  Badge,
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Select,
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

const EXAMPLE_SUMMARY = 'Switch ledger storage to DynamoDB';
const EXAMPLE_DESCRIPTION =
  'Replace Postgres with DynamoDB for ledger transaction items to reduce write latency.';

/**
 * Interactive dry-run conflict tester. Checks proposed issue text against viewable
 * active decisions in an allow-listed project without creating Jira issues.
 *
 * @param {{ allowedProjects?: string[], allProjects?: string[] }} props
 */
export function ConflictTester({ allowedProjects = [], allProjects = [] }) {
  const projectList = useMemo(
    () => [...new Set([...allowedProjects, ...allProjects].filter(Boolean))].sort(),
    [allowedProjects, allProjects]
  );
  const projectOptions = useMemo(
    () => projectList.map((k) => ({ label: k, value: k })),
    [projectList]
  );

  const [projectOpt, setProjectOpt] = useState(projectOptions[0] || null);
  const [summary, setSummary] = useState('');
  const [description, setDescription] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const effectiveProject = projectOpt || projectOptions[0] || null;

  const handleRun = async () => {
    if (!effectiveProject?.value) {
      setError('Allow-list a Jira project in Precedent settings first.');
      return;
    }
    if (!summary.trim() && !description.trim()) {
      setError('Enter an issue summary or description to test.');
      return;
    }
    setRunning(true);
    setError('');
    try {
      const res = await invoke('testConflicts', {
        projectKey: effectiveProject.value,
        summary,
        description,
      });
      if (res?.error) {
        setError(res.error);
      } else {
        setResult(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to check conflicts.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Stack space="space.050">
          <Heading as="h3" size="small">
            Test conflict detection
          </Heading>
          <Text size="small" color="color.text.subtle">
            Preview whether a proposed Jira issue would trigger a Possible conflict warning against
            your active decisions — no Jira issue is created.
          </Text>
        </Stack>

        {error ? (
          <SectionMessage appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        ) : null}

        <Stack space="space.050">
          <Label labelFor="conflict-project">Project</Label>
          <Select
            inputId="conflict-project"
            options={projectOptions}
            value={effectiveProject}
            placeholder="Select a project…"
            onChange={(opt) => setProjectOpt(opt || null)}
          />
        </Stack>

        <Stack space="space.050">
          <Label labelFor="conflict-summary">Issue summary</Label>
          <Textfield
            id="conflict-summary"
            value={summary}
            placeholder="Switch ledger storage to DynamoDB"
            onChange={(e) => setSummary(e?.target?.value ?? e ?? '')}
          />
        </Stack>

        <Stack space="space.050">
          <Label labelFor="conflict-desc">Description</Label>
          <TextArea
            id="conflict-desc"
            value={description}
            placeholder="Replace Postgres with DynamoDB for transaction items…"
            onChange={(e) => setDescription(e?.target?.value ?? e ?? '')}
          />
        </Stack>

        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button appearance="primary" isDisabled={running} onClick={handleRun}>
            {running ? 'Checking…' : 'Check conflicts'}
          </Button>
          <Button
            isDisabled={running}
            onClick={() => {
              setSummary(EXAMPLE_SUMMARY);
              setDescription(EXAMPLE_DESCRIPTION);
              setError('');
              setResult(null);
            }}
          >
            Use example
          </Button>
        </Inline>

        {result ? (
          <Stack space="space.150">
            {result.candidates?.length > 0 ? (
              result.candidates.map((cand) => {
                const pct = Math.round((cand.score || 0) * 100);
                return (
                  <Box key={cand.decisionId} xcss={resultBox}>
                    <Stack space="space.100">
                      <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
                        <Inline space="space.100" alignBlock="center">
                          <Lozenge appearance="moved">Possible conflict</Lozenge>
                          <StatusLozenge status={cand.status} />
                        </Inline>
                        <Badge appearance="important">{pct}% match</Badge>
                      </Inline>
                      <Text weight="semibold">{cand.title}</Text>
                      <Text size="small" color="color.text.subtle">
                        {cand.explanation}
                      </Text>
                      <ProgressBar
                        value={Math.max(0, Math.min(1, Number(cand.score || 0)))}
                        ariaLabel={`Conflict match ${pct} percent`}
                      />
                      {cand.matchedTerms?.length ? (
                        <TagGroup>
                          {cand.matchedTerms.slice(0, 8).map((term) => (
                            <Tag key={term} text={term} />
                          ))}
                        </TagGroup>
                      ) : null}
                    </Stack>
                  </Box>
                );
              })
            ) : (
              <SectionMessage appearance="success" title="No conflicts above threshold (0.35)">
                <Text>
                  Checked {result.checkedDecisions || 0} viewable decision(s) in {result.projectKey}
                  . Try clicking &ldquo;Use example&rdquo; after loading sample data to see a live
                  match.
                </Text>
              </SectionMessage>
            )}
          </Stack>
        ) : null}
      </Stack>
    </Box>
  );
}
