// Synced state lives behind /api/logs (Upstash Redis on Vercel), one record per key,
// newest wins. Reads are public; writes carry this device's passphrase.
import { LS, read, write } from './storage';
import { getPassphrase, markLocked } from '../store/authStore';

export interface LogRecord<T> {
  id?: string;
  createdAt?: string;
  data?: Partial<T>;
}

export interface LogRead<T> {
  records: LogRecord<T>[];
  /** kept for the sync UI; the server stores one record per key, so it never truncates */
  truncated: boolean;
}

export const collectionUrl = (name: string) => `/api/logs?c=${encodeURIComponent(name)}`;

/** Read a collection, or null when the API is unreachable. */
export async function fetchLog<T>(name: string, fetchImpl: typeof fetch = fetch): Promise<LogRead<T> | null> {
  try {
    const r = await fetchImpl(collectionUrl(name), { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as { records?: LogRecord<T>[] };
    return { records: j.records ?? [], truncated: false };
  } catch {
    return null;
  }
}

/** Save one record; false when it wasn't accepted (offline, or this device is locked). */
export async function appendRecord(name: string, body: object, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const pass = getPassphrase();
  if (!pass) { markLocked(); return false; }
  try {
    const r = await fetchImpl(collectionUrl(name), {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${pass}` },
      body: JSON.stringify({ ...body, device: deviceId() }),
    });
    if (r.status === 401) markLocked();
    return r.ok;
  } catch {
    return false;
  }
}

/** key -> its newest record */
export function latestBy<T>(records: LogRecord<T>[], keyOf: (r: LogRecord<T>) => string | undefined): Map<string, LogRecord<T>> {
  const out = new Map<string, LogRecord<T>>();
  const ts = (r: LogRecord<T>) => (r.createdAt ? Date.parse(r.createdAt) : 0);
  for (const r of records.toSorted((a, b) => ts(b) - ts(a))) {
    const k = keyOf(r);
    if (k && !out.has(k)) out.set(k, r);
  }
  return out;
}

export function deviceId(): string {
  let d = read<string | null>(LS.device, null);
  if (!d) {
    d = Math.random().toString(36).slice(2, 8);
    write(LS.device, d);
  }
  return d;
}
