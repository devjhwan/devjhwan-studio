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
