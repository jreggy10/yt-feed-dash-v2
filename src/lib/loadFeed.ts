import type { FeedData } from '../types';

/** Fetch data/videos.json. The URL is bucketed to 5 minutes so the CDN can still
 * cache it while a republish shows up quickly; `force` bypasses all caches. */
export async function loadFeed(force: boolean, now = Date.now()): Promise<FeedData> {
  const bucket = Math.floor(now / 300_000);
  const url = `data/videos.json?b=${bucket}${force ? `&t=${now}` : ''}`;
  const r = await fetch(url, { cache: force ? 'no-store' : 'default' });
  if (!r.ok) throw new Error(`data/videos.json → HTTP ${r.status}`);
  const d = (await r.json()) as Partial<FeedData>;
  return { generated: d.generated ?? '', channels: d.channels ?? [], videos: d.videos ?? {} };
}
