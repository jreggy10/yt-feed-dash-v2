import type { FeedData } from '../types';

/** On Vercel the feed comes from /api/feed (edge-cached 5 min); `bun dev` has no API
 * routes, so it reads public/data/videos.json. `force` bypasses every cache. */
export async function loadFeed(force: boolean, now = Date.now()): Promise<FeedData> {
  const base = import.meta.env.DEV ? 'data/videos.json' : '/api/feed';
  const url = force ? `${base}?t=${now}` : base;
  const r = await fetch(url, { cache: force ? 'no-store' : 'default' });
  if (!r.ok) {
    const why = await r.json().then((j: { error?: string }) => j.error, () => undefined).catch(() => undefined);
    throw new Error(`${base} → HTTP ${r.status}${why ? ` (${why})` : ''}`);
  }
  const d = (await r.json()) as Partial<FeedData>;
  return { generated: d.generated ?? '', channels: d.channels ?? [], videos: d.videos ?? {} };
}
