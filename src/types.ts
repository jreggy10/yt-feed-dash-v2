// The data/videos.json contract. The collector writes it; the page reads it.
// Keep this file free of browser or Node imports so both sides can share it.

export const TOPICS = ['tutorial', 'news', 'interview', 'demo', 'entertainment', 'other'] as const;
export type Topic = (typeof TOPICS)[number];

export interface Video {
  id: string;
  title: string;
  url: string;
  /** ISO timestamp, or null when YouTube gave no date */
  published: string | null;
  /** true when `published` only has day resolution */
  approx: boolean;
  duration: number | null;
  views: number | null;
  thumb: string;
  /** Jev "worth watching" 0–3; -1 or absent when unscored */
  score?: number | null;
  topic?: Topic | null;
  /** Jev "how promotional" 0–1 */
  promo?: number | null;
}

export interface Channel {
  name: string;
  url: string;
  channel_id?: string | null;
  handle?: string | null;
  followers?: number | null;
}

export interface FeedData {
  /** ISO timestamp of the collector run that wrote this file */
  generated: string;
  channels: Channel[];
  /** channel url -> its newest videos */
  videos: Record<string, Video[]>;
}

/** What a video is to you. 'open' means neither watched nor dismissed. */
export type WatchStatus = 'watched' | 'skipped' | 'open';

/** One row of the here.now Site Data `watches` collection (append-only). */
export interface WatchRecord {
  id?: string;
  createdAt?: string;
  data?: {
    video_id?: string;
    /** legacy field from before `state` existed */
    watched?: boolean;
    state?: string;
    title?: string;
    channel?: string;
    device?: string;
  };
}
