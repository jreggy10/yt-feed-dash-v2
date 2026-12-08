// The `watches` collection: one record per check / skip / undo.
import type { WatchRecord, WatchStatus } from '../types';
import { appendRecord, fetchLog, latestBy, type LogRead } from './siteData';

export const WATCHES = 'watches';
type WatchData = NonNullable<WatchRecord['data']>;

export const fetchWatchLog = (fetchImpl?: typeof fetch): Promise<LogRead<WatchData> | null> =>
  fetchLog<WatchData>(WATCHES, fetchImpl);

/** video id -> its newest record */
export const latestPerVideo = (records: WatchRecord[]) => latestBy(records, (r) => r.data?.video_id);

/** `state` is authoritative; records written before it existed only carry `watched`. */
export function statusOf(d: WatchRecord['data'] = {}): WatchStatus {
  const st = d.state;
  if (st === 'watched' || st === 'skipped' || st === 'open') return st;
  return d.watched === false ? 'open' : 'watched';
}

export interface VideoMeta {
  title: string;
  channel: string;
}

/** Every record carries its own title/channel so history stays readable after
 * the video rotates out of the feed. */
export const pushWatch = (id: string, status: WatchStatus, meta: VideoMeta | undefined, fetchImpl?: typeof fetch) =>
  appendRecord(WATCHES, {
    video_id: id,
    watched: status === 'watched',
    state: status,
    title: (meta?.title ?? '').slice(0, 200),
    channel: (meta?.channel ?? '').slice(0, 80),
  }, fetchImpl);
