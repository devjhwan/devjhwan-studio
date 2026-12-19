// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, IconButton } from './Button';

const dom = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.firstElementChild as HTMLButtonElement;

describe('Button', () => {
  it.each(['primary', 'secondary', 'ghost'] as const)('renders a %s button of type "button" with its variant class', (variant) => {
    const button = dom(renderToStaticMarkup(<Button variant={variant}>Go</Button>));
    expect(button.className).toBe(`button button--${variant}`);
    expect(button.type).toBe('button');
    expect(button.textContent).toBe('Go');
  });

  it('keeps a given type, extra class, disabled state and aria attributes', () => {
    const button = dom(renderToStaticMarkup(<Button variant="primary" type="submit" className="x" disabled aria-controls="a">Search</Button>));
    expect(button.className).toBe('button button--primary x');
    expect(button.type).toBe('submit');
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-controls')).toBe('a');
  });

  it('adds a hidden chevron to ghost buttons only, beside aria-expanded', () => {
    const ghost = dom(renderToStaticMarkup(<Button variant="ghost" aria-expanded={true}>Show less</Button>));
    expect(ghost.getAttribute('aria-expanded')).toBe('true');
    expect(ghost.querySelector('svg.button-chevron')?.getAttribute('aria-hidden')).toBe('true');
    expect(dom(renderToStaticMarkup(<Button variant="secondary">Next</Button>)).querySelector('svg')).toBeNull();
  });
});

describe('IconButton', () => {
  it.each(['close', 'chevron-right'] as const)('shows the %s icon, hidden, and keeps its aria-label', (icon) => {
    const button = dom(renderToStaticMarkup(<IconButton icon={icon} aria-label="Close" />));
    expect(button.className).toBe('icon-button');
    expect(button.type).toBe('button');
    expect(button.getAttribute('aria-label')).toBe('Close');
    const svg = button.querySelector('svg')!;
    expect(svg.dataset.icon).toBe(icon);
    expect(svg.getAttribute('aria-hidden')).toBe('true');
  });

  it('adds the outlined variant as a class', () => {
    const button = dom(renderToStaticMarkup(<IconButton icon="close" variant="outlined" aria-label="Close" />));
    expect(button.className).toBe('icon-button icon-button--outlined');
  });
});

describe('the site', () => {
  it('has no <button> outside Button.tsx', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..');
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.(tsx|astro)$/.test(file) && !/\.test\.tsx$|(^|\/)Button\.tsx$/.test(file),
    );
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) expect(readFileSync(join(src, file), 'utf8'), file).not.toMatch(/<button\b/);
  });
});
