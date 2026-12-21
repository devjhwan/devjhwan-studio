import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkData } from './load';
import { REFRESH_MS, startRefresh, type VisibilitySource } from './refresh';

const DATA: WorkData = { jobs: [], issues: [], projects: [] };

class FakeDocument extends EventTarget implements VisibilitySource {
  visibilityState: DocumentVisibilityState = 'visible';
  set(state: DocumentVisibilityState) {
    this.visibilityState = state;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

let doc: FakeDocument;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00Z') });
  doc = new FakeDocument();
});
afterEach(() => vi.useRealTimers());

describe('startRefresh', () => {
  it('loads at once, then once a minute', async () => {
    const load = vi.fn(async () => DATA);
    const onChange = vi.fn();
    startRefresh(load, onChange, doc);
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenLastCalledWith({ data: DATA, lastSuccess: new Date('2026-12-17T10:00:00Z'), failed: false });
    await vi.advanceTimersByTimeAsync(REFRESH_MS - 1);
    expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('loads at the interval it is given instead', async () => {
    const load = vi.fn(async () => DATA);
    startRefresh(load, vi.fn(), doc, 1_000);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it('does not redraw when nothing changed (all 304)', async () => {
    const load = vi.fn().mockResolvedValueOnce(DATA).mockResolvedValue(null);
    const onChange = vi.fn();
    startRefresh(load, onChange, doc);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(load).toHaveBeenCalledTimes(4);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('stops while hidden and loads at once when visible again', async () => {
    const load = vi.fn(async () => DATA);
    startRefresh(load, vi.fn(), doc);
    await vi.advanceTimersByTimeAsync(0);
    doc.set('hidden');
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 5);
    expect(load).toHaveBeenCalledTimes(1);
    doc.set('visible');
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('does not schedule the next load when hidden during a load', async () => {
    let finish: (data: WorkData) => void = () => {};
    const load = vi.fn(() => new Promise<WorkData>((resolve) => (finish = resolve)));
    startRefresh(load, vi.fn(), doc);
    doc.set('hidden');
    finish(DATA);
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('keeps the lists on a failed refresh, with the last success time, and clears the failure on the next success', async () => {
    const load = vi.fn().mockResolvedValueOnce(DATA).mockRejectedValueOnce(new Error('502')).mockResolvedValue(null);
    const onChange = vi.fn();
    startRefresh(load, onChange, doc);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(onChange).toHaveBeenLastCalledWith({ data: DATA, lastSuccess: new Date('2026-12-17T10:00:00Z'), failed: true });
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(onChange).toHaveBeenLastCalledWith({ data: DATA, lastSuccess: new Date('2026-12-17T10:02:00Z'), failed: false });
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it('reports a failed first load with no lists and no success time, and keeps trying', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('502')).mockResolvedValue(DATA);
    const onChange = vi.fn();
    startRefresh(load, onChange, doc);
    await vi.advanceTimersByTimeAsync(0);
    expect(onChange).toHaveBeenLastCalledWith({ data: null, lastSuccess: null, failed: true });
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    expect(onChange).toHaveBeenLastCalledWith({ data: DATA, lastSuccess: new Date('2026-12-17T10:01:00Z'), failed: false });
  });

  it('stops for good when stopped', async () => {
    const load = vi.fn(async () => DATA);
    const stop = startRefresh(load, vi.fn(), doc);
    await vi.advanceTimersByTimeAsync(0);
    stop();
    doc.set('hidden');
    doc.set('visible');
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 3);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
