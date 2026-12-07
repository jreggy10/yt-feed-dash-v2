# YT Feed v2

A personal YouTube feed dashboard: the three best-rated *unwatched* videos from every channel you follow, with a topic filter and watch tracking that syncs across devices. v2 of [yt-feed-dash](https://github.com/jreggy10/yt-feed-dash), rebuilt with Vite, React 19 and TypeScript.

Still a static site with no backend: it reads `data/videos.json` and syncs check-offs through here.now Site Data.

## Status

| Part | State |
|---|---|
| Frontend (`src/`) | Matches v1 feature for feature, with tests |
| Collector (yt-dlp fetch + Jev scoring + publish) | **Not ported yet** — v1's Python collector still produces the data |
| Deployment | v1 is still live at https://mvp.jreggy.com/yt/ |

## Run locally

```bash
pnpm install
pnpm dev          # http://localhost:5173
```

The dev server reads `public/data/videos.json` (gitignored). To get one, either copy the live feed:

```bash
mkdir -p public/data
curl -s https://mvp.jreggy.com/yt/data/videos.json -o public/data/videos.json
```

…or generate it with v1's collector. Locally the sync button shows "⚠ offline": the watch log only exists on here.now, so local check-offs stay in that browser.

## Scripts

```bash
pnpm dev          # dev server
pnpm test         # Vitest
pnpm typecheck    # tsc
pnpm build        # type-check + build to dist/
```

`dist/` is the whole site: `index.html`, `assets/`, and `.herenow/data.json` (the watch-log manifest, copied from `public/`). Deploying means putting `data/videos.json` alongside it and publishing `dist/` to the here.now slug.

## Layout

```
src/types.ts              videos.json + watch-log types (shared with the future collector)
src/lib/feed.ts           slot selection: ranking, filters, channel views
src/lib/syncState.ts      watch/skip sync as pure state transitions
src/lib/watchLog.ts       here.now Site Data I/O (append-only log)
src/store/watchStore.ts   the page's watch state (useSyncExternalStore + localStorage)
src/components/           UI
public/.herenow/data.json Site Data manifest (schema + access rules)
```

localStorage keys are the same as v1 (`ytfeed.*.v1`), so a device keeps its local check-offs, queued channels and filters when it moves to v2.
