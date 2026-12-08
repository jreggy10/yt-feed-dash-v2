// The only storage the app needs: a few strings and hashes. Upstash Redis in
// production (added from the Vercel Marketplace), an in-memory map in tests.
import { Redis } from '@upstash/redis';

export interface KV {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  hgetall(key: string): Promise<Record<string, string>>;
  hset(key: string, field: string, value: string): Promise<void>;
}

/** Vercel's Upstash integration sets KV_REST_API_*; a direct Upstash setup sets UPSTASH_REDIS_REST_*. */
export function kvEnv(env = process.env): { url: string; token: string } | null {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url, token } : null;
}

export function redisKV(conf: { url: string; token: string }): KV {
  // keep values as raw strings: we store JSON ourselves
  const r = new Redis({ url: conf.url, token: conf.token, automaticDeserialization: false });
  return {
    get: (k) => r.get<string>(k),
    set: async (k, v) => { await r.set(k, v); },
    hgetall: async (k) => (await r.hgetall<Record<string, string>>(k)) ?? {},
    hset: async (k, f, v) => { await r.hset(k, { [f]: v }); },
  };
}

export function memoryKV(): KV & { dump(): Map<string, unknown> } {
  const strings = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  return {
    get: async (k) => strings.get(k) ?? null,
    set: async (k, v) => { strings.set(k, v); },
    hgetall: async (k) => Object.fromEntries(hashes.get(k) ?? []),
    hset: async (k, f, v) => {
      if (!hashes.has(k)) hashes.set(k, new Map());
      hashes.get(k)!.set(f, v);
    },
    dump: () => new Map<string, unknown>([...strings, ...hashes]),
  };
}

let override: KV | null = null;
/** tests swap in a memory store */
export const setKV = (kv: KV | null) => { override = kv; };

export function getKV(): KV | null {
  if (override) return override;
  const conf = kvEnv();
  return conf ? redisKV(conf) : null;
}
