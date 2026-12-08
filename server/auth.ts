// Writes need the passphrase (Vercel env YTFEED_PASSPHRASE); reads are public.
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s: string) => createHash('sha256').update(s).digest();

export type AuthResult = 'ok' | 'denied' | 'unconfigured';

export function checkAuth(req: Request, secret = process.env.YTFEED_PASSPHRASE): AuthResult {
  if (!secret) return 'unconfigured';
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  // compare fixed-length digests so timing doesn't leak the length or prefix
  return given && timingSafeEqual(digest(given), digest(secret)) ? 'ok' : 'denied';
}

export function authError(r: Exclude<AuthResult, 'ok'>): Response {
  return r === 'unconfigured'
    ? Response.json({ error: 'YTFEED_PASSPHRASE is not set on the server' }, { status: 503 })
    : Response.json({ error: 'wrong or missing passphrase' }, { status: 401 });
}
