import type { ReactNode } from 'react';
import styled from 'styled-components';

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

const Box = styled.span<{ $tone: ChipTone }>`
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 6px;
  border: 1px solid ${({ $tone }) => TONES[$tone].line};
  border-radius: var(--ac-radius-chip, 3px);
  background: ${({ $tone }) => TONES[$tone].bg};
  color: ${({ $tone }) => TONES[$tone].fg};
  font-size: 11px;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
`;

type ChipProps = { tone?: ChipTone; title?: string; children: ReactNode };

export const Chip = ({ tone = 'neutral', title, children }: ChipProps) => (
  <Box
    $tone={tone}
    title={title}
  >
    {children}
  </Box>
);
