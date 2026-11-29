import type { ReactNode } from 'react';
import { Button, type ButtonProps } from 'antd';

type IconButtonProps = Omit<ButtonProps, 'size' | 'icon' | 'children' | 'shape' | 'aria-label'> & {
  /** The accessible name: an icon alone says nothing to a screen reader. */
  label: string;
  icon: ReactNode;
  /** 32px, or 24px in dense rows. */
  size?: 24 | 32;
};

/** The app's IconButton: a square button with only an icon. Passes the rest through, so a Dropdown can wrap it. */
export const IconButton = ({ label, icon, size = 32, ...rest }: IconButtonProps) => (
  <Button
    {...rest}
    size={size === 24 ? 'small' : 'middle'}
    icon={icon}
    aria-label={label}
  />
);
