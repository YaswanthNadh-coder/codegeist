import { Lozenge } from '@forge/react';

const APPEARANCE_BY_STATUS = {
  accepted: 'success',
  proposed: 'inprogress',
  superseded: 'moved',
  reversed: 'removed',
  dismissed: 'default',
};

/**
 * Renders a Forge UI Kit Lozenge styled for a decision status.
 *
 * @param {{ status?: string }} props
 */
export function StatusLozenge({ status = 'accepted' }) {
  const appearance = APPEARANCE_BY_STATUS[status] || 'default';
  return <Lozenge appearance={appearance}>{status.toUpperCase()}</Lozenge>;
}
