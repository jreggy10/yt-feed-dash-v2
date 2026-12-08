// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { memoryKV, setKV } from './kv';
import { checkAuth } from './auth';
import { sanitize } from './logs';
import * as logs from '../api/logs';
import * as feed from '../api/feed';
import * as auth from '../api/auth';

const PASS = 'correct horse battery staple';
const req = (path: string, init: RequestInit & { pass?: string } = {}) => {
  const headers = new Headers(init.headers);
  if (init.pass) headers.set('Authorization', `Bearer ${init.pass}`);
  return new Request(`https://feed.test${path}`, { ...init, headers });
};
const post = (c: string, body: unknown, pass = PASS) =>
  logs.POST(req(`/api/logs?c=${c}`, { method: 'POST', body: JSON.stringify(body), pass }));

let kv: ReturnType<typeof memoryKV>;
beforeEach(() => { kv = memoryKV(); setKV(kv); process.env.YTFEED_PASSPHRASE = PASS; });
afterEach(() => { setKV(null); delete process.env.YTFEED_PASSPHRASE; });

describe('auth', () => {
  it('accepts only the exact passphrase, and says when none is configured', () => {
    expect(checkAuth(req('/', { pass: PASS }))).toBe('ok');
    expect(checkAuth(req('/', { pass: `${PASS}x` }))).toBe('denied');
    expect(checkAuth(req('/'))).toBe('denied');
    expect(checkAuth(req('/', { pass: PASS }), '')).toBe('unconfigured');
  });
  it('POST /api/auth → 204 / 401 / 503', async () => {
    expect(auth.POST(req('/api/auth', { method: 'POST', pass: PASS })).status).toBe(204);
    expect(auth.POST(req('/api/auth', { method: 'POST', pass: 'nope' })).status).toBe(401);
    delete process.env.YTFEED_PASSPHRASE;
    expect(auth.POST(req('/api/auth', { method: 'POST', pass: PASS })).status).toBe(503);
  });
});

describe('/api/logs', () => {
  it('keeps the newest record per key and reads it back', async () => {
    expect((await post('watches', { video_id: 'v1', watched: true, state: 'watched' })).status).toBe(201);
    expect((await post('watches', { video_id: 'v1', watched: false, state: 'open', extra: 'dropped' })).status).toBe(201);
    const r = await logs.GET(req('/api/logs?c=watches'));
    expect(r.headers.get('cache-control')).toBe('no-store');
    const { records } = await r.json();
    expect(records).toHaveLength(1);
    expect(records[0].data).toEqual({ video_id: 'v1', watched: false, state: 'open' });
  });
  it('rejects writes without the passphrase and leaves storage untouched', async () => {
    expect((await post('watches', { video_id: 'v1' }, 'wrong')).status).toBe(401);
    expect(kv.dump().size).toBe(0);
  });
  it('rejects unknown collections and bad records', async () => {
    expect((await logs.GET(req('/api/logs?c=secrets'))).status).toBe(400);
    expect((await logs.GET(req('/api/logs?c=__proto__'))).status).toBe(400);
    expect((await post('watches', { watched: true })).status).toBe(400);
    expect((await post('watches', { video_id: 'v', state: 'deleted' })).status).toBe(400);
    expect((await logs.POST(req('/api/logs?c=watches', { method: 'POST', body: '{not json', pass: PASS }))).status).toBe(400);
  });
  it('a page can only queue a channel request, never mark it added', async () => {
    await post('requests', { url: 'https://www.youtube.com/@x', status: 'added' });
    const { records } = await (await logs.GET(req('/api/logs?c=requests'))).json();
    expect(records[0].data.status).toBe('queued');
  });
  it('mutes are keyed by the normalised phrase, so case and accents collapse', async () => {
    await post('mutes', { phrase: 'Pokémon', state: 'on' });
    await post('mutes', { phrase: 'POKEMON', state: 'off' });
    const { records } = await (await logs.GET(req('/api/logs?c=mutes'))).json();
    expect(records.map((r: { data: { state: string } }) => r.data.state)).toEqual(['off']);
  });
  it('503 when storage is not configured', async () => {
    setKV(null);
    const saved = { ...process.env };
    for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) delete process.env[k];
    expect((await logs.GET(req('/api/logs?c=watches'))).status).toBe(503);
    Object.assign(process.env, saved);
  });
  it('caps string lengths', () => {
    expect(sanitize('watches', { video_id: 'v', title: 'x'.repeat(500) })).toMatchObject({ title: 'x'.repeat(200) });
  });
});

describe('/api/feed', () => {
  it('404 before the first refresh, then serves the stored feed with edge caching', async () => {
    expect((await feed.GET(req('/api/feed'))).status).toBe(404);
    await kv.set(feed.FEED_KEY, '{"generated":"g","channels":[],"videos":{}}');
    const r = await feed.GET(req('/api/feed'));
    expect(r.headers.get('cache-control')).toContain('s-maxage=300');
    expect((await r.json()).generated).toBe('g');
    expect((await feed.GET(req('/api/feed?t=1'))).headers.get('cache-control')).toBe('no-store');
  });
});
