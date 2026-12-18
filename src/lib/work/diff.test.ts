import { describe, expect, it } from 'vitest';
import { buildDiff, positionOf, type DiffItem } from './diff';

const version = (title: string, ...body: string[]) => ({ title, body: body.join('\n') });

/** Each item as a short line: "  text", "+ text", "- text" or "[fold n]"; changed words in [brackets]. */
const show = (items: DiffItem[]) =>
  items.map((item) =>
    item.kind === 'fold'
      ? `[fold ${item.lines.length}]`
      : `${{ same: ' ', add: '+', del: '-' }[item.line.kind]} ${item.line.parts.map((p) => (p.changed ? `[${p.text}]` : p.text)).join('')}`,
  );

describe('buildDiff', () => {
  it('compares the title as the first line', () => {
    const diff = buildDiff(version('Old title', 'body'), version('New title', 'body'));
    expect(show(diff.items)).toEqual(['- [Old] title', '+ [New] title', '  body']);
    expect(diff).toMatchObject({ added: 1, removed: 1 });
  });

  it('counts added and removed lines, and shows lines added or removed alone without word marks', () => {
    const diff = buildDiff(version('T', 'a', 'b'), version('T', 'a', 'x', 'b', 'c'));
    expect(show(diff.items)).toEqual(['  T', '  a', '+ x', '  b', '+ c']);
    expect(diff).toMatchObject({ added: 2, removed: 0 });
    const removed = buildDiff(version('T', 'a', 'b'), version('T', 'b'));
    expect(show(removed.items)).toEqual(['  T', '- a', '  b']);
    expect(removed).toMatchObject({ added: 0, removed: 1 });
  });

  it('puts each replaced line right before its replacement with the changed words marked on both', () => {
    const diff = buildDiff(
      version('T', 'columns are id, type, at', 'type is sent for a while'),
      version('T', 'columns are id, item_type, at', 'type becomes action now', 'system is the actor'),
    );
    expect(show(diff.items)).toEqual([
      '  T',
      '- columns are id, [type], at',
      '+ columns are id, [item_type], at',
      '- type [is sent for a while]',
      '+ type [becomes action now]',
      '+ system is the actor',
    ]);
    expect(diff).toMatchObject({ added: 3, removed: 2 });
  });

  it('keeps 2 unchanged lines around each change and folds longer runs', () => {
    const lines = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`);
    const after = [...lines];
    after[9] = 'changed 10';
    after[14] = 'changed 15';
    const diff = buildDiff(version('T', ...lines), version('T', ...after));
    expect(show(diff.items)).toEqual([
      '[fold 8]', '  line 8', '  line 9',
      '- [line] 10', '+ [changed] 10',
      '  line 11', '  line 12', '  line 13', '  line 14',
      '- [line] 15', '+ [changed] 15',
      '  line 16', '  line 17', '[fold 3]',
    ]);
    const fold = diff.items[0];
    expect(fold.kind === 'fold' && fold.lines.map((line) => line.parts[0].text)).toEqual(['T', ...lines.slice(0, 7)]);
  });

  it('folds a run between changes that is longer than 4 lines, keeping 2 on each side', () => {
    const lines = Array.from({ length: 7 }, (_, i) => `line ${i + 1}`);
    const diff = buildDiff(version('T', 'start', ...lines, 'end'), version('T', 'START', ...lines, 'END'));
    expect(show(diff.items).slice(3)).toEqual(['  line 1', '  line 2', '[fold 3]', '  line 6', '  line 7', '- [end]', '+ [END]']);
  });

  it('treats a missing line break at the end like any other end and Windows line breaks like \\n', () => {
    expect(buildDiff(version('T', 'a\r\nb'), version('T', 'a', 'b', '')).items.every((item) => item.kind !== 'line' || item.line.kind === 'same')).toBe(true);
  });
});

describe('positionOf', () => {
  const revisions = [{ id: 3 }, { id: 7 }, { id: 9 }];

  it("gives a revision's place, the total and the revision before it", () => {
    expect(positionOf(revisions, 9)).toEqual({ k: 3, total: 3, previous: 7 });
  });

  it('gives the first revision nothing to compare with', () => {
    expect(positionOf(revisions, 3)).toEqual({ k: 1, total: 3, previous: null });
  });

  it('is null for a revision not in the list', () => {
    expect(positionOf(revisions, 5)).toBeNull();
  });
});
