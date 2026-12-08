import { useState } from 'react';
import { normaliseChannel } from '../lib/feed';
import { toast } from '../store/toast';
import { dropRequest, requestChannel, useRequests, type ChannelRequest } from '../store/requestStore';

function statusText(r: ChannelRequest): { label: string; tone: string } {
  if (!r.sent) return { label: 'saved here — sent on your next sync', tone: 'warn' };
  if (r.status === 'added') return { label: 'added ✓', tone: 'ok' };
  if (r.status === 'failed') return { label: `couldn't add${r.note ? `: ${r.note}` : ''}`, tone: 'bad' };
  return { label: 'queued — goes live on the next hourly refresh', tone: '' };
}

/** Channels are added by the hourly collector: the page files a request, the next
 * run validates it and adds it to the roster. */
export function AddChannel() {
  const requests = useRequests();
  const [value, setValue] = useState('');

  const add = () => {
    const url = normaliseChannel(value);
    if (!url) return;
    setValue('');
    requestChannel(url).then((ok) => toast(ok
      ? 'Queued — it goes live on the next hourly refresh'
      : 'Saved on this device — it goes out with your next sync'));
  };

  return (
    <section className="card addbox">
      <h2>＋ Add a channel</h2>
      <p>Paste a channel link or @handle. The next hourly refresh checks it and adds it to your feed.</p>
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input type="text" aria-label="Channel link or @handle" placeholder="https://www.youtube.com/@handle  ·  or  @handle"
          value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="primary" type="submit">Add channel</button>
      </form>
      {requests.length ? (
        <div className="pending">
          {requests.map((r) => {
            const s = statusText(r);
            return (
              <div className="row" key={r.url}>
                <span className="req-url">{r.url}</span>
                <span className={`req-status ${s.tone}`}>{s.label}</span>
                <span>
                  <button className="small ghost" aria-label={`Remove ${r.url} from this list`} onClick={() => dropRequest(r.url)}>✕</button>
                </span>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
