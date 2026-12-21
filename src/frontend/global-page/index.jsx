import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  EmptyState,
  Heading,
  Image,
  Inline,
  Label,
  Link,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  Pagination,
  Pressable,
  SectionMessage,
  SectionMessageAction,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  Tooltip,
  xcss,
} from '@forge/react';
import emptyDecisionsIllustration from '../assets/empty-decisions.svg';
import { formatRelative } from '../../utils/format.js';
import { ConflictsPanel } from '../components/ConflictsPanel.jsx';
import { ConflictTester } from '../components/ConflictTester.jsx';
import { DecisionDetailModal } from '../components/DecisionDetailModal.jsx';
import { DecisionForm } from '../components/DecisionForm.jsx';
import { DetectionTester } from '../components/DetectionTester.jsx';
import { HealthPanel } from '../components/HealthPanel.jsx';
import { ReviewQueuePanel } from '../components/ReviewQueuePanel.jsx';
import { StatusLozenge } from '../components/StatusLozenge.jsx';

const ROWS_PER_PAGE = 15;

const STATUS_FILTERS = [
  { label: 'All statuses', value: '' },
  { label: 'Accepted', value: 'accepted' },
  { label: 'Proposed', value: 'proposed' },
  { label: 'Superseded', value: 'superseded' },
  { label: 'Reversed', value: 'reversed' },
  { label: 'Dismissed', value: 'dismissed' },
];

const SORT_OPTIONS = [
  { label: 'Newest first', value: 'newest' },
  { label: 'Oldest first', value: 'oldest' },
  { label: 'Title A–Z', value: 'title' },
];

const metricTile = xcss({
  flexGrow: 1,
  minWidth: '124px',
  padding: 'space.150',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.large',
});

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

const tableBodyRow = xcss({ paddingInline: 'space.200', paddingBlock: 'space.150' });
const tableBodyRowBordered = xcss({
  paddingInline: 'space.200',
  paddingBlock: 'space.150',
  borderTopColor: 'color.border',
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
});

const colDecision = xcss({ flexGrow: 1, minWidth: '220px' });
const colStatus = xcss({ width: '108px', minWidth: '108px' });
const colProject = xcss({ width: '68px', minWidth: '68px' });
const colSource = xcss({ width: '108px', minWidth: '108px' });
const colDate = xcss({ width: '96px', minWidth: '96px' });
const colActions = xcss({ width: '216px', minWidth: '216px', textAlign: 'right' });

const searchFieldWrap = xcss({ width: '240px', minWidth: '180px' });
const filterSelectWrap = xcss({ width: '156px', minWidth: '132px' });
const sortSelectWrap = xcss({ width: '144px', minWidth: '128px' });

const stateBox = xcss({
  paddingBlock: 'space.500',
  paddingInline: 'space.300',
  backgroundColor: 'elevation.surface.raised',
  borderColor: 'color.border',
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderRadius: 'radius.xlarge',
  textAlign: 'center',
});

const emptyInnerWrap = xcss({ maxWidth: '460px', marginInline: 'auto' });

const titleTrigger = xcss({
  display: 'block',
  width: '100%',
  textAlign: 'left',
  padding: 'space.0',
  backgroundColor: 'color.background.neutral.subtle',
  borderRadius: 'radius.small',
});

function formatSourceLabel(source) {
  if (!source) return 'Manual';
  if (source.issueKey) return source.issueKey;
  if (source.spaceKey) return `${source.spaceKey} page`;
  if (source.type === 'manual') return 'Manual';
  if (source.type === 'agent') return 'Agent';
  return source.type || 'Manual';
}

function MetricCard({ label, value, tooltip }) {
  return (
    <Box xcss={metricTile}>
      <Tooltip content={tooltip}>
        <Stack space="space.025">
          <Text size="small" color="color.text.subtle">
            {label}
          </Text>
          <Heading as="div" size="medium">
            {value}
          </Heading>
        </Stack>
      </Tooltip>
    </Box>
  );
}

