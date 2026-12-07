// Pure state transitions for watch/skip sync. No I/O here: the store in
// ../store/watchStore.ts persists results and talks to the network.
//
// Model: local maps (`watched`, `skipped`) are what this device shows. The
// `server*` sets are what the shared log is known to hold. `unwatched` /
// `unskipped` are local undos of server-known states still waiting to be pushed.
import type { WatchRecord, WatchStatus } from '../types';
import { statusOf, type VideoMeta } from './watchLog';

export interface SyncState {
  watched: Record<string, string>; // id -> ISO time checked
  skipped: Record<string, string>; // id -> ISO time dismissed
  serverWatched: ReadonlySet<string>;
  serverSkipped: ReadonlySet<string>;
  unwatched: string[];
  unskipped: string[];
  remoteUp: boolean;
  logTruncated: boolean;
  /** title/channel carried by log records, for videos no longer in the feed */
  logMeta: Record<string, VideoMeta>;
}

export const emptySync = (): SyncState => ({
  watched: {},
  skipped: {},
  serverWatched: new Set(),
  serverSkipped: new Set(),
  unwatched: [],
  unskipped: [],
  remoteUp: true,
  logTruncated: false,
  logMeta: {},
});

const without = (list: string[], id: string) => list.filter((x) => x !== id);
function omit(map: Record<string, string>, id: string) {
  if (!(id in map)) return map;
  const next = { ...map };
  delete next[id];
  return next;
}

/** Replay the log's newest-per-video records onto local state. */
export function mergeServer(
  s: SyncState,
  latest: Map<string, WatchRecord>,
  truncated: boolean,
): { state: SyncState; added: number } {
  const watched = { ...s.watched };
  const skipped = { ...s.skipped };
  const logMeta = { ...s.logMeta };
  const serverWatched = new Set<string>();
  const serverSkipped = new Set<string>();
  let added = 0;
  const now = new Date().toISOString();

  for (const [id, r] of latest) {
    const d = r.data ?? {};
    if (d.title && !logMeta[id]) logMeta[id] = { title: d.title, channel: d.channel ?? '' };
    const at = r.createdAt ?? now;
    switch (statusOf(d)) {
      case 'watched':
        serverWatched.add(id);
        delete skipped[id];
        if (!watched[id]) { watched[id] = at; added++; }
        break;
      case 'skipped':
        serverSkipped.add(id);
        delete watched[id];
        if (!skipped[id]) { skipped[id] = at; added++; }
        break;
      case 'open': // cleared on another device
        delete watched[id];
        delete skipped[id];
        break;
    }
  }

  return {
    added,
    state: {
      ...s,
      watched,
      skipped,
      logMeta,
      serverWatched,
      serverSkipped,
      // an undo is only pending while the server still holds the state it undoes
      unwatched: s.unwatched.filter((id) => serverWatched.has(id)),
      unskipped: s.unskipped.filter((id) => serverSkipped.has(id)),
      remoteUp: true,
      logTruncated: truncated,
    },
  };
}

/** The instant, local half of a status change. */
export function applyLocal(s: SyncState, id: string, status: WatchStatus, at: string): SyncState {
  if (status === 'watched') {
    return { ...s, watched: { ...s.watched, [id]: at }, skipped: omit(s.skipped, id),
      unwatched: without(s.unwatched, id), unskipped: without(s.unskipped, id) };
  }
  if (status === 'skipped') {
    return { ...s, skipped: { ...s.skipped, [id]: at }, watched: omit(s.watched, id),
      unwatched: without(s.unwatched, id), unskipped: without(s.unskipped, id) };
  }
  return {
    ...s,
    watched: omit(s.watched, id),
    skipped: omit(s.skipped, id),
    unwatched: s.serverWatched.has(id) && !s.unwatched.includes(id) ? [...s.unwatched, id] : s.unwatched,
    unskipped: s.serverSkipped.has(id) && !s.unskipped.includes(id) ? [...s.unskipped, id] : s.unskipped,
  };
}

/** The log accepted a record: the server now holds `status` for `id`. */
export function confirmPushed(s: SyncState, id: string, status: WatchStatus): SyncState {
  const sw = new Set(s.serverWatched), ss = new Set(s.serverSkipped);
  sw.delete(id); ss.delete(id);
  if (status === 'watched') sw.add(id);
  if (status === 'skipped') ss.add(id);
  return {
    ...s,
    serverWatched: sw,
    serverSkipped: ss,
    unwatched: status === 'open' ? without(s.unwatched, id) : s.unwatched,
    unskipped: status === 'open' ? without(s.unskipped, id) : s.unskipped,
  };
}

export interface Pending {
  adds: string[];
  skips: string[];
  dels: string[];
  total: number;
}

/** What this device knows that the shared log does not. */
export function pending(s: SyncState): Pending {
  const adds = Object.keys(s.watched).filter((id) => !s.serverWatched.has(id));
  const skips = Object.keys(s.skipped).filter((id) => !s.serverSkipped.has(id));
  const dels = [
    ...s.unwatched.filter((id) => s.serverWatched.has(id)),
    ...s.unskipped.filter((id) => s.serverSkipped.has(id)),
  ];
  return { adds, skips, dels, total: adds.length + skips.length + dels.length };
}

/** Plain-text hand-off for when the sync service is down (pasted to Hermes). */
export function pendingBlob(p: Pending): string {
  if (!p.total) return '';
  return ['ytfeed-watch v1', ...p.adds.map((i) => `+ ${i}`), ...p.skips.map((i) => `~ ${i}`),
    ...p.dels.map((i) => `- ${i}`)].join('\n');
}

/** Clear local history; server-known entries become undos waiting to be pushed. */
export function clearWatched(s: SyncState): SyncState {
  return { ...s, watched: {}, unwatched: [...new Set([...s.unwatched, ...s.serverWatched])] };
}
export function clearSkipped(s: SyncState): SyncState {
  return { ...s, skipped: {}, unskipped: [...new Set([...s.unskipped, ...s.serverSkipped])] };
}
