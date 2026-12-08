// GET /api/feed — the videos.json the collector stored in Redis. Cached at the edge
// for 5 minutes (the collector runs hourly); ?t=<anything> from "Refresh" bypasses it.
import { getKV } from '../server/kv.js';

export const FEED_KEY = 'feed';

export async function GET(req: Request): Promise<Response> {
  const kv = getKV();
  if (!kv) return Response.json({ error: 'storage not configured' }, { status: 503 });
  const feed = await kv.get(FEED_KEY);
  if (!feed) return Response.json({ error: 'no feed yet — run the refresh workflow once' }, { status: 404 });
  const fresh = new URL(req.url).searchParams.has('t');
  return new Response(feed, {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'Cache-Control': fresh ? 'no-store' : 'public, max-age=60, s-maxage=300, stale-while-revalidate=3600',
    },
  });
}
