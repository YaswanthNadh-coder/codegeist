import { useState } from 'react';
import {
  Button,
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
 * Modal form for manually recording a decision on an issue.
 *
 * @param {{
 *   isOpen: boolean,
 *   busy?: boolean,
 *   onClose: () => void,
 *   onSubmit: (data: { title: string, summary: string, rationale: string, status: string }) => Promise<void>
 * }} props
 */
export function DecisionForm({ isOpen, busy = false, onClose, onSubmit }) {
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [rationale, setRationale] = useState('');
  const [statusOption, setStatusOption] = useState(STATUS_OPTIONS[0]);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (!title.trim() || !summary.trim()) {
      setError('Both title and summary are required.');
      return;
    }
    setError('');
    await onSubmit({
      title: title.trim(),
      summary: summary.trim(),
      rationale: rationale.trim(),
      status: statusOption?.value || 'accepted',
    });
    setTitle('');
    setSummary('');
    setRationale('');
  };

  return (
    <ModalTransition>
      {isOpen ? (
        <Modal onClose={onClose}>
          <ModalHeader>
            <ModalTitle>Record decision</ModalTitle>
          </ModalHeader>
          <ModalBody>
            <Stack space="space.150">
              {error ? <SectionMessage appearance="error">{error}</SectionMessage> : null}
              <Stack space="space.050">
                <Label labelFor="dec-title">Title (imperative, max 120 chars)</Label>
                <Textfield
                  id="dec-title"
                  value={title}
                  placeholder="Use Postgres, not DynamoDB, for ledger"
                  onChange={(e) => setTitle(e?.target?.value ?? e ?? '')}
                />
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
              </Stack>
              <Stack space="space.050">
                <Label labelFor="dec-status">Status</Label>
                <Select
                  inputId="dec-status"
                  options={STATUS_OPTIONS}
                  value={statusOption}
                  onChange={(opt) => setStatusOption(opt)}
                />
              </Stack>
            </Stack>
          </ModalBody>
          <ModalFooter>
            <Button appearance="subtle" onClick={onClose} isDisabled={busy}>
              Cancel
            </Button>
            <Button appearance="primary" onClick={handleSave} isDisabled={busy}>
              {busy ? 'Saving...' : 'Save decision'}
            </Button>
          </ModalFooter>
        </Modal>
      ) : null}
    </ModalTransition>
  );
}
