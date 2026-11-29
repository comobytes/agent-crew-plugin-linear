import type { CSSProperties, ReactNode } from 'react';

// The app's Chip and StatusTag. A plugin cannot import them (the host only shares libraries), so they are repeated
// here on the host's CSS variables. Keep them in step with web/src/components in agent-crew.

export type ChipTone = 'accent' | 'violet' | 'amber' | 'red' | 'neutral';

const tint = (name: string, fg: string) => ({ fg: `var(--ac-${fg})`, bg: `var(--ac-tint${name}Bg)`, line: `var(--ac-tint${name}Line)` });

const TONES: Record<ChipTone, { fg: string; bg: string; line: string }> = {
  accent: tint('Accent', 'primary'),
  violet: tint('Violet', 'violet'),
  amber: tint('Amber', 'warn'),
  // The palette has no red tint pair, so it is mixed the way the others are: 12% fill, 25% border.
  red: { fg: 'var(--ac-bad)', bg: 'color-mix(in srgb, var(--ac-bad) 12%, var(--ac-panel))', line: 'color-mix(in srgb, var(--ac-bad) 25%, var(--ac-panel))' },
  neutral: { fg: 'var(--ac-text2)', bg: 'var(--ac-panelRaised)', line: 'var(--ac-lineStrong)' },
};

const toStyle = (tone: ChipTone): CSSProperties => ({
  display: 'inline-flex', alignItems: 'center', gap: 5, padding: '1px 6px', fontSize: 11, fontWeight: 600, lineHeight: '18px', whiteSpace: 'nowrap',
  border: `1px solid ${TONES[tone].line}`, borderRadius: 'var(--ac-radius-chip, 3px)', background: TONES[tone].bg, color: TONES[tone].fg,
});

type ChipProps = { tone?: ChipTone; title?: string; children: ReactNode };

export const Chip = ({ tone = 'neutral', title, children }: ChipProps) => (
  <span style={toStyle(tone)} title={title}>{children}</span>
);
