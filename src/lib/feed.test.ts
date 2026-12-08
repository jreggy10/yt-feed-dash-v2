import { describe, expect, it } from 'vitest';
import type { FeedData, Video, WatchStatus } from '../types';
import {
  buildChannelViews, countOpen, inDuration, isStale, normaliseChannel, ranked, topicCounts, topPicks,
  viewSignature, type Filters, type Lookups,
} from './feed';
import { fmtDur } from './format';
import { matchingPhrase } from './mutes';

const vid = (id: string, extra: Partial<Video> = {}): Video => ({
  id, title: `title ${id}`, url: `https://youtu.be/${id}`, published: '2026-01-01T00:00:00Z',
  approx: true, duration: 600, views: 1, thumb: '', ...extra,
});

const data: FeedData = {
  generated: '2026-01-01T00:00:00Z',
  channels: [{ name: 'beta', url: 'b' }, { name: 'Alpha', url: 'a' }],
  videos: {
    a: [vid('a1', { score: 1 }), vid('a2', { score: 2.5, topic: 'news' }), vid('a3', { duration: 4000 })],
    b: [
      vid('b1', { topic: 'tutorial' }),
      vid('b2', { topic: 'entertainment', title: 'HOUSE OF THE DRAGON SEASON 3 EPISODE 8 | REACTION', score: 2.2 }),
    ],
  },
};

const ALL: Filters = { search: '', topic: 'all', duration: 'any' };
const lk = (status: Record<string, WatchStatus> = {}, phrases: string[] = []): Lookups => ({
  status: (id) => status[id] ?? 'open',
  hiddenBy: (t) => matchingPhrase(t, phrases),
});

describe('ranked', () => {
  it('orders by score, then newest; unscored last', () => {
    expect(ranked(data.videos.a!).map((v) => v.id)).toEqual(['a2', 'a1', 'a3']);
    expect(ranked([vid('old', { published: '2025-01-01T00:00:00Z' }), vid('new')])[0]!.id).toBe('new');
  });
});

describe('buildChannelViews', () => {
  it('sorts channels by name, case-insensitively', () => {
    expect(buildChannelViews(data, lk(), ALL).map((v) => v.channel.name)).toEqual(['Alpha', 'beta']);
  });
  it('splits open / dismissed (with status) / hidden', () => {
    const [alpha, beta] = buildChannelViews(data, lk({ a2: 'watched', a1: 'skipped' }, ['House of the Dragon']), ALL);
    expect(alpha!.open.map((v) => v.id)).toEqual(['a3']);
    expect(alpha!.dismissed.map((d) => `${d.video.id}:${d.status}`)).toEqual(['a2:watched', 'a1:skipped']);
    expect(beta!.open.map((v) => v.id)).toEqual(['b1']);
    expect(beta!.hidden).toEqual([{ video: data.videos.b![1], phrase: 'House of the Dragon' }]);
  });
  it('a hidden show frees its slot for the next video', () => {
    const before = buildChannelViews(data, lk(), ALL)[1]!.open.map((v) => v.id);
    const after = buildChannelViews(data, lk({}, ['house of the dragon']), ALL)[1]!.open.map((v) => v.id);
    expect(before).toEqual(['b2', 'b1']);
    expect(after).toEqual(['b1']);
  });
  it('applies topic, duration and search filters', () => {
    const ids = (f: Partial<Filters>) => buildChannelViews(data, lk(), { ...ALL, ...f }).flatMap((v) => v.open.map((x) => x.id));
    expect(ids({ topic: 'news' })).toEqual(['a2']);
    expect(ids({ duration: 'long' })).toEqual(['a3']);
    expect(ids({ search: 'BETA' })).toEqual(['b2', 'b1']); // matches channel name
  });
  it('signature changes only when what a group renders changes', () => {
    const a = buildChannelViews(data, lk(), ALL), b = buildChannelViews(data, lk({ b1: 'watched' }), ALL);
    expect(viewSignature(a[0]!)).toBe(viewSignature(b[0]!)); // Alpha untouched
    expect(viewSignature(a[1]!)).not.toBe(viewSignature(b[1]!));
  });
});

describe('topPicks', () => {
  it('flattens channels, keeps score ≥ 2 only, best first, skips hidden', () => {
    expect(topPicks(buildChannelViews(data, lk(), ALL)).map((p) => p.video.id)).toEqual(['a2', 'b2']);
    expect(topPicks(buildChannelViews(data, lk({}, ['house of the dragon']), ALL)).map((p) => p.video.id)).toEqual(['a2']);
  });
});

describe('counts', () => {
  it('counts unseen, unhidden videos', () => {
    expect(countOpen(data, lk({ b1: 'watched' }))).toBe(4);
    expect(countOpen(data, lk({ b1: 'watched' }, ['house of the dragon']))).toBe(3);
  });
  it('topic chips count only open videos, in display order', () => {
    expect([...topicCounts(data, lk({ b1: 'watched' }))]).toEqual([['tutorial', 0], ['news', 1], ['entertainment', 1]]);
  });
});

describe('helpers', () => {
  it('buckets durations; unknown length only matches "any"', () => {
    expect(inDuration(vid('x', { duration: 600 }), 'short')).toBe(true);
    expect(inDuration(vid('x', { duration: 1800 }), 'mid')).toBe(true);
    expect(inDuration(vid('x', { duration: 3700 }), 'long')).toBe(true);
    expect(inDuration(vid('x', { duration: null }), 'short')).toBe(false);
    expect(inDuration(vid('x', { duration: null }), 'any')).toBe(true);
  });
  it('flags stale data after 3h', () => {
    const t = Date.parse('2026-01-01T00:00:00Z');
    expect(isStale('2026-01-01T00:00:00Z', t + 2 * 3600e3)).toBe(false);
    expect(isStale('2026-01-01T00:00:00Z', t + 4 * 3600e3)).toBe(true);
  });
  it('normalises pasted channels', () => {
    expect(normaliseChannel('@foo')).toBe('https://www.youtube.com/@foo');
    expect(normaliseChannel('foo')).toBe('https://www.youtube.com/@foo');
    expect(normaliseChannel(' https://www.youtube.com/@x ')).toBe('https://www.youtube.com/@x');
  });
  it('formats durations', () => {
    expect(fmtDur(65)).toBe('1:05');
    expect(fmtDur(3725)).toBe('1:02:05');
  });
});
