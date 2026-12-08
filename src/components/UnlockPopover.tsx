import { useState } from 'react';
import { unlock } from '../store/authStore';

export const UNLOCK_ID = 'unlock-device';

const MESSAGES = {
  wrong: 'That passphrase was not accepted.',
  offline: "Couldn't reach the server — try again in a moment.",
  unconfigured: 'The server has no YTFEED_PASSPHRASE set yet (Vercel → Settings → Environment Variables).',
} as const;

/** Enter the passphrase once per device; afterwards changes sync on their own. */
export function UnlockPopover({ onUnlocked }: { onUnlocked: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div id={UNLOCK_ID} popover="auto" className="card hidepop">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const pass = String(new FormData(e.currentTarget).get('pass') ?? '');
          if (!pass) return;
          setBusy(true);
          const r = await unlock(pass);
          setBusy(false);
          if (r === 'ok') {
            setError(null);
            e.currentTarget?.reset();
            document.getElementById(UNLOCK_ID)?.hidePopover();
            onUnlocked();
          } else setError(MESSAGES[r]);
        }}
      >
        <h2>🔒 Unlock this device</h2>
        <p>Your changes are saved here already. Enter the passphrase once and they'll sync to your other devices.</p>
        <input name="pass" type="password" autoComplete="current-password" aria-label="Passphrase" placeholder="Passphrase" required autoFocus />
        {error ? <p className="unlock-error" role="alert">{error}</p> : null}
        <div className="addrow">
          <button className="primary" type="submit" disabled={busy}>{busy ? 'Checking…' : 'Unlock'}</button>
          <button type="button" className="ghost" popoverTarget={UNLOCK_ID} popoverTargetAction="hide">Cancel</button>
        </div>
      </form>
    </div>
  );
}
