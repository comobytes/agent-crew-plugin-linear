import { useState } from 'react';
import { Alert, Button, Flex } from 'antd';
import { ButtonGroup } from '@comobytes/agent-crew-ui/ButtonGroup';
import { EmptyState } from '@comobytes/agent-crew-ui/EmptyState';

const Icon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="var(--ac-warn)"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="12"
      r="10"
    /><path d="M6 12h3l2-4 2 8 2-4h3" />
  </svg>
);

type TriageOffProps = { teamName: string; settingsUrl?: string; onHide: () => Promise<void> };

/** The team has no triage state: say so, link to where it is turned on, or let the user hide the view. */
export const TriageOff = ({ teamName, settingsUrl, onHide }: TriageOffProps) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hide = async () => {
    setSaving(true);
    setError(null);
    // On success the view is removed, so there is no state left to reset.
    try { await onHide(); } catch (e) { setError((e as Error).message); setSaving(false); }
  };
  return (
    <Flex
      vertical
      gap={12}
    >
      <EmptyState
        icon={<Icon />}
        title={`Triage is off for ${teamName}`}
        help="Turn it on in Linear (team settings → Triage) and new issues from Slack, Sentry or email will wait here for someone to look at them."
        action={(
          <ButtonGroup>
            {settingsUrl && (
              <Button
                href={settingsUrl}
                target="_blank"
                rel="noreferrer"
              >
                open team settings ↗
              </Button>
            )}
            <Button
              loading={saving}
              onClick={() => void hide()}
            >
              hide the triage view
            </Button>
          </ButtonGroup>
        )}
      />
      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
        />
      )}
    </Flex>
  );
};
