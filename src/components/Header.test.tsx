import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Header from './Header';

describe('Header', () => {
  it('shows the site name linking to the Profile page', () => {
    const html = renderToStaticMarkup(<Header currentPath="/blog" />);
    expect(html).toMatch(/<a href="\/"[^>]*>devjhwan studio<\/a>/);
  });

  it('has the four menu links and no Work link', () => {
    const html = renderToStaticMarkup(<Header currentPath="/" />);
    const nav = html.slice(html.indexOf('<nav'));
    const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['/', '/projects', '/blog', '/demo']);
    expect(html).not.toContain('/work');
  });

  it('marks the current page link and not the site name', () => {
    const html = renderToStaticMarkup(<Header currentPath="/projects" />);
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('<a href="/projects" aria-current="page">Projects</a>');
  });

  it('keeps the plain header without Work tabs on other pages', () => {
    for (const path of ['/', '/projects', '/blog']) {
      const html = renderToStaticMarkup(<Header currentPath={path} />);
      expect(html).toMatch(/^<header class="site-header"><a href="\/"/);
      expect(html).not.toContain('work-tabs');
    }
  });
});

describe('Header on /work pages', () => {
  const tabs = (html: string) => html.slice(html.indexOf('<nav aria-label="Work"'));

  it.each([
    ['/work', 'Overview'],
    ['/work/jobs', 'Jobs'],
    ['/work/issues', 'Issues'],
    ['/work/jobs/35', 'Jobs'],
    ['/work/issues/15', 'Issues'],
    ['/work/projects', 'Projects'],
    ['/work/projects/studio', 'Projects'],
    ['/work/stats', 'Stats'],
  ])('on %s has the compact site menu and the Work tabs, marking %s', (path, current) => {
    const html = renderToStaticMarkup(<Header currentPath={path} />);
    expect(html).toMatch(/^<header class="site-header site-header--work"><div class="site-header-top"><a href="\/" class="site-name">devjhwan studio<\/a><nav aria-label="Main"/);
    const nav = html.slice(html.indexOf('<nav aria-label="Main"'), html.indexOf('<nav aria-label="Work"'));
    expect([...nav.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(['/', '/projects', '/blog', '/demo']);
    expect(nav).not.toContain('aria-current');
    const work = tabs(html);
    expect(work).toContain('<span class="work-tabs-name">Work</span>');
    expect([...work.matchAll(/href="([^"]+)"[^>]*>([^<]+)/g)].map((m) => `${m[1]} ${m[2]}`)).toEqual([
      '/work Overview', '/work/jobs Jobs', '/work/issues Issues', '/work/projects Projects', '/work/stats Stats',
    ]);
    const marked = [...work.matchAll(/aria-current="page">([^<]+)/g)].map((m) => m[1]);
    expect(marked).toEqual([current]);
  });
});

describe('Header on /demo pages', () => {
  it.each([
    ['/demo', 'Overview'],
    ['/demo/jobs', 'Jobs'],
    ['/demo/jobs/14', 'Jobs'],
    ['/demo/issues', 'Issues'],
    ['/demo/issues/3/revisions/31', 'Issues'],
    ['/demo/projects/shop-api', 'Projects'],
    ['/demo/stats', 'Stats'],
  ])('on %s has the compact menu and the Demo tabs to /demo pages, marking %s', (path, current) => {
    const html = renderToStaticMarkup(<Header currentPath={path} />);
    expect(html).toMatch(/^<header class="site-header site-header--work">/);
    const tabs = html.slice(html.indexOf('<nav aria-label="Demo"'));
    expect(tabs).toContain('<span class="work-tabs-name">Demo</span>');
    expect([...tabs.matchAll(/href="([^"]+)"[^>]*>([^<]+)/g)].map((m) => `${m[1]} ${m[2]}`)).toEqual([
      '/demo Overview', '/demo/jobs Jobs', '/demo/issues Issues', '/demo/projects Projects', '/demo/stats Stats',
    ]);
    expect([...tabs.matchAll(/aria-current="page">([^<]+)/g)].map((m) => m[1])).toEqual([current]);
    expect(html).not.toContain('/work');
  });
});
