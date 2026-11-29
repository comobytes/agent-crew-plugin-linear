import { useState } from 'react';
import { Alert, Button, Flex, Typography } from 'antd';

const Icon = () => (
  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--ac-warn)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10" /><path d="M6 12h3l2-4 2 8 2-4h3" />
  </svg>
);

/** The team has no triage state: say so, link to where it is turned on, or let the user hide the view. */
export const TriageOff = ({ teamName, settingsUrl, onHide }: { teamName: string; settingsUrl?: string; onHide: () => Promise<void> }) => {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hide = async () => {
    setSaving(true);
    setError(null);
    // On success the view is removed, so there is no state left to reset.
    try { await onHide(); } catch (e) { setError((e as Error).message); setSaving(false); }
  };
  return (
    <Flex vertical gap={12} align="center" style={{ padding: '32px 16px', textAlign: 'center', border: '1px dashed var(--ac-lineStrong)', borderRadius: 'var(--ac-radius-card, 8px)' }}>
      <Icon />
      <Typography.Title level={5} style={{ margin: 0 }}>Triage is off for {teamName}</Typography.Title>
      <Typography.Text type="secondary" style={{ maxWidth: 420 }}>Turn it on in Linear (team settings → Triage) and new issues from Slack, Sentry or email will wait here for someone to look at them.</Typography.Text>
      <Flex gap={8} wrap justify="center">
        {settingsUrl && <Button href={settingsUrl} target="_blank" rel="noreferrer">open team settings ↗</Button>}
        <Button loading={saving} onClick={() => void hide()}>hide the triage view</Button>
      </Flex>
      {error && <Alert type="error" showIcon message={error} />}
    </Flex>
  );
};
