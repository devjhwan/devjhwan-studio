/** The site's thin line icons, drawn in currentColor and hidden from assistive technology. */

const PATHS = {
  close: 'M6 6l12 12M18 6 6 18',
  'chevron-left': 'm15 6-6 6 6 6',
  'chevron-right': 'm9 6 6 6-6 6',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  exclamation: 'M12 6.5v7M12 17.5v.01',
};

export type IconName = keyof typeof PATHS;

/** A 24-unit icon; `className` sets its size and stroke width. */
export function Icon({ name, className }: { name: IconName; className: string }) {
  return (
    <svg className={`icon ${className}`} data-icon={name} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
