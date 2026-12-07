import { fmtAgo } from '../lib/format';
import { isStale } from '../lib/feed';

interface Props {
  channels: number | null;
  open: number | null;
  watched: number;
  skipped: number;
  generated: string | undefined;
}

export function Header({ channels, open, watched, skipped, generated }: Props) {
  const stale = isStale(generated);
  return (
    <header className="top">
      <div className="brand">
        <div className="logo" aria-hidden="true">▶</div>
        <div>
          <h1>YT Feed</h1>
          <div className="sub">New videos from the channels I follow · up to 3 unwatched per channel</div>
        </div>
      </div>
      <div className="stats">
        <div className="chip">channels <b>{channels ?? '–'}</b></div>
        <div className="chip live">unwatched <b>{open ?? '–'}</b></div>
        <div className="chip">watched <b>{watched}</b></div>
        <div className="chip">not interested <b>{skipped}</b></div>
        <div
          className={`chip${stale ? ' stale' : ''}`}
          title={stale ? 'The hourly collector has not republished in a while — check the cron job' : undefined}
        >
          refreshed <b>{generated ? fmtAgo(generated) : '–'}</b>
        </div>
      </div>
    </header>
  );
}
