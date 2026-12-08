// @vitest-environment node
import { mkdtemp, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canonicalChannel } from './channels';
import { config } from './config';
import { judgeAll, judgeOne, type Judge } from './judge';
import { main } from './main';
import { processRequests } from './requests';
import { loadRoster, saveRoster, type Channel } from './roster';
import { collectOne, recent } from './collect';
import { parseFeed } from './rss';
import { FEED, fileState, kvState } from './state';
import { toVideos, type YtdlpChannel } from './ytdlp';
import type { RequestsApi } from './requests';
import { memoryKV } from '../server/kv';
import { listRecords, putRecord } from '../server/logs';
import { FEED_KEY } from '../api/feed';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'ytdash-'));
  process.env.YTDASH_HOME = join(dir, 'state');
  process.env.YTDASH_SITE = join(dir, 'site');
  process.env.YTDASH_ROSTER = join(dir, 'channels.json');
  process.env.YTDASH_ENV_FILE = join(dir, 'no.env');
  delete process.env.TYPESAFE_API_KEY; delete process.env.OPENROUTER_API_KEY;
  await mkdir(join(dir, 'state'), { recursive: true });
});

const FIXED_TS = Math.floor(Date.now() / 1000); // one upload time for every fake fetch in this file
const ytChannel = (name: string, ids: string[], ts = FIXED_TS): YtdlpChannel => ({
  channel: name, channel_id: `UC${name}`, channel_follower_count: 1000,
  entries: ids.map((id) => ({ id, title: `${name} video ${id}`, timestamp: ts, duration: 600, view_count: 5 })),
});

describe('canonicalChannel', () => {
  it.each([
    ['@foo', 'https://www.youtube.com/@foo'],
    ['https://m.youtube.com/@ nick ?si=track', 'https://www.youtube.com/@nick'],
    ['youtube.com/@Fireship/videos', 'https://www.youtube.com/@Fireship'],
    ['https://www.youtube.com/channel/UCabc123', 'https://www.youtube.com/channel/UCabc123'],
    ['fireship', 'https://www.youtube.com/@fireship'],
  ])('%s → %s', (raw, url) => expect(canonicalChannel(raw)).toBe(url));
  it.each([
    'https://evil.example.com/@foo', 'https://www.youtube.com/watch?v=abc', 'https://www.youtube.com/playlist?list=x', '', 'a',
  ])('rejects %s', (raw) => expect(canonicalChannel(raw)).toBeNull());
});

describe('toVideos', () => {
  it('maps yt-dlp entries and skips ones without an id', () => {
    const v = toVideos([{ id: 'x', title: 't', timestamp: 1765000000, duration: 61 }, { title: 'no id' }]);
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ id: 'x', url: 'https://www.youtube.com/watch?v=x', approx: true, duration: 61, views: null });
    expect(v[0]!.published).toMatch(/\+00:00$/);
  });
});

