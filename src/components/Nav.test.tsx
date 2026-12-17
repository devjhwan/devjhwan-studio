import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Nav from './Nav';
import { routes } from '../routes';

describe('Nav', () => {
  it('links to every route in order', () => {
    const html = renderToStaticMarkup(<Nav currentPath="/" />);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/', '/projects', '/blog', '/work']);
    for (const route of routes) {
      expect(html).toContain(`>${route.label}</a>`);
    }
  });

  it('marks only the current route', () => {
    const html = renderToStaticMarkup(<Nav currentPath="/blog" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('<a href="/blog" aria-current="page">Blog</a>');
  });
});
