import { describe, expect, it } from 'vitest';
import type { WatchRecord } from '../types';
import { applyLocal, clearWatched, confirmPushed, emptySync, mergeServer, pending, pendingBlob } from './syncState';
import { latestPerVideo, statusOf } from './watchLog';

const rec = (id: string, state: string | undefined, at: string, extra = {}): WatchRecord => ({
  createdAt: at, data: { video_id: id, ...(state ? { state } : {}), ...extra },
});

describe('latestPerVideo / statusOf', () => {
  it('keeps the newest record per video', () => {
    const m = latestPerVideo([
      rec('a', 'watched', '2026-01-01T00:00:00Z'),
      rec('a', 'open', '2026-01-02T00:00:00Z'),
      rec('b', 'skipped', '2026-01-01T00:00:00Z'),
    ]);
    expect(statusOf(m.get('a')!.data)).toBe('open');
    expect(statusOf(m.get('b')!.data)).toBe('skipped');
  });
  it('reads legacy records that only have `watched`', () => {
    expect(statusOf({ watched: false })).toBe('open');
    expect(statusOf({})).toBe('watched');
  });
});

describe('mergeServer', () => {
  it('pulls other devices’ states and counts new ones', () => {
    const log = latestPerVideo([rec('a', 'watched', '2026-01-01T00:00:00Z'), rec('b', 'skipped', '2026-01-01T00:00:00Z')]);
    const { state, added } = mergeServer(emptySync(), log, false);
    expect(added).toBe(2);
    expect(state.watched.a).toBe('2026-01-01T00:00:00Z');
    expect(state.skipped.b).toBeDefined();
    expect(pending(state).total).toBe(0);
  });
  it('an "open" record clears a local check-off made elsewhere', () => {
    const s = { ...emptySync(), watched: { a: 'x' } };
    const { state } = mergeServer(s, latestPerVideo([rec('a', 'open', '2026-01-01T00:00:00Z')]), false);
    expect(state.watched.a).toBeUndefined();
  });
  it('stores title/channel from the log for videos no longer in the feed', () => {
    const log = latestPerVideo([rec('a', 'watched', '2026-01-01T00:00:00Z', { title: 'Old', channel: 'Ch' })]);
    expect(mergeServer(emptySync(), log, false).state.logMeta.a).toEqual({ title: 'Old', channel: 'Ch' });
  });
  it('drops an undo once the server no longer holds the state it undoes', () => {
    const s = { ...emptySync(), unwatched: ['a'] };
    expect(mergeServer(s, new Map(), false).state.unwatched).toEqual([]);
  });
});

describe('local changes and pending', () => {
  const synced = mergeServer(emptySync(), latestPerVideo([rec('a', 'watched', '2026-01-01T00:00:00Z')]), false).state;

  it('a failed skip counts as pending (v1 bug)', () => {
    const s = applyLocal(emptySync(), 'x', 'skipped', 'now');
    expect(pending(s)).toMatchObject({ skips: ['x'], total: 1 });
  });
  it('unwatching a server-known video queues an undo until pushed', () => {
    const s = applyLocal(synced, 'a', 'open', 'now');
    expect(pending(s)).toMatchObject({ dels: ['a'], total: 1 });
    expect(pending(confirmPushed(s, 'a', 'open')).total).toBe(0);
  });
  it('watch then confirm leaves nothing pending', () => {
    const s = confirmPushed(applyLocal(emptySync(), 'x', 'watched', 'now'), 'x', 'watched');
    expect(pending(s).total).toBe(0);
  });
  it('skipping a watched video moves it, not duplicates it', () => {
    const s = applyLocal(synced, 'a', 'skipped', 'now');
    expect(s.watched.a).toBeUndefined();
    expect(s.skipped.a).toBe('now');
  });
  it('clearing history turns server-known check-offs into undos', () => {
    const s = clearWatched(synced);
    expect(s.watched).toEqual({});
    expect(pending(s).dels).toEqual(['a']);
  });
  it('builds the Hermes hand-off blob', () => {
    const s = applyLocal(applyLocal(emptySync(), 'w', 'watched', 'now'), 'k', 'skipped', 'now');
    expect(pendingBlob(pending(s))).toBe('ytfeed-watch v1\n+ w\n~ k');
  });
});
