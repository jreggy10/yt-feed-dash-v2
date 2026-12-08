import { describe, expect, it, vi } from 'vitest';
import { forget, getPassphrase, markLocked, unlock } from './authStore';
import { LS } from '../lib/storage';

const respond = (status: number) => vi.fn(async () => new Response(null, { status })) as unknown as typeof fetch;

describe('authStore', () => {
  it('keeps the passphrase only once the server accepts it', async () => {
    forget();
    expect(await unlock('nope', respond(401))).toBe('wrong');
    expect(getPassphrase()).toBeNull();
    expect(await unlock('pw', respond(503))).toBe('unconfigured');
    expect(await unlock('pw', vi.fn(async () => { throw new TypeError('offline'); }) as unknown as typeof fetch)).toBe('offline');
    markLocked();
    expect(await unlock('pw', respond(204))).toBe('ok');
    expect(getPassphrase()).toBe('pw');
    expect(JSON.parse(localStorage.getItem(LS.passphrase)!)).toBe('pw');
    forget();
    expect(getPassphrase()).toBeNull();
  });
});
