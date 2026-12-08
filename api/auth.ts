// POST /api/auth — 204 when the Bearer passphrase is right, so a device can unlock.
import { authError, checkAuth } from '../server/auth.js';

export function POST(req: Request): Response {
  const r = checkAuth(req);
  return r === 'ok' ? new Response(null, { status: 204 }) : authError(r);
}
