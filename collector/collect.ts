// Refresh every channel from YouTube, a few at a time, keeping roster order.
import type { Video } from '../src/types';
import { FETCH_WORKERS, MAX_AGE_DAYS } from './config';
import type { Channel } from './roster';
import { mapLimit, nowIso } from './util';
import { handleOf, toVideos, type FetchChannel } from './ytdlp';

/** Drops videos older than MAX_AGE_DAYS; undated ones are kept. */
export const recent = (videos: Video[], now = Date.now()) =>
  videos.filter((v) => !v.published || now - Date.parse(v.published) <= MAX_AGE_DAYS * 86_400_000);

/** Fallback by channel id (the RSS feed) for when yt-dlp comes back empty. */
export type FetchById = (channelId: string) => ReturnType<FetchChannel>;

/** A failed fetch keeps the channel and its last good videos, and records why —
 * a bad fetch must never drop a channel from the roster. */
export async function collectOne(c: Channel, fetchChannel: FetchChannel, log: (m: string) => void, fallback?: FetchById): Promise<Channel> {
  log(`  · ${c.name || c.url}`);
  let d = await fetchChannel(c.url);
  let via = 'yt-dlp';
  if (!d?.entries?.length && fallback && c.channel_id) {
    d = await fallback(c.channel_id);
    via = 'rss';
  }
  if (!d) {
    log(`  ! no data for ${c.url}`);
    return { ...c, last_error: nowIso() };
  }
  if (via === 'rss') log(`  · ${c.name || c.url}: yt-dlp came back empty, used the RSS feed`);
  // RSS has no durations: keep the ones we already know
  const known = new Map((c.videos ?? []).map((v) => [v.id, v]));
  const fresh = toVideos(d.entries).map((v) => (v.duration == null && known.get(v.id)?.duration != null
    ? { ...v, duration: known.get(v.id)!.duration } : v));
  return {
    url: c.url,
    channel_id: d.channel_id || c.channel_id,
    name: d.channel || c.name || c.url,
    handle: handleOf(c.url, d) || c.handle,
    added: c.added,
    followers: d.channel_follower_count ?? c.followers ?? null,
    // an empty fetch keeps the last good list; a channel with only old uploads ends up empty
    videos: recent(fresh.length ? fresh : (c.videos ?? [])),
    checked: nowIso(),
  };
}

export const collectAll = (chans: Channel[], fetchChannel: FetchChannel, log: (m: string) => void, fallback?: FetchById) =>
  mapLimit(chans, FETCH_WORKERS, (c) => collectOne(c, fetchChannel, log, fallback));
