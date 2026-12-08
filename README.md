# YT Feed v2

A personal YouTube feed dashboard: the best-rated *unwatched* videos from every channel you follow, with topic and length filters, a Top picks view, hidden shows, and watch tracking that syncs across devices. v2 of [yt-feed-dash](https://github.com/jreggy10/yt-feed-dash), rebuilt with Vite, React 19 and TypeScript, including the collector.

It runs on **Vercel** (the page and three small API routes) with **Upstash Redis** for storage, and a **GitHub Actions** job refreshes the feed every hour.

```
GitHub Actions (hourly)                Vercel
  collector/  ──yt-dlp / RSS──▶ YouTube    /            the page (Vite build)
     │        ──Jev──▶ TypeSafe            /api/feed    feed from Redis, edge-cached 5 min
     ▼                                     /api/logs    watches · hidden shows · channel requests
  Upstash Redis ◀───────────────────────── /api/auth    passphrase check
```

## Features

- **Three slots per channel**, filled by Jev's "worth watching" score, newest breaking ties.
- **Top picks**: one grid of the best unseen videos (score 2+) across every channel.
- **Filters**: topic chips with counts, length (< 20 min, 20–60, 60+), search (`/` to focus). Filters live in the URL, so back/forward and bookmarks work.
- **Hide a show**: 🙈 on an entertainment card suggests the show name from the title ("Dexter" from `| Dexter 7x9 Reaction`); confirm or edit it and every video of that show disappears on every channel. The channel header shows "N hidden" to peek; manage the list under *Hidden shows*.
- **Watched / Not interested** with Undo, synced across devices; caught-up channels fold into one row at the bottom.
- **Add a channel** from the page: the next hourly run validates it and adds it, and the page shows queued → added (or why it failed).

Everything you do applies on the device first. Reading is public; **saving to the server needs a passphrase**, entered once per device (🔒 Unlock in the toolbar). Until then changes wait in the sync count.

## Deploy (one-time)

1. **Vercel project**: vercel.com → Add New → Project → import `jreggy10/yt-feed-dash-v2`. Vite is detected; keep the defaults.
2. **Redis**: in the project, Storage (or Marketplace) → **Upstash for Redis** → create and connect it. That sets `KV_REST_API_URL` and `KV_REST_API_TOKEN` on the project.
3. **Passphrase**: Settings → Environment Variables → `YTFEED_PASSPHRASE` = something long. Redeploy so the functions pick it up.
4. **GitHub secrets** (repo → Settings → Secrets and variables → Actions):
   - `KV_REST_API_URL`, `KV_REST_API_TOKEN`: the same values as in Vercel (Storage → your database → `.env.local` tab).
   - `TYPESAFE_API_KEY` or `OPENROUTER_API_KEY`: for Jev scoring (optional; without it videos are unscored and sorted newest-first).
5. **First refresh**: Actions → *Refresh feed* → Run workflow. Until it has run once, `/api/feed` answers 404 "no feed yet".
6. Open the site and unlock each device with the passphrase.

### Notes

- **Actions minutes**: a run takes about 1–2 minutes. Hourly on a *private* repo uses most of the 2,000 free minutes a month; making the repo public (minutes are free) or running every 2 hours (`cron: '17 */2 * * *'`) avoids that.
- **YouTube blocking runners**: YouTube sometimes bot-checks GitHub's IPs. When yt-dlp comes back empty the collector falls back to the channel's RSS feed (same 15 newest videos, no durations for new ones). The run fails, and is visible in Actions, only if *every* channel failed.
- **Roster**: `config/channels.json` is the channel list. Channels added from the page are committed back to it by the workflow; edit it by hand to remove one.

## Run locally

```bash
bun install
bun dev                   # http://localhost:5173
```

`bun dev` has no API routes: the page reads `public/data/videos.json` (gitignored) and sync shows "⚠ offline". Make the file by running the collector (needs `yt-dlp` on PATH; Jev keys are read from `.env.local` if present):

```bash
bun run collect:local     # roster from config/channels.json, state in data/
```

Set `KV_REST_API_URL`/`KV_REST_API_TOKEN` in the environment and the same command reads and writes production Redis instead. To try the API routes locally, use `vercel dev` after `vercel link` and `vercel env pull`.

## Scripts

```bash
bun dev               # dev server
bun run test          # Vitest (page, API, collector)
bun run typecheck     # tsc
bun run build         # type-check + build to dist/
bun run collect       # the collector (what the workflow runs)
```

Collector options: `--judge-only`, `--no-judge`, `--no-requests`, `--list`, `--add <url>`, `--remove <url|name>`, `--json`, `--verbose`.

## Layout

```
api/                      Vercel functions: feed, logs, auth
server/                   shared by api/ and the collector: Redis, record validation, auth
src/types.ts              feed + record types, shared by page, API and collector
src/lib/feed.ts           slots, filters, Top picks, channel views
src/lib/mutes.ts          hidden-show matching + show-name guessing from titles
src/lib/siteData.ts       /api/logs client (read, save with the passphrase)
src/lib/{syncState,muteState}.ts  watch / hidden-show sync as pure state
src/lib/prefs.ts          filters ⇄ URL + localStorage
src/store/                page state (useSyncExternalStore): watches, hidden shows, requests, auth, toasts
src/components/           UI
collector/                Bun collector: roster, yt-dlp + RSS fallback, Jev, requests, feed
config/channels.json      the roster
.github/workflows/        hourly refresh
```

localStorage keys from v1 (`ytfeed.*.v1`) are kept, so a device keeps its check-offs and filters when it moves to v2. Server storage holds only the newest record per video, show and channel, so it never grows without bound.
