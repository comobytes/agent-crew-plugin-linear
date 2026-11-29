export type LinearIssue = {
  id: string;
  /** Human identifier such as ENG-123 */
  key: string;
  title: string;
  status: string;
  priority: string;
  team: string;
  url?: string;
  description?: string;
  /** Workflow state type (triage, backlog, unstarted, started, completed, canceled); set on board issues. */
  statusType?: string;
  stateId?: string;
  labels?: string[];
  /** Linear's sort values, set on board issues when GraphQL answers. Lower sort orders come first. */
  priorityValue?: number;
  sortOrder?: number;
  /** Position among issues of the same priority */
  prioritySortOrder?: number;
};

/** One workflow state of a team. `type` is Linear's state type. */
export type LinearState = { id: string; name: string; type: string };

export type LinearPrState = 'open' | 'draft' | 'merged' | 'closed';

/** A pull / merge request attached to an issue. `state` is only set when Linear tells us. */
export type LinearPr = { url: string; state?: LinearPrState; title?: string };

export type LinearTeam = { id: string; key: string; name: string };

export type LinearStatus = { configured: boolean; viewer?: string; error?: string };

export type LinearCreateInput = { teamKey?: string; title: string; description?: string; priority?: number };

/** Where a triage issue came from, as far as Linear's attachments tell us. */
export type TriageSource = 'sentry' | 'slack' | 'github' | 'email' | 'linear';

/** An issue in a team's Triage inbox. Dates are ISO strings; SLA fields are only set when the team uses SLAs. */
export type TriageIssue = LinearIssue & {
  source: TriageSource;
  /** Slack channel, email sender or similar, when Linear says */
  sourceDetail?: string;
  reporter?: string;
  createdAt?: string;
  startedTriageAt?: string;
  slaStartedAt?: string;
  slaMediumRiskAt?: string;
  slaHighRiskAt?: string;
  slaBreachesAt?: string;
};

export type TriageList = {
  triageEnabled: boolean;
  issues: TriageIssue[];
  /** The team's Triage settings page in Linear; only set when triage is off. */
  settingsUrl?: string;
};
