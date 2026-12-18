/**
 * The panel that shows a job or issue without leaving the screen: from the
 * right at 768px and wider, as a popup below.
 */

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { MISSING, type IssueData, type JobData } from '../lib/work/load';
import { DetailView, useDetail, type DetailState } from './WorkDetail';
import { DetailLink, hrefOf, PanelContext, type PageTarget, type Target } from './WorkParts';

/** How long the panel takes to slide out; the same as --duration-slide in global.css. */
export const SLIDE_MS = 200;

const WIDE = '(min-width: 768px)';

function useWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(WIDE);
      query.addEventListener('change', onChange);
      return () => query.removeEventListener('change', onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

/** The path at the top of a panel: the direct issue or parent issue, if any, then the job or issue itself. */
export function pathOf(target: Target, state: DetailState): PageTarget[] {
  const { data } = state;
  let parent: number | null = null;
  if (data && data !== MISSING) {
    parent = target.kind === 'job' ? (data as JobData).job.issue_id : (data as IssueData).issue.parent_id;
  }
  return parent === null ? [target] : [{ kind: 'issue', id: String(parent) }, target];
}

interface PanelViewProps {
  target: Target;
  state: DetailState;
  /** 768px and wider: the slide-in form; below: the popup. */
  wide: boolean;
  closing: boolean;
  onClose: () => void;
  closeRef?: React.Ref<HTMLButtonElement>;
}

export function PanelView({ target, state, wide, closing, onClose, closeRef }: PanelViewProps) {
  const path = pathOf(target, state);
  const close = (
    <button type="button" ref={closeRef} className="work-panel-close" aria-label="Close" onClick={onClose}>
      {wide ? '>' : '×'}
    </button>
  );
  return (
    <>
      {!wide && <div className="work-panel-backdrop" onClick={onClose} />}
      <aside
        className={`work-panel work-panel--${wide ? 'side' : 'popup'}${closing ? ' is-closing' : ''}`}
        role="dialog"
        aria-label={path.map((part) => `${part.kind} #${part.id}`).join(' > ')}
      >
        <div className="work-panel-top">
          {wide && close}
          <nav className="work-panel-path" aria-label="Path">
            {path.flatMap((part, i) => [
              i > 0 && <span key={`sep${i}`}> &gt; </span>,
              <DetailLink key={i} target={part} />,
            ])}
          </nav>
          <a className="work-panel-open" href={hrefOf(target)}>
            Open page
          </a>
          {!wide && close}
        </div>
        {/* Inside a panel, rows go to their detail page: panels never stack. */}
        <PanelContext.Provider value={null}>
          <DetailView target={target} state={state} />
        </PanelContext.Provider>
      </aside>
    </>
  );
}

function WorkPanel({ target, wide, onClose }: { target: Target; wide: boolean; onClose: () => void }) {
  const state = useDetail(target);
  const [closing, setClosing] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function close() {
    if (!wide) return onClose();
    setClosing(true);
    timer.current = setTimeout(onClose, SLIDE_MS);
  }

  useEffect(() => {
    closeRef.current?.focus();
    return () => clearTimeout(timer.current);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  return <PanelView target={target} state={state} wide={wide} closing={closing} onClose={close} closeRef={closeRef} />;
}

/** Lets the job and issue rows inside it open the panel; opening another row replaces the panel. */
export function WorkPanelHost({ children }: { children: ReactNode }) {
  const [target, setTarget] = useState<Target | null>(null);
  const wide = useWide();
  return (
    <PanelContext.Provider value={setTarget}>
      {children}
      {target && (
        <WorkPanel key={`${target.kind}/${target.id}`} target={target} wide={wide} onClose={() => setTarget(null)} />
      )}
    </PanelContext.Provider>
  );
}
