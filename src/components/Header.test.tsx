import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Header from './Header';

describe('Header', () => {
  it('shows the site name linking to the Profile page', () => {
    const html = renderToStaticMarkup(<Header currentPath="/blog" />);
    expect(html).toMatch(/<a href="\/"[^>]*>devjhwan studio<\/a>/);
  });

  it('has the three menu links and no Work link', () => {
    const html = renderToStaticMarkup(<Header currentPath="/" />);
    const nav = html.slice(html.indexOf('<nav'));
    const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/', '/projects', '/blog']);
    expect(html).not.toContain('/work');
  });

  it('marks the current page link and not the site name', () => {
    const html = renderToStaticMarkup(<Header currentPath="/projects" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('<a href="/projects" aria-current="page">Projects</a>');
  });
});
