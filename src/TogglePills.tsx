import type { ReactNode } from 'react';
import styled from 'styled-components';

const Row = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
`;

/** The look of the library's filter pill, which has no several-at-once form yet. */
const Pill = styled.label<{ $on: boolean }>`
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border: 1px solid ${({ $on }) => ($on ? 'var(--ac-tintAccentLine)' : 'var(--ac-lineStrong)')};
  border-radius: 999px;
  background: ${({ $on }) => ($on ? 'var(--ac-tintAccentBg)' : 'transparent')};
  color: ${({ $on }) => ($on ? 'var(--ac-primary)' : 'var(--ac-text2)')};
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;
  &:focus-within { outline: 2px solid var(--ac-primary); outline-offset: 2px; }
  & > input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
  & em { font-style: normal; color: var(--ac-muted); }
`;

export type TogglePill = { key: string; label: ReactNode; count?: number; on: boolean; onSelect: () => void };

type TogglePillsProps = {
  label: string;
  options: TogglePill[];
};

/** Filter pills of which several can be on: native checkboxes. For exactly one, use the component library's `FilterPills`. */
export const TogglePills = ({ label, options }: TogglePillsProps) => (
  <Row
    role="group"
    aria-label={label}
  >
    {options.map((o) => (
      <Pill
        key={o.key}
        $on={o.on}
      >
        <input
          type="checkbox"
          checked={o.on}
          onChange={o.onSelect}
        />
        {o.label}{' '}
        {o.count !== undefined && <em>{o.count}</em>}
      </Pill>
    ))}
  </Row>
);
