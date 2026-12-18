/** The line diff of two versions of an issue's title and body, as the revision view shows it. */

import { diffLines, diffWords } from 'diff';

/** A piece of a line; `changed` marks the words that differ from its paired line. */
export interface Part {
  text: string;
  changed: boolean;
}

export interface DiffLine {
  kind: 'same' | 'add' | 'del';
  parts: Part[];
}

/** A line shown as it is, or a run of unchanged lines folded behind a button. */
export type DiffItem = { kind: 'line'; line: DiffLine } | { kind: 'fold'; lines: DiffLine[] };

export interface Diff {
  added: number;
  removed: number;
  items: DiffItem[];
}

/** How many unchanged lines stay in view on each side of a change. */
export const CONTEXT = 2;

/** The Markdown source a version is compared by: the title as the first line, then the body. */
export const sourceOf = ({ title, body }: { title: string; body: string }) => `${title}\n${body}`.replaceAll('\r\n', '\n');

const linesOf = (value: string) => value.replace(/\n$/, '').split('\n');
const plain = (kind: DiffLine['kind'], text: string): DiffLine => ({ kind, parts: [{ text, changed: false }] });

/** A removed line and the added line after it, each with the words that differ marked. */
function paired(removed: string, added: string): [DiffLine, DiffLine] {
  const words = diffWords(removed, added);
  return [
    { kind: 'del', parts: words.filter((w) => !w.added).map((w) => ({ text: w.value, changed: w.removed })) },
    { kind: 'add', parts: words.filter((w) => !w.removed).map((w) => ({ text: w.value, changed: w.added })) },
  ];
}

/**
 * Every line of `after` against `before`, in order. Where removed lines are
 * replaced by added ones, each removed line is directly followed by the added
 * line that replaces it, with the changed words marked; the rest of the block
 * follows unpaired.
 */
export function diffLinesOf(before: string, after: string): DiffLine[] {
  // Both end with a line break, so a last line is not counted as changed for lacking one.
  const end = (text: string) => (text.endsWith('\n') ? text : `${text}\n`);
  const changes = diffLines(end(before), end(after));
  const lines: DiffLine[] = [];
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    if (!change.added && !change.removed) {
      lines.push(...linesOf(change.value).map((text) => plain('same', text)));
    } else if (change.removed && changes[i + 1]?.added) {
      const removed = linesOf(change.value);
      const added = linesOf(changes[++i].value);
      const pairs = Math.min(removed.length, added.length);
      for (let j = 0; j < pairs; j++) lines.push(...paired(removed[j], added[j]));
      lines.push(...removed.slice(pairs).map((text) => plain('del', text)));
      lines.push(...added.slice(pairs).map((text) => plain('add', text)));
    } else {
      lines.push(...linesOf(change.value).map((text) => plain(change.added ? 'add' : 'del', text)));
    }
  }
  return lines;
}

/**
 * The diff of two versions: the counts, and the lines with every run of
 * unchanged lines folded except CONTEXT lines next to each change.
 */
export function buildDiff(before: { title: string; body: string }, after: { title: string; body: string }): Diff {
  const lines = diffLinesOf(sourceOf(before), sourceOf(after));
  const items: DiffItem[] = [];
  let i = 0;
  while (i < lines.length) {
    if (lines[i].kind !== 'same') {
      items.push({ kind: 'line', line: lines[i++] });
      continue;
    }
    const start = i;
    while (i < lines.length && lines[i].kind === 'same') i++;
    const run = lines.slice(start, i);
    const head = start > 0 ? CONTEXT : 0; // after a change
    const tail = i < lines.length ? CONTEXT : 0; // before a change
    if (run.length <= head + tail) {
      items.push(...run.map((line) => ({ kind: 'line' as const, line })));
    } else {
      items.push(...run.slice(0, head).map((line) => ({ kind: 'line' as const, line })));
      items.push({ kind: 'fold', lines: run.slice(head, run.length - tail) });
      items.push(...run.slice(run.length - tail).map((line) => ({ kind: 'line' as const, line })));
    }
  }
  const count = (kind: DiffLine['kind']) => lines.filter((line) => line.kind === kind).length;
  return { added: count('add'), removed: count('del'), items };
}

/** Where a revision stands among its issue's revisions (oldest first): "버전 k / total" and the one before it. */
export interface Position {
  k: number;
  total: number;
  /** The id of the revision before it; null for the first. */
  previous: number | null;
}

/** The position of revision `id` in `revisions`, or null when it is not one of them. */
export function positionOf(revisions: { id: number }[], id: number): Position | null {
  const index = revisions.findIndex((revision) => revision.id === id);
  if (index < 0) return null;
  return { k: index + 1, total: revisions.length, previous: index > 0 ? revisions[index - 1].id : null };
}
