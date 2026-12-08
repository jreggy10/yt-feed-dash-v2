// GET  /api/logs?c=watches|mutes|requests   newest record per key (public)
// POST /api/logs?c=...                        save one record (passphrase)
import { authError, checkAuth } from '../server/auth.js';
import { getKV } from '../server/kv.js';
import { isCollection, listRecords, putRecord, sanitize } from '../server/logs.js';

const noStore = { 'Cache-Control': 'no-store' };

function collectionOf(req: Request) {
  const c = new URL(req.url).searchParams.get('c');
  return isCollection(c) ? c : null;
}

export async function GET(req: Request): Promise<Response> {
  const c = collectionOf(req);
  if (!c) return Response.json({ error: 'unknown collection' }, { status: 400 });
  const kv = getKV();
  if (!kv) return Response.json({ error: 'storage not configured' }, { status: 503 });
  return Response.json({ records: await listRecords(kv, c) }, { headers: noStore });
}

export async function POST(req: Request): Promise<Response> {
  const c = collectionOf(req);
  if (!c) return Response.json({ error: 'unknown collection' }, { status: 400 });
  const auth = checkAuth(req);
  if (auth !== 'ok') return authError(auth);
  const kv = getKV();
  if (!kv) return Response.json({ error: 'storage not configured' }, { status: 503 });

  let body: unknown;
  try { body = await req.json(); } catch { return Response.json({ error: 'invalid JSON' }, { status: 400 }); }
  const data = sanitize(c, body);
  if (typeof data === 'string') return Response.json({ error: data }, { status: 400 });
  // the page may only queue channel requests; added/failed answers come from the collector
  if (c === 'requests') data.status = 'queued';
  return Response.json({ record: await putRecord(kv, c, data) }, { status: 201, headers: noStore });
}
