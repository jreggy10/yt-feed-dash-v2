import type { WatchStatus } from '../types';
import { PICK_THRESHOLD, type Pick } from '../lib/feed';
import { VideoCard } from './VideoCard';

interface Props {
  picks: Pick[];
  onStatus: (id: string, status: WatchStatus) => void;
  onHideShow: (phrase: string, on: boolean) => void;
}

/** One flat grid: the best unseen videos across every channel. */
export function TopPicks({ picks, onStatus, onHideShow }: Props) {
  if (!picks.length) {
    return (
      <section className="card empty">
        <h2>No top picks right now</h2>
        <p>Nothing unseen scores {PICK_THRESHOLD}+ with these filters. Try “By channel”, or loosen the filters.</p>
      </section>
    );
  }
  return (
    <section className="group">
      <div className="ghead">
        <div className="gname">Best unseen across every channel</div>
        <span className="gmeta">Jev score {PICK_THRESHOLD}+ · best first</span>
      </div>
      <div className="grid">
        {picks.map(({ video, channel }) => (
          <VideoCard key={video.id} video={video} status="open" hiddenBy={null} channelName={channel.name}
            onStatus={onStatus} onHideShow={onHideShow} />
        ))}
      </div>
    </section>
  );
}
