import React, { useCallback, useEffect, useState } from 'react';
import { invoke } from '@forge/bridge';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  EmptyState,
  Heading,
  Inline,
  SectionMessage,
  SectionMessageAction,
  Spinner,
  Stack,
  Text,
  useProductContext,
  xcss,
} from '@forge/react';
import { BriefingView } from '../components/BriefingView.jsx';
import { ConflictBanner } from '../components/ConflictBanner.jsx';
import { DecisionCard } from '../components/DecisionCard.jsx';
import { DecisionForm } from '../components/DecisionForm.jsx';

const loadingWrap = xcss({
  paddingBlock: 'space.200',
});

function IssuePanelApp() {
  const context = useProductContext();
  const issueKey = context?.extension?.issue?.key || '';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [data, setData] = useState(null);
  const [isRecordOpen, setIsRecordOpen] = useState(false);
  const [briefing, setBriefing] = useState(null);
  const [briefingLoading, setBriefingLoading] = useState(false);

  const loadPanel = useCallback(async () => {
    if (!issueKey) return;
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
    if (context === undefined) return;
    if (!issueKey) {
      setLoading(false);
      setError('Could not determine the current Jira issue key.');
      return;
    }
    loadPanel();
  }, [context, issueKey, loadPanel]);

  const handleConfirmConflict = async (decisionId) => {
    setBusy(true);
    setNotice(null);
    setError('');
    try {
      const res = await invoke('confirmConflict', { issueKey, decisionId });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice({ appearance: 'success', text: 'Marked decision as reversed and linked this issue.' });
      await loadPanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to confirm conflict.');
    } finally {
      setBusy(false);
    }
  };

  const handleDismissConflict = async (decisionId) => {
    setBusy(true);
    setNotice(null);
    setError('');
    try {
      const res = await invoke('dismissConflict', { issueKey, decisionId });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice({ appearance: 'information', text: 'Conflict warning dismissed for this issue.' });
      await loadPanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to dismiss conflict.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordDecision = async (form) => {
    setBusy(true);
    setNotice(null);
    setError('');
    try {
      const res = await invoke('recordDecision', { issueKey, ...form });
      if (res?.error) {
        setError(res.error);
        return false;
      }
      setIsRecordOpen(false);
      setNotice({
        appearance: 'success',
        text: res?.created ? 'Decision recorded.' : 'Matching decision already exists.',
      });
      await loadPanel();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleAcceptDecision = async (decisionId) => {
    setBusy(true);
    setNotice(null);
    setError('');
    try {
      const res = await invoke('acceptDecision', { issueKey, decisionId });
      if (res?.error) {
        setError(res.error);
        return;
      }
      setNotice({ appearance: 'success', text: 'Decision accepted.' });
      await loadPanel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accept decision.');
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
    setError('');
    try {
      const res = await invoke('getBriefing', { issueKey });
      if (res?.error) {
        setError(res.error);
      } else {
        setBriefing(res.briefing);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load work briefing.');
    } finally {
      setBriefingLoading(false);
    }
  };

  if (loading) {
    return (
      <Box xcss={loadingWrap}>
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text color="color.text.subtle">Loading decision memory…</Text>
        </Inline>
      </Box>
    );
  }

  const decisionsCount = data?.decisions?.length || 0;

  return (
    <Stack space="space.200">
      {error ? (
        <SectionMessage
          appearance="error"
          title="Precedent encountered an error"
          actions={
            issueKey
              ? [
                  <SectionMessageAction key="retry" onClick={loadPanel}>
                    Retry
                  </SectionMessageAction>,
                ]
              : undefined
          }
        >
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {notice ? (
        <SectionMessage appearance={notice.appearance}>
          <Text>{notice.text}</Text>
        </SectionMessage>
      ) : null}

      {data && !data.projectAllowed ? (
        <SectionMessage appearance="information" title="Auto-capture paused for this project">
          <Text>
            Project {data.projectKey} is not allow-listed in Precedent settings yet. Manual
            decisions still work, and a Jira admin can enable auto-capture and Teamwork Graph sync.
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

      <Inline space="space.100" alignBlock="center" spread="space-between" shouldWrap>
        <Inline space="space.100" alignBlock="center">
          <Heading as="h3" size="xsmall">
            Relevant decisions
          </Heading>
          <Badge>{decisionsCount}</Badge>
        </Inline>

        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Button
            appearance="primary"
            iconBefore="add"
            onClick={() => setIsRecordOpen(true)}
            isDisabled={!issueKey}
          >
            Record decision
          </Button>
          <Button
            isSelected={Boolean(briefing)}
            isDisabled={briefingLoading || !issueKey}
            onClick={handleToggleBriefing}
          >
            {briefingLoading ? 'Loading…' : briefing ? 'Hide briefing' : 'Briefing'}
          </Button>
        </Inline>
      </Inline>

      {briefing ? <BriefingView briefing={briefing} /> : null}

      {decisionsCount > 0 ? (
        <Stack space="space.100">
          {data.decisions.map((dec) => (
            <DecisionCard
              key={dec.id}
              decision={dec}
              busy={busy}
              onAccept={handleAcceptDecision}
            />
          ))}
        </Stack>
      ) : error ? null : (
        <EmptyState
          header="No decisions recorded yet"
          description="Record a decision manually or post a comment starting with 'Decision:' once this project is allow-listed."
          primaryAction={
            <Button appearance="primary" onClick={() => setIsRecordOpen(true)}>
              Record decision
            </Button>
          }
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
