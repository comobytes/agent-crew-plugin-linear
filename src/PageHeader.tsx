import type { ReactNode } from 'react';
import styled from 'styled-components';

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
};

/** The top of the tab, looking like the host's pages: the prompt line, the title and a one-line description. */
export const PageHeader = ({ command, title, description }: PageHeaderProps) => (
  <div>
    <Prompt>$ <span>{command}</span></Prompt>
    <H1>{title}<span>.</span></H1>
    <Description>{description}</Description>
  </div>
);
