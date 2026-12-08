import { memo, useState } from 'react';
import type { WatchStatus } from '../types';
import { fmtNum, plural } from '../lib/format';
import { MAX_PER_CHANNEL, type ChannelView } from '../lib/feed';
import { VideoCard } from './VideoCard';

interface Props {
  view: ChannelView;
  hideDismissed: boolean;
  onStatus: (id: string, status: WatchStatus) => void;
  onHideShow: (phrase: string, on: boolean) => void;
}

export const ChannelGroup = memo(function ChannelGroup({ view, hideDismissed, onStatus, onHideShow }: Props) {
  const [peek, setPeek] = useState(false);
  const { channel: ch, open, dismissed, hidden } = view;
  const featured = Math.min(open.length, MAX_PER_CHANNEL);
  const extra = open.length - featured;
  const sub = [ch.handle ?? '', ch.followers ? `${fmtNum(ch.followers)} subs` : ''].filter(Boolean).join(' · ');
  const nothing = !featured && (hideDismissed || !dismissed.length) && !(peek && hidden.length);

  return (
    <section className="group">
      <div className="ghead">
        <div className="avatar" aria-hidden="true">{(ch.name || '?').slice(0, 1).toUpperCase()}</div>
        <div>
          <div className="gname">
            <a href={ch.url} target="_blank" rel="noopener">{ch.name}</a>
          </div>
          <div className="gmeta">{sub}</div>
        </div>
        {open.length ? (
          <span className="badge">{featured} new{extra > 0 ? ` · +${extra} more` : ''}</span>
        ) : (
          <span className="badge none">all caught up</span>
        )}
        {hidden.length ? (
          <button className="linkish" aria-pressed={peek} onClick={() => setPeek((p) => !p)}
            title={`Hidden shows: ${[...new Set(hidden.map((h) => h.phrase))].join(', ')}`}>
            {peek ? 'hide again' : `${hidden.length} hidden`}
          </button>
        ) : null}
        <div className="spacer" />
        <a className="gmeta" href={`${ch.url}/videos`} target="_blank" rel="noopener">channel →</a>
      </div>
      <div className="grid">
        {open.slice(0, MAX_PER_CHANNEL).map((v) => (
          <VideoCard key={v.id} video={v} status="open" hiddenBy={null} onStatus={onStatus} onHideShow={onHideShow} />
        ))}
        {/* dismissed cards ride after the unseen ones so the top slots stay actionable */}
        {hideDismissed ? null : dismissed.map((d) => (
          <VideoCard key={d.video.id} video={d.video} status={d.status} hiddenBy={null} onStatus={onStatus} onHideShow={onHideShow} />
        ))}
        {peek ? hidden.map((h) => (
          <VideoCard key={h.video.id} video={h.video} status="open" hiddenBy={h.phrase} onStatus={onStatus} onHideShow={onHideShow} />
        )) : null}
        {nothing ? (
          <div className="card empty slim">
            Nothing new{hidden.length && !peek ? ` — ${plural(hidden.length, 'video')} from hidden shows` : ''}.
          </div>
        ) : null}
      </div>
    </section>
  );
});
