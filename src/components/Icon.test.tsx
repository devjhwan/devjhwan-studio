import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Icon } from './Icon';

describe('Icon', () => {
  it.each(['close', 'chevron-left', 'chevron-right', 'check', 'exclamation'] as const)('draws %s as a hidden 24-unit line icon with its classes', (name) => {
    expect(renderToStaticMarkup(<Icon name={name} className="x" />)).toMatch(
      new RegExp(`^<svg class="icon x" data-icon="${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="[^"]+"></path></svg>$`),
    );
  });
});
