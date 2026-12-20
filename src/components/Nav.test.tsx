import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Nav from './Nav';

describe('Nav', () => {
  it('links to Profile, Projects, Blog and Demo in order, and not to Work', () => {
    const html = renderToStaticMarkup(<Nav currentPath="/" />);
    const links = [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([
      ['/', 'Profile'],
      ['/projects', 'Projects'],
      ['/blog', 'Blog'],
      ['/demo', 'Demo'],
    ]);
    expect(html).not.toContain('Work');
  });

  it('marks only the current route', () => {
    const html = renderToStaticMarkup(<Nav currentPath="/blog" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('<a href="/blog" aria-current="page">Blog</a>');
  });

  it('marks nothing on a page outside the menu', () => {
    const html = renderToStaticMarkup(<Nav currentPath="/work" />);
    expect(html).not.toContain('aria-current');
  });
});
