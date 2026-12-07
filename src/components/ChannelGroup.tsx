import { memo } from 'react';
import type { WatchStatus } from '../types';
import { fmtNum } from '../lib/format';
import { MAX_PER_CHANNEL, type ChannelView } from '../lib/feed';
import { VideoCard } from './VideoCard';

interface Props {
  view: ChannelView;
  hideDismissed: boolean;
  watched: Record<string, string>;
  skipped: Record<string, string>;
  onStatus: (id: string, status: WatchStatus) => void;
}

export const ChannelGroup = memo(function ChannelGroup({ view, hideDismissed, watched, skipped, onStatus }: Props) {
  const { channel: ch, open, dismissed } = view;
  const featured = Math.min(open.length, MAX_PER_CHANNEL);
  const extra = open.length - featured;
  // dismissed cards ride after the unseen ones so the top slots stay actionable
  const show = hideDismissed ? open.slice(0, MAX_PER_CHANNEL) : [...open.slice(0, MAX_PER_CHANNEL), ...dismissed];
  const sub = [ch.handle ?? '', ch.followers ? `${fmtNum(ch.followers)} subs` : ''].filter(Boolean).join(' · ');

  return (
    <section className="group">
      <div className="ghead">
        <div className="avatar" aria-hidden="true">{(ch.name || '?').slice(0, 1).toUpperCase()}</div>
        <div>
          <div className="gname">
            <a href={ch.url} target="_blank" rel="noopener" style={{ textDecoration: 'none' }}>{ch.name}</a>
          </div>
          <div className="gmeta">{sub}</div>
        </div>
        {open.length ? (
          <span className="badge">{featured} new{extra > 0 ? ` · +${extra} more` : ''}</span>
        ) : (
          <span className="badge none">all caught up</span>
        )}
        <div className="spacer" />
        <a className="gmeta" href={`${ch.url}/videos`} target="_blank" rel="noopener">channel →</a>
      </div>
      <div className="grid">
        {show.length ? (
          show.map((v) => (
            <VideoCard key={v.id} video={v} watched={!!watched[v.id]} skipped={!!skipped[v.id]} onStatus={onStatus} />
          ))
        ) : (
          <div className="card empty" style={{ padding: 22 }}>
            Nothing new{hideDismissed ? ' — everything here is checked off' : ''}.
          </div>
        )}
      </div>
    </section>
  );
});
