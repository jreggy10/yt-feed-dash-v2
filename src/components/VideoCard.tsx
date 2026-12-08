import { memo, useId } from 'react';
import type { Video, WatchStatus } from '../types';
import { fmtAgo, fmtDur, fmtNum } from '../lib/format';
import { PICK_THRESHOLD, PROMO_THRESHOLD, TOPIC_LABEL, thumbSrc } from '../lib/feed';
import { guessShow } from '../lib/mutes';

interface Props {
  video: Video;
  status: WatchStatus;
  /** the hidden-show phrase hiding this card (shown only when peeking), or null */
  hiddenBy: string | null;
  /** shown in Top picks, where cards aren't grouped under their channel */
  channelName?: string;
  onStatus: (id: string, status: WatchStatus) => void;
  onHideShow: (phrase: string, on: boolean) => void;
}

export const VideoCard = memo(function VideoCard({ video: v, status, hiddenBy, channelName, onStatus, onHideShow }: Props) {
  const watched = status === 'watched', skipped = status === 'skipped';
  const score = typeof v.score === 'number' ? v.score : -1;
  const popId = useId();
  const thumb = thumbSrc(v.id);

  return (
    <article className={`card vid${watched ? ' watched' : ''}${skipped ? ' skipped' : ''}${hiddenBy ? ' muted' : ''}`}>
      <a className="thumb" href={v.url} target="_blank" rel="noopener" aria-label={`Watch: ${v.title}`}>
        <img
          loading="lazy" decoding="async" width={320} height={180} alt=""
          src={thumb.src} srcSet={thumb.srcSet} sizes="(max-width: 640px) 100vw, 360px"
        />
        <span className="play" aria-hidden="true">▶</span>
        {score >= PICK_THRESHOLD ? (
          <span className="pick" title={`Jev scored this ${score.toFixed(2)}/3 — worth watching`}>top pick</span>
        ) : null}
        {v.duration ? <span className="dur">{fmtDur(v.duration)}</span> : null}
      </a>
      <div className="body">
        <h3>{v.title}</h3>
        <div className="meta">
          {channelName ? <span className="chname">{channelName} ·</span> : null}
          <span title={v.published ? new Date(v.published).toLocaleString() : ''}>{fmtAgo(v.published, v.approx)}</span>
          {v.views ? <span>· {fmtNum(v.views)} views</span> : null}
          {v.topic ? <span className={`topic ${v.topic}`}>{TOPIC_LABEL[v.topic] ?? v.topic}</span> : null}
          {(v.promo ?? 0) > PROMO_THRESHOLD ? (
            <span className="topic promo" title="Jev thinks the title reads as sponsored or promotional">promo-heavy</span>
          ) : null}
        </div>
        <div className="actions">
          {hiddenBy ? (
            <button className="small ghost grow" onClick={() => onHideShow(hiddenBy, false)}>
              ↺ Unhide “{hiddenBy}”
            </button>
          ) : (
            <>
              <button className={`small grow${watched ? ' ghost' : ''}`} onClick={() => onStatus(v.id, watched ? 'open' : 'watched')}>
                {watched ? '↺ Unwatch' : '✓ Watched'}
              </button>
              <button
                className="small ghost"
                onClick={() => onStatus(v.id, skipped ? 'open' : 'skipped')}
                title={skipped ? 'Undo not interested' : 'Not interested in this video'}
                aria-label={skipped ? 'Undo not interested' : 'Not interested'}
              >
                {skipped ? '↺' : '🚫'}
              </button>
              {v.topic === 'entertainment' ? (
                <button className="small ghost" popoverTarget={popId} title="Hide every video of this show" aria-label="Hide this show">
                  🙈
                </button>
              ) : null}
            </>
          )}
        </div>
      </div>
      {v.topic === 'entertainment' && !hiddenBy ? (
        <div id={popId} popover="auto" className="card hidepop">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const phrase = String(new FormData(e.currentTarget).get('phrase') ?? '').trim();
              if (phrase) onHideShow(phrase, true);
              document.getElementById(popId)?.hidePopover();
            }}
          >
            <h2>Hide this show</h2>
            <p>Every video whose title contains this, on every channel. Edit it if the guess is off.</p>
            <input name="phrase" type="text" defaultValue={guessShow(v.title)} aria-label="Show name" autoFocus required maxLength={80} />
            <div className="addrow">
              <button className="primary" type="submit">Hide show</button>
              <button type="button" className="ghost" popoverTarget={popId} popoverTargetAction="hide">Cancel</button>
            </div>
          </form>
        </div>
      ) : null}
    </article>
  );
});
