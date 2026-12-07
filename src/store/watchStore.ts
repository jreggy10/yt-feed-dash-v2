// The single source of watch/skip state for the page. Pure transitions live in
// ../lib/syncState; this module persists them and does the network I/O.
import { useSyncExternalStore } from 'react';
import type { WatchStatus } from '../types';
import { LS, read, write } from '../lib/storage';
import {
  applyLocal, clearSkipped, clearWatched, confirmPushed, emptySync, mergeServer, pending,
  type SyncState,
} from '../lib/syncState';
import { fetchWatchLog, latestPerVideo, pushWatch, type VideoMeta } from '../lib/watchLog';

function loadLocal(): SyncState {
  return {
    ...emptySync(),
    watched: read(LS.watched, {}),
    skipped: read(LS.skipped, {}),
    unwatched: read(LS.unwatched, []),
    unskipped: read(LS.unskipped, []),
  };
}

let state: SyncState = loadLocal();
const listeners = new Set<() => void>();

function set(next: SyncState) {
  const prev = state;
  state = next;
  // only the device-local parts persist; server sets are rebuilt from the log on load
  if (next.watched !== prev.watched) write(LS.watched, next.watched);
  if (next.skipped !== prev.skipped) write(LS.skipped, next.skipped);
  if (next.unwatched !== prev.unwatched) write(LS.unwatched, next.unwatched);
  if (next.unskipped !== prev.unskipped) write(LS.unskipped, next.unskipped);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getSnapshot = () => state;
/** current state outside React (event handlers, after awaits) */
export const getSyncState = getSnapshot;

export function useSync(): SyncState {
  return useSyncExternalStore(subscribe, getSnapshot);
}

/** Replay the shared log. Returns how many check-offs arrived from other devices,
 * or null when the sync service is unreachable. */
export async function syncFromServer(): Promise<number | null> {
  const log = await fetchWatchLog();
  if (!log) {
    set({ ...state, remoteUp: false });
    return null;
  }
  if (log.truncated) console.warn('[ytfeed] watch log is longer than the page reads; some records were skipped');
  const { state: next, added } = mergeServer(state, latestPerVideo(log.records), log.truncated);
  set(next);
  return added;
}

/** 'synced' | 'local' (saved here, push failed while the service looked up) | 'offline' */
export type PushResult = 'synced' | 'local' | 'offline';

/** Local first (instant), then tell the other devices. */
export async function setStatus(id: string, status: WatchStatus, meta?: VideoMeta): Promise<PushResult> {
  set(applyLocal(state, id, status, new Date().toISOString()));
  if (await pushWatch(id, status, meta)) {
    set(confirmPushed(state, id, status));
    return 'synced';
  }
  return state.remoteUp ? 'local' : 'offline';
}

/** Push everything this device still has queued, then re-read the log. */
export async function pushAllPending(metaFor: (id: string) => VideoMeta | undefined) {
  const { adds, skips, dels } = pending(state);
  const jobs: [string, WatchStatus][] = [
    ...adds.map((id) => [id, 'watched'] as [string, WatchStatus]),
    ...skips.map((id) => [id, 'skipped'] as [string, WatchStatus]),
    ...dels.map((id) => [id, 'open'] as [string, WatchStatus]),
  ];
  // independent POSTs: send them together
  const results = await Promise.all(jobs.map(([id, st]) => pushWatch(id, st, metaFor(id))));
  const ok = results.filter(Boolean).length;
  await syncFromServer();
  return { ok, fail: results.length - ok };
}

export const clearWatchedHistory = () => set(clearWatched(state));
export const clearSkippedHistory = () => set(clearSkipped(state));

/** test hook */
export function __resetForTests(next: SyncState = emptySync()) {
  state = next;
}
