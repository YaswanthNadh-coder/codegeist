import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Button,
  ButtonGroup,
  EmptyState,
  Heading,
  Inline,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  useProductContext,
} from '@forge/react';
import { BriefingView } from '../components/BriefingView.jsx';
import { ConflictBanner } from '../components/ConflictBanner.jsx';
import { DecisionCard } from '../components/DecisionCard.jsx';
import { DecisionForm } from '../components/DecisionForm.jsx';

function IssuePanelApp() {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key || '';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [briefing, setBriefing] = useState(null);
  const [briefingLoading, setBriefingLoading] = useState(false);

  const loadPanel = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await invoke('getPanelData', { issueKey });
      if (res?.error) {
        setError(res.error);
      } else {
        setData(res);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Precedent panel.');
    } finally {
      setLoading(false);
    }
  }, [issueKey]);

  useEffect(() => {
    if (issueKey) {
      loadPanel();
    }
  }, [issueKey, loadPanel]);

  const handleConfirmConflict = async (decisionId) => {
    setBusy(true);
    try {
      await invoke('confirmConflict', { issueKey, decisionId });
      await loadPanel();
    } finally {
      setBusy(false);
    }
  };

  const handleDismissConflict = async (decisionId) => {
    setBusy(true);
    try {
      await invoke('dismissConflict', { issueKey, decisionId });
      await loadPanel();
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDecision = async (form) => {
    setBusy(true);
    try {
      const res = await invoke('recordDecision', { issueKey, ...form });
      if (res?.error) {
        setError(res.error);
      } else {
        setIsRecordOpen(false);
        await loadPanel();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBriefing = async () => {
    if (briefing) {
      setBriefing(null);
      return;
    }
    setBriefingLoading(true);
    try {
      const res = await invoke('getBriefing', { issueKey });
      if (res?.error) {
        setError(res.error);
      } else {
        setBriefing(res.briefing);
      }
    } finally {
      setBriefingLoading(false);
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Loading decision memory…</Text>
      </Inline>
    );
  }

  return (
    <Stack space="space.200">
      {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}

      {data && !data.projectAllowed ? (
        <SectionMessage appearance="information" title="Auto-capture paused for this project">
          <Text>
            Project {data.projectKey} is not allow-listed in Precedent settings yet. Manual
            decisions still work, and a Jira admin can enable auto-capture and Teamwork Graph
            sync in Precedent settings.
          </Text>
        </SectionMessage>
      ) : null}

      {data?.conflicts?.length > 0 ? (
        <Stack space="space.100">
          {data.conflicts.map((conflict) => (
            <ConflictBanner
              key={conflict.decisionId}
              conflict={conflict}
              busy={busy}
              onConfirm={handleConfirmConflict}
              onDismiss={handleDismissConflict}
            />
          ))}
        </Stack>
      ) : null}

      <Inline space="space.100" alignBlock="center" spread="space-between">
        <Heading as="h3">Relevant Decisions ({data?.decisions?.length || 0})</Heading>
        <ButtonGroup>
          <Button appearance="primary" onClick={() => setIsRecordOpen(true)}>
            Record decision
          </Button>
          <Button onClick={handleToggleBriefing} isDisabled={briefingLoading}>
            {briefingLoading ? 'Loading…' : briefing ? 'Hide briefing' : 'Briefing'}
          </Button>
        </ButtonGroup>
      </Inline>

      {briefing ? <BriefingView briefing={briefing} /> : null}

      {data?.decisions?.length ? (
        <Stack space="space.100">
          {data.decisions.map((dec) => (
            <DecisionCard key={dec.id} decision={dec} />
          ))}
        </Stack>
      ) : (
        <EmptyState
          header="No decisions recorded yet"
          description="Record a decision manually or post a comment starting with 'Decision:' or '/decision' once this project is allow-listed."
        />
      )}

      <DecisionForm
        isOpen={isRecordOpen}
        busy={busy}
        onClose={() => setIsRecordOpen(false)}
        onSubmit={handleRecordDecision}
      />
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
