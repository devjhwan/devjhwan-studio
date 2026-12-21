/** The Active jobs card of the Overview and a project page: a list at 768px and wider, swipe cards below. */

import { useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { pipeline, type JobRow } from '../lib/work/board';
import { IconButton } from './Button';
import { CardFold } from './CardFold';
import { Empty, JobCard, Pill, Pipeline, RowLink, Time, useWide } from './WorkParts';

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/**
 * Scrolls the swipe cards by one card (its width and the gap) in `direction`,
 * smoothly unless the reader prefers reduced motion.
 */
function scrollOneCard(scroller: HTMLElement, direction: 1 | -1) {
  const card = scroller.firstElementChild as HTMLElement | null;
  if (!card) return;
  const step = card.offsetWidth + (parseFloat(getComputedStyle(scroller).columnGap) || 0);
  const behavior = window.matchMedia(REDUCED_MOTION).matches ? 'auto' : 'smooth';
  scroller.scrollBy({ left: direction * step, behavior });
}

/** How far `card` starts from the scroller's left edge, in px. */
const offsetOf = (scroller: HTMLElement, card: Element) =>
  card.getBoundingClientRect().left - scroller.getBoundingClientRect().left;

/**
 * A job as a phone card, top to bottom: its pill and updated time, its title
 * (the link that opens the panel), "job #n · project · issue #n", the first
 * line of its detail when it has one (in the warning colour when Blocked) and
 * its steps in equal columns at the bottom.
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
 * The Active jobs card. At 768px and wider the jobs are rows under a card
 * fold. Below 768px they are cards in a horizontal scroller that snaps to
 * each card, with Previous and Next buttons beside the heading; the left and
 * right arrow keys on the scroller also move one card, and there is no fold.
 * Until the reader scrolls the cards, every refresh leaves the first card in
 * view; after that the same job's card stays in view (or the card at its
 * place once that job has left), moved without animation. Without jobs both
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
  const scroller = useRef<HTMLUListElement>(null);
  /** Whether the reader has scrolled the cards (touch, wheel, pointer, keys or buttons). */
  const userScrolled = useRef(false);
  /** The job whose card the reader's scrolling left in view, and that card's place; null before they scroll. */
  const anchor = useRef<{ id: number; index: number } | null>(null);

  useLayoutEffect(() => {
    const list = scroller.current;
    if (!list || list.children.length === 0) return;
    const { id: anchorId, index } = anchor.current ?? { id: null, index: 0 };
    const found = rows.findIndex((row) => row.job.id === anchorId);
    const card = list.children[found >= 0 ? found : Math.min(index, list.children.length - 1)];
    list.scrollLeft += offsetOf(list, card); // a jump: the scroller has no smooth scroll-behavior
  }, [rows, wide]);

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

  const markScrolled = () => {
    userScrolled.current = true;
  };

  function onScroll() {
    const list = scroller.current;
    if (!userScrolled.current || !list) return;
    const offsets = [...list.children].map((card) => Math.abs(offsetOf(list, card)));
    const index = offsets.indexOf(Math.min(...offsets));
    anchor.current = { id: rows[index].job.id, index };
  }

  function move(direction: 1 | -1) {
    markScrolled();
    scrollOneCard(scroller.current!, direction);
  }

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    markScrolled();
    const direction = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[event.key as 'ArrowLeft' | 'ArrowRight'];
    if (!direction) return;
    event.preventDefault();
    move(direction);
  }

  return (
    <section className={className} aria-labelledby={id}>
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
        onScroll={onScroll}
        onTouchStart={markScrolled}
        onWheel={markScrolled}
        onPointerDown={markScrolled}
      >
        {rows.map((row) => (
          <SwipeCard key={row.job.id} row={row} qa={qa(row)} />
        ))}
      </ul>
    </section>
  );
}
