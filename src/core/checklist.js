/**
 * @fileoverview Pure setup checklist computation for Precedent settings and Ledger Health.
 */

/**
 * Computes the 5-step truthful setup checklist from live config/store state and manual flags.
 *
 * @param {{
 *   config?: { allowedProjects?: string[] },
 *   totalDecisions?: number,
 *   sampleCount?: number,
 *   graphConnected?: boolean,
 *   manualFlags?: { mcpEnabled?: boolean, agentTried?: boolean },
 *   surface?: 'admin' | 'ledger'
 * }} params
 */
export function computeChecklist({
  config = {},
  totalDecisions = 0,
  sampleCount = 0,
  graphConnected = false,
  manualFlags = {},
  surface = 'ledger',
} = {}) {
  const allowedProjects = Array.isArray(config.allowedProjects) ? config.allowedProjects : [];
  const allowedCount = allowedProjects.length;
  const realDecisionCount = Math.max(0, Number(totalDecisions || 0) - Number(sampleCount || 0));

  const step1Done = allowedCount > 0;
  const step1Desc = step1Done
    ? `${allowedCount} Jira project${allowedCount === 1 ? '' : 's'} currently scanned for decisions and conflicts.`
    : surface === 'admin'
      ? 'Select a project below and click Save settings. Nothing is scanned until you do.'
      : 'Open Precedent settings and allow-list at least one project. Nothing is scanned until you do.';

  const step2Done = realDecisionCount > 0;
  const step2Desc = step2Done
    ? `${realDecisionCount} real decision${realDecisionCount === 1 ? '' : 's'} stored${sampleCount > 0 ? ` (plus ${sampleCount} [Sample])` : ''}.`
    : 'Comment "/decision Use Postgres because we need ACID transactions" on an issue, or load sample data.';

  const step3Done = Boolean(graphConnected);
  const step3Desc = step3Done
    ? 'Accepted decisions sync automatically to Teamwork Graph and Rovo Search.'
    : 'Connect Precedent Decisions under Atlassian Administration → Teamwork Graph.';

  const step4Done = Boolean(manualFlags.mcpEnabled);
  const step4Desc = step4Done
    ? 'Marked complete. Connect Claude Code or Cursor using the MCP URL from Precedent settings.'
    : 'Enable External MCP client access in Atlassian Administration → Connected apps → Precedent.';

  const step5Done = Boolean(manualFlags.agentTried);
  const step5Desc = step5Done
    ? 'Marked complete. Decision Historian is ready in Rovo Chat.'
    : "Open Rovo → Agents → Decision Historian and ask 'What decisions affect PAY-1?'";

  const steps = [
    {
      key: 'allowList',
      title: '1. Allow-list a Jira project',
      description: step1Desc,
      done: step1Done,
      required: true,
      badge: step1Done ? 'Done' : 'Required',
    },
    {
      key: 'firstDecision',
      title: '2. Capture your first decision',
      description: step2Desc,
      done: step2Done,
      required: true,
      badge: step2Done ? 'Done' : 'Required',
    },
    {
      key: 'graphConnected',
      title: '3. Connect Teamwork Graph connector',
      description: step3Desc,
      done: step3Done,
      required: false,
      badge: step3Done ? 'Done' : 'Required for Teamwork Graph prize',
    },
    {
      key: 'mcpEnabled',
      title: '4. Enable external MCP access',
      description: step4Desc,
      done: step4Done,
      required: false,
      manualKey: 'mcpEnabled',
      badge: step4Done ? 'Done' : 'Required for MCP prize',
    },
    {
      key: 'agentTried',
      title: '5. Try the Decision Historian agent',
      description: step5Desc,
      done: step5Done,
      required: false,
      manualKey: 'agentTried',
      badge: step5Done ? 'Done' : 'Required for Rovo Agent prize',
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const requiredDone = steps.filter((s) => s.required && s.done).length;
  const requiredTotal = steps.filter((s) => s.required).length;

  return {
    steps,
    completedCount,
    totalCount: steps.length,
    requiredDone,
    requiredTotal,
  };
}
