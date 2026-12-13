# SalesCRM

AI sales CRM — Next.js UI + Express API.

```₹
salesCrm/
├── frontend/     Next.js UI (port 3000)
├── backend/      Express API + WebSockets + cron (port 4000)
└── scripts/      helper / ngrok scripts
```

## Run (dev)

```bash
npm run install:all
npm run dev          # API :4000 + web :3000 together
```

Or separately:

```bash
npm run dev:api      # Express API + Plivo WS + scheduler (port 4000)
npm run dev:web      # Next.js UI (port 3000, rewrites /api → :4000)
```

Public API / webhooks / WS via ngrok:

```bash
npm run dev:ngrok
```

## Production

```bash
npm --prefix backend run build && npm --prefix backend start
npm --prefix frontend run build && npm --prefix frontend start
```

Point Plivo / ngrok / `PUBLIC_APP_URL` at the **API** host for `/ws/plivo` and call webhooks.

## Layout

- `frontend/` — Next.js UI (`src/app`, `src/components`, …). No `/api` routes.
- `backend/` — Express API, WebSockets, cron scheduler (see `backend/README.md`)

Shared secrets: root `.env` (backend loads it). Frontend also has `frontend/.env` for Next.

## Tests

```bash
npm test                           # backend unit + write-path integration (memory Mongo)
npm run test:api                   # smoke against running API :4000
```
