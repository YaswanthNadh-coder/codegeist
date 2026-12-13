import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Button,
  ButtonGroup,
  DynamicTable,
  EmptyState,
  Heading,
  Inline,
  Label,
  Link,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
} from '@forge/react';
import { StatusLozenge } from '../components/StatusLozenge.jsx';

const STATUS_FILTERS = [
  { label: 'All statuses', value: '' },
  { label: 'Accepted', value: 'accepted' },
  { label: 'Proposed', value: 'proposed' },
  { label: 'Superseded', value: 'superseded' },
  { label: 'Reversed', value: 'reversed' },
  { label: 'Dismissed', value: 'dismissed' },
];

function DecisionLedgerApp() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [decisions, setDecisions] = useState([]);
  const [projects, setProjects] = useState([]);
  const [statusCounts, setStatusCounts] = useState({});

  const [query, setQuery] = useState('');
  const [projectOpt, setProjectOpt] = useState({ label: 'All projects', value: '' });
  const [statusOpt, setStatusOpt] = useState(STATUS_FILTERS[0]);

  const [supersedeTarget, setSupersedeTarget] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [reason, setReason] = useState('');

  const loadDecisions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke('listDecisions', {
        query: query.trim(),
        projectKey: projectOpt?.value || '',
        status: statusOpt?.value || '',
      });
      setDecisions(res?.decisions || []);
      setProjects(res?.projects || []);
      setStatusCounts(res?.statusCounts || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Decision Ledger.');
    } finally {
      setLoading(false);
    }
  }, [query, projectOpt, statusOpt]);

  useEffect(() => {
    loadDecisions();
  }, [loadDecisions]);

  const handleDismiss = async (decisionId) => {
    setBusy(true);
    try {
      await invoke('dismissDecision', { decisionId });
      await loadDecisions();
    } finally {
      setBusy(false);
    }
  };

  const handleSupersedeSubmit = async () => {
    if (!supersedeTarget || !newTitle.trim()) return;
    setBusy(true);
    try {
      await invoke('supersedeDecision', {
        decisionId: supersedeTarget.id,
        newTitle: newTitle.trim(),
        reason: reason.trim(),
      });
      setSupersedeTarget(null);
      setNewTitle('');
      setReason('');
      await loadDecisions();
    } finally {
      setBusy(false);
    }
  };

  const projectOptions = [
    { label: 'All projects', value: '' },
    ...projects.map((p) => ({ label: p, value: p })),
  ];

  const head = {
    cells: [
      { key: 'title', content: 'Decision' },
      { key: 'status', content: 'Status' },
      { key: 'project', content: 'Project' },
      { key: 'source', content: 'Source' },
      { key: 'date', content: 'Decided' },
      { key: 'actions', content: 'Actions' },
    ],
  };

  const rows = decisions.map((d) => ({
    key: d.id,
    cells: [
      {
        key: 'title',
        content: (
          <Stack space="space.025">
            <Text>{d.title}</Text>
            <Text>{d.summary}</Text>
          </Stack>
        ),
      },
      { key: 'status', content: <StatusLozenge status={d.status} /> },
      { key: 'project', content: d.scope?.projectKey || '—' },
      {
        key: 'source',
        content: d.source?.url ? (
          <Link href={d.source.url} openNewTab>
            {d.source.issueKey || d.source.type}
          </Link>
        ) : (
          d.source?.type || 'manual'
        ),
      },
      { key: 'date', content: d.decidedAt ? String(d.decidedAt).slice(0, 10) : '—' },
      {
        key: 'actions',
        content: (
          <ButtonGroup>
            {d.status !== 'superseded' && d.status !== 'dismissed' ? (
              <Button
                appearance="subtle"
                isDisabled={busy}
                onClick={() => setSupersedeTarget(d)}
              >
                Supersede
              </Button>
            ) : null}
            {d.status !== 'dismissed' ? (
              <Button
                appearance="subtle"
                isDisabled={busy}
                onClick={() => handleDismiss(d.id)}
              >
                Dismiss
              </Button>
            ) : null}
          </ButtonGroup>
        ),
      },
    ],
  }));

  return (
    <Stack space="space.200">
      <Inline space="space.150" alignBlock="center" spread="space-between">
        <Heading as="h2">Decision Ledger</Heading>
        <Inline space="space.100" alignBlock="center">
          <Text>Accepted</Text>
          <Badge appearance="added">{statusCounts.accepted || 0}</Badge>
          <Text>Proposed</Text>
          <Badge appearance="primary">{statusCounts.proposed || 0}</Badge>
          <Text>Reversed</Text>
          <Badge appearance="removed">{statusCounts.reversed || 0}</Badge>
        </Inline>
      </Inline>

      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}

      <Inline space="space.150" alignBlock="end">
        <Stack space="space.050">
          <Label labelFor="ledger-search">Search decisions</Label>
          <Textfield
            id="ledger-search"
            value={query}
            placeholder="postgres, sso, auth0…"
            onChange={(e) => setQuery(e?.target?.value ?? e ?? '')}
          />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="ledger-project">Project</Label>
          <Select
            inputId="ledger-project"
            options={projectOptions}
            value={projectOpt}
            onChange={(opt) => setProjectOpt(opt)}
          />
        </Stack>
        <Stack space="space.050">
          <Label labelFor="ledger-status">Status</Label>
          <Select
            inputId="ledger-status"
            options={STATUS_FILTERS}
            value={statusOpt}
            onChange={(opt) => setStatusOpt(opt)}
          />
        </Stack>
        <Button appearance="primary" onClick={loadDecisions} isDisabled={loading}>
          Refresh
        </Button>
      </Inline>

      {loading ? (
        <Spinner size="large" />
      ) : rows.length > 0 ? (
        <DynamicTable head={head} rows={rows} rowsPerPage={15} />
      ) : (
        <EmptyState
          header="No matching decisions"
          description="Adjust your filters or allow-list a project in Precedent settings to capture decisions automatically."
        />
      )}

      <ModalTransition>
        {supersedeTarget ? (
          <Modal onClose={() => setSupersedeTarget(null)}>
            <ModalHeader>
              <ModalTitle>Supersede: {supersedeTarget.title}</ModalTitle>
            </ModalHeader>
            <ModalBody>
              <Stack space="space.150">
                <Stack space="space.050">
                  <Label labelFor="sup-title">Replacement decision title</Label>
                  <Textfield
                    id="sup-title"
                    value={newTitle}
                    placeholder="New choice replacing the earlier decision"
                    onChange={(e) => setNewTitle(e?.target?.value ?? e ?? '')}
                  />
                </Stack>
                <Stack space="space.050">
                  <Label labelFor="sup-reason">Reason</Label>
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
              <Button appearance="subtle" onClick={() => setSupersedeTarget(null)}>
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
