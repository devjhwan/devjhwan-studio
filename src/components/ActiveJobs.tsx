/** The Active jobs card of the Overview and a project page: a list at 768px and wider, swipe cards below. */

import { useRef, type KeyboardEvent } from 'react';
import type { JobRow } from '../lib/work/board';
import { IconButton } from './Button';
import { CardFold } from './CardFold';
import { Empty, JobCard, useWide } from './WorkParts';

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

/**
 * The Active jobs card. At 768px and wider the jobs are rows under a card
 * fold. Below 768px they are cards in a horizontal scroller that snaps to
 * each card, with Previous and Next buttons beside the heading; the left and
 * right arrow keys on the scroller also move one card, and there is no fold.
 * Without jobs both sizes show the same empty card.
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
  const heading = <h2 id={id}>Active jobs</h2>;
  const cards = rows.map((row) => <JobCard key={row.job.id} row={row} qa={qa(row)} />);

  if (wide || rows.length === 0) {
    return (
      <section className={className} aria-labelledby={id}>
        {heading}
        <CardFold>{rows.length === 0 ? <Empty>No active jobs</Empty> : <ul className="work-list">{cards}</ul>}</CardFold>
      </section>
    );
  }

  function onKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const direction = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[event.key as 'ArrowLeft' | 'ArrowRight'];
    if (!direction) return;
    event.preventDefault();
    scrollOneCard(event.currentTarget, direction);
  }

  return (
    <section className={className} aria-labelledby={id}>
      <div className="work-swipe-head">
        {heading}
        <IconButton icon="chevron-left" aria-label="Previous jobs" onClick={() => scrollOneCard(scroller.current!, -1)} />
        <IconButton icon="chevron-right" aria-label="Next jobs" onClick={() => scrollOneCard(scroller.current!, 1)} />
      </div>
      <ul ref={scroller} className="work-list work-swipe" tabIndex={0} aria-labelledby={id} onKeyDown={onKeyDown}>
        {cards}
      </ul>
    </section>
  );
}
