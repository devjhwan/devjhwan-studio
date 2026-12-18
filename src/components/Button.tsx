/** The site's buttons: every <button> is a Button or an IconButton. */

import type { ButtonHTMLAttributes, Ref } from 'react';
import { Icon, type IconName } from './Icon';

type NativeProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'>;

export interface ButtonProps extends NativeProps {
  /**
   * primary: the main action, filled with the accent colour. secondary: a
   * general action on a soft grey. ghost: Show more, less or all, text with a
   * chevron that turns up while aria-expanded is true.
   */
  variant: 'primary' | 'secondary' | 'ghost';
  /** Extra classes for the button's place on the page. */
  className?: string;
}

/** A 36px text button; `type` is "button" unless given. */
export function Button({ variant, className, type = 'button', children, ...props }: ButtonProps) {
  return (
    <button {...props} type={type} className={`button button--${variant}${className ? ` ${className}` : ''}`}>
      {children}
      {variant === 'ghost' && (
        <svg className="button-chevron" viewBox="0 0 16 16" aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      )}
    </button>
  );
}

export interface IconButtonProps extends NativeProps {
  icon: IconName;
  /** What the button does, read out in place of the icon. */
  'aria-label': string;
  ref?: Ref<HTMLButtonElement>;
}

/** A borderless 36px circle with a thin icon, and a 44px touch target. */
export function IconButton({ icon, type = 'button', ...props }: IconButtonProps) {
  return (
    <button {...props} type={type} className="icon-button">
      <Icon name={icon} className="icon-button-icon" />
    </button>
  );
}
