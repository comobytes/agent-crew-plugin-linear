import { useId, type ReactNode } from 'react';

/** The app's filter pill, on the host's CSS variables. Plain CSS, because this plugin does not use styled-components. */
const CSS = `
.ac-pills{display:flex;flex-wrap:wrap;gap:8px}
.ac-pill{position:relative;display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border:1px solid var(--ac-lineStrong);border-radius:999px;color:var(--ac-text2);font-size:12px;white-space:nowrap;cursor:pointer}
.ac-pill.on{border-color:var(--ac-tintAccentLine);background:var(--ac-tintAccentBg);color:var(--ac-primary)}
.ac-pill:focus-within{outline:2px solid var(--ac-primary);outline-offset:2px}
.ac-pill input{position:absolute;inset:0;margin:0;opacity:0;cursor:pointer}
.ac-pill em{font-style:normal;color:var(--ac-muted)}
`;

export type FilterPill = { key: string; label: ReactNode; count?: number; on: boolean; onSelect: () => void };

type FilterPillsProps = {
  label: string;
  options: FilterPill[];
  /** Several pills can be on (checkboxes); otherwise exactly one (a radio group with arrow keys). */
  multiple?: boolean;
};

export const FilterPills = ({ label, options, multiple = false }: FilterPillsProps) => {
  const name = useId();
  return (
    <div className="ac-pills" role={multiple ? 'group' : 'radiogroup'} aria-label={label}>
      <style>{CSS}</style>
      {options.map((o) => (
        <label key={o.key} className={`ac-pill${o.on ? ' on' : ''}`}>
          <input type={multiple ? 'checkbox' : 'radio'} name={name} checked={o.on} onChange={o.onSelect} />
          {o.label}{' '}
          {o.count !== undefined && <em>{o.count}</em>}
        </label>
      ))}
    </div>
  );
};
