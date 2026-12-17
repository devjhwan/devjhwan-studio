import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Footer from './Footer';

describe('Footer', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the year it was rendered (built) in', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2031-06-01T00:00:00Z'));
    const html = renderToStaticMarkup(<Footer />);
    expect(html).toContain('<p>© 2031 devjhwan</p>');
  });

  it('has only the copyright and the GitHub link', () => {
    const html = renderToStaticMarkup(<Footer />);
    const links = [...html.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);
    expect(links).toEqual([['https://github.com/devjhwan', 'GitHub']]);
    expect(html.match(/<p>/g)).toHaveLength(2);
  });
});
