import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Revision } from '../lib/work/board';
import type { RevisionData } from '../lib/work/load';
import { RevisionView } from './WorkRevision';

const AT = '2026-12-18T10:42:00Z';
const revision = (id: number, title: string, body: string): Revision => ({ id, title, body, actor: 'main-session', at: AT });
const text = (html: string) => html.replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'");

const unchanged = Array.from({ length: 6 }, (_, i) => `line ${i + 1}`).join('\n');
const third: RevisionData = {
  revision: revision(9, 'Logs', `${unchanged}\ncolumns are id, item_type, at\nsystem is the actor`),
  position: { k: 3, total: 3, previous: 7 },
  previous: revision(7, 'Logs', `${unchanged}\ncolumns are id, type, at`),
};
const render = (data: RevisionData) => renderToStaticMarkup(<RevisionView issueId="28" data={data} />);

describe('RevisionView', () => {
  const html = render(third);

  it('heads the page with the path back to the issue, "버전 k / total", the actor, time and what it is compared with', () => {
    expect(html).toContain('<nav class="work-breadcrumb" aria-label="Path"><a href="/work/issues/28">issue #28</a> <span aria-hidden="true">›</span> 본문 버전</nav>');
    expect(html).toContain('<h1>버전 3 / 3</h1>');
    expect(text(html)).toMatch(/main-session · [\d-]+ [\d:]+ · 버전 2와 비교/);
  });

  it('has the tabs 변경 사항 (selected) and 본문, each controlling its panel', () => {
    expect(html).toMatch(/role="tablist"/);
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[^>]*>([^<]+)<\/button>/g)];
    expect(tabs.map((m) => m[1])).toEqual(['변경 사항', '본문']);
    expect(tabs[0][0]).toContain('aria-selected="true"');
    expect(tabs[1][0]).toContain('aria-selected="false"');
    expect(html).toMatch(/<div id="revision-changes" role="tabpanel" aria-labelledby="revision-tab-changes">/);
    expect(html).toMatch(/<div id="revision-body" role="tabpanel" aria-labelledby="revision-tab-body" hidden="">/);
  });

  it('counts the lines, folds the unchanged ones beyond 2 and marks added and removed lines for sight and screen readers', () => {
    expect(html).toContain('추가 2줄 · 삭제 1줄');
    expect(html).toMatch(/<button type="button" class="button button--ghost work-diff-fold">변경 없는 5줄 펼치기/);
    expect(html).toContain(
      '<div class="work-diff-line work-diff-line--del"><span class="work-diff-mark" aria-hidden="true">−</span><span class="work-diff-text"><span class="visually-hidden">삭제: </span>columns are id, <mark class="work-diff-word">type</mark>, at</span></div>',
    );
    expect(html).toContain(
      '<div class="work-diff-line work-diff-line--add"><span class="work-diff-mark" aria-hidden="true">+</span><span class="work-diff-text"><span class="visually-hidden">추가: </span>columns are id, <mark class="work-diff-word">item_type</mark>, at</span></div>',
    );
    expect(html).toContain('<span class="visually-hidden">추가: </span>system is the actor');
  });

  it('shows the title and the body as Markdown in 본문', () => {
    expect(render({ ...third, revision: revision(9, 'Logs', '**bold**') })).toContain('<h2>Logs</h2><div class="work-markdown"><p><strong>bold</strong></p></div>');
  });

  it('shows the first revision as 본문 only, without tabs or a comparison', () => {
    const first = render({ revision: revision(3, 'Logs', 'body'), position: { k: 1, total: 3, previous: null }, previous: null });
    expect(first).toContain('<h1>버전 1 / 3</h1>');
    expect(first).not.toContain('role="tab');
    expect(first).not.toContain('비교');
    expect(first).toContain('<h2>Logs</h2><div class="work-markdown"><p>body</p></div>');
  });
});
