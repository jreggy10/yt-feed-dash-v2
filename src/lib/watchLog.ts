// Check-offs sync through here.now Site Data (manifest: public/.herenow/data.json).
// The browser may insert but not update or delete, so the collection is an
// append-only log: every device replays it and the newest record per video wins.
// Nothing secret lives in the page.
import type { WatchRecord, WatchStatus } from '../types';
import { LS, read, write } from './storage';

export const WATCHES = './.herenow/data/watches';
export const PAGE_SIZE = 200;
export const MAX_PAGES = 25; // 5,000 records

export interface LogRead {
  records: WatchRecord[];
  /** true when the log had more pages than we read */
  truncated: boolean;
}

/** Read the whole log, or null when Site Data is unreachable. */
export async function fetchWatchLog(fetchImpl: typeof fetch = fetch): Promise<LogRead | null> {
  let url: string | null = `${WATCHES}?limit=${PAGE_SIZE}`;
  const records: WatchRecord[] = [];
  let pages = 0;
  try {
    while (url && pages++ < MAX_PAGES) {
      const r = await fetchImpl(url, { cache: 'no-store' });
      if (!r.ok) return null;
      const j = (await r.json()) as { records?: WatchRecord[]; nextCursor?: string };
      records.push(...(j.records ?? []));
      url = j.nextCursor
        ? `${WATCHES}?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(j.nextCursor)}`
        : null;
    }
  } catch {
    return null;
  }
  return { records, truncated: url !== null };
}

/** video id -> its newest record */
export function latestPerVideo(records: WatchRecord[]): Map<string, WatchRecord> {
  const out = new Map<string, WatchRecord>();
  const ts = (r: WatchRecord) => (r.createdAt ? Date.parse(r.createdAt) : 0);
  for (const r of records.toSorted((a, b) => ts(b) - ts(a))) {
    const id = r.data?.video_id;
    if (id && !out.has(id)) out.set(id, r);
  }
  return out;
}

/** `state` is authoritative; records written before it existed only carry `watched`. */
export function statusOf(d: WatchRecord['data'] = {}): WatchStatus {
  const st = d.state;
  if (st === 'watched' || st === 'skipped' || st === 'open') return st;
  return d.watched === false ? 'open' : 'watched';
}

export function deviceId(): string {
  let d = read<string | null>(LS.device, null);
  if (!d) {
    d = Math.random().toString(36).slice(2, 8);
    write(LS.device, d);
  }
  return d;
}

export interface VideoMeta {
  title: string;
  channel: string;
}

/** Append one record. Every record carries its own title/channel so history stays
 * readable after the video rotates out of the feed. */
export async function pushWatch(
  id: string,
  status: WatchStatus,
  meta: VideoMeta | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<boolean> {
  const body = {
    video_id: id,
    watched: status === 'watched',
    state: status,
    device: deviceId(),
    title: (meta?.title ?? '').slice(0, 200),
    channel: (meta?.channel ?? '').slice(0, 80),
  };
  try {
    const r = await fetchImpl(WATCHES, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify(body),
    });
    return r.ok;
  } catch {
    return false;
  }
}
