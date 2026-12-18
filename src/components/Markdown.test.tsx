import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { httpOnly, Markdown } from './Markdown';

const md = (source: string) => renderToStaticMarkup(<Markdown>{source}</Markdown>);

describe('httpOnly', () => {
  it('keeps http and https URLs', () => {
    expect(httpOnly('https://example.com/a?b=1')).toBe('https://example.com/a?b=1');
    expect(httpOnly('http://example.com')).toBe('http://example.com');
    expect(httpOnly('HTTPS://example.com')).toBe('HTTPS://example.com');
  });

  it('drops every other scheme and relative URLs', () => {
    for (const url of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'mailto:a@b.c', 'ftp://x', '/work', '#top', '//evil.com', '']) {
      expect(httpOnly(url)).toBeNull();
    }
  });
});

describe('Markdown', () => {
  it('renders headings, lists, bold, inline code, code blocks and tables as elements', () => {
    const html = md('## 배경\n\n### Topic\n\n- **bold** and `code`\n- two\n\n1. first\n\n```\nblock\n```\n\n| a |\n| - |\n| b |\n\n~~gone~~');
    expect(html).toContain('<h2>배경</h2>');
    expect(html).toContain('<h3>Topic</h3>');
    expect(html).toContain('<li><strong>bold</strong> and <code>code</code></li>');
    expect(html).toContain('<ol>');
    expect(html).toContain('<pre><code>block\n</code></pre>');
    expect(html).toContain('<td>b</td>');
    expect(html).toContain('<del>gone</del>');
  });

  it('opens http and https links in a new tab with rel noopener noreferrer', () => {
    expect(md('[a](https://example.com) [b](http://example.org)')).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">a</a> ' +
        '<a href="http://example.org" target="_blank" rel="noopener noreferrer">b</a></p>',
    );
  });

  it('renders other links without an href', () => {
    const html = md('[x](javascript:alert(1)) [y](data:text/html,hi) [z](mailto:a@b.c) [w](/work) <javascript:alert(2)>');
    expect(html).not.toContain('href');
    expect(html).not.toContain('<a');
    expect(html).toContain('<span>x</span>');
  });

  it('shows raw HTML as text, never as elements', () => {
    const html = md('<script>alert(1)</script>\n\nhi <img src=x onerror="alert(1)"> <b>b</b>\n\n<div onclick="x">d</div>');
    expect(html).not.toMatch(/<(script|img|b|div)[\s>]/);
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  });

  it('shows an image as its alt text without loading it', () => {
    const html = md('![a cat](https://example.com/cat.png) ![](https://example.com/x.png)');
    expect(html).toBe('<p>a cat </p>');
  });
});
