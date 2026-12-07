import { useState } from 'react';
import { LS, read, write } from '../lib/storage';
import { normaliseChannel } from '../lib/feed';
import { toast } from '../store/toast';

function copy(text: string, ok: string) {
  (navigator.clipboard?.writeText(text) ?? Promise.reject()).then(() => toast(ok), () => toast(text));
}

/** Channels can't be added from the page (the roster lives on the Hermes host):
 * they queue here and get pasted to Hermes. */
export function AddChannel() {
  const [queue, setQueue] = useState<string[]>(() => read(LS.pending, []));
  const [value, setValue] = useState('');

  const save = (next: string[]) => { setQueue(next); write(LS.pending, next); };

  const add = () => {
    const url = normaliseChannel(value);
    if (!url) return;
    if (!queue.includes(url)) save([...queue, url]);
    setValue('');
    toast('Queued — tap "Copy for Hermes"');
  };

  return (
    <section className="card addbox">
      <h2>＋ Add a channel</h2>
      <p>
        Paste a channel link or @handle. It gets queued here — tap <b>Copy for Hermes</b> and paste it in
        Discord, and it goes live on the next refresh.
      </p>
      <form className="addrow" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input
          type="text"
          aria-label="Channel link or @handle"
          placeholder="https://www.youtube.com/@handle  ·  or  @handle"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button className="primary" type="submit">Queue channel</button>
      </form>
      {queue.length ? (
        <div className="pending">
          {queue.map((u) => (
            <div className="row" key={u}>
              <span>{u}</span>
              <span>
                <button className="small" onClick={() => copy(`add ${u}`, 'Copied — paste it in Discord')}>Copy for Hermes</button>{' '}
                <button className="small ghost" aria-label={`Remove ${u}`} onClick={() => save(queue.filter((x) => x !== u))}>✕</button>
              </span>
            </div>
          ))}
          <div>
            <button className="small" onClick={() => copy(queue.map((u) => `add ${u}`).join('\n'), 'Copied — paste it in Discord')}>
              Copy all for Hermes
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
