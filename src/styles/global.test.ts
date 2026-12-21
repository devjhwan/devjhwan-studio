import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('./global.css', import.meta.url), 'utf8');

/** The colour variables of the first :root block after `start`. */
function colours(start: number): Record<string, string> {
  const block = css.slice(css.indexOf(':root {', start), css.indexOf('}', css.indexOf(':root {', start)));
  return Object.fromEntries([...block.matchAll(/--(color-[\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
}

const light = colours(0);
const dark = { ...light, ...colours(css.indexOf('@media (prefers-color-scheme: dark)')) };

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const TEXT = ['color-text', 'color-muted', 'color-accent', 'color-warning', 'color-ok', 'color-progress'];
const PAIRS: [string, string][] = [
  ...TEXT.flatMap((text): [string, string][] => [[text, 'color-bg'], [text, 'color-card']]),
  ['color-warning', 'color-warning-soft'],
  ['color-ok', 'color-ok-soft'],
  ['color-progress', 'color-progress-soft'],
  ['color-muted', 'color-neutral-soft'],
  ['color-accent', 'color-accent-soft'],
  // Added lines of a revision diff.
  ['color-text', 'color-accent-soft'],
  ['color-on-accent', 'color-accent'],
  ['color-on-accent', 'color-accent-hover'],
  ['color-muted', 'color-button-hover'],
  ['color-text', 'color-button-hover'],
  ['color-text', 'color-button-press'],
];
/** Icons on a filled background need 3:1 (WCAG non-text contrast). */
const ICON_PAIRS: [string, string][] = [
  ['color-on-mark', 'color-ok'],
  ['color-on-mark', 'color-warning'],
];

describe('colours', () => {
  it.each([
    ['light', light],
    ['dark', dark],
  ])('every text colour has at least 4.5:1 contrast on its backgrounds in %s mode', (_, mode) => {
    for (const [text, background] of PAIRS) {
      expect(contrast(mode[text], mode[background]), `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

/** The declarations of the rule whose selector is exactly `selector` (not one of a list). */
function rule(selector: string): string {
  const start = css.search(new RegExp(`(?<!,)\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{`));
  return start < 0 ? '' : css.slice(start, css.indexOf('}', start));
}

describe('/work summary tiles', () => {
  it('share the rows of one grid, three per tile, at least --width-tile wide, as many as fit', () => {
    expect(rule('.work-tiles')).toContain('display: grid;');
    expect(rule('.work-tiles')).toContain('grid-template-columns: repeat(auto-fit, minmax(var(--width-tile), 1fr));');
    expect(rule('.work-tile')).toContain('grid-row: span 3;');
    expect(rule('.work-tile')).toContain('grid-template-rows: subgrid;');
    expect(css).toContain('--width-tile: 180px;');
  });

  it('never wrap the label or note, which end with an ellipsis', () => {
    const block = rule('.work-tile-label,\n.work-tile-note');
    expect(block).toContain('white-space: nowrap;');
    expect(block).toContain('text-overflow: ellipsis;');
    expect(block).toContain('overflow: hidden;');
  });
});

describe('links', () => {
  it('are text-coloured without an underline, underlined on hover and keyboard focus', () => {
    expect(rule('a')).toContain('color: var(--color-text);');
    expect(rule('a')).toContain('text-decoration: none;');
    expect(css).toContain('a:where(:hover, :focus-visible) {\n  text-decoration: underline;\n}');
  });
});

describe('/work panel', () => {
  it('rounds every corner of the popup by 16px and leaves the side panel square', () => {
    expect(rule('.work-panel--popup')).toContain('border-radius: var(--radius-panel);');
    expect(css).toContain('--radius-panel: 16px;');
    expect(rule('.work-panel--side')).not.toContain('border-radius');
  });
});

describe('/work list filters', () => {
  it('give selects and the search box an 8px radius and the theme border', () => {
    const start = css.indexOf(".work-filters select,\n.work-filters input[type='search'] {");
    const controls = css.slice(start, css.indexOf('}', start));
    expect(controls).toContain('border-radius: var(--radius-control);');
    expect(controls).toContain('border: var(--line-width) solid var(--color-line);');
    expect(css).toContain('--radius-control: 8px;');
  });
});

describe('/work job pipeline', () => {
  const desktop = css.slice(css.lastIndexOf('@media (min-width: 768px)'));

  it('shows the timeline instead of the large pipeline and status box below 768px, and only those at 768px and wider', () => {
    expect(rule('.work-pipeline--large,\n.work-progress .work-status')).toContain('display: none;');
    expect(desktop).toContain('  .work-pipeline--large,\n  .work-progress .work-status {\n    display: flex;\n  }');
    expect(desktop).toContain('  .work-steps {\n    display: none;\n  }');
  });

  it("colours each mark like its dot and tints the current step's row in its tone with the card radius", () => {
    expect(rule('.work-step--done .work-steps-mark')).toContain('color: var(--color-ok);');
    expect(rule('.work-step--in-progress .work-steps-mark,\n.work-step--waiting .work-steps-mark')).toContain('color: var(--color-progress);');
    expect(rule('.work-step--failed .work-steps-mark,\n.work-step--needs-you .work-steps-mark')).toContain('color: var(--color-warning);');
    expect(rule('.work-steps-mark')).toContain('color: var(--color-muted);');
    expect(rule('.work-steps li.work-step--in-progress.is-current,\n.work-steps li.work-step--waiting.is-current')).toContain(
      'background: var(--color-progress-soft);',
    );
    expect(rule('.work-steps li.work-step--failed.is-current,\n.work-steps li.work-step--needs-you.is-current')).toContain(
      'background: var(--color-warning-soft);',
    );
    expect(rule('.work-steps li')).toContain('border-radius: var(--radius-card);');
  });

  it.each([
    ['light', light],
    ['dark', dark],
  ])('keeps muted detail text readable on a current row in %s mode', (_, mode) => {
    for (const soft of ['color-progress-soft', 'color-warning-soft']) {
      expect(contrast(mode['color-muted'], mode[soft]), soft).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('/work step marks', () => {
  it.each([
    ['light', light],
    ['dark', dark],
  ])('keep the check, X and ! visible on their marks in %s mode', (_, mode) => {
    for (const [icon, background] of ICON_PAIRS) {
      expect(contrast(mode[icon], mode[background]), `${icon} on ${background}`).toBeGreaterThanOrEqual(3);
    }
    expect(light['color-on-mark']).toBe('#ffffff');
  });

  it('fill done, failed and needs-you dots, holding the icon in --color-on-mark, and grow the list row dot to 16px', () => {
    expect(rule('.work-dot')).toContain('width: var(--space-4);');
    expect(rule('.work-dot')).toContain('height: var(--space-4);');
    expect(rule('.work-step--done .work-dot,\n.work-step--done::before')).toContain('background: var(--color-ok);');
    expect(rule('.work-step--failed .work-dot,\n.work-step--needs-you .work-dot')).toContain('background: var(--color-warning);');
    expect(rule('.work-dot-icon')).toContain('color: var(--color-on-mark);');
    expect(rule('.work-dot-icon')).toContain('stroke-width: var(--mark-icon-stroke);');
    expect(rule('.button-chevron,\n.icon')).toContain('stroke: currentColor;');
  });

  it('draws waiting as a still, dashed ring in the progress colour without a fill', () => {
    const waiting = rule('.work-step--waiting .work-dot');
    expect(waiting).toContain('border-style: dashed;');
    expect(waiting).toContain('border-color: var(--color-progress);');
    expect(waiting).not.toContain('background');
    expect(waiting).not.toContain('animation');
  });

  it('draws in progress as a gapped ring that turns once a second, linearly, and stops under reduced motion', () => {
    expect(rule('.work-step--in-progress .work-dot')).toContain('border-color: var(--color-progress);\n  border-right-color: transparent;');
    expect(rule('.work-pill-spinner')).toContain('border-right-color: transparent;');
    expect(css).toContain('--duration-spin: 1s;');
    expect(rule('.work-spinner')).toContain('animation: work-spin var(--duration-spin) linear infinite;');
    expect(css).toContain('@keyframes work-spin {\n  to {\n    transform: rotate(1turn);\n  }\n}');
    expect(css).toContain('@media (prefers-reduced-motion: reduce) {\n  .work-spinner {\n    animation: none;\n  }\n}');
  });

  it('puts the In progress pill spinner before its label', () => {
    expect(rule('.work-pill')).toContain('display: inline-flex;');
    expect(rule('.work-pill-spinner')).toContain('width: var(--space-3);');
  });
});

describe('/work panel path', () => {
  it('keeps the chips on one line, earlier ones shrinking first with an ellipsis', () => {
    const path = rule('.work-panel-path');
    expect(path).toContain('display: flex;');
    expect(path).toContain('min-width: 0;');
    const chip = rule('.work-panel-path-chip');
    expect(chip).toContain('flex: 0 1 auto;');
    expect(chip).toContain('min-width: 0;');
    expect(chip).toContain('white-space: nowrap;');
    expect(chip).toContain('overflow: hidden;');
    expect(chip).toContain('text-overflow: ellipsis;');
    expect(rule(".work-panel-path-chip[aria-current='page']")).toContain('flex-shrink: 0;');
    expect(rule('.work-panel-path-sep')).toContain('flex: none;');
  });

  it('makes earlier chips soft and muted, darker on hover and focus, and outlines the current one in stronger text', () => {
    const chip = rule('.work-panel-path-chip');
    expect(chip).toContain('border-radius: var(--radius-pill);');
    expect(chip).toContain('background: var(--color-neutral-soft);');
    expect(chip).toContain('color: var(--color-muted);');
    expect(rule('.work-panel-path-chip:where(:hover, :focus-visible)')).toContain('background: var(--color-button-hover);');
    const current = rule(".work-panel-path-chip[aria-current='page']");
    expect(current).toContain('border-color: var(--color-line);');
    expect(current).toContain('background: none;');
    expect(current).toContain('color: var(--color-text);');
    expect(rule('.work-panel-path-number')).toContain('font-family: var(--font-mono);');
  });
});

describe('/work projects', () => {
  const desktop = css.slice(css.lastIndexOf('@media (min-width: 768px)'));

  it('clamps a project card description to two lines with an ellipsis and keeps the repository link above the card link', () => {
    expect(rule('.work-project-description')).toContain('-webkit-line-clamp: 2;');
    expect(rule('.work-project-description')).toContain('overflow: hidden;');
    expect(rule('.work-project-repo')).toContain('position: relative;');
    expect(rule('.work-project-repo')).toContain('z-index: 1;');
  });

  it('stacks the project page sections in one column below 768px and from 768px puts Active jobs and Recently finished across, Release waiting and Open issues side by side', () => {
    expect(rule('.work-project-sections')).toContain('grid-template-columns: minmax(0, 1fr);');
    expect(desktop).toContain("    grid-template-areas:\n      'active active'\n      'release issues'\n      'finished finished';");
    for (const area of ['active', 'release', 'issues', 'finished']) {
      expect(desktop).toContain(`  .work-project-${area} {\n    grid-area: ${area};\n  }`);
    }
  });
});

describe('/work card fold', () => {
  it('cuts a tall list at --height-card-fold (420px) with a 64px fade into the card colour that lets clicks through', () => {
    expect(css).toContain('--height-card-fold: 420px;');
    expect(css).toContain('--height-card-fade: 64px;');
    expect(rule('.work-card-fold.is-folded')).toContain('max-height: var(--height-card-fold);');
    const fade = rule('.work-card-fold.is-folded::after');
    expect(fade).toContain('height: var(--height-card-fade);');
    expect(fade).toContain('background: linear-gradient(to bottom, transparent, var(--color-card));');
    expect(fade).toContain('pointer-events: none;');
  });

  it('animates the height only without a reduced-motion preference', () => {
    expect(rule('.work-card-fold.is-tall')).not.toContain('transition');
    expect(css).toContain(
      '@media (prefers-reduced-motion: no-preference) {\n  .work-card-fold.is-tall {\n    transition: max-height var(--duration-slide) ease;\n  }\n}',
    );
  });
});

describe('font sizes', () => {
  it('come from variables: no px font size outside a variable definition', () => {
    expect(css.match(/(?<!--)font-size:\s*[\d.]+px/g)).toBeNull();
    expect(css).toContain('--font-size-xsmall: 13px;');
    expect(rule('.work-step-status')).toContain('font-size: var(--font-size-xsmall);');
  });
});

describe('buttons', () => {
  it('are 36px tall without a border, with 14px semibold labels from variables and a 44px touch target', () => {
    expect(css).toContain('--button-height: 36px;');
    expect(css).toContain('--font-size-button: 14px;');
    expect(css).toContain('--font-weight-button: 600;');
    const base = rule('.button,\n.icon-button');
    expect(base).toContain('height: var(--button-height);');
    expect(base).toContain('border: 0;');
    expect(base).toContain('font-size: var(--font-size-button);');
    expect(base).toContain('font-weight: var(--font-weight-button);');
    expect(css).toContain('.button::before,\n.icon-button::before {\n  content: \'\';\n  position: absolute;\n  inset: calc((var(--button-height) - var(--size-touch)) / 2);\n}');
  });

  it('round text buttons by 8px; primary is filled with the accent, secondary soft grey, ghost bare until hovered', () => {
    expect(rule('.button')).toContain('border-radius: var(--radius-control);');
    expect(rule('.button--primary')).toContain('background: var(--color-accent);');
    expect(rule('.button--primary')).toContain('color: var(--color-on-accent);');
    expect(rule('.button--secondary')).toContain('background: var(--color-neutral-soft);');
    expect(rule('.button--ghost')).toContain('background: none;');
    expect(rule('.button--ghost:hover:not(:disabled),\n.icon-button:hover:not(:disabled)')).toContain('background: var(--color-neutral-soft);');
  });

  it('make icon buttons borderless 36px circles with a 20px muted icon', () => {
    expect(rule('.icon-button')).toContain('width: var(--button-height);');
    expect(rule('.icon-button')).toContain('border-radius: 50%;');
    expect(rule('.icon-button')).toContain('color: var(--color-muted);');
    expect(rule('.icon-button-icon')).toContain('width: var(--button-icon);');
    expect(css).toContain('--button-icon: 20px;');
  });

  it('turn the ghost chevron up while expanded, animating and pressing only without a reduced-motion preference', () => {
    expect(rule(".button[aria-expanded='true'] .button-chevron")).toContain('transform: rotate(180deg);');
    const start = css.indexOf('@media (prefers-reduced-motion: no-preference) {\n  .button:active');
    const motion = css.slice(start, css.indexOf('\n}\n', start));
    expect(motion).toContain('transform: scale(var(--button-press-scale));');
    expect(motion).toContain('transition: transform var(--duration-slide) ease;');
    expect(css.match(/scale\(/g)).toHaveLength(1);
  });

  it('fade a disabled button and give it no hover, and keep the focus outline', () => {
    expect(rule('.button:disabled,\n.icon-button:disabled')).toContain('opacity: var(--opacity-disabled);');
    for (const hover of css.match(/^[^\n{]*:hover[^\n{]*/gm)!.filter((s) => /button/.test(s))) expect(hover).toContain(':not(:disabled)');
    expect(css).not.toMatch(/outline:\s*(none|0)/);
  });

  it('centre the card Show more right under its fade', () => {
    const more = rule('.work-card-fold + .work-more');
    expect(more).toContain('display: flex;');
    expect(more).toContain('margin-right: auto;');
    expect(more).toContain('margin-left: auto;');
  });
});

describe('/work long titles', () => {
  it('wrap a word with no break in rows, project cards, detail headers and the panel instead of widening the page', () => {
    expect(rule('.work-list,\n.work-sublist,\n.work-projects,\n.work-detail,\n.work-project-page')).toContain('overflow-wrap: anywhere;');
  });

  it('let the title in a row or detail header shrink below its longest word beside the pill', () => {
    expect(rule('.work-row-head > *')).toContain('min-width: 0;');
    expect(rule('.work-row-head .work-pill')).toContain('flex-shrink: 0;');
  });

  it('keep a project card no wider than its list', () => {
    expect(rule('.work-projects')).toContain('grid-template-columns: minmax(0, 1fr);');
  });
});

describe('/work Active jobs below 768px', () => {
  it('scroll the cards sideways in their card, snapping to each, the next one peeking in', () => {
    const swipe = rule('.work-swipe');
    expect(swipe).toContain('display: flex;');
    expect(swipe).toContain('min-width: 0;');
    expect(swipe).toContain('overflow-x: auto;');
    expect(swipe).toContain('scroll-snap-type: x mandatory;');
    const card = rule('.work-list.work-swipe > li');
    expect(card).toContain('flex: 0 0 85%;');
    expect(card).toContain('min-width: 0;');
    expect(card).toContain('scroll-snap-align: start;');
    expect(card).toContain('border-radius: var(--radius-card);');
  });

  it('stretch every card to the tallest with its pipeline at the bottom', () => {
    expect(rule('.work-swipe')).not.toContain('align-items');
    expect(rule('.work-list.work-swipe > li')).toContain('flex-direction: column;');
    expect(rule('.work-pipeline--card')).toContain('margin-top: auto;');
  });

  it("draw a card's pipeline under a thin line as equal columns of 22px marks with 12px names under them and no joining lines", () => {
    const steps = rule('.work-pipeline--card');
    expect(steps).toContain('display: grid;');
    expect(steps).toContain('grid-auto-columns: minmax(0, 1fr);');
    expect(steps).toContain('grid-auto-flow: column;');
    expect(steps).toContain('border-top: var(--line-width) solid var(--color-line);');
    expect(steps).toContain('font-size: var(--font-size-card-step);');
    expect(steps).toContain('align-items: start;');
    expect(rule('.work-pipeline--card .work-step')).toContain('flex-direction: column;');
    expect(rule('.work-pipeline--card .work-step')).toContain('overflow-wrap: normal;');
    expect(rule('.work-pipeline--card .work-step + .work-step::before')).toContain('content: none;');
    expect(rule('.work-pipeline--card .work-dot')).toContain('width: var(--size-card-mark);');
    expect(css).toContain('--size-card-mark: 22px;');
    expect(css).toContain('--font-size-card-step: 12px;');
  });

  it("size a card's title, meta line and status message, the message red for Blocked", () => {
    expect(rule('.work-swipe-title')).toContain('font-size: var(--font-size-h3);');
    expect(rule('.work-swipe-title')).toContain('font-weight: 600;');
    expect(rule('.work-swipe-meta')).toContain('font-size: var(--font-size-xsmall);');
    expect(rule('.work-swipe-meta')).toContain('color: var(--color-muted);');
    expect(rule('.work-swipe-message')).toContain('font-size: var(--font-size-small);');
    expect(rule('.work-swipe-message')).toContain('color: var(--color-muted);');
    expect(rule('.work-swipe-message--warning')).toContain('color: var(--color-warning);');
    expect(rule('.work-swipe-top')).toContain('justify-content: space-between;');
  });

  it('put the heading before Previous and Next, letting the heading shrink', () => {
    expect(rule('.work-swipe-head')).toContain('display: flex;');
    expect(rule('.work-swipe-head h2')).toContain('min-width: 0;');
  });
});
