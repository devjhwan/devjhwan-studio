/** The Active jobs card of the Overview and a project page: a list at 768px and wider, swipe cards below. */

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { pipeline, type JobRow } from '../lib/work/board';
import { IconButton } from './Button';
import { CardFold } from './CardFold';
import { Empty, JobCard, Pill, Pipeline, RowLink, Time, useWide } from './WorkParts';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** How far apart the swipe cards start: a card's width and the gap. */
function cardStep(scroller: HTMLElement): number {
  const card = scroller.firstElementChild as HTMLElement | null;
  return card ? card.offsetWidth + (parseFloat(getComputedStyle(scroller).columnGap) || 0) : 0;
}

/** Scrolls the swipe cards by one card in `direction`, smoothly unless the reader prefers reduced motion. */
function scrollOneCard(scroller: HTMLElement, direction: 1 | -1) {
  const behavior = window.matchMedia(REDUCED_MOTION).matches ? 'auto' : 'smooth';
  scroller.scrollBy({ left: direction * cardStep(scroller), behavior });
}

/**
 * A phone's card for a job, top to bottom: its label and updated time, its
 * title (the link that covers the card), job, project and issue, its status
 * message when there is one (a Blocked job's reason), then its pipeline.
 */
function SwipeCard({ row, qa }: { row: JobRow; qa: boolean }) {
  const { job, label } = row;
  const message = job.detail.split('\n')[0];
  const meta = [`job #${job.id}`, job.project_id, ...(job.issue_id === null ? [] : [`issue #${job.issue_id}`])];
  return (
    <li className="work-row">
      <div className="work-swipe-top">
        <Pill label={label} />
        <Time at={job.updated_at} />
      </div>
      <p className="work-swipe-title">
        <RowLink target={{ kind: 'job', id: String(job.id) }}>
          <span className="visually-hidden">job #{job.id} </span>
          {job.title}
        </RowLink>
      </p>
      <p className="work-swipe-meta">{meta.join(' · ')}</p>
      {message && (
        <p className={label === 'Blocked' ? 'work-swipe-message work-swipe-message--warning' : 'work-swipe-message'}>{message}</p>
      )}
      <Pipeline steps={pipeline(job, qa)} variant="card" />
    </li>
  );
}

/**
 * The cards in a horizontal scroller that snaps to each, with Previous and
 * Next beside the heading; the left and right arrow keys on the scroller also
 * move one card. Until the reader scrolls it (touch, wheel, buttons or keys)
 * it shows the first card after every refresh; after that it keeps the same
 * job in view, or the same place if that job left. These corrections jump.
 */
function SwipeCards({ id, heading, rows, qa }: { id: string; heading: ReactNode; rows: JobRow[]; qa: (row: JobRow) => boolean }) {
  const scroller = useRef<HTMLUListElement>(null);
  /** The job in view and its place, once the reader has scrolled; null before. */
  const anchor = useRef<{ id: number; index: number } | null>(null);

  /** Remembers the job of the card the scroller is at. */
  function follow() {
    const list = scroller.current!;
    const step = cardStep(list);
    const index = Math.min(rows.length - 1, Math.max(0, step ? Math.round(list.scrollLeft / step) : 0));
    anchor.current = { id: rows[index].job.id, index };
  }

  /** The reader scrolls: from now on follow the job in view. */
  function userScroll() {
    if (!anchor.current) follow();
  }

  useLayoutEffect(() => {
    const list = scroller.current!;
    let index = 0;
    if (anchor.current) {
      const at = rows.findIndex((row) => row.job.id === anchor.current!.id);
      index = at >= 0 ? at : Math.min(anchor.current.index, rows.length - 1);
      anchor.current = { id: rows[index].job.id, index };
    }
    list.scrollLeft = index * cardStep(list);
  }, [rows]);

  function move(direction: 1 | -1) {
    userScroll();
    scrollOneCard(scroller.current!, direction);
  }

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    userScroll();
    const direction = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[event.key as 'ArrowLeft' | 'ArrowRight'];
    if (!direction) return;
    event.preventDefault();
    scrollOneCard(event.currentTarget, direction);
  }

  return (
    <>
      <div className="work-swipe-head">
        {heading}
        <IconButton icon="chevron-left" aria-label="Previous jobs" onClick={() => move(-1)} />
        <IconButton icon="chevron-right" aria-label="Next jobs" onClick={() => move(1)} />
      </div>
      <ul
        ref={scroller}
        className="work-list work-swipe"
        tabIndex={0}
        aria-labelledby={id}
        onKeyDown={onKeyDown}
        onPointerDown={userScroll}
        onWheel={userScroll}
        onScroll={() => anchor.current && follow()}
      >
        {rows.map((row) => (
          <SwipeCard key={row.job.id} row={row} qa={qa(row)} />
        ))}
      </ul>
    </>
  );
}

/**
 * The Active jobs card. At 768px and wider the jobs are rows under a card
 * fold; below 768px they are swipe cards without the fold. Without jobs both
 * sizes show the same empty card.
 */
export function ActiveJobs({ id, className, rows, qa }: {
  /** The heading's id, the target of the summary tiles. */
  id: string;
  className: string;
  rows: JobRow[];
  /** Whether a row's project runs QA, for its pipeline. */
  qa: (row: JobRow) => boolean;
}) {
  const wide = useWide();
  const heading = <h2 id={id}>Active jobs</h2>;

  if (wide || rows.length === 0) {
    return (
      <section className={className} aria-labelledby={id}>
        {heading}
        <CardFold>
          {rows.length === 0 ? (
            <Empty>No active jobs</Empty>
          ) : (
            <ul className="work-list">
              {rows.map((row) => (
                <JobCard key={row.job.id} row={row} qa={qa(row)} />
              ))}
            </ul>
          )}
        </CardFold>
      </section>
    );
  }

  return (
    <section className={className} aria-labelledby={id}>
      <SwipeCards id={id} heading={heading} rows={rows} qa={qa} />
    </section>
  );
}
