// Fallback when yt-dlp gets nothing (YouTube sometimes bot-checks datacenter IPs such
// as GitHub's runners): the channel's public Atom feed. It needs the channel id, has
// the 15 newest uploads and view counts, but no durations — those are carried over
// from the cache for videos we've seen before.
import type { YtdlpChannel } from './ytdlp';

const decode = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
  .replace(/&amp;/g, '&');

const tag = (xml: string, name: string) => {
  const m = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return m ? decode(m[1]!.trim()) : undefined;
};

export function parseFeed(xml: string): YtdlpChannel | null {
  const entries = xml.split('<entry>').slice(1).map((e) => {
    const published = tag(e, 'published');
    const views = /<media:statistics[^>]*views="(\d+)"/.exec(e)?.[1];
    const entry = {
      id: tag(e, 'yt:videoId'),
      title: tag(e, 'title'),
      timestamp: published ? Math.floor(Date.parse(published) / 1000) : undefined,
      view_count: views ? Number(views) : undefined,
    };
    // the /videos tab yt-dlp reads has no Shorts; keep the fallback the same
    const isShort = /<link[^>]*href="[^"]*\/shorts\//.test(e);
    return isShort ? { id: undefined } : entry;
  }).filter((e) => e.id);
  const head = xml.split('<entry>')[0] ?? '';
  const channel = tag(head, 'title') ?? tag(head.split('<author>')[1] ?? '', 'name');
  const channel_id = tag(head, 'yt:channelId');
  if (!channel && !entries.length) return null;
  return { channel, channel_id: channel_id ? (channel_id.startsWith('UC') ? channel_id : `UC${channel_id}`) : undefined, entries };
}

export async function fetchRss(channelId: string, fetchImpl: typeof fetch = fetch): Promise<YtdlpChannel | null> {
  try {
    const r = await fetchImpl(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channelId)}`, {
      signal: AbortSignal.timeout(20_000),
    });
    return r.ok ? parseFeed(await r.text()) : null;
  } catch {
    return null;
  }
}
