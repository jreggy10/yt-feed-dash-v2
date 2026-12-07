import { memo } from 'react';
import type { Video } from '../types';
import type { WatchStatus } from '../types';
import { fmtAgo, fmtDur, fmtNum } from '../lib/format';
import { PICK_THRESHOLD, TOPIC_LABEL } from '../lib/feed';

interface Props {
  video: Video;
  watched: boolean;
  skipped: boolean;
  onStatus: (id: string, status: WatchStatus) => void;
}

export const VideoCard = memo(function VideoCard({ video: v, watched, skipped, onStatus }: Props) {
  const score = typeof v.score === 'number' ? v.score : -1;
  return (
    <article className={`card vid${watched ? ' watched' : ''}${skipped ? ' skipped' : ''}`}>
      <div className="thumb">
        <img loading="lazy" src={v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`} alt="" />
        {score >= PICK_THRESHOLD ? (
          <span className="pick" title={`Jev scored this ${score.toFixed(2)}/3 — worth watching`}>top pick</span>
        ) : null}
        {v.duration ? <span className="dur">{fmtDur(v.duration)}</span> : null}
      </div>
      <div className="body">
        <h3>{v.title}</h3>
        <div className="meta">
          <span title={v.published ? new Date(v.published).toLocaleString() : ''}>{fmtAgo(v.published, v.approx)}</span>
          {v.views ? <span>· {fmtNum(v.views)} views</span> : null}
          {v.topic ? <span className={`topic ${v.topic}`}>{TOPIC_LABEL[v.topic] ?? v.topic}</span> : null}
        </div>
        <div className="actions">
          <a href={v.url} target="_blank" rel="noopener">▶ Watch<span className="sr-only">: {v.title}</span></a>
          <button
            className={`small${watched ? ' ghost' : ''}`}
            onClick={() => onStatus(v.id, watched ? 'open' : 'watched')}
          >
            {watched ? '↺ unwatch' : '✓ Watched'}
          </button>
          <button
            className="small ghost"
            onClick={() => onStatus(v.id, skipped ? 'open' : 'skipped')}
            title={skipped ? 'Undo not interested' : 'Hide this one — not interested'}
            aria-label={skipped ? 'Undo not interested' : 'Not interested'}
          >
            {skipped ? '↺' : '🚫'}
          </button>
        </div>
      </div>
    </article>
  );
});
