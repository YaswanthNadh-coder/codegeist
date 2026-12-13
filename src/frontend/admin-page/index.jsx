import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  Heading,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Toggle,
  xcss,
} from '@forge/react';

const panelBox = xcss({
  padding: 'space.200',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'border.radius',
});

const THRESHOLD_OPTIONS = [
  { label: 'Balanced (0.42 - recommended)', value: '0.42' },
  { label: 'Sensitive (0.35)', value: '0.35' },
  { label: 'Strict (0.55)', value: '0.55' },
  { label: 'High confidence only (0.70)', value: '0.7' },
];

function AdminPageApp() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [notice, setNotice] = useState(null);

  const [projects, setProjects] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [selectedProjects, setSelectedProjects] = useState([]);
  const [selectedSpaces, setSelectedSpaces] = useState([]);
  const [graphIngestion, setGraphIngestion] = useState(true);
  const [autoCommentOnConflict, setAutoCommentOnConflict] = useState(false);
  const [thresholdOpt, setThresholdOpt] = useState(THRESHOLD_OPTIONS[0]);

  const [ingestState, setIngestState] = useState(null);
  const [decisionCounts, setDecisionCounts] = useState({});
  const [totalDecisions, setTotalDecisions] = useState(0);
  const [eligibleDecisions, setEligibleDecisions] = useState(0);
  const [decisionsTruncated, setDecisionsTruncated] = useState(false);

  const loadAdmin = useCallback(async () => {
    setLoading(true);
    try {
      const res = await invoke('getAdminState');
      const cfg = res?.config || {};
      const projList = res?.projects || [];
      const spaceList = res?.spaces || [];

      setProjects(projList);
      setSpaces(spaceList);

      setSelectedProjects(
        (cfg.allowedProjects || []).map((key) => {
          const found = projList.find((p) => p.key === key);
          return { label: found ? `${found.key} — ${found.name}` : key, value: key };
        })
      );
      setSelectedSpaces(
        (cfg.allowedSpaces || []).map((key) => {
          const found = spaceList.find((s) => s.key === key);
          return { label: found ? `${found.key} — ${found.name}` : key, value: key };
        })
      );
      setGraphIngestion(Boolean(cfg.graphIngestion));
      setAutoCommentOnConflict(Boolean(cfg.autoCommentOnConflict));
      const matchedThresh =
        THRESHOLD_OPTIONS.find((o) => Number(o.value) === Number(cfg.confidenceThreshold)) ||
        THRESHOLD_OPTIONS[0];
      setThresholdOpt(matchedThresh);

      setIngestState(res?.ingestState || null);
      setDecisionCounts(res?.decisionCounts || {});
      setTotalDecisions(res?.totalDecisions || 0);
      setEligibleDecisions(res?.eligibleDecisions || 0);
      setDecisionsTruncated(Boolean(res?.decisionsTruncated));
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Precedent settings.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await invoke('saveAdminConfig', {
        allowedProjects: selectedProjects.map((o) => o.value),
        allowedSpaces: selectedSpaces.map((o) => o.value),
        graphIngestion,
        autoCommentOnConflict,
        confidenceThreshold: Number(thresholdOpt?.value || 0.42),
      });
      setNotice({ appearance: 'success', text: 'Precedent settings saved.' });
      await loadAdmin();
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to save settings.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleBackfill = async () => {
    setBackfilling(true);
    setNotice(null);
    try {
      const res = await invoke('runBackfill');
      setNotice({
        appearance: res?.hasConnection ? 'success' : 'warning',
        text:
          res?.message ||
          `Queued ${res?.queued || 0} of ${res?.eligible || 0} allow-listed decisions for Teamwork Graph backfill.`,
      });
      await loadAdmin();
    } finally {
      setBackfilling(false);
    }
  };

  if (loading) {
    return <Spinner size="large" />;
  }

  const projectOptions = projects.map((p) => ({ label: `${p.key} — ${p.name}`, value: p.key }));
  const spaceOptions = spaces.map((s) => ({ label: `${s.key} — ${s.name}`, value: s.key }));

  return (
    <Stack space="space.250">
      <Heading as="h2">Precedent Settings</Heading>

      <SectionMessage appearance="information" title="Privacy & allow-list guardrail">
        <Text>
          Only Jira projects and Confluence spaces explicitly allow-listed below are scanned for
          automatic decision detection and Teamwork Graph ingestion. Graph objects contain sanitized
          titles, summaries, and links only (never rationale or raw comment bodies).
        </Text>
      </SectionMessage>

      {notice ? <SectionMessage appearance={notice.appearance}>{notice.text}</SectionMessage> : null}

      <Box xcss={panelBox}>
        <Stack space="space.150">
          <Heading as="h3">Allow-listed Scope & Detection</Heading>

          <Stack space="space.050">
            <Label labelFor="admin-projects">Allow-listed Jira projects</Label>
            <Select
              inputId="admin-projects"
              isMulti
              options={projectOptions}
              value={selectedProjects}
              placeholder="Select Jira projects…"
              onChange={(opts) => setSelectedProjects(Array.isArray(opts) ? opts : [])}
            />
          </Stack>

          <Stack space="space.050">
            <Label labelFor="admin-spaces">Allow-listed Confluence spaces</Label>
            <Select
              inputId="admin-spaces"
              isMulti
              options={spaceOptions}
              value={selectedSpaces}
              placeholder="Select Confluence spaces…"
              onChange={(opts) => setSelectedSpaces(Array.isArray(opts) ? opts : [])}
            />
          </Stack>

          <Inline space="space.200" alignBlock="center">
            <Toggle
              id="toggle-graph"
              isChecked={graphIngestion}
              onChange={() => setGraphIngestion((v) => !v)}
            />
            <Label labelFor="toggle-graph">
              Ingest allow-listed decisions into Teamwork Graph
            </Label>
          </Inline>

          <Inline space="space.200" alignBlock="center">
            <Toggle
              id="toggle-autocomment"
              isChecked={autoCommentOnConflict}
              onChange={() => setAutoCommentOnConflict((v) => !v)}
            />
            <Label labelFor="toggle-autocomment">
              Auto-comment on Jira issues when a possible conflict is detected
            </Label>
          </Inline>

          <Stack space="space.050">
            <Label labelFor="admin-threshold">Heuristic detection threshold</Label>
            <Select
              inputId="admin-threshold"
              options={THRESHOLD_OPTIONS}
              value={thresholdOpt}
              onChange={(opt) => setThresholdOpt(opt)}
            />
          </Stack>

          <ButtonGroup>
            <Button appearance="primary" onClick={handleSave} isDisabled={saving}>
              {saving ? 'Saving…' : 'Save settings'}
            </Button>
          </ButtonGroup>
        </Stack>
      </Box>

      <Box xcss={panelBox}>
        <Stack space="space.150">
          <Inline space="space.100" alignBlock="center" spread="space-between">
            <Heading as="h3">Teamwork Graph & Store Diagnostics</Heading>
            <Lozenge
              appearance={
                ingestState?.status === 'connected'
                  ? 'success'
                  : ingestState?.status === 'error'
                    ? 'removed'
                    : 'default'
              }
            >
              {(ingestState?.status || 'disconnected').toUpperCase()}
            </Lozenge>
          </Inline>

          <Inline space="space.150" alignBlock="center">
            <Text>Total Decisions</Text>
            <Badge appearance="primary">{totalDecisions}</Badge>
            <Text>Eligible for Graph</Text>
            <Badge appearance="added">{eligibleDecisions}</Badge>
            <Text>Accepted</Text>
            <Badge appearance="added">{decisionCounts.accepted || 0}</Badge>
            <Text>Proposed</Text>
            <Badge>{decisionCounts.proposed || 0}</Badge>
            <Text>Reversed</Text>
            <Badge appearance="removed">{decisionCounts.reversed || 0}</Badge>
          </Inline>
          {decisionsTruncated ? (
            <SectionMessage appearance="warning" title="Scan cap reached">
              <Text>Showing first {totalDecisions} decisions (KVS scan cap).</Text>
            </SectionMessage>
          ) : null}

          <Text>
            Connection ID: {ingestState?.connectionId || 'Not connected (enable in Atlassian Admin → Teamwork Graph)'}
          </Text>
          <Text>
            Total ingested: {ingestState?.totalIngested || 0} | Last batch succeeded:{' '}
            {ingestState?.lastSuccessCount || 0} | Rejected: {ingestState?.lastRejectedCount || 0} |
            Pending: {ingestState?.pendingIds?.length || 0}
          </Text>
          {ingestState?.lastIngestAt ? (
            <Text>Last ingest: {ingestState.lastIngestAt}</Text>
          ) : null}
          {ingestState?.lastError ? (
            <SectionMessage appearance="warning" title="Last ingest warning">
              <Text>{ingestState.lastError}</Text>
            </SectionMessage>
          ) : null}

          <ButtonGroup>
            <Button onClick={handleBackfill} isDisabled={backfilling}>
              {backfilling ? 'Queueing…' : 'Run backfill now'}
            </Button>
            <Button appearance="subtle" onClick={loadAdmin}>
              Refresh diagnostics
            </Button>
          </ButtonGroup>
        </Stack>
      </Box>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <AdminPageApp />
  </React.StrictMode>
);
