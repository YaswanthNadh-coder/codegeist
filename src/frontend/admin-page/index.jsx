import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Lozenge,
  SectionMessage,
  SectionMessageAction,
  Select,
  Spinner,
  Stack,
  Text,
  Toggle,
  xcss,
} from '@forge/react';
import { McpConnectCard } from '../components/McpConnectCard.jsx';
import { SetupChecklist } from '../components/SetupChecklist.jsx';

const pageContainer = xcss({
  maxWidth: '780px',
});

const sectionCard = xcss({
  padding: 'space.300',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
});

const metricTile = xcss({
  flexGrow: 1,
  minWidth: '112px',
  padding: 'space.150',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'radius.large',
});

const dividerRow = xcss({
  paddingBlockStart: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

const loadingWrap = xcss({
  paddingBlock: 'space.400',
});

const THRESHOLD_OPTIONS = [
  { label: 'Balanced (0.42 — recommended)', value: '0.42' },
  { label: 'Sensitive (0.35)', value: '0.35' },
  { label: 'Strict (0.55)', value: '0.55' },
  { label: 'High confidence only (0.70)', value: '0.7' },
];

const GRAPH_STATUS_META = {
  connected: { appearance: 'success', label: 'Connected' },
  syncing: { appearance: 'inprogress', label: 'Syncing' },
  error: { appearance: 'removed', label: 'Needs attention' },
  disconnected: { appearance: 'default', label: 'Disconnected' },
};

function formatDateTime(iso) {
  if (!iso) return 'Never';
  const str = String(iso);
  return `${str.slice(0, 10)} ${str.slice(11, 16)} UTC`;
}

function MetricTile({ label, value }) {
  return (
    <Box xcss={metricTile}>
      <Stack space="space.050">
        <Text size="small" color="color.text.subtle">
          {label}
        </Text>
        <Heading as="div" size="medium">
          {value}
        </Heading>
      </Stack>
    </Box>
  );
}

function AdminPageApp() {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [backfilling, setBackfilling] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);

  const [projects, setProjects] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [spacesStatus, setSpacesStatus] = useState('ok');
  const [selectedProjects, setSelectedProjects] = useState([]);
  const [selectedSpaces, setSelectedSpaces] = useState([]);
  const [graphIngestion, setGraphIngestion] = useState(true);
  const [autoCommentOnConflict, setAutoCommentOnConflict] = useState(false);
  const [thresholdOpt, setThresholdOpt] = useState(THRESHOLD_OPTIONS[0]);
  const [lastSavedAt, setLastSavedAt] = useState('');

  const [ingestState, setIngestState] = useState(null);
  const [decisionCounts, setDecisionCounts] = useState({});
  const [totalDecisions, setTotalDecisions] = useState(0);
  const [eligibleDecisions, setEligibleDecisions] = useState(0);
  const [sampleCount, setSampleCount] = useState(0);
  const [decisionsTruncated, setDecisionsTruncated] = useState(false);
  const [sampleBusy, setSampleBusy] = useState(false);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [manualFlags, setManualFlags] = useState({});
  const [mcpInfo, setMcpInfo] = useState(null);

  const loadAdmin = useCallback(async ({ isRefresh = false } = {}) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setLoadError('');
    try {
      const [res, mcpRes] = await Promise.all([
        invoke('getAdminState'),
        invoke('getMcpInfo').catch(() => null),
      ]);
      if (mcpRes?.url) setMcpInfo(mcpRes);
      const cfg = res?.config || {};
      const projList = res?.projects || [];
      const spaceList = res?.spaces || [];

      setProjects(projList);
      setSpaces(spaceList);
      setSpacesStatus(res?.spacesStatus || 'ok');
      setLastSavedAt(cfg.updatedAt || '');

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
      setSampleCount(res?.sampleCount || 0);
      setEligibleDecisions(res?.eligibleDecisions || 0);
      setDecisionsTruncated(Boolean(res?.decisionsTruncated));
      setLastEventAt(res?.lastEventAt || null);
      setManualFlags(res?.manualFlags || {});
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load Precedent settings. Please retry.'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAdmin();
  }, [loadAdmin]);

  const handleSave = async () => {
    setSaving(true);
    setNotice(null);
    try {
      const res = await invoke('saveAdminConfig', {
        allowedProjects: selectedProjects.map((o) => o.value),
        allowedSpaces: selectedSpaces.map((o) => o.value),
        graphIngestion,
        autoCommentOnConflict,
        confidenceThreshold: Number(thresholdOpt?.value || 0.42),
      });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      const removalsNote =
        res?.removalsQueued > 0
          ? ` Queued ${res.removalsQueued} decision(s) for removal from Teamwork Graph.`
          : '';
      setNotice({
        appearance: 'success',
        text: `Settings saved.${removalsNote}`,
      });
      await loadAdmin({ isRefresh: true });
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
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({
        appearance: res?.hasConnection ? 'success' : 'warning',
        text:
          res?.message ||
          `Queued ${res?.queued || 0} of ${res?.eligible || 0} eligible decisions for Teamwork Graph backfill.`,
      });
      await loadAdmin({ isRefresh: true });
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to queue backfill.',
      });
    } finally {
      setBackfilling(false);
    }
  };

  const handleToggleChecklistFlag = async (key, value) => {
    try {
      const res = await invoke('setChecklistFlag', { key, value });
      if (res?.manualFlags) setManualFlags(res.manualFlags);
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to update checklist.',
      });
    }
  };

  const handleLoadSamples = async () => {
    const projectKey = selectedProjects[0]?.value || '';
    if (!projectKey) {
      setNotice({
        appearance: 'warning',
        text: 'Select and save an allow-listed Jira project before loading sample data.',
      });
      return;
    }
    setSampleBusy(true);
    setNotice(null);
    try {
      const res = await invoke('loadSampleData', { projectKey });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({
        appearance: 'success',
        text: `Loaded ${res.created || 0} new [Sample] decision(s) into ${res.projectKey}. Samples are never synced to Teamwork Graph.`,
      });
      await loadAdmin({ isRefresh: true });
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to load sample data.',
      });
    } finally {
      setSampleBusy(false);
    }
  };

  const handleRemoveSamples = async () => {
    setSampleBusy(true);
    setNotice(null);
    try {
      const res = await invoke('removeSampleData');
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({
        appearance: 'information',
        text: `Removed ${res.removed || 0} [Sample] decision(s). Real decisions were untouched.`,
      });
      await loadAdmin({ isRefresh: true });
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to remove sample data.',
      });
    } finally {
      setSampleBusy(false);
    }
  };

  if (loading) {
    return (
      <Box xcss={loadingWrap}>
        <Inline space="space.150" alignBlock="center">
          <Spinner size="medium" />
          <Text color="color.text.subtle">Loading Precedent settings…</Text>
        </Inline>
      </Box>
    );
  }

  const projectOptions = projects.map((p) => ({ label: `${p.key} — ${p.name}`, value: p.key }));
  const spaceOptions = spaces.map((s) => ({ label: `${s.key} — ${s.name}`, value: s.key }));
  const graphStatus = GRAPH_STATUS_META[ingestState?.status] || GRAPH_STATUS_META.disconnected;

  return (
    <Box xcss={pageContainer}>
      <Stack space="space.250">
        <Text color="color.text.subtle">
          Choose which Jira projects and Confluence spaces Precedent scans for decisions and syncs
          to Teamwork Graph.
        </Text>

        <SectionMessage appearance="information" title="Privacy and allow-list guardrail">
          <Text>
            Only explicitly allow-listed projects and spaces are scanned automatically or synced to
            Teamwork Graph. Graph objects contain sanitized titles, summaries, and links only —
            never rationale or raw comment bodies.
          </Text>
        </SectionMessage>

        <SetupChecklist
          surface="admin"
          allowedProjectsCount={selectedProjects.length}
          totalDecisions={totalDecisions}
          sampleCount={sampleCount}
          graphConnected={Boolean(ingestState?.connectionId)}
          manualFlags={manualFlags}
          onToggleFlag={handleToggleChecklistFlag}
        />

        {loadError ? (
          <SectionMessage
            appearance="error"
            title="Could not load settings"
            actions={[
              <SectionMessageAction key="retry" onClick={() => loadAdmin()}>
                Retry
              </SectionMessageAction>,
            ]}
          >
            <Text>{loadError}</Text>
          </SectionMessage>
        ) : null}

        {notice ? (
          <SectionMessage appearance={notice.appearance}>
            <Text>{notice.text}</Text>
          </SectionMessage>
        ) : null}

        <Box xcss={sectionCard}>
          <Stack space="space.200">
            <Stack space="space.050">
              <Heading as="h3" size="small">
                Allow-listed scope and detection
              </Heading>
              <Text size="small" color="color.text.subtle">
                Nothing is captured automatically until at least one project or space is selected.
              </Text>
            </Stack>

            <Stack space="space.050">
              <Label labelFor="admin-projects">Allow-listed Jira projects</Label>
              <Select
                inputId="admin-projects"
                isMulti
                isSearchable
                options={projectOptions}
                value={selectedProjects}
                placeholder="Select Jira projects…"
                onChange={(opts) => setSelectedProjects(Array.isArray(opts) ? opts : [])}
              />
              <HelperMessage>
                Jira comments and issue descriptions in these projects are monitored for decisions
                and conflicts.
              </HelperMessage>
            </Stack>

            <Stack space="space.050">
              <Label labelFor="admin-spaces">Allow-listed Confluence spaces</Label>
              <Select
                inputId="admin-spaces"
                isMulti
                isSearchable
                isDisabled={spacesStatus === 'unavailable' && spaceOptions.length === 0}
                options={spaceOptions}
                value={selectedSpaces}
                placeholder={
                  spacesStatus === 'unavailable'
                    ? 'Confluence spaces unavailable on this site'
                    : 'Select Confluence spaces…'
                }
                onChange={(opts) => setSelectedSpaces(Array.isArray(opts) ? opts : [])}
              />
              {spacesStatus === 'unavailable' ? (
                <HelperMessage>
                  Confluence spaces could not be loaded. Confluence may not be enabled on this site
                  or your account may lack access.
                </HelperMessage>
              ) : (
                <HelperMessage>
                  Pages and comments in selected spaces are scanned for ADR and decision records.
                </HelperMessage>
              )}
            </Stack>

            <Box xcss={dividerRow}>
              <Stack space="space.150">
                <Inline space="space.150" alignBlock="center">
                  <Toggle
                    id="toggle-graph"
                    isChecked={graphIngestion}
                    onChange={() => setGraphIngestion((v) => !v)}
                  />
                  <Label labelFor="toggle-graph">
                    Sync accepted decisions to Teamwork Graph
                  </Label>
                </Inline>

                <Inline space="space.150" alignBlock="center">
                  <Toggle
                    id="toggle-autocomment"
                    isChecked={autoCommentOnConflict}
                    onChange={() => setAutoCommentOnConflict((v) => !v)}
                  />
                  <Label labelFor="toggle-autocomment">
                    Post an automatic comment when a possible conflict is detected
                  </Label>
                </Inline>
              </Stack>
            </Box>

            <Stack space="space.050">
              <Label labelFor="admin-threshold">Heuristic detection threshold</Label>
              <Select
                inputId="admin-threshold"
                options={THRESHOLD_OPTIONS}
                value={thresholdOpt}
                onChange={(opt) => setThresholdOpt(opt || THRESHOLD_OPTIONS[0])}
              />
              <HelperMessage>
                Higher thresholds reduce false positives; lower thresholds capture more candidate
                proposals for review.
              </HelperMessage>
            </Stack>

            <Box xcss={dividerRow}>
              <Inline space="space.150" alignBlock="center" shouldWrap>
                <Button
                  appearance="primary"
                  onClick={handleSave}
                  isDisabled={saving || Boolean(loadError)}
                >
                  {saving ? 'Saving…' : 'Save settings'}
                </Button>
                {lastSavedAt ? (
                  <Text size="small" color="color.text.subtlest">
                    Last saved {formatDateTime(lastSavedAt)}
                  </Text>
                ) : null}
              </Inline>
            </Box>
          </Stack>
        </Box>

        <Box xcss={sectionCard}>
          <Stack space="space.200">
            <Inline space="space.150" alignBlock="center" spread="space-between">
              <Heading as="h3" size="small">
                Teamwork Graph and store diagnostics
              </Heading>
              <Lozenge appearance={graphStatus.appearance}>{graphStatus.label}</Lozenge>
            </Inline>

            <Inline space="space.150" shouldWrap>
              <MetricTile label="Total decisions" value={totalDecisions} />
              <MetricTile label="Graph eligible" value={eligibleDecisions} />
              <MetricTile label="Accepted" value={decisionCounts.accepted || 0} />
              <MetricTile label="Proposed" value={decisionCounts.proposed || 0} />
              <MetricTile label="Reversed" value={decisionCounts.reversed || 0} />
            </Inline>

            {decisionsTruncated ? (
              <SectionMessage appearance="warning" title="Scan limit reached">
                <Text>
                  Diagnostics reflect the first {totalDecisions} stored decisions (KVS scan cap).
                </Text>
              </SectionMessage>
            ) : null}

            <Box xcss={dividerRow}>
              <Stack space="space.075">
                <Text size="small">
                  <Text as="strong">Connection: </Text>
                  {ingestState?.connectionId ? (
                    'Active Teamwork Graph connection'
                  ) : (
                    <Text color="color.text.subtle">
                      Not connected — enable Precedent Decisions in Atlassian Administration under
                      Teamwork Graph.
                    </Text>
                  )}
                </Text>
                <Text size="small">
                  <Text as="strong">Sync activity: </Text>
                  {`${ingestState?.totalIngested || 0} synced total · ${ingestState?.lastSuccessCount || 0} in last batch · ${ingestState?.lastRejectedCount || 0} rejected · ${ingestState?.pendingIds?.length || 0} pending`}
                </Text>
                <Text size="small">
                  <Text as="strong">Last ingest: </Text>
                  {formatDateTime(ingestState?.lastIngestAt)}
                </Text>
                <Text size="small">
                  <Text as="strong">Last processed event: </Text>
                  {formatDateTime(lastEventAt)}
                </Text>
              </Stack>
            </Box>

            {ingestState?.lastError ? (
              <SectionMessage appearance="warning" title="Last sync warning">
                <Text>{ingestState.lastError}</Text>
              </SectionMessage>
            ) : null}

            <Inline space="space.100" alignBlock="center" shouldWrap>
              <Button onClick={handleBackfill} isDisabled={backfilling || Boolean(loadError)}>
                {backfilling ? 'Queueing…' : 'Run backfill now'}
              </Button>
              <Button
                appearance="subtle"
                iconBefore="refresh"
                onClick={() => loadAdmin({ isRefresh: true })}
                isDisabled={refreshing}
              >
                {refreshing ? 'Refreshing…' : 'Refresh diagnostics'}
              </Button>
            </Inline>

            <Box xcss={dividerRow}>
              <Stack space="space.100">
                <Text size="small" color="color.text.subtle">
                  Need to explore with realistic records? Load 10 generic engineering decisions
                  prefixed <Text as="strong">[Sample]</Text>. They stay out of Teamwork Graph and
                  can be removed in one click. ({sampleCount} currently loaded.)
                </Text>
                <Inline space="space.100" alignBlock="center" shouldWrap>
                  <Button
                    isDisabled={sampleBusy || Boolean(loadError) || selectedProjects.length === 0}
                    onClick={handleLoadSamples}
                  >
                    {sampleBusy ? 'Working…' : 'Load sample data'}
                  </Button>
                  {sampleCount > 0 ? (
                    <Button
                      appearance="subtle"
                      isDisabled={sampleBusy}
                      onClick={handleRemoveSamples}
                    >
                      Remove sample data ({sampleCount})
                    </Button>
                  ) : null}
                </Inline>
              </Stack>
            </Box>
          </Stack>
        </Box>

        <McpConnectCard mcpInfo={mcpInfo} />
      </Stack>
    </Box>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <AdminPageApp />
  </React.StrictMode>
);
