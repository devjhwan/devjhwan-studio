// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Job, Project } from '../lib/work/board';
import type { ProjectData, WorkData } from '../lib/work/load';
import { WorkView } from './WorkBoard';
import { ProjectView } from './WorkDetail';
import { PanelContext } from './WorkParts';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const AT = '2026-12-17T09:00:00Z';
const STUDIO: Project = { id: 'studio', name: 'Studio', repo: 'devjhwan/devjhwan-studio', description: '', qa: false };
const job = (id: number): Job => ({
  id, project_id: 'studio', title: `Job ${id}`, state: 'queued', detail: '', release_pr: null, issue_id: null, stage: 'implement', updated_at: AT,
});
const jobs = (count: number) => Array.from({ length: count }, (_, i) => job(100 + i));
const withIds = (...ids: number[]) => ids.map(job);

const board = (active: Job[], project = STUDIO) => (
  <WorkView state={{ data: { jobs: active, issues: [], projects: [project] } satisfies WorkData, lastSuccess: new Date(AT), failed: false }} />
);
const project = (active: Job[], studio = STUDIO) => (
  <ProjectView data={{ project: studio, staged: [], active, issues: [], finished: [], stats: null } satisfies ProjectData} />
);
const PLACES = [
  ['the Overview', board],
  ['the project page', project],
] as const;

let wide: boolean;
let reducedMotion: boolean;
/** How far the cards are scrolled; jsdom lays nothing out, so each card starts 312px after the one before. */
let scrolled: number;
/** Each scrollLeft the view set. */
let jumps: number[];
let root: Root;
let container: HTMLElement;

