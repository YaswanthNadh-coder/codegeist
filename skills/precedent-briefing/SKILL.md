---
name: precedent-briefing
description: Gather decision history, conflict warnings, prior failed attempts, and experts before starting or reviewing work on a Jira issue.
allowed-tools: get-work-briefing check-decision-conflicts search-decisions record-decision
---

# Precedent Work Briefing Playbook

Use this playbook whenever an engineer or reviewer asks to prepare for, analyze, or sanity-check a Jira issue.

## Steps

1. **Fetch the full briefing**
   Call `get-work-briefing` with the target `issueKey` to retrieve relevant decisions, candidate conflicts, prior failed attempts, related incidents, open questions, and who to ask.

2. **Search broader decision history when needed**
   Call `search-decisions` with keywords or `projectKey` if the user asks about related architectural choices outside the immediate issue.

3. **Deep-check any candidate conflicts**
   If the briefing includes any `conflicts` (or if the user proposes a new technical approach), call `check-decision-conflicts` with the issue key or proposed text to inspect matched terms and confidence scores. Label every match as a **possible conflict**.

4. **Synthesize with verifiable links and offer to capture**
   Present a concise summary with inline links to source issues/pages. If no decisions exist, explicitly state `"No recorded decision found."` When the discussion settles on a new choice, extract `title`, `summary`, and `rationale`, confirm with the user, and call `record-decision`.
