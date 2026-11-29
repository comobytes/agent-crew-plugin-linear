import { Flex, Skeleton } from 'antd';
import styled from 'styled-components';

const Columns = styled(Flex)`
  overflow: hidden;
`;

/** The frame of a board column. */
const Column = styled.div`
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 272px;
  flex: 0 0 272px;
  padding: 14px;
  background: var(--ac-inset);
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
`;

/** A card of the board. Its blocks sit on the panel, as the real card's text does. */
const Card = styled.div`
  padding: 12px;
  background: var(--ac-panel);
  border: 1px solid var(--ac-line);
  border-radius: var(--ac-radius-card, 8px);
`;

const COLUMNS = 3;
const CARDS = 3;

/** The board while the issues load: three columns of three cards. The host themes the blocks. */
export const BoardSkeleton = () => (
  <Columns
    gap={14}
    align="flex-start"
  >
    {Array.from({ length: COLUMNS }, (_, column) => (
      <Column key={column}>
        <Skeleton.Button
          active
          size="small"
        />
        {Array.from({ length: CARDS }, (_, card) => (
          <Card key={card}>
            <Skeleton
              active
              title={false}
              paragraph={{ rows: 2, width: ['90%', '50%'] }}
            />
          </Card>
        ))}
      </Column>
    ))}
  </Columns>
);
