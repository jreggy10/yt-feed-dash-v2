// Hidden shows as pure state, synced through the `mutes` log the same way as
// watches: local first, newest record per phrase wins.
import type { LogRecord } from './siteData';
import { normalise } from './mutes';

export interface MuteData {
  phrase: string;
  state: 'on' | 'off';
}

export interface MuteEntry {
  /** as the user typed it, for display */
  phrase: string;
  on: boolean;
  at: string;
}

export interface MuteState {
  /** normalised phrase -> what this device shows */
  local: Record<string, MuteEntry>;
  /** normalised phrase -> on/off as the shared log last said */
  server: Record<string, boolean>;
}

export const emptyMutes = (): MuteState => ({ local: {}, server: {} });

const keyOf = (phrase: string) => normalise(phrase);

/** Phrases currently hiding videos. */
export const activePhrases = (s: MuteState): string[] =>
  Object.values(s.local).filter((e) => e.on).map((e) => e.phrase);

/** Keys whose local state the log does not know yet. */
export const pendingMutes = (s: MuteState): string[] =>
  Object.entries(s.local).filter(([k, e]) => e.on !== (s.server[k] ?? false)).map(([k]) => k);

export function setMute(s: MuteState, phrase: string, on: boolean, at: string): MuteState {
  const k = keyOf(phrase);
  if (!k) return s;
  const prev = s.local[k];
  return { ...s, local: { ...s.local, [k]: { phrase: on ? phrase.trim() : (prev?.phrase ?? phrase.trim()), on, at } } };
}

export function confirmMute(s: MuteState, phrase: string, on: boolean): MuteState {
  return { ...s, server: { ...s.server, [keyOf(phrase)]: on } };
}

/** Replay the log; a local change not yet pushed wins over the log. */
export function mergeMutes(s: MuteState, latest: Map<string, LogRecord<MuteData>>): MuteState {
  const pending = new Set(pendingMutes(s));
  const server: Record<string, boolean> = {};
  const local = { ...s.local };
  for (const [k, r] of latest) {
    const on = r.data?.state === 'on';
    server[k] = on;
    if (!pending.has(k)) local[k] = { phrase: r.data?.phrase ?? k, on, at: r.createdAt ?? '' };
  }
  return { local, server };
}

export const muteKeyOf = (r: LogRecord<MuteData>) => (r.data?.phrase ? keyOf(r.data.phrase) : undefined);
