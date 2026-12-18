/** The list area of a /work card, folded by height once it grows long. */

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { Button } from './Button';

/** The folded height when --height-card-fold cannot be read (it is 420px in global.css). */
const DEFAULT_FOLD_PX = 420;
/** Content up to this many times the folded height shows whole: folding it would hide too little. */
export const FOLD_SLACK = 1.25;

/**
 * A card's list area. Taller than 1.25 × --height-card-fold, it is cut at
 * --height-card-fold with a fade to the card colour and a "Show more" button;
 * "Show less" folds it again. Cut rows stay in the accessibility tree, and
 * keyboard focus reaching a row below the cut opens the card. The height is
 * measured after every render (so after each refresh) and on resize; whether
 * the card is open lives as long as the page.
 */
export function CardFold({ children }: { children: ReactNode }) {
  const id = useId();
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ fold: DEFAULT_FOLD_PX, content: 0 });
  const [open, setOpen] = useState(false);
  const collapsing = useRef(false);

  const measure = useCallback(() => {
    const fold = parseFloat(getComputedStyle(outer.current!).getPropertyValue('--height-card-fold')) || DEFAULT_FOLD_PX;
    const content = inner.current!.scrollHeight;
    setSize((old) => (old.fold === fold && old.content === content ? old : { fold, content }));
  }, []);

  useLayoutEffect(measure);
  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  // After "Show less", bring the card's heading back if it went above the screen.
  useLayoutEffect(() => {
    if (!collapsing.current) return;
    collapsing.current = false;
    const card = outer.current!.closest('.work-card') ?? outer.current!;
    if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
  }, [open]);

  const tall = size.content > size.fold * FOLD_SLACK;
  const folded = tall && !open;

  function onFocus(event: FocusEvent) {
    if (!folded) return;
    const cut = outer.current!.getBoundingClientRect().top + size.fold;
    if (event.target.getBoundingClientRect().bottom > cut) setOpen(true);
  }

  function toggle() {
    collapsing.current = open;
    setOpen(!open);
  }

  return (
    <>
      <div
        ref={outer}
        id={id}
        className={!tall ? 'work-card-fold' : folded ? 'work-card-fold is-tall is-folded' : 'work-card-fold is-tall'}
        style={tall && open ? { maxHeight: `${size.content}px` } : undefined}
        onFocus={onFocus}
      >
        <div ref={inner}>{children}</div>
      </div>
      {tall && (
        <Button variant="ghost" className="work-more" aria-expanded={open} aria-controls={id} onClick={toggle}>
          {open ? 'Show less' : 'Show more'}
        </Button>
      )}
    </>
  );
}
