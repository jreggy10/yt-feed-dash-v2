// Which videos fill which slots. Pure functions over the feed + sync state.
import { TOPICS, type Channel, type FeedData, type Topic, type Video } from '../types';

export const MAX_PER_CHANNEL = 3;
export const PICK_THRESHOLD = 2.0;
/** the collector runs hourly; 3h without a refresh means it is stuck */
export const STALE_MS = 3 * 3600 * 1000;

export const TOPIC_LABEL: Record<Topic, string> = {
  tutorial: 'Tutorial', news: 'News', interview: 'Interview',
  demo: 'Demo', entertainment: 'Entertainment', other: 'Other',
};

export interface Filters {
  search: string;
  topic: Topic | 'all';
}

const scoreOf = (v: Video) => (typeof v.score === 'number' ? v.score : -1);
const timeOf = (v: Video) => (v.published ? Date.parse(v.published) : 0);

/** Jev's score decides the slots; newest breaks ties (and is the whole order when unscored). */
export function ranked(videos: Video[]): Video[] {
  return videos.toSorted((a, b) => scoreOf(b) - scoreOf(a) || timeOf(b) - timeOf(a));
}

export function matches(v: Video, ch: Channel, f: Filters): boolean {
  // unjudged videos match no topic
  if (f.topic !== 'all' && v.topic !== f.topic) return false;
  if (!f.search) return true;
  const q = f.search.toLowerCase();
  return v.title.toLowerCase().includes(q) || ch.name.toLowerCase().includes(q);
}

export interface ChannelView {
  channel: Channel;
  /** unseen videos passing the filters, best first */
  open: Video[];
  /** watched or dismissed videos passing the filters, best first */
  dismissed: Video[];
}

export function buildChannelViews(
  data: FeedData,
  isDismissed: (id: string) => boolean,
  f: Filters,
): ChannelView[] {
  return data.channels
    .map((channel) => {
      const open: Video[] = [];
      const dismissed: Video[] = [];
      for (const v of ranked(data.videos[channel.url] ?? [])) {
        if (!matches(v, channel, f)) continue;
        (isDismissed(v.id) ? dismissed : open).push(v);
      }
      return { channel, open, dismissed };
    })
    // stable order: checking a video off must never reorder the groups
    .sort((a, b) => a.channel.name.localeCompare(b.channel.name, undefined, { sensitivity: 'base' }));
}

/** Unseen videos across all channels, ignoring filters (the header count). */
export function countOpen(data: FeedData, isDismissed: (id: string) => boolean): number {
  let n = 0;
  for (const vids of Object.values(data.videos)) for (const v of vids) if (!isDismissed(v.id)) n++;
  return n;
}

/** Topics the judge has produced so far, in display order. */
export function presentTopics(data: FeedData): Topic[] {
  const seen = new Set<string>();
  for (const vids of Object.values(data.videos)) for (const v of vids) if (v.topic) seen.add(v.topic);
  return TOPICS.filter((t) => seen.has(t));
}

export interface VideoRef {
  video: Video;
  channel: Channel;
}

/** video id -> its video and channel, for history rows and push metadata. */
export function indexVideos(data: FeedData): Map<string, VideoRef> {
  const byUrl = new Map(data.channels.map((c) => [c.url, c]));
  const out = new Map<string, VideoRef>();
  for (const [url, vids] of Object.entries(data.videos)) {
    const channel = byUrl.get(url) ?? { name: '', url };
    for (const video of vids) out.set(video.id, { video, channel });
  }
  return out;
}

export function isStale(generated: string | undefined, now = Date.now()): boolean {
  return !!generated && now - Date.parse(generated) > STALE_MS;
}

/** Normalise a pasted channel link / @handle into a channel URL. */
export function normaliseChannel(input: string): string {
  const v = input.trim();
  if (!v) return '';
  if (v.startsWith('@')) return `https://www.youtube.com/${v}`;
  if (/^https?:/.test(v)) return v;
  return `https://www.youtube.com/@${v.replace(/^\/+/, '')}`;
}
