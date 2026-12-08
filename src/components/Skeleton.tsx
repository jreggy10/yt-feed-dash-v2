// Placeholder groups while the feed loads, hoisted: they never change.
const CARDS = [0, 1, 2];
const GROUPS = [0, 1, 2];

export const FeedSkeleton = (
  <div aria-busy="true" aria-label="Loading videos">
    {GROUPS.map((g) => (
      <section className="group" key={g}>
        <div className="ghead">
          <div className="avatar sk" />
          <div className="sk sk-line" style={{ width: 160 }} />
        </div>
        <div className="grid">
          {CARDS.map((c) => (
            <article className="card vid" key={c}>
              <div className="thumb sk" />
              <div className="body">
                <div className="sk sk-line" />
                <div className="sk sk-line" style={{ width: '60%' }} />
              </div>
            </article>
          ))}
        </div>
      </section>
    ))}
  </div>
);