function DecisionLedgerApp() {
  const [selectedTab, setSelectedTab] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  const [decisions, setDecisions] = useState([]);
  const [allProposed, setAllProposed] = useState([]);
  const [totalUnfiltered, setTotalUnfiltered] = useState(0);
  const [projects, setProjects] = useState([]);
  const [statusCounts, setStatusCounts] = useState({});
  const [impactMetrics, setImpactMetrics] = useState({
    total: 0,
    accepted: 0,
    proposed: 0,
    superseded: 0,
    reversed: 0,
    dismissed: 0,
    withRationale: 0,
    graphSynced: 0,
    conflictsCaught: 0,
  });
  const [allowedProjects, setAllowedProjects] = useState([]);
  const [allowedProjectsCount, setAllowedProjectsCount] = useState(0);
  const [truncated, setTruncated] = useState(false);

  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthError, setHealthError] = useState('');

  const [conflicts, setConflicts] = useState([]);
  const [conflictsLoading, setConflictsLoading] = useState(false);
  const [conflictsError, setConflictsError] = useState('');

  const [query, setQuery] = useState('');
  const [projectOpt, setProjectOpt] = useState({ label: 'All projects', value: '' });
  const [statusOpt, setStatusOpt] = useState(STATUS_FILTERS[0]);
  const [sortOpt, setSortOpt] = useState(SORT_OPTIONS[0]);
  const [page, setPage] = useState(1);

  const hasLoadedRef = useRef(false);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState(null);
  const [supersedeTarget, setSupersedeTarget] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState('');

  const [acceptTarget, setAcceptTarget] = useState(null);
  const [acceptTitle, setAcceptTitle] = useState('');
  const [acceptSummary, setAcceptSummary] = useState('');
  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  const loadDecisions = useCallback(
    async ({ isRefresh = false } = {}) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError('');
      try {
        const [res, proposedRes] = await Promise.all([
          invoke('listDecisions', {
            query: query.trim(),
            projectKey: projectOpt?.value || '',
            status: statusOpt?.value || '',
          }),
          invoke('listDecisions', {
            query: '',
            projectKey: projectOpt?.value || '',
            status: 'proposed',
          }),
        ]);
        if (res?.error) {
          setError(res.error);
          return;
        }
        setDecisions(res?.decisions || []);
        setAllProposed(proposedRes?.decisions || []);
        setTotalUnfiltered(res?.totalUnfiltered ?? (res?.decisions?.length || 0));
        setProjects(res?.projects || []);
        setStatusCounts(res?.statusCounts || {});
        if (res?.impactMetrics) setImpactMetrics(res.impactMetrics);
        setAllowedProjects(res?.allowedProjects || []);
        setAllowedProjectsCount(res?.allowedProjectsCount ?? 0);
        setTruncated(Boolean(res?.truncated));
        setPage(1);
        hasLoadedRef.current = true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load Decision Ledger.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [query, projectOpt, statusOpt]
  );

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    setHealthError('');
    try {
      const res = await invoke('getLedgerHealth');
      if (res?.error) {
        setHealthError(res.error);
      } else {
        setHealth(res);
      }
    } catch (err) {
      setHealthError(err instanceof Error ? err.message : 'Failed to load health diagnostics.');
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadConflicts = useCallback(async () => {
    setConflictsLoading(true);
    setConflictsError('');
    try {
      const res = await invoke('listConflicts', {
        projectKey: projectOpt?.value || '',
      });
      if (res?.error) {
        setConflictsError(res.error);
      } else {
        setConflicts(res?.conflicts || []);
      }
    } catch (err) {
      setConflictsError(err instanceof Error ? err.message : 'Failed to load conflicts.');
    } finally {
      setConflictsLoading(false);
    }
  }, [projectOpt]);

  useEffect(() => {
    loadDecisions({ isRefresh: hasLoadedRef.current });
  }, [loadDecisions]);

  useEffect(() => {
    if (selectedTab === 2) {
      loadConflicts();
    } else if (selectedTab === 3 && !health && !healthLoading) {
      loadHealth();
    }
  }, [selectedTab, health, healthLoading, loadHealth, loadConflicts]);

  const sortedDecisions = useMemo(() => {
    const copy = [...decisions];
    if (sortOpt?.value === 'oldest') {
      copy.sort((a, b) => String(a.decidedAt || '').localeCompare(String(b.decidedAt || '')));
    } else if (sortOpt?.value === 'title') {
      copy.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
    } else {
      copy.sort((a, b) => String(b.decidedAt || '').localeCompare(String(a.decidedAt || '')));
    }
    return copy;
  }, [decisions, sortOpt]);

  const totalPages = Math.max(1, Math.ceil(sortedDecisions.length / ROWS_PER_PAGE));
  const currentPage = Math.min(page, totalPages);
  const startIdx = (currentPage - 1) * ROWS_PER_PAGE;
  const pageRows = sortedDecisions.slice(startIdx, startIdx + ROWS_PER_PAGE);
  const hasActiveFilters = Boolean(query.trim() || projectOpt?.value || statusOpt?.value);

  const handleClearFilters = () => {
    setQuery('');
    setProjectOpt({ label: 'All projects', value: '' });
    setStatusOpt(STATUS_FILTERS[0]);
  };

  const handleQuickStatus = (statusValue) => {
    const nextValue = statusOpt?.value === statusValue ? '' : statusValue;
    const found = STATUS_FILTERS.find((opt) => opt.value === nextValue) || STATUS_FILTERS[0];
    setStatusOpt(found);
  };

  const openSupersedeModal = (decision) => {
    setDetailTarget(null);
    setSupersedeTarget(decision);
    setNewTitle('');
    setReason('');
    setModalError('');
  };

  const closeSupersedeModal = () => {
    if (busy) return;
    setSupersedeTarget(null);
    setNewTitle('');
    setReason('');
    setModalError('');
  };

  const handleAccept = async (decisionId, edits = null) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('acceptDecision', {
        decisionId,
        ...(edits?.title ? { title: edits.title } : {}),
        ...(edits?.summary ? { summary: edits.summary } : {}),
      });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setDetailTarget(null);
      setAcceptTarget(null);
      setNotice({
        appearance: 'success',
        text: 'Decision accepted. It will sync to Teamwork Graph if connected and allow-listed.',
      });
      await loadDecisions({ isRefresh: true });
      if (health) loadHealth();
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to accept decision.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDismiss = async (decisionId, dismissReason = '') => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('dismissDecision', {
        decisionId,
        ...(dismissReason ? { reason: dismissReason } : {}),
      });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setDetailTarget(null);
      setRejectTarget(null);
      setRejectReason('');
      setNotice({ appearance: 'success', text: 'Decision dismissed.' });
      await loadDecisions({ isRefresh: true });
      if (health) loadHealth();
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to dismiss decision.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleBulkReview = async (decisionIds, action) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('bulkReviewDecisions', { decisionIds, action });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({
        appearance: res.deniedIds?.length ? 'warning' : 'success',
        text: `Bulk ${action}: ${res.updatedIds?.length || 0} updated${res.deniedIds?.length ? `, ${res.deniedIds.length} denied` : ''}${res.truncated ? ' (capped at 25)' : ''}.`,
      });
      await loadDecisions({ isRefresh: true });
      if (health) loadHealth();
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Bulk review failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDecision = async (form) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('recordDecision', form);
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return false;
      }
      setIsRecordOpen(false);
      setNotice({
        appearance: 'success',
        text: res?.created ? 'Decision recorded.' : 'Matching decision already exists.',
      });
      await loadDecisions({ isRefresh: true });
      if (health) loadHealth();
      return true;
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to record decision.',
      });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleToggleChecklistFlag = async (key, value) => {
    try {
      const res = await invoke('setChecklistFlag', { key, value });
      if (res?.manualFlags) {
        setHealth((prev) => (prev ? { ...prev, manualFlags: res.manualFlags } : prev));
      }
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to update checklist.',
      });
    }
  };

  const handleConfirmConflict = async (issueKey, decisionId) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('confirmConflict', { issueKey, decisionId });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({ appearance: 'success', text: `Confirmed conflict on ${issueKey}.` });
      await Promise.all([loadConflicts(), loadDecisions({ isRefresh: true })]);
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to confirm conflict.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDismissConflict = async (issueKey, decisionId) => {
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('dismissConflict', { issueKey, decisionId });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({ appearance: 'information', text: `Dismissed conflict on ${issueKey}.` });
      await loadConflicts();
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to dismiss conflict.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLoadSampleData = async () => {
    const targetProject = projectOpt?.value || allowedProjects[0] || '';
    if (!targetProject) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await invoke('loadSampleData', { projectKey: targetProject });
      if (res?.error) {
        setNotice({ appearance: 'error', text: res.error });
        return;
      }
      setNotice({
        appearance: 'success',
        text: `Loaded ${res.created || 0} [Sample] decision(s) into ${res.projectKey}. Samples are never synced to Teamwork Graph.`,
      });
      await loadDecisions({ isRefresh: true });
    } catch (err) {
      setNotice({
        appearance: 'error',
        text: err instanceof Error ? err.message : 'Failed to load sample data.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSupersedeSubmit = async () => {
    if (!supersedeTarget) return;
    if (!newTitle.trim()) {
      setModalError('Enter a title for the replacement decision.');
      return;
    }
    setBusy(true);
    setModalError('');
    try {
      const res = await invoke('supersedeDecision', {
        decisionId: supersedeTarget.id,
        newTitle: newTitle.trim(),
        reason: reason.trim(),
      });
      if (res?.error) {
        setModalError(res.error);
        return;
      }
      setSupersedeTarget(null);
      setNewTitle('');
      setReason('');
      setNotice({ appearance: 'success', text: 'Decision superseded with replacement record.' });
      await loadDecisions({ isRefresh: true });
      if (health) loadHealth();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Failed to supersede decision.');
    } finally {
      setBusy(false);
    }
  };

  const projectOptions = [
    { label: 'All projects', value: '' },
    ...projects.map((p) => ({ label: p, value: p })),
  ];
  const paginationPages = Array.from({ length: totalPages }, (_, i) => i + 1);
  const pendingCount = allProposed.length;

  return (
    <Stack space="space.250">
      <Inline space="space.200" alignBlock="center" spread="space-between" shouldWrap>
        <Text color="color.text.subtle">
          Search, review, accept, and audit recorded decisions across your allow-listed projects.
        </Text>
        <Inline space="space.100" alignBlock="center">
          <Button
            appearance="primary"
            iconBefore="add"
            onClick={() => setIsRecordOpen(true)}
          >
            Record decision
          </Button>
          <Button
            iconBefore="refresh"
            isDisabled={loading || refreshing}
            onClick={() => {
              loadDecisions({ isRefresh: true });
              if (selectedTab === 2) loadConflicts();
              if (selectedTab === 3) loadHealth();
            }}
          >
            {refreshing ? 'Refreshing…' : 'Refresh'}
          </Button>
        </Inline>
      </Inline>

      <Inline space="space.150" shouldWrap>
        <MetricCard
          label="Total decisions"
          value={impactMetrics.total}
          tooltip="All viewable decisions in the current project scope."
        />
        <MetricCard
          label="Pending review"
          value={impactMetrics.proposed}
          tooltip="Heuristic proposals waiting to be accepted or dismissed."
        />
        <MetricCard
          label="With rationale"
          value={impactMetrics.withRationale}
          tooltip="Decisions capturing the 'why' behind the choice."
        />
        <MetricCard
          label="Synced to graph"
          value={impactMetrics.graphSynced}
          tooltip="Accepted decisions currently indexed in Teamwork Graph."
        />
        <MetricCard
          label="Conflicts caught"
          value={impactMetrics.conflictsCaught}
          tooltip="Possible contradictions flagged by automated issue checks."
        />
      </Inline>

      {!loading && allowedProjectsCount === 0 ? (
        <SectionMessage appearance="warning" title="No Jira projects are allow-listed yet">
          <Text>
            Automatic detection and conflict checking stay paused until you allow-list at least one
            project in Precedent settings. You can still record decisions manually or test the
            detector in the Test detection tab.
          </Text>
        </SectionMessage>
      ) : null}

      {error ? (
        <SectionMessage
          appearance="error"
          title="Could not load Decision Ledger"
          actions={[
            <SectionMessageAction key="retry" onClick={() => loadDecisions()}>
              Retry
            </SectionMessageAction>,
          ]}
        >
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {notice ? (
        <SectionMessage appearance={notice.appearance}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      ) : null}

      <Tabs id="ledger-tabs" selected={selectedTab} onChange={setSelectedTab}>
        <TabList>
          <Tab>Decisions</Tab>
          <Tab>
            <Inline space="space.075" alignBlock="center">
              <Text>Review queue</Text>
              <Badge appearance={pendingCount > 0 ? 'important' : 'default'}>
                {pendingCount}
              </Badge>
            </Inline>
          </Tab>
          <Tab>
            <Inline space="space.075" alignBlock="center">
              <Text>Conflicts</Text>
              <Badge
                appearance={
                  conflicts.filter((c) => c.status === 'open').length > 0 ? 'removed' : 'default'
                }
              >
                {conflicts.filter((c) => c.status === 'open').length}
              </Badge>
            </Inline>
          </Tab>
          <Tab>Activity &amp; Health</Tab>
          <Tab>Test detection &amp; conflicts</Tab>
        </TabList>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.200">
              <Inline space="space.100" alignBlock="center" shouldWrap>
                {[
                  { key: 'accepted', label: 'Accepted', app: 'added' },
                  { key: 'proposed', label: 'Proposed', app: 'primary' },
                  { key: 'superseded', label: 'Superseded', app: 'default' },
                  { key: 'reversed', label: 'Reversed', app: 'removed' },
                  { key: 'dismissed', label: 'Dismissed', app: 'default' },
                ].map((s) => (
                  <Inline key={s.key} space="space.050" alignBlock="center">
                    <Button
                      appearance={statusOpt?.value === s.key ? 'primary' : 'subtle'}
                      spacing="compact"
                      onClick={() => handleQuickStatus(s.key)}
                    >
                      {s.label}
                    </Button>
                    <Badge appearance={s.app}>{statusCounts[s.key] || 0}</Badge>
                  </Inline>
                ))}
              </Inline>

              {truncated ? (
                <SectionMessage appearance="warning" title="Showing first 300 stored decisions">
                  <Text>Refine your project filter or search query to narrow results.</Text>
                </SectionMessage>
              ) : null}

              <Inline space="space.150" alignBlock="end" shouldWrap>
                <Box xcss={searchFieldWrap}>
                  <Stack space="space.050">
                    <Label labelFor="ledger-search">Search decisions</Label>
                    <Textfield
                      id="ledger-search"
                      value={query}
                      placeholder="postgres, sso, auth0…"
                      onChange={(e) => setQuery(e?.target?.value ?? e ?? '')}
                    />
                  </Stack>
                </Box>

                <Box xcss={filterSelectWrap}>
                  <Stack space="space.050">
                    <Label labelFor="ledger-project">Project</Label>
                    <Select
                      inputId="ledger-project"
                      options={projectOptions}
                      value={projectOpt}
                      onChange={(opt) => setProjectOpt(opt || { label: 'All projects', value: '' })}
                    />
                  </Stack>
                </Box>

                <Box xcss={filterSelectWrap}>
                  <Stack space="space.050">
                    <Label labelFor="ledger-status">Status</Label>
                    <Select
                      inputId="ledger-status"
                      options={STATUS_FILTERS}
                      value={statusOpt}
                      onChange={(opt) => setStatusOpt(opt || STATUS_FILTERS[0])}
                    />
                  </Stack>
                </Box>

                <Box xcss={sortSelectWrap}>
                  <Stack space="space.050">
                    <Label labelFor="ledger-sort">Sort by</Label>
                    <Select
                      inputId="ledger-sort"
                      options={SORT_OPTIONS}
                      value={sortOpt}
                      onChange={(opt) => setSortOpt(opt || SORT_OPTIONS[0])}
                    />
                  </Stack>
                </Box>

                {hasActiveFilters ? (
                  <Button appearance="subtle" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                ) : null}
              </Inline>

              {loading ? (
                <Box xcss={stateBox}>
                  <Inline space="space.150" alignBlock="center" alignInline="center">
                    <Spinner size="medium" />
                    <Text color="color.text.subtle">Loading recorded decisions…</Text>
                  </Inline>
                </Box>
              ) : error ? null : pageRows.length > 0 ? (
                <Stack space="space.150">
                  <Box xcss={tableContainer}>
                    <Box xcss={tableHeaderRow}>
                      <Inline space="space.150" alignBlock="center">
                        <Box xcss={colDecision}>
                          <Text size="small" weight="semibold" color="color.text.subtle">
                            Decision
                          </Text>
                        </Box>
                        <Box xcss={colStatus}>
                          <Text size="small" weight="semibold" color="color.text.subtle">
                            Status
                          </Text>
                        </Box>
                        <Box xcss={colProject}>
                          <Text size="small" weight="semibold" color="color.text.subtle">
                            Project
                          </Text>
                        </Box>
                        <Box xcss={colSource}>
                          <Text size="small" weight="semibold" color="color.text.subtle">
                            Source
                          </Text>
                        </Box>
                        <Box xcss={colDate}>
                          <Text size="small" weight="semibold" color="color.text.subtle">
                            Decided
                          </Text>
                        </Box>
                        <Box xcss={colActions}>
                          <Text size="small" weight="semibold" color="color.text.subtle" align="end">
                            Actions
                          </Text>
                        </Box>
                      </Inline>
                    </Box>

                    {pageRows.map((d, idx) => {
                      const canAccept = d.status === 'proposed';
                      const canSupersede = d.status !== 'superseded' && d.status !== 'dismissed';
                      const canDismiss = d.status !== 'dismissed';
                      return (
                        <Box key={d.id} xcss={idx === 0 ? tableBodyRow : tableBodyRowBordered}>
                          <Inline space="space.150" alignBlock="center">
                            <Box xcss={colDecision}>
                              <Stack space="space.025">
                                <Pressable
                                  xcss={titleTrigger}
                                  onClick={() => setDetailTarget(d)}
                                >
                                  <Text weight="semibold" align="start">
                                    {d.title}
                                  </Text>
                                </Pressable>
                                <Text size="small" color="color.text.subtle" maxLines={2}>
                                  {d.summary}
                                </Text>
                              </Stack>
                            </Box>
                            <Box xcss={colStatus}>
                              <StatusLozenge status={d.status} />
                            </Box>
                            <Box xcss={colProject}>
                              <Text size="small" color="color.text.subtle">
                                {d.scope?.projectKey || '—'}
                              </Text>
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
                            <Box xcss={colDate}>
                              {d.decidedAt ? (
                                <Tooltip content={String(d.decidedAt)}>
                                  <Text size="small" color="color.text.subtle">
                                    {formatRelative(String(d.decidedAt))}
                                  </Text>
                                </Tooltip>
                              ) : (
                                <Text size="small" color="color.text.subtle">
                                  —
                                </Text>
                              )}
                            </Box>
                            <Box xcss={colActions}>
                              <Inline space="space.050" alignInline="end" alignBlock="center">
                                <Button
                                  appearance="subtle"
                                  spacing="compact"
                                  onClick={() => setDetailTarget(d)}
                                >
                                  Details
                                </Button>
                                {canAccept ? (
                                  <Button
                                    appearance="primary"
                                    spacing="compact"
                                    isDisabled={busy}
                                    onClick={() => handleAccept(d.id)}
                                  >
                                    Accept
                                  </Button>
                                ) : canSupersede ? (
                                  <Button
                                    appearance="subtle"
                                    spacing="compact"
                                    isDisabled={busy}
                                    onClick={() => openSupersedeModal(d)}
                                  >
                                    Supersede
                                  </Button>
                                ) : null}
                                {canDismiss ? (
                                  <Button
                                    appearance="subtle"
                                    spacing="compact"
                                    isDisabled={busy}
                                    onClick={() => handleDismiss(d.id)}
                                  >
                                    Dismiss
                                  </Button>
                                ) : null}
                              </Inline>
                            </Box>
                          </Inline>
                        </Box>
                      );
                    })}
                  </Box>

                  <Inline space="space.150" alignBlock="center" spread="space-between" shouldWrap>
                    <Text size="small" color="color.text.subtle">
                      Showing {startIdx + 1}–
                      {Math.min(startIdx + ROWS_PER_PAGE, sortedDecisions.length)} of{' '}
                      {sortedDecisions.length} decision{sortedDecisions.length === 1 ? '' : 's'}
                    </Text>
                    {totalPages > 1 ? (
                      <Pagination
                        pages={paginationPages}
                        selectedIndex={currentPage - 1}
                        onChange={(_e, nextPage) => setPage(nextPage)}
                        label="Decision ledger pages"
                      />
                    ) : null}
                  </Inline>
                </Stack>
              ) : hasActiveFilters || totalUnfiltered > 0 ? (
                <Box xcss={stateBox}>
                  <EmptyState
                    header="No matching decisions"
                    description="No decisions match your current search or filter selection."
                    primaryAction={
                      <Button appearance="primary" onClick={handleClearFilters}>
                        Clear filters
                      </Button>
                    }
                  />
                </Box>
              ) : (
                <Box xcss={stateBox}>
                  <Box xcss={emptyInnerWrap}>
                    <Stack space="space.150" alignInline="center">
                      <Image src={emptyDecisionsIllustration} alt="" width={160} height={112} />
                      <Heading as="h3" size="medium">
                        No decisions recorded yet
                      </Heading>
                      <Text color="color.text.subtle">
                        Allow-list a project in Precedent settings, then post a comment starting
                        with /decision or record your first decision right here.
                      </Text>
                      <Inline space="space.100" alignBlock="center" shouldWrap>
                        <Button appearance="primary" onClick={() => setIsRecordOpen(true)}>
                          Record decision
                        </Button>
                        {allowedProjectsCount > 0 ? (
                          <Button isDisabled={busy} onClick={handleLoadSampleData}>
                            Load sample data
                          </Button>
                        ) : null}
                        <Button onClick={() => setSelectedTab(3)}>View setup checklist</Button>
                      </Inline>
                    </Stack>
                  </Box>
                </Box>
              )}
            </Stack>
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <ReviewQueuePanel
              items={allProposed}
              busy={busy}
              onDetails={(d) => setDetailTarget(d)}
              onEditAccept={(d) => {
                setAcceptTarget(d);
                setAcceptTitle(d.title || '');
                setAcceptSummary(d.summary || '');
              }}
              onReject={(d) => {
                setRejectTarget(d);
                setRejectReason('');
              }}
              onBulk={handleBulkReview}
            />
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <ConflictsPanel
              conflicts={conflicts}
              loading={conflictsLoading}
              busy={busy}
              error={conflictsError}
              onConfirm={handleConfirmConflict}
              onDismiss={handleDismissConflict}
              onRetry={loadConflicts}
            />
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <HealthPanel
              health={health}
              loading={healthLoading}
              error={healthError}
              onToggleFlag={handleToggleChecklistFlag}
            />
          </Box>
        </TabPanel>

        <TabPanel>
          <Box paddingBlockStart="space.200">
            <Stack space="space.250">
              <ConflictTester allowedProjects={allowedProjects} allProjects={projects} />
              <DetectionTester />
            </Stack>
          </Box>
        </TabPanel>
      </Tabs>

      <DecisionForm
        isOpen={isRecordOpen}
        busy={busy}
        projects={projects}
        defaultProjectKey={projectOpt?.value || projects[0] || ''}
        onClose={() => setIsRecordOpen(false)}
        onSubmit={handleRecordDecision}
      />

      <DecisionDetailModal
        decision={detailTarget}
        busy={busy}
        onClose={() => setDetailTarget(null)}
        onAccept={handleAccept}
        onSupersede={openSupersedeModal}
        onDismiss={handleDismiss}
      />

      <ModalTransition>
        {acceptTarget ? (
          <Modal onClose={() => !busy && setAcceptTarget(null)}>
            <ModalHeader>
              <ModalTitle>Review &amp; accept decision</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Stack space="space.050">
                  <Label labelFor="acc-title">Decision title</Label>
                  <Textfield
                    id="acc-title"
                    value={acceptTitle}
                    maxLength={120}
                    onChange={(e) => setAcceptTitle(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor="acc-summary">Summary</Label>
                  <TextArea
                    id="acc-summary"
                    value={acceptSummary}
                    onChange={(e) => setAcceptSummary(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setAcceptTarget(null)} isDisabled={busy}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                isDisabled={busy || !acceptTitle.trim() || !acceptSummary.trim()}
                onClick={() =>
                  handleAccept(acceptTarget.id, {
                    title: acceptTitle.trim(),
                    summary: acceptSummary.trim(),
                  })
                }
              >
                {busy ? 'Saving…' : 'Accept decision'}
              </Button>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>

      <ModalTransition>
        {rejectTarget ? (
          <Modal onClose={() => !busy && setRejectTarget(null)}>
            <ModalHeader>
              <ModalTitle>Reject proposed decision</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Text size="small" color="color.text.subtle">
                  Rejecting: <Text as="strong">{rejectTarget.title}</Text>
                </Text>
                <Stack space="space.050">
                  <Label labelFor="rej-reason">Reason (optional)</Label>
                  <TextArea
                    id="rej-reason"
                    value={rejectReason}
                    placeholder="e.g. Exploratory discussion, not a final decision"
                    onChange={(e) => setRejectReason(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={() => setRejectTarget(null)} isDisabled={busy}>
                Cancel
              </Button>
              <Button
                appearance="warning"
                isDisabled={busy}
                onClick={() => handleDismiss(rejectTarget.id, rejectReason.trim())}
              >
                {busy ? 'Rejecting…' : 'Confirm reject'}
              </Button>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>

      <ModalTransition>
        {supersedeTarget ? (
          <Modal onClose={closeSupersedeModal}>
            <ModalHeader>
              <ModalTitle>Supersede decision</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Text size="small" color="color.text.subtle">
                  Replacing: <Text as="strong">{supersedeTarget.title}</Text>
                </Text>
                {modalError ? (
                  <SectionMessage appearance="error">
                    <Text>{modalError}</Text>
                  </SectionMessage>
                ) : null}
                <Stack space="space.050">
                  <Label labelFor="sup-title">Replacement decision title</Label>
                  <Textfield
                    id="sup-title"
                    value={newTitle}
                    maxLength={120}
                    placeholder="New choice replacing the earlier decision"
                    onChange={(e) => setNewTitle(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor="sup-reason">Reason (optional)</Label>
                  <TextArea
                    id="sup-reason"
                    value={reason}
                    placeholder="Why the earlier decision is being superseded"
                    onChange={(e) => setReason(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
              </Stack>
            </ModalBody>
            <ModalFooter>
              <Button appearance="subtle" onClick={closeSupersedeModal} isDisabled={busy}>
                Cancel
              </Button>
              <Button
                appearance="primary"
                isDisabled={busy || !newTitle.trim()}
                onClick={handleSupersedeSubmit}
              >
                {busy ? 'Saving…' : 'Confirm supersede'}
              </Button>
            </ModalFooter>
          </Modal>
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <DecisionLedgerApp />
  </React.StrictMode>
);