describe('judge', () => {
  const j: Judge = { endpoint: 'https://jev.test', key: 'k', model: 'm' };
  const reply = (answers: object, status = 200) => new Response(JSON.stringify({ answers }), { status });

  it('keeps a score of 0 (v1 turned it into -1) and defaults unknown topics', async () => {
    const f = vi.fn(async () => reply({ worth: { score: 0 }, topic: { choice: 'bogus' } }));
    const v = await judgeOne(j, 'ch', { id: 'x', title: 't', duration: 1, views: 1 }, f as unknown as typeof fetch);
    expect(v.score).toBe(0);
    expect(v.topic).toBe('other');
  });
  it('retries a 503, then succeeds', async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(reply({ worth: { score: 2.5 } }));
    const v = await judgeOne(j, 'ch', { id: 'x', title: 't', duration: 1, views: 1 }, f as unknown as typeof fetch, 1);
    expect(v.score).toBe(2.5);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('reuses cached verdicts and only judges new or retitled videos', async () => {
    const cfg = config();
    const st = fileState(cfg);
    await st.put('scores', { a: { title: 'same', score: 1, topic: 'news', promo: 0 }, b: { title: 'old title', score: 1, topic: 'news', promo: 0 } });
    const chans: Channel[] = [{ url: 'u', name: 'n', videos: toVideos([{ id: 'a', title: 'same' }, { id: 'b', title: 'new title' }]) }];
    const f = vi.fn(async () => reply({ worth: { score: 3 }, topic: { choice: 'demo' } }));
    await judgeAll(cfg, st, chans, { log: () => {}, fetchImpl: f as unknown as typeof fetch, judge: j });
    expect(f).toHaveBeenCalledTimes(1);
    expect(chans[0]!.videos!.map((v) => v.score)).toEqual([1, 3]);
  });
});

describe('roster + cache', () => {
  it('keeps videos out of the roster and does not rewrite an unchanged roster', async () => {
    const cfg = config();
    const st = fileState(cfg);
    const chans: Channel[] = [{ url: 'https://www.youtube.com/@b', name: 'beta', added: '2026-01-01', followers: 5, videos: toVideos([{ id: 'x' }]) }];
    expect((await saveRoster(cfg, st, chans)).rosterChanged).toBe(true);
    expect(JSON.parse(await readFile(cfg.roster, 'utf8'))).toEqual([{ url: 'https://www.youtube.com/@b', name: 'beta', added: '2026-01-01' }]);
    const mtime = (await stat(cfg.roster)).mtimeMs;
    chans[0]!.followers = 6; // only volatile data changed
    expect((await saveRoster(cfg, st, chans)).rosterChanged).toBe(false);
    expect((await stat(cfg.roster)).mtimeMs).toBe(mtime);
    expect((await loadRoster(cfg, st))[0]).toMatchObject({ name: 'beta', followers: 6, videos: [{ id: 'x' }] });
  });
});

describe('rss fallback', () => {
  const RECENT = new Date(Date.now() - 86_400_000).toISOString().replace(/\.\d{3}Z$/, '+00:00');
  const xml = `<?xml version="1.0"?><feed xmlns:yt="x" xmlns:media="y">
 <yt:channelId>abc123</yt:channelId><title>Tom &amp; Jerry</title>
 <entry><yt:videoId>v1</yt:videoId><title>It&#39;s &quot;here&quot;</title>
  <link rel="alternate" href="https://www.youtube.com/watch?v=v1"/>
  <published>${RECENT}</published><media:statistics views="42"/></entry>
 <entry><yt:videoId>s1</yt:videoId><title>a short</title>
  <link rel="alternate" href="https://www.youtube.com/shorts/s1"/><published>2026-12-02T10:00:00+00:00</published></entry>
</feed>`;
  it('parses entries, decodes entities and drops Shorts', () => {
    const d = parseFeed(xml)!;
    expect(d).toMatchObject({ channel: 'Tom & Jerry', channel_id: 'UCabc123' });
    expect(d.entries).toEqual([{ id: 'v1', title: 'It\'s "here"', timestamp: Date.parse(RECENT) / 1000, view_count: 42 }]);
  });
  it('is used when yt-dlp comes back empty, keeping known durations', async () => {
    const c: Channel = { url: 'https://www.youtube.com/@t', channel_id: 'UCabc123', name: 'T', videos: toVideos([{ id: 'v1', duration: 300 }]) };
    const got = await collectOne(c, async () => null, () => {}, async () => parseFeed(xml));
    expect(got.last_error).toBeUndefined();
    expect(got.videos).toMatchObject([{ id: 'v1', duration: 300, views: 42 }]);
  });
});

describe('max age', () => {
  it('drops videos older than 30 days but keeps undated ones', () => {
    const day = 86_400_000, now = Date.parse('2026-12-07T00:00:00Z');
    const v = (id: string, ago: number | null) => ({ ...toVideos([{ id }])[0]!, published: ago == null ? null : new Date(now - ago * day).toISOString() });
    expect(recent([v('new', 2), v('old', 45), v('undated', null)], now).map((x) => x.id)).toEqual(['new', 'undated']);
  });
});

describe('state in redis', () => {
  it('namespaces collector state and keeps the feed at the key api/feed.ts serves', async () => {
    const kv = memoryKV();
    const st = kvState(kv);
    await st.put('cache', { a: 1 });
    await st.put(FEED, { generated: 'x' });
    expect(await kv.get('collector:cache')).toBe('{"a":1}');
    expect(JSON.parse((await kv.get(FEED_KEY))!)).toEqual({ generated: 'x' });
    expect(await st.get('missing', 7)).toBe(7);
  });
});

describe('channel requests', () => {
  function fakeApi(urls: string[]) {
    const inserted: { url: string; status: string; note?: string }[] = [];
    const api: RequestsApi = {
      list: async () => urls.map((url, i) => ({ createdAt: `2026-01-01T00:00:0${i}Z`, data: { url, status: 'queued' } })),
      answer: async (body) => { inserted.push(body); },
    };
    return { api, inserted };
  }
  const exists = async (url: string) => (url.includes('ghost') ? null : ytChannel(url.split('@')[1]!, []));

  it('adds real channels, answers duplicates and junk, and leaves the roster to grow', async () => {
    const { api, inserted } = fakeApi(['@newone', 'https://www.youtube.com/@Have', 'https://evil.example.com/x', '@ghost123']);
    const chans: Channel[] = [{ url: 'https://www.youtube.com/@have', name: 'Have' }];
    const out = await processRequests(api, chans, exists, '2026-12-07', () => {});
    expect(out.map((o) => `${o.status}:${o.note}`)).toEqual([
      'added:newone', 'added:already in your feed', 'failed:not a YouTube channel link', 'failed:YouTube found no channel there',
    ]);
    expect(inserted.map((r) => r.url)).toEqual(['@newone', 'https://www.youtube.com/@Have', 'https://evil.example.com/x', '@ghost123']);
    expect(chans.map((c) => c.url)).toEqual(['https://www.youtube.com/@have', 'https://www.youtube.com/@newone']);
  });
  it('accepts at most 5 new channels per run; the rest stay queued', async () => {
    const { api, inserted } = fakeApi(['@aaa1', '@aaa2', '@aaa3', '@aaa4', '@aaa5', '@aaa6', '@aaa7']);
    const chans: Channel[] = [];
    await processRequests(api, chans, exists, 'd', () => {});
    expect(chans).toHaveLength(5);
    expect(inserted).toHaveLength(5);
  });
});

describe('main (end to end, fake YouTube)', () => {
  const roster = [
    { url: 'https://www.youtube.com/@good', added: '2026-01-01' },
    { url: 'https://www.youtube.com/@broken', added: '2026-01-02' },
  ];
  const fetchChannel = async (url: string) => (url.includes('broken') ? null : ytChannel('Good', ['v1', 'v2']));

  it('locally: refreshes, keeps a failing channel, and writes the feed and state to files', async () => {
    const cfg = config();
    await writeFile(cfg.roster, JSON.stringify(roster));
    const lines: string[] = [];
    expect(await main(['--no-judge'], { kv: null, fetchChannel, fetchById: async () => null, out: (l) => lines.push(l) })).toBe(0);
    const feed = JSON.parse(await readFile(cfg.output, 'utf8'));
    expect(feed.channels.map((c: { name: string }) => c.name)).toEqual(['https://www.youtube.com/@broken', 'Good']);
    expect(feed.videos['https://www.youtube.com/@good']).toHaveLength(2);
    const after = await loadRoster(cfg, fileState(cfg));
    expect(after.find((c) => c.url.includes('broken'))!.last_error).toBeTruthy();
    expect(after.find((c) => c.url.includes('good'))!.added).toBe('2026-01-01');
    expect(lines.at(-1)).toMatch(/1 channel\(s\) failed · roster changed/);
  });

  it('on CI: feed, cache and request answers go to Redis; the roster file gets the new channel', async () => {
    const cfg = config();
    await writeFile(cfg.roster, JSON.stringify(roster));
    const kv = memoryKV();
    await putRecord(kv, 'requests', { url: '@newone', status: 'queued' }, new Date('2026-01-01'));
    const fetch2 = async (url: string, n?: number) => (url.includes('newone') ? ytChannel('New One', n === 1 ? [] : ['n1']) : fetchChannel(url));
    expect(await main(['--no-judge'], { kv, fetchChannel: fetch2, fetchById: async () => null, out: () => {} })).toBe(0);
    const feed = JSON.parse((await kv.get(FEED_KEY))!);
    expect(feed.channels).toHaveLength(3);
    expect(await kv.get('collector:cache')).toContain('n1');
    const answers = await listRecords(kv, 'requests');
    expect(answers.map((r) => r.data)).toEqual([{ url: '@newone', status: 'added', note: 'New One', device: 'collector' }]);
    expect(JSON.parse(await readFile(cfg.roster, 'utf8')).map((c: { url: string }) => c.url)).toContain('https://www.youtube.com/@newone');
  });

  it('fails the run when every channel fails (YouTube blocking the runner)', async () => {
    const cfg = config();
    await writeFile(cfg.roster, JSON.stringify(roster));
    expect(await main(['--no-judge'], { kv: null, fetchChannel: async () => null, fetchById: async () => null, out: () => {} })).toBe(1);
  });
});
