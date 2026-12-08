// Which videos fill which slots. Pure functions over the feed + sync state.
import { TOPICS, type Channel, type FeedData, type Topic, type Video, type WatchStatus } from '../types';

export const MAX_PER_CHANNEL = 3;
export const PICK_THRESHOLD = 2.0;
export const PROMO_THRESHOLD = 0.7;
/** the collector runs hourly; 3h without a refresh means it is stuck */
export const STALE_MS = 3 * 3600 * 1000;

export const TOPIC_LABEL: Record<Topic, string> = {
  tutorial: 'Tutorial', news: 'News', interview: 'Interview',
  demo: 'Demo', entertainment: 'Entertainment', other: 'Other',
};

export const DURATIONS = ['any', 'short', 'mid', 'long'] as const;
export type Duration = (typeof DURATIONS)[number];
export const DURATION_LABEL: Record<Duration, string> = {
  any: 'Any length', short: '< 20 min', mid: '20–60 min', long: '60 min +',
};

export type View = 'channels' | 'picks';

export interface Filters {
  search: string;
  topic: Topic | 'all';
  duration: Duration;
}

/** What the page needs to know about each video id. */
export interface Lookups {
  status: (id: string) => WatchStatus;
  /** the hidden-show phrase that hides this title, or null */
  hiddenBy: (title: string) => string | null;
}

const scoreOf = (v: Video) => (typeof v.score === 'number' ? v.score : -1);
const timeOf = (v: Video) => (v.published ? Date.parse(v.published) : 0);
const byRank = (a: Video, b: Video) => scoreOf(b) - scoreOf(a) || timeOf(b) - timeOf(a);

/** Jev's score decides the slots; newest breaks ties (and is the whole order when unscored). */
export const ranked = (videos: Video[]): Video[] => videos.toSorted(byRank);

export function inDuration(v: Video, d: Duration): boolean {
  if (d === 'any') return true;
  if (v.duration == null) return false;
  const min = v.duration / 60;
  return d === 'short' ? min < 20 : d === 'mid' ? min >= 20 && min <= 60 : min > 60;
}

export function matches(v: Video, ch: Channel, f: Filters): boolean {
  // unjudged videos match no topic
  if (f.topic !== 'all' && v.topic !== f.topic) return false;
  if (!inDuration(v, f.duration)) return false;
  if (!f.search) return true;
  const q = f.search.toLowerCase();
  return v.title.toLowerCase().includes(q) || ch.name.toLowerCase().includes(q);
}

export interface Dismissed {
  video: Video;
  status: 'watched' | 'skipped';
}

export interface ChannelView {
  channel: Channel;
  /** unseen, not hidden, passing the filters — best first */
  open: Video[];
  /** watched or dismissed, passing the filters */
  dismissed: Dismissed[];
  /** hidden by a show phrase, passing the filters */
  hidden: { video: Video; phrase: string }[];
}

export function buildChannelViews(data: FeedData, lk: Lookups, f: Filters): ChannelView[] {
  return data.channels
    .map((channel) => {
      const view: ChannelView = { channel, open: [], dismissed: [], hidden: [] };
      for (const v of ranked(data.videos[channel.url] ?? [])) {
        if (!matches(v, channel, f)) continue;
        const st = lk.status(v.id);
        if (st !== 'open') { view.dismissed.push({ video: v, status: st }); continue; }
        const phrase = lk.hiddenBy(v.title);
        if (phrase) view.hidden.push({ video: v, phrase });
        else view.open.push(v);
      }
      return view;
    })
    // stable order: checking a video off must never reorder the groups
    .sort((a, b) => a.channel.name.localeCompare(b.channel.name, undefined, { sensitivity: 'base' }));
}

/** A signature of everything a ChannelGroup renders, for reusing unchanged views. */
export const viewSignature = (v: ChannelView) =>
  [v.open.map((x) => x.id).join(','), v.dismissed.map((d) => d.video.id + d.status).join(','),
    v.hidden.map((h) => h.video.id).join(',')].join('|');

export interface Pick {
  video: Video;
  channel: Channel;
}

/** Unseen, unhidden videos scoring ≥ PICK_THRESHOLD across all channels, best first. */
export function topPicks(views: ChannelView[]): Pick[] {
  return views
    .flatMap((v) => v.open.filter((x) => scoreOf(x) >= PICK_THRESHOLD).map((video) => ({ video, channel: v.channel })))
    .sort((a, b) => byRank(a.video, b.video));
}

/** Unseen, unhidden videos across all channels, ignoring filters (the header count). */
export function countOpen(data: FeedData, lk: Lookups): number {
  let n = 0;
  for (const vids of Object.values(data.videos)) {
    for (const v of vids) if (lk.status(v.id) === 'open' && !lk.hiddenBy(v.title)) n++;
  }
  return n;
}

/** Topic -> how many unseen videos it has, for the chips. Only topics present. */
export function topicCounts(data: FeedData, lk: Lookups): Map<Topic, number> {
  const counts = new Map<Topic, number>();
  for (const vids of Object.values(data.videos)) {
    for (const v of vids) {
      if (!v.topic) continue;
      const open = lk.status(v.id) === 'open' && !lk.hiddenBy(v.title);
      counts.set(v.topic, (counts.get(v.topic) ?? 0) + (open ? 1 : 0));
    }
  }
  return new Map(TOPICS.filter((t) => counts.has(t)).map((t) => [t, counts.get(t)!]));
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

/** Thumbnails: mqdefault is native 16:9 at 320px (no letterbox bars) and about 40%
 * the bytes of hqdefault; hqdefault serves high-density screens. */
export const thumbSrc = (id: string) => ({
  src: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
  srcSet: `https://i.ytimg.com/vi/${id}/mqdefault.jpg 320w, https://i.ytimg.com/vi/${id}/hqdefault.jpg 480w`,
});
