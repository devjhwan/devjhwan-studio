/** Markdown from MAO (issue bodies) rendered as React elements: no raw HTML, no images, only http(s) links. */

import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Keeps a link target only when it is an absolute http or https URL; anything else loses its href. */
export function httpOnly(url: string): string | null {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

const COMPONENTS: Components = {
  // External links open in a new tab; a link without an href stays plain text.
  a: ({ node: _node, href, children }) =>
    href ? (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Images are never loaded: only their alt text shows.
  img: ({ alt }) => <>{alt}</>,
};

/** Markdown with GitHub tables, lists and strikethrough. Raw HTML in it shows as text. */
export function Markdown({ children }: { children: string }) {
  return (
    <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={httpOnly} components={COMPONENTS}>
      {children}
    </ReactMarkdown>
  );
}
