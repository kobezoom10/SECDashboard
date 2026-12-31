# SECintel

Personal research dashboard for SEC enforcement activity: search, tag filters, trends, and federal court dockets.

## How it works

- **Data:** a GitHub Action (`.github/workflows/sync-data.yml`) pulls enforcement actions, litigation releases, administrative
  proceedings, and AAERs from sec-api.io every day and commits them as static JSON under `public/data/`. The site searches
  those files in the browser, so it is fast and uses no API calls while you browse.
- **Until the first sync has run**, the site shows a "live preview" of the latest 50 records per source via `/api/sec`.
- **Companies:** `/api/companies` (SEC ticker list) and `/api/company?cik=` (EDGAR profile, disclosure events, XBRL
  financials). Case matching rules are in `shared/companies.js`: vendor CIKs are only trusted when the name agrees.
- **Court cases:** `/api/courtlistener` proxies CourtListener's search API. A free account allows 5 requests a minute, 50 an
  hour and 125 a day, so answers are cached and company pages only search when asked.
- **Secrets never reach the browser.** Keys live in Vercel and GitHub settings only.

## One-time setup

1. **Vercel** → Project → Settings → Environment Variables: `SEC_API_KEY`, `COURTLISTENER_API_KEY`, and
   `SEC_USER_AGENT` (a name and email, e.g. `SECintel you@example.com`; the SEC requires it for EDGAR). Redeploy after adding.
2. **GitHub** → Repo → Settings → Secrets and variables → Actions → New secret: `SEC_API_KEY`.
3. **GitHub** → Actions → "Sync SEC data" → Run workflow, with **full** ticked, for the first run (downloads everything since 1997).
   After that the daily run only refreshes the last two years.

## Development

```
npm install
npm run dev      # UI only; /api functions need Vercel (or `vercel dev`)
npm run build
npm run lint
SEC_API_KEY=... node scripts/sync.mjs --full   # run a sync locally
```

Layout: `shared/normalize.js` (one record shape, used by sync and browser), `scripts/sync.mjs`, `api/` (Vercel functions),
`src/lib` (data loading, search engine, export), `src/views`, `src/components`.
