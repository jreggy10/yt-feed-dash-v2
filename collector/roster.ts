// The roster (stable, committed to the repo) and the cache (everything a fetch
// changes, kept in the collector's state store).
import type { Video } from '../src/types';
import type { Config } from './config';
import type { State } from './state';
import { readJson, writeJson } from './util';

export interface RosterEntry {
  url: string;
  name?: string;
  handle?: string;
  channel_id?: string;
  added?: string;
}

export interface CacheEntry {
  followers?: number | null;
  videos?: Video[];
  checked?: string;
  last_error?: string;
}

export type Channel = RosterEntry & CacheEntry;

const ROSTER_KEYS = ['url', 'name', 'handle', 'channel_id', 'added'] as const;

export async function loadRoster(cfg: Config, state: State): Promise<Channel[]> {
  const raw = await readJson<RosterEntry[] | { channels: RosterEntry[] }>(cfg.roster, []);
  const roster = Array.isArray(raw) ? raw : raw.channels ?? [];
  const cache = await state.get<Record<string, CacheEntry>>('cache', {});
  // older rosters carried videos inline; the cache wins when both exist
  return roster.map((c) => ({ ...c, ...cache[c.url] }));
}

const byName = (a: Channel, b: Channel) => (a.name ?? '').toLowerCase().localeCompare((b.name ?? '').toLowerCase());

export function splitRoster(chans: Channel[]) {
  const sorted = chans.toSorted(byName);
  const roster = sorted.map((c) => {
    const e: Partial<RosterEntry> = {};
    for (const k of ROSTER_KEYS) if (c[k] != null && c[k] !== '') e[k] = c[k];
    return e as RosterEntry;
  });
  const cache: Record<string, CacheEntry> = {};
  for (const c of sorted) {
    const { url, name: _n, handle: _h, channel_id: _c, added: _a, ...rest } = c;
    cache[url] = rest;
  }
  return { roster, cache };
}

/** Writes the cache every time; the roster only when it actually changed, so the
 * workflow has nothing to commit on an ordinary refresh. */
export async function saveRoster(cfg: Config, state: State, chans: Channel[]): Promise<{ rosterChanged: boolean }> {
  const { roster, cache } = splitRoster(chans);
  await state.put('cache', cache);
  const before = await readJson<unknown>(cfg.roster, null);
  const rosterChanged = JSON.stringify(before) !== JSON.stringify(roster);
  if (rosterChanged) await writeJson(cfg.roster, roster);
  return { rosterChanged };
}
