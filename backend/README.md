# SalesAgent API (backend)

Express + MongoDB API for the SalesAgent web app. All `/api/*` HTTP routes, the
Plivo telephony WebSocket (`/ws/plivo`), live call listening (`/ws/listen`) and
the cron scheduler live here.

## Layout

```
src/
├── main.ts, app.ts, config/
├── modules/                 feature modules (clean architecture)
│   ├── auth/                domain + application + infrastructure + http (Express)
│   ├── leads/               same + lead-* services under application/
│   ├── workspaces/          workspace, team + agents/orgs/usage/dashboard http
│   ├── settings/            settings, channels, integrations, …
│   ├── campaigns/           campaign, outreach
│   ├── calls/               call, voice, elevenlabs, …
│   ├── messaging/           whatsapp, sms, email, conversations, webhooks
│   ├── billing/, admin/, knowledge/, crons/, ai/, scrapers/
│   └── <feature>/
│       ├── application/     domain services / use cases
│       ├── http/            route.ts handlers (and Express routers for auth/leads)
│       └── *.module.ts
├── ported/                  leftovers only (seed, upload) + register.ts
├── shared/                  auth helpers, errors, http, events, lib
├── infrastructure/          db models, providers
└── test/                    vitest setup + HTTP write-path integration tests
```

### Rules (for clean modules)

- Dependencies point inward: `http → application → domain` (auth/leads are the full pattern).
- Other features own their services under `modules/<feature>/application/` and their routes under `modules/<feature>/http/`.
- Controllers / handlers throw or return `{ error }`; response shapes stay stable for the web app.

## Tests

```bash
npm test              # unit + write-path integration (in-memory MongoDB)
npm run test:watch
npm run test:smoke    # against a running API on :4000
```

Integration tests cover signup/login and lead create / update / notes / soft-delete / restore / import without touching your real database.

## Run

```bash
npm run dev
```

See the repo root README for running API + frontend together (`frontend/` + `backend/`).
