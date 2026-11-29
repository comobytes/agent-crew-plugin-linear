import type { ReactNode } from 'react';
import styled from 'styled-components';

/** The actions sit on the bottom edge of the text, and move below it when there is no room beside it. */
const Bar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 12px;
`;

const Titles = styled.div`
  flex: 1;
  min-width: 240px;
`;

const Actions = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;

const Prompt = styled.div`
  font-size: 12px;
  color: var(--ac-muted);
  & > span { color: var(--ac-text); }
`;

const H1 = styled.h1`
  margin: 4px 0 0;
  font-size: 28px;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -1px;
  color: var(--ac-text);
  & > span { color: var(--ac-primary); }
`;

const Description = styled.p`
  margin: 4px 0 0;
  color: var(--ac-text2);
`;

type PageHeaderProps = {
  /** What follows the `$` of the prompt line. */
  command: string;
  title: string;
  description: ReactNode;
  /** The right side: `size="large"` buttons (at most one primary), and what they need to say. */
  children?: ReactNode;
};

/** The top of the tab, looking like the host's pages: the prompt line, the title and a one-line description, with the tab's actions on the right. */
export const PageHeader = ({ command, title, description, children }: PageHeaderProps) => (
  <Bar>
    <Titles>
      <Prompt>$ <span>{command}</span></Prompt>
      <H1>{title}<span>.</span></H1>
      <Description>{description}</Description>
    </Titles>
    {children && <Actions>{children}</Actions>}
  </Bar>
);
