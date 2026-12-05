# SalesAgent

AI sales CRM — Next.js UI + Express API.

## Run (dev)

```bash
npm install
npm --prefix backend install
npm run dev          # API :4000 + web :3000 together
```

Or separately:

```bash
npm run dev:api      # Express API + Plivo WS + scheduler (port 4000)
npm run dev:web      # Next.js UI (port 3000, rewrites /api → :4000)
```

## Production

```bash
npm --prefix backend run build && npm --prefix backend start
npm run build && npm start
```

Point Plivo / ngrok / `PUBLIC_APP_URL` at the **API** host for `/ws/plivo` and call webhooks.

## Layout

- `src/` — Next.js frontend (no `/api` routes)
- `backend/` — Express API, WebSockets, cron scheduler (see `backend/README.md`)

## Tests

```bash
npm --prefix backend test          # unit + write-path integration (memory Mongo)
npm run test:api                   # smoke against running API :4000
```
