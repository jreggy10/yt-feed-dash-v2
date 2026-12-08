// Channel requests: the page appends `queued`; the collector (owner) appends
// `added` / `failed` after it validates the channel. Newest record per URL wins.
import { useSyncExternalStore } from 'react';
import { LS, read, write } from '../lib/storage';
import { appendRecord, fetchLog, latestBy } from '../lib/siteData';

export const REQUESTS = 'requests';
export type RequestStatus = 'queued' | 'added' | 'failed';

export interface RequestData {
  url: string;
  status: RequestStatus;
  note?: string;
}

/** A request as this device knows it. */
export interface ChannelRequest {
  url: string;
  at: string;
  /** false until the server accepted it (offline or locked → sent on the next sync) */
  sent: boolean;
  status?: RequestStatus;
  note?: string;
}

/** comparable form of a channel URL */
export const requestKey = (url: string) => url.trim().toLowerCase().replace(/\/+$/, '').replace(/^http:/, 'https:');

function loadLocal(): ChannelRequest[] {
  const v2 = read<ChannelRequest[] | null>(LS.requests, null);
  if (v2) return v2;
  // v1 kept a plain list of URLs waiting to be added by hand
  return read<string[]>(LS.pending, []).map((url) => ({ url, at: new Date().toISOString(), sent: false }));
}

let list: ChannelRequest[] = loadLocal();
const listeners = new Set<() => void>();
function set(next: ChannelRequest[]) {
  list = next;
  write(LS.requests, next);
  listeners.forEach((l) => l());
}

export const useRequests = () => useSyncExternalStore(
  (l) => { listeners.add(l); return () => listeners.delete(l); },
  () => list,
);

function patch(url: string, change: Partial<ChannelRequest>) {
  const k = requestKey(url);
  set(list.map((r) => (requestKey(r.url) === k ? { ...r, ...change } : r)));
}

/** Queue a channel; returns false when it only got saved locally. */
export async function requestChannel(url: string): Promise<boolean> {
  const k = requestKey(url);
  if (!list.some((r) => requestKey(r.url) === k)) set([...list, { url, at: new Date().toISOString(), sent: false }]);
  const ok = await appendRecord(REQUESTS, { url, status: 'queued' });
  if (ok) patch(url, { sent: true, status: 'queued' });
  return ok;
}

export const dropRequest = (url: string) => set(list.filter((r) => requestKey(r.url) !== requestKey(url)));

/** Pull the collector's verdicts for the requests this device made. */
export async function syncRequests(): Promise<boolean> {
  const log = await fetchLog<RequestData>(REQUESTS);
  if (!log) return false;
  const latest = latestBy(log.records, (r) => (r.data?.url ? requestKey(r.data.url) : undefined));
  set(list.map((r) => {
    const rec = latest.get(requestKey(r.url))?.data;
    return rec?.status ? { ...r, sent: true, status: rec.status, note: rec.note } : r;
  }));
  return true;
}

/** Retry anything that never reached the log; returns [ok, fail]. */
export async function pushPendingRequests(): Promise<[number, number]> {
  const results = await Promise.all(list.filter((r) => !r.sent).map((r) => requestChannel(r.url)));
  const ok = results.filter(Boolean).length;
  return [ok, results.length - ok];
}

export const unsentRequests = (l: ChannelRequest[]) => l.filter((r) => !r.sent);
