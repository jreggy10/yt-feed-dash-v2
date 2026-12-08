// Fetch a channel's newest uploads with yt-dlp (no API key: YouTube's own feeds).
import { execFile } from 'node:child_process';
import type { Video } from '../src/types';
import { KEEP_PER_CHANNEL, YTDLP_TIMEOUT_MS } from './config';

export interface YtdlpEntry {
  id?: string;
  title?: string;
  url?: string;
  timestamp?: number;
  release_timestamp?: number;
  duration?: number;
  view_count?: number;
}

export interface YtdlpChannel {
  channel?: string;
  channel_id?: string;
  channel_url?: string;
  channel_follower_count?: number;
  entries?: YtdlpEntry[];
}

export type FetchChannel = (url: string, count?: number) => Promise<YtdlpChannel | null>;

/** Runs yt-dlp; resolves null on timeout, non-JSON output or a missing channel. */
export function ytdlpFetcher(bin: string): FetchChannel {
  return (url, count = KEEP_PER_CHANNEL) => new Promise((resolve) => {
    const tab = /\/(videos|streams|shorts)$/.test(url) ? url : `${url}/videos`;
    execFile(bin, [
      '--flat-playlist', '--playlist-end', String(count), '--dump-single-json', '--no-warnings',
      '--ignore-errors', '--extractor-args', 'youtubetab:approximate_date', tab,
    ], { timeout: YTDLP_TIMEOUT_MS, maxBuffer: 32 * 1024 * 1024 }, (_err, stdout, stderr) => {
      // depending on the yt-dlp version the JSON lands on either stream
      for (const out of [stdout, stderr]) {
        const s = (out ?? '').trim();
        if (!s.startsWith('{')) continue;
        try { return resolve(JSON.parse(s) as YtdlpChannel); } catch { /* try the other stream */ }
      }
      resolve(null);
    });
  });
}

export function toVideos(entries: YtdlpEntry[] = []): Video[] {
  return entries.flatMap((e) => {
    if (!e.id) return [];
    const ts = e.timestamp ?? e.release_timestamp;
    return [{
      id: e.id,
      title: e.title ?? '',
      url: e.url ?? `https://www.youtube.com/watch?v=${e.id}`,
      published: ts ? new Date(ts * 1000).toISOString().replace(/\.\d{3}Z$/, '+00:00') : null,
      approx: !!ts, // dates come from YouTube's coarse feed: day resolution
      duration: e.duration ?? null,
      views: e.view_count ?? null,
      thumb: `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
    }];
  });
}

/** Prefer the /@handle in the roster URL, then the one in yt-dlp's channel_url. */
export function handleOf(url: string, d: YtdlpChannel): string {
  const m = /\/@([\w.-]+)/.exec(url) ?? /\/@([\w.-]+)/.exec(d.channel_url ?? '');
  return m ? `@${m[1]}` : '';
}
