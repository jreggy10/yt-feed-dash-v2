// Hidden shows for the page: local first, synced through the `mutes` log.
import { useSyncExternalStore } from 'react';
import { LS, read, write } from '../lib/storage';
import { appendRecord, fetchLog, latestBy } from '../lib/siteData';
import {
  confirmMute, emptyMutes, mergeMutes, muteKeyOf, pendingMutes, setMute, type MuteData, type MuteState,
} from '../lib/muteState';

export const MUTES = 'mutes';

let state: MuteState = read<MuteState>(LS.mutes, emptyMutes());
const listeners = new Set<() => void>();

function set(next: MuteState) {
  state = next;
  write(LS.mutes, next);
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const getMuteState = () => state;
export const useMutes = () => useSyncExternalStore(subscribe, getMuteState);

/** false when the sync service is unreachable */
export async function syncMutes(): Promise<boolean> {
  const log = await fetchLog<MuteData>(MUTES);
  if (!log) return false;
  set(mergeMutes(state, latestBy(log.records, muteKeyOf)));
  return true;
}

async function push(phrase: string, on: boolean) {
  const ok = await appendRecord(MUTES, { phrase: phrase.slice(0, 80), state: on ? 'on' : 'off' });
  if (ok) set(confirmMute(state, phrase, on));
  return ok;
}

export async function muteShow(phrase: string, on: boolean): Promise<boolean> {
  set(setMute(state, phrase, on, new Date().toISOString()));
  return push(phrase, on);
}

/** Push every phrase whose local state the log doesn't know; returns [ok, fail]. */
export async function pushPendingMutes(): Promise<[number, number]> {
  const results = await Promise.all(pendingMutes(state).map((k) => {
    const e = state.local[k]!;
    return push(e.phrase, e.on);
  }));
  const ok = results.filter(Boolean).length;
  return [ok, results.length - ok];
}
