import { describe, expect, it } from 'vitest';
import type { FeedData, Video } from '../types';
import { buildChannelViews, countOpen, isStale, normaliseChannel, presentTopics, ranked } from './feed';
import { fmtDur } from './format';

const vid = (id: string, extra: Partial<Video> = {}): Video => ({
  id, title: `title ${id}`, url: `https://youtu.be/${id}`, published: '2026-01-01T00:00:00Z',
  approx: true, duration: 60, views: 1, thumb: '', ...extra,
});

const data: FeedData = {
  generated: '2026-01-01T00:00:00Z',
  channels: [{ name: 'beta', url: 'b' }, { name: 'Alpha', url: 'a' }],
  videos: {
    a: [vid('a1', { score: 1 }), vid('a2', { score: 2.5, topic: 'news' }), vid('a3')],
    b: [vid('b1', { topic: 'tutorial' })],
  },
};
const none = () => false;

describe('ranked', () => {
  it('orders by score, then newest; unscored last', () => {
    expect(ranked(data.videos.a!).map((v) => v.id)).toEqual(['a2', 'a1', 'a3']);
    const byDate = ranked([vid('old', { published: '2025-01-01T00:00:00Z' }), vid('new')]);
    expect(byDate[0]!.id).toBe('new');
  });
});

describe('buildChannelViews', () => {
  it('sorts channels by name, case-insensitively', () => {
    expect(buildChannelViews(data, none, { search: '', topic: 'all' }).map((v) => v.channel.name)).toEqual(['Alpha', 'beta']);
  });
  it('splits open and dismissed, so "hide dismissed: off" can show both', () => {
    const [alpha] = buildChannelViews(data, (id) => id === 'a2', { search: '', topic: 'all' });
    expect(alpha!.open.map((v) => v.id)).toEqual(['a1', 'a3']);
    expect(alpha!.dismissed.map((v) => v.id)).toEqual(['a2']);
  });
  it('applies topic and search filters', () => {
    const t = buildChannelViews(data, none, { search: '', topic: 'news' });
    expect(t.flatMap((v) => v.open.map((x) => x.id))).toEqual(['a2']);
    const s = buildChannelViews(data, none, { search: 'BETA', topic: 'all' }); // matches channel name
    expect(s.flatMap((v) => v.open.map((x) => x.id))).toEqual(['b1']);
  });
});

describe('helpers', () => {
  it('counts unseen videos', () => expect(countOpen(data, (id) => id === 'b1')).toBe(3));
  it('lists topics in display order', () => expect(presentTopics(data)).toEqual(['tutorial', 'news']));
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
    expect(fmtDur(0)).toBe('0:00');
  });
});
