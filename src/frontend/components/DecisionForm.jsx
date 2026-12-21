import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  HelperMessage,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  SectionMessage,
  Select,
  Stack,
  TextArea,
  Textfield,
} from '@forge/react';

const STATUS_OPTIONS = [
  { label: 'Accepted', value: 'accepted' },
  { label: 'Proposed', value: 'proposed' },
];

/**
 * Modal form for manually recording a decision on an issue or from the Decision Ledger.
 * `onSubmit` returns `true` when saved cleanly so input is preserved on errors.
 *
 * @param {{
 *   isOpen: boolean,
 *   busy?: boolean,
 *   projects?: string[],
 *   defaultProjectKey?: string,
 *   onClose: () => void,
 *   onSubmit: (data: { title: string, summary: string, rationale: string, status: string, projectKey?: string }) => Promise<boolean>
 * }} props
 */
export function DecisionForm({
  isOpen,
  busy = false,
  projects = [],
  defaultProjectKey = '',
  onClose,
  onSubmit,
}) {
  const projectOptions = useMemo(
    () => projects.map((p) => ({ label: p, value: p })),
    [projects]
  );
  const initialProjectOpt = useMemo(
    () => projectOptions.find((o) => o.value === defaultProjectKey) || projectOptions[0] || null,
    [projectOptions, defaultProjectKey]
  );

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [rationale, setRationale] = useState('');
  const [projectOption, setProjectOption] = useState(initialProjectOpt);
  const [statusOption, setStatusOption] = useState(STATUS_OPTIONS[0]);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setError('');
    } else if (projectOptions.length > 0 && !projectOption) {
      setProjectOption(initialProjectOpt);
    }
  }, [isOpen, initialProjectOpt, projectOption, projectOptions.length]);

  const resetFields = () => {
    setTitle('');
    setSummary('');
    setRationale('');
    setProjectOption(initialProjectOpt);
    setStatusOption(STATUS_OPTIONS[0]);
    setError('');
  };

  const handleClose = () => {
    if (busy) return;
    resetFields();
    onClose();
  };

  const handleSave = async () => {
    if (!title.trim() || !summary.trim()) {
      setError('Both title and summary are required.');
      return;
    }
    setError('');
    const ok = await onSubmit({
      title: title.trim(),
      summary: summary.trim(),
      rationale: rationale.trim(),
      status: statusOption?.value || 'accepted',
      ...(projectOption?.value ? { projectKey: projectOption.value } : {}),
    });
    if (ok) {
      resetFields();
    } else {
      setError('Could not save decision. Check the error banner and try again.');
    }
  };

  return (
    <ModalTransition>
      {isOpen ? (
        <Modal onClose={handleClose}>
          <ModalHeader>
            <ModalTitle>Record decision</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}

              {projectOptions.length > 0 ? (
                <Stack space="space.050">
                  <Label labelFor="dec-project">Project</Label>
                  <Select
                    inputId="dec-project"
                    options={projectOptions}
                    value={projectOption}
                    onChange={(opt) => setProjectOption(opt || null)}
                  />
                </Stack>
              ) : null}

              <Stack space="space.050">
                <Label labelFor="dec-title">Decision title</Label>
                <Textfield
                  id="dec-title"
                  value={title}
                  maxLength={120}
                  placeholder="Use Postgres, not DynamoDB, for ledger"
                  onChange={(e) => setTitle(e?.target?.value ?? e ?? '')}
                />
                <HelperMessage>Short imperative phrasing, up to 120 characters.</HelperMessage>
              </Stack>

              <Stack space="space.050">
                <Label labelFor="dec-summary">Summary</Label>
                <TextArea
                  id="dec-summary"
                  value={summary}
                  placeholder="What was decided and what scope it covers"
                  onChange={(e) => setSummary(e?.target?.value ?? e ?? '')}
                />
              </Stack>

              <Stack space="space.050">
                <Label labelFor="dec-rationale">Rationale (optional)</Label>
                <TextArea
                  id="dec-rationale"
                  value={rationale}
                  placeholder="Why this choice was made and trade-offs considered"
                  onChange={(e) => setRationale(e?.target?.value ?? e ?? '')}
                />
                <HelperMessage>Stored privately in Jira — never sent to Teamwork Graph.</HelperMessage>
              </Stack>

              <Stack space="space.050">
                <Label labelFor="dec-status">Status</Label>
                <Select
                  inputId="dec-status"
                  options={STATUS_OPTIONS}
                  value={statusOption}
                  onChange={(opt) => setStatusOption(opt || STATUS_OPTIONS[0])}
                />
                <HelperMessage>
                  Only Accepted decisions sync to Teamwork Graph once this project is allow-listed.
                </HelperMessage>
              </Stack>
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={handleClose} isDisabled={busy}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={handleSave} isDisabled={busy}>
              {busy ? 'Saving…' : 'Save decision'}
            </Button>
          </ModalFooter>
        </Modal>
      ) : null}
    </ModalTransition>
  );
}
