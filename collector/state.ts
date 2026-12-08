// Where the collector keeps what it learns between runs (video cache, Jev verdicts)
// and where the feed goes. Redis when KV_REST_API_* / UPSTASH_REDIS_REST_* are set
// (GitHub Actions), files under data/ otherwise (local runs).
import { join } from 'node:path';
import type { KV } from '../server/kv';
import type { Config } from './config';
import { readJson, writeJson } from './util';

export interface State {
  readonly where: string;
  get<T>(name: string, fallback: T): Promise<T>;
  put(name: string, value: unknown): Promise<void>;
}

/** The feed lives at this KV key; api/feed.ts serves it. */
export const FEED = 'feed';

export function fileState(cfg: Config): State {
  return {
    where: cfg.stateDir,
    get: (name, fallback) => readJson(join(cfg.stateDir, `${name}.json`), fallback),
    put: (name, value) => writeJson(join(cfg.stateDir, `${name}.json`), value),
  };
}

/** The feed keeps its bare key (shared with api/feed.ts); collector-only state is namespaced. */
const kvKey = (name: string) => (name === FEED ? FEED : `collector:${name}`);

export function kvState(kv: KV): State {
  return {
    where: 'redis',
    async get<T>(name: string, fallback: T) {
      const raw = await kv.get(kvKey(name));
      if (raw == null) return fallback;
      try { return JSON.parse(raw) as T; } catch { return fallback; }
    },
    put: (name, value) => kv.set(kvKey(name), JSON.stringify(value)),
  };
}
