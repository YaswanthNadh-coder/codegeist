import React from 'react';
import { Lozenge } from '@forge/react';

const STATUS_META = {
  accepted: { appearance: 'success', label: 'Accepted' },
  proposed: { appearance: 'inprogress', label: 'Proposed' },
  superseded: { appearance: 'moved', label: 'Superseded' },
  reversed: { appearance: 'removed', label: 'Reversed' },
  dismissed: { appearance: 'default', label: 'Dismissed' },
};

/**
 * Renders a Forge UI Kit Lozenge styled consistently for a decision status.
 *
 * @param {{ status?: string }} props
 */
export function StatusLozenge({ status = 'accepted' }) {
  const meta = STATUS_META[status] || { appearance: 'default', label: status };
  return <Lozenge appearance={meta.appearance}>{meta.label}</Lozenge>;
}
