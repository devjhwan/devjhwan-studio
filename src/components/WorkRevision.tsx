/** /work/issues/{id}/revisions/{rev}: one version of an issue's title and body, and what changed from the one before. */

import { useState } from 'react';
import { buildDiff, type DiffLine } from '../lib/work/diff';
import { MISSING, revisionLoader, type RevisionData } from '../lib/work/load';
import { Button, SegmentedControl } from './Button';
import { Markdown } from './Markdown';
import { Banner, DetailLink, Empty, nameOf, Time, useRefresh } from './WorkParts';

const MARKS = { add: '+', del: '−', same: '' };
const SPOKEN = { add: '추가: ', del: '삭제: ', same: '' };

function Line({ line }: { line: DiffLine }) {
  return (
    <div className={`work-diff-line work-diff-line--${line.kind}`}>
      <span className="work-diff-mark" aria-hidden="true">
        {MARKS[line.kind]}
      </span>
      <span className="work-diff-text">
        {line.kind !== 'same' && <span className="visually-hidden">{SPOKEN[line.kind]}</span>}
        {line.parts.map((part, i) =>
          part.changed ? (
            <mark key={i} className="work-diff-word">
              {part.text}
            </mark>
          ) : (
            part.text
          ),
        )}
      </span>
    </div>
  );
}

/** Unchanged lines behind a full-width button until it is pressed. */
function Fold({ lines }: { lines: DiffLine[] }) {
  const [open, setOpen] = useState(false);
  if (open) return lines.map((line, i) => <Line key={i} line={line} />);
  return (
    <Button variant="ghost" className="work-diff-fold" onClick={() => setOpen(true)}>
      변경 없는 {lines.length}줄 펼치기
    </Button>
  );
}

/** The line diff of the previous version's Markdown source against this one's, title first. */
function Changes({ data }: { data: RevisionData }) {
  const diff = buildDiff(data.previous!, data.revision);
  return (
    <>
      <p className="work-meta">
        추가 {diff.added}줄 · 삭제 {diff.removed}줄
      </p>
      <div className="work-diff">
        {diff.items.map((item, i) =>
          item.kind === 'fold' ? <Fold key={i} lines={item.lines} /> : <Line key={i} line={item.line} />,
        )}
      </div>
    </>
  );
}

function Body({ data }: { data: RevisionData }) {
  return (
    <>
      <h2>{data.revision.title}</h2>
      <div className="work-markdown">
        <Markdown>{data.revision.body}</Markdown>
      </div>
    </>
  );
}

const TABS = [
  { id: 'changes', label: '변경 사항' },
  { id: 'body', label: '본문' },
];

export function RevisionView({ issueId, data }: { issueId: string; data: RevisionData }) {
  const [tab, setTab] = useState('changes');
  const { revision, position } = data;
  return (
    <article className="work-detail work-revision" lang="ko">
      <nav className="work-breadcrumb" aria-label="Path">
        <DetailLink target={{ kind: 'issue', id: issueId }} /> <span aria-hidden="true">›</span> 본문 버전
      </nav>
      <h1>
        버전 {position.k} / {position.total}
      </h1>
      <p className="work-meta">
        <strong className="work-revision-actor">{revision.actor}</strong> · <Time at={revision.at} />
        {data.previous && ` · 버전 ${position.k - 1}와 비교`}
      </p>
      {data.previous ? (
        <>
          <SegmentedControl segments={TABS} selected={tab} onSelect={setTab} idPrefix="revision" label="보기" />
          <div id="revision-changes" role="tabpanel" aria-labelledby="revision-tab-changes" hidden={tab !== 'changes'}>
            <Changes data={data} />
          </div>
          <div id="revision-body" role="tabpanel" aria-labelledby="revision-tab-body" hidden={tab !== 'body'}>
            <Body data={data} />
          </div>
        </>
      ) : (
        <Body data={data} />
      )}
    </article>
  );
}

/** The page: loads the revision now and every minute while the tab is visible. */
export default function WorkRevisionPage({ id, rev }: { id: string; rev: string }) {
  const state = useRefresh(`issue/${id}/revisions/${rev}`, () => revisionLoader(fetch.bind(globalThis), id, rev));
  const banner = state.failed && <Banner lastSuccess={state.lastSuccess} />;
  const { data } = state;
  if (!data) return banner || <Empty>Loading…</Empty>;
  return (
    <>
      {banner}
      {data === MISSING ? (
        <Empty>
          {nameOf({ kind: 'issue', id })} revision {rev} not found
        </Empty>
      ) : (
        <RevisionView issueId={id} data={data} />
      )}
    </>
  );
}