beforeEach(() => {
  wide = false;
  reducedMotion = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(min-width: 768px)' ? wide : query === '(prefers-reduced-motion: reduce)' && reducedMotion,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  // jsdom lays nothing out: every card is 300px wide, 12px apart, and every list is tall enough to fold.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300);
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({ columnGap: '12px', getPropertyValue: () => '420px' } as unknown as CSSStyleDeclaration);
  HTMLElement.prototype.scrollBy = vi.fn();
  scrolled = 0;
  jumps = [];
  vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(() => scrolled);
  vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation((left) => {
    jumps.push(left);
    scrolled = left;
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const index = this.tagName === 'LI' ? [...this.parentElement!.children].indexOf(this) : -1;
    return { left: index < 0 ? 0 : index * 312 - scrolled } as DOMRect;
  });
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const render = (element: React.ReactElement) => act(() => root.render(element));

function activeCard() {
  const section = container.querySelector<HTMLElement>('section[aria-labelledby$="-active"]')!;
  const nav = (label: string) => section.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  return { section, list: section.querySelector<HTMLUListElement>('ul')!, previous: nav('Previous jobs'), next: nav('Next jobs') };
}

describe.each(PLACES)('Active jobs on %s', (_, view) => {
  it('below 768px are cards in a focusable scroller named by the heading, with Previous and Next after the heading and no fold', () => {
    render(view(jobs(12)));
    const { section, list, previous, next } = activeCard();
    expect(list.className).toBe('work-list work-swipe');
    expect(list.tabIndex).toBe(0);
    expect(list.getAttribute('aria-labelledby')).toBe(section.querySelector('h2')!.id);
    expect(list.querySelectorAll(':scope > li.work-row')).toHaveLength(12);
    expect([...section.querySelector('.work-swipe-head')!.children].map((el) => el.tagName)).toEqual(['H2', 'BUTTON', 'BUTTON']);
    expect(previous!.className).toBe('icon-button');
    expect(next!.className).toBe('icon-button');
    expect(section.querySelector('.work-card-fold')).toBeNull();
    expect(section.textContent).not.toContain('Show more');
  });

  it('at 768px and wider keep the folded list and no Previous or Next', () => {
    wide = true;
    render(view(jobs(12)));
    const { section, list, previous, next } = activeCard();
    expect(previous).toBeNull();
    expect(next).toBeNull();
    expect(section.querySelector(':scope > h2 + .work-card-fold > div > ul')).toBe(list);
    expect(list.className).toBe('work-list');
    expect(list.hasAttribute('tabindex')).toBe(false);
    expect(section.querySelector('.work-card-fold')!.className).toBe('work-card-fold is-tall is-folded');
    expect(section.textContent).toContain('Show more');
  });

  it('below 768px show each card as pill and time, title, meta, message, then the steps in columns with their names', () => {
    const qa = { ...STUDIO, qa: true };
    render(view([
      { ...job(101), state: 'failed', stage: 'ci', detail: 'CI failed\nsee the log', issue_id: 7, title: 'A very long title' },
      { ...job(102), state: 'running', detail: '' },
      { ...job(103), state: 'checking', stage: 'qa', detail: 'QA is checking' },
    ], qa));
    const [blocked, running, checking] = activeCard().list.querySelectorAll<HTMLLIElement>(':scope > li');
    const parts = (card: Element) => [...card.children].map((el) => el.className);
    expect(parts(blocked)).toEqual(['work-swipe-top', 'work-swipe-title', 'work-swipe-meta', 'work-swipe-message work-swipe-message--warning', 'work-pipeline work-pipeline--card']);
    expect([...blocked.querySelector('.work-swipe-top')!.children].map((el) => el.tagName)).toEqual(['SPAN', 'TIME']);
    expect(blocked.querySelector('.work-swipe-top .work-pill')!.textContent).toBe('Blocked');
    expect(blocked.querySelector('.work-swipe-top time')!.getAttribute('datetime')).toBe(AT);
    expect(blocked.querySelector('.work-swipe-title .work-row-link')!.textContent).toBe('job #101 A very long title');
    expect(blocked.querySelector('.work-swipe-meta')!.textContent).toBe('job #101 · studio · issue #7');
    expect(blocked.querySelector('.work-swipe-message')!.textContent).toBe('CI failed');
    expect(parts(running)).toEqual(['work-swipe-top', 'work-swipe-title', 'work-swipe-meta', 'work-pipeline work-pipeline--card']);
    expect(running.querySelector('.work-swipe-meta')!.textContent).toBe('job #102 · studio');
    expect(checking.querySelector('.work-swipe-message')!.className).toBe('work-swipe-message');
    const steps = [...blocked.querySelectorAll('.work-pipeline--card > .work-step')];
    expect(steps.map((step) => [step.textContent, step.className])).toEqual([
      ['Implement', 'work-step work-step--done'],
      ['CI', 'work-step work-step--failed'],
      ['QA', 'work-step work-step--not-started'],
      ['Staged', 'work-step work-step--not-started'],
      ['Released', 'work-step work-step--not-started'],
    ]);
    expect(blocked.querySelector('.work-step--failed svg')!.getAttribute('data-icon')).toBe('close');
  });

  it('below 768px leave the QA column out when the project has no QA', () => {
    render(view(jobs(1)));
    const names = [...activeCard().list.querySelectorAll('.work-pipeline--card > .work-step')].map((step) => step.textContent);
    expect(names).toEqual(['Implement', 'CI', 'Staged', 'Released']);
  });

  it("at 768px and wider keep today's rows: title and pill, meta, the small pipeline and its status", () => {
    wide = true;
    render(view([{ ...job(101), state: 'failed', stage: 'ci', detail: 'CI failed' }]));
    const row = activeCard().list.querySelector(':scope > li')!;
    expect(row.className).toBe('work-row');
    expect([...row.children].map((el) => el.className)).toEqual(['work-row-head', 'work-row-meta', 'work-meta', 'work-row-pipeline']);
    expect(row.querySelector('.work-row-pipeline > .work-pipeline')!.className).toBe('work-pipeline');
    expect(row.querySelector('.work-row-pipeline')!.textContent).toBe('CI failed');
    expect(row.querySelector('[class*="work-swipe"]')).toBeNull();
  });

  it.each([false, true])('without jobs show the same empty card at either size (wide: %s)', (isWide) => {
    wide = isWide;
    render(view([]));
    const { section, previous } = activeCard();
    expect(previous).toBeNull();
    expect(section.querySelector(':scope > h2 + .work-card-fold .work-empty')!.textContent).toBe('No active jobs');
  });
});

describe('Active jobs scrolling below 768px', () => {
  it('moves one card (its width and the gap) back or forward with Previous and Next, smoothly', () => {
    render(board(jobs(3)));
    const { list, previous, next } = activeCard();
    act(() => next!.click());
    act(() => previous!.click());
    expect(vi.mocked(list.scrollBy).mock.calls).toEqual([[{ left: 312, behavior: 'smooth' }], [{ left: -312, behavior: 'smooth' }]]);
  });

  it('moves one card with the left and right arrow keys on the scroller and leaves other keys alone', () => {
    render(project(jobs(3)));
    const { list } = activeCard();
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      act(() => list.dispatchEvent(event));
      return event.defaultPrevented;
    };
    expect(press('ArrowRight')).toBe(true);
    expect(press('ArrowLeft')).toBe(true);
    expect(press('ArrowDown')).toBe(false);
    expect(vi.mocked(list.scrollBy).mock.calls).toEqual([[{ left: 312, behavior: 'smooth' }], [{ left: -312, behavior: 'smooth' }]]);
  });

  it('jumps without smooth scrolling under a reduced-motion preference', () => {
    reducedMotion = true;
    render(board(jobs(3)));
    const { list, next } = activeCard();
    act(() => next!.click());
    expect(list.scrollBy).toHaveBeenCalledWith({ left: 312, behavior: 'auto' });
  });

  it('opens the job panel when a card is clicked', () => {
    const open = vi.fn();
    render(<PanelContext.Provider value={open}>{board(jobs(2))}</PanelContext.Provider>);
    act(() => activeCard().list.querySelectorAll<HTMLAnchorElement>('.work-row-link')[1].click());
    expect(open).toHaveBeenCalledWith({ kind: 'job', id: '101' });
  });
});

describe('Active jobs refreshes below 768px', () => {
  const list = () => activeCard().list;
  /** The browser moving the cards on its own, as a snap that follows a moved card does. */
  const browserScrolls = (left: number) => {
    scrolled = left;
    act(() => list().dispatchEvent(new Event('scroll')));
  };

  it.each(PLACES)('stay on the first card on %s until the reader scrolls, without animation', (_, view) => {
    render(view(withIds(101, 102, 103)));
    browserScrolls(312);
    render(view(withIds(100, 101, 102, 103)));
    expect(jumps.at(-1)).toBe(0);
    expect(list().scrollBy).not.toHaveBeenCalled();
  });

  const GESTURES: [string, () => void][] = [
    ['a touch', () => list().dispatchEvent(new Event('touchstart', { bubbles: true }))],
    ['the wheel', () => list().dispatchEvent(new Event('wheel', { bubbles: true }))],
    ['a pointer', () => list().dispatchEvent(new Event('pointerdown', { bubbles: true }))],
    ['a key', () => list().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))],
    ['Next', () => activeCard().next!.click()],
  ];

  it.each(GESTURES)('keep the same job in view after the reader scrolls with %s', (_, gesture) => {
    render(board(withIds(101, 102, 103)));
    act(gesture);
    browserScrolls(312);
    render(board(withIds(100, 101, 102, 103)));
    expect(jumps.at(-1)).toBe(624);
  });

  it('stay at the same place when the job in view leaves, or at the last card when fewer are left', () => {
    render(project(withIds(100, 101, 102, 103)));
    act(() => list().dispatchEvent(new Event('touchstart', { bubbles: true })));
    browserScrolls(624);
    render(project(withIds(100, 101, 103)));
    expect(jumps.at(-1)).toBe(624);
    browserScrolls(624);
    render(project(withIds(100, 101)));
    expect(jumps.at(-1)).toBe(312);
  });
});
