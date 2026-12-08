// This device's passphrase. Changes always apply locally first; without a valid
// passphrase they wait in the sync count until the device is unlocked.
import { useSyncExternalStore } from 'react';
import { LS, read, write } from '../lib/storage';

let passphrase: string | null = read<string | null>(LS.passphrase, null);
/** true once the server rejected us, or a write was attempted with no passphrase */
let locked = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getPassphrase = () => passphrase;

export function markLocked() {
  if (locked) return;
  locked = true;
  emit();
}

export type UnlockResult = 'ok' | 'wrong' | 'offline' | 'unconfigured';

/** Check the passphrase with the server and keep it on this device if it's right. */
export async function unlock(pass: string, fetchImpl: typeof fetch = fetch): Promise<UnlockResult> {
  try {
    const r = await fetchImpl('/api/auth', { method: 'POST', headers: { Authorization: `Bearer ${pass}` } });
    if (r.status === 204 || r.ok) {
      passphrase = pass;
      write(LS.passphrase, pass);
      locked = false;
      emit();
      return 'ok';
    }
    return r.status === 503 ? 'unconfigured' : 'wrong';
  } catch {
    return 'offline';
  }
}

export function forget() {
  passphrase = null;
  write(LS.passphrase, null);
  locked = false;
  emit();
}

export interface AuthState { locked: boolean; hasPassphrase: boolean }
let snapshot: AuthState = { locked, hasPassphrase: !!passphrase };

export function useAuth(): AuthState {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => {
      if (snapshot.locked !== locked || snapshot.hasPassphrase !== !!passphrase) {
        snapshot = { locked, hasPassphrase: !!passphrase };
      }
      return snapshot;
    },
  );
}
