// Sync state: one Redis hash per collection holding only the newest record per key
// (a video id, a show phrase, a channel URL). Same "newest wins" model as the old
// append-only logs, without the unbounded growth.
import { normalise } from '../src/lib/mutes.js';
import { urlKey } from '../collector/channels.js';
import type { KV } from './kv.js';

export interface StoredRecord {
  id: string;
  createdAt: string;
  data: Record<string, string | boolean>;
}

type Field = { type: 'string'; max: number; required?: boolean; oneOf?: readonly string[] } | { type: 'boolean' };

interface Collection {
  fields: Record<string, Field>;
  key: (d: Record<string, string | boolean>) => string;
}

export const COLLECTIONS: Record<string, Collection> = {
  watches: {
    fields: {
      video_id: { type: 'string', max: 32, required: true },
      watched: { type: 'boolean' },
      state: { type: 'string', max: 24, oneOf: ['watched', 'skipped', 'open'] },
      title: { type: 'string', max: 200 },
      channel: { type: 'string', max: 80 },
      device: { type: 'string', max: 40 },
    },
    key: (d) => String(d.video_id),
  },
  mutes: {
    fields: {
      phrase: { type: 'string', max: 80, required: true },
      state: { type: 'string', max: 8, oneOf: ['on', 'off'] },
      device: { type: 'string', max: 40 },
    },
    key: (d) => normalise(String(d.phrase)),
  },
  requests: {
    fields: {
      url: { type: 'string', max: 200, required: true },
      status: { type: 'string', max: 16, oneOf: ['queued', 'added', 'failed'] },
      note: { type: 'string', max: 200 },
      device: { type: 'string', max: 40 },
    },
    key: (d) => urlKey(String(d.url)),
  },
};

export const isCollection = (c: string | null): c is keyof typeof COLLECTIONS => !!c && Object.hasOwn(COLLECTIONS, c);
const hashKey = (c: string) => `log:${c}`;

/** Keep known fields only, trimmed and capped; an error string when the record is unusable. */
export function sanitize(collection: string, body: unknown): Record<string, string | boolean> | string {
  const spec = COLLECTIONS[collection];
  if (!spec) return 'unknown collection';
  if (!body || typeof body !== 'object') return 'expected a JSON object';
  const src = body as Record<string, unknown>;
  const out: Record<string, string | boolean> = {};
  for (const [name, f] of Object.entries(spec.fields)) {
    const v = src[name];
    if (v == null || v === '') {
      if (f.type === 'string' && f.required) return `${name} is required`;
      continue;
    }
    if (f.type === 'boolean') { out[name] = v === true; continue; }
    if (typeof v !== 'string') return `${name} must be a string`;
    const s = v.trim().slice(0, f.max);
    if (f.oneOf && !f.oneOf.includes(s)) return `${name} must be one of ${f.oneOf.join(', ')}`;
    out[name] = s;
  }
  if (!spec.key(out)) return 'empty key';
  return out;
}

export async function listRecords(kv: KV, collection: string): Promise<StoredRecord[]> {
  const all = await kv.hgetall(hashKey(collection));
  return Object.values(all).flatMap((raw) => {
    try { return [JSON.parse(raw) as StoredRecord]; } catch { return []; }
  });
}

export async function putRecord(kv: KV, collection: string, data: Record<string, string | boolean>, now = new Date()): Promise<StoredRecord> {
  const id = COLLECTIONS[collection]!.key(data);
  const rec: StoredRecord = { id, createdAt: now.toISOString(), data };
  await kv.hset(hashKey(collection), id, JSON.stringify(rec));
  return rec;
}
