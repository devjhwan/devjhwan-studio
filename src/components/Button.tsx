/** The site's buttons: every <button> is a Button, an IconButton or a SegmentedControl tab. */

import type { ButtonHTMLAttributes, KeyboardEvent, Ref } from 'react';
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
  /** outlined: ringed in the line colour, where the icon alone could be read as part of what is beside it. */
  variant?: 'outlined';
  ref?: Ref<HTMLButtonElement>;
}

/** A borderless 36px circle with a thin icon, and a 44px touch target. */
export function IconButton({ icon, variant, type = 'button', ...props }: IconButtonProps) {
  return (
    <button {...props} type={type} className={`icon-button${variant ? ` icon-button--${variant}` : ''}`}>
      <Icon name={icon} className="icon-button-icon" />
    </button>
  );
}

export interface Segment {
  id: string;
  label: string;
}

/**
 * Tabs as a pill segmented control: a soft grey track with the selected tab
 * as a card-coloured pill. The arrow keys move between tabs; each tab controls
 * the element whose id is `${idPrefix}-${id}`.
 */
export function SegmentedControl({ segments, selected, onSelect, idPrefix, label }: {
  segments: Segment[];
  selected: string;
  onSelect: (id: string) => void;
  idPrefix: string;
  label: string;
}) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    const index = segments.findIndex((segment) => segment.id === selected);
    const next = segments[(index + step + segments.length) % segments.length];
    onSelect(next.id);
    event.currentTarget.querySelector<HTMLButtonElement>(`#${idPrefix}-tab-${next.id}`)?.focus();
  }
  return (
    <div className="segmented" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {segments.map(({ id, label }) => (
        <button
          key={id}
          id={`${idPrefix}-tab-${id}`}
          type="button"
          role="tab"
          className="button segmented-option"
          aria-selected={id === selected}
          aria-controls={`${idPrefix}-${id}`}
          tabIndex={id === selected ? 0 : -1}
          onClick={() => onSelect(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
