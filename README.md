# Suraksha AI — Hyperlocal Disaster Response Platform

**"Real-time AI that coordinates evacuation, triages victims, and routes emergency services during natural disasters."**

Suraksha AI connects **citizens**, **NGO / rescue teams**, and **district officials** on a single hyperlocal network.
This repository contains **Prompt 1 (Foundation)**: project scaffolding, database schema + seed data, auth
(NGO & district official with email-OTP second factor, plus an optional citizen magic-code account), public citizen
shells, protected NGO/district consoles, and a Socket.IO scaffold. Later prompts add reporting, alerts, routing,
triage, voice SOS, and dashboards on top of this base.

> **Auth rule:** Citizens never log in to use the platform. Every citizen-facing page is fully usable by an
> anonymous visitor (report, track, shelters, landing stats). Login + JWT protection applies **only** to
> NGO/rescue-team and district-official accounts. Citizens *may* optionally create a magic-code account purely to
> see their own report history — it's never required.

## Architecture

```
.
├── client/                  # React 19 + Vite + Tailwind (frontend)
│   ├── src/
│   │   ├── layouts/         # Landing (public) · Ngo · District shells
│   │   ├── pages/           # citizen, auth, ngo, district pages
│   │   ├── components/      # RequireRole, TwoStepLogin, Badge, Logo
│   │   ├── context/         # AuthContext (NGO/district only)
│   │   └── lib/             # api.js, socket.js (useSocket)
│   └── tailwind.config.js   # navy/slate + alert red/amber + teal/safe palette
└── server/                 # Node + Express (entry: server/index.js)
    ├── routes/             # auth, public, ngo, district
    ├── controllers/        # auth, public, ngo, district
    ├── models/             # db.js wrapper (libSQL client + toJSON/fromJSON)
    ├── middleware/         # auth.js (requireRole: ngo / district_official)
    ├── services/           # emailService.js, otpService.js, tokenService.js
    ├── config/             # env access
    ├── db/migrations/      # 001_init.sql (full schema)
    └── scripts/            # initDb.js, seed.js
```

---

## Prerequisites

- Node.js 18+ (developed on Node 24)
- A Turso (libSQL) database — see below
- npm

---

## 1. Create a Turso database

Install the Turso CLI if you don't have it: <https://docs.turso.tech/sdk/cli/overview>

```bash
turso auth login
turso db create suraksha-ai          # creates the database
```

Get the connection URL:

```bash
turso db show suraksha-ai            # print the database URL (libsql://suraksha-ai-<org>.turso.io)
```

Create an auth token:

```bash
turso db tokens create suraksha-ai   # prints a long token
```

> **Local fallback (no account needed):** if `TURSO_DATABASE_URL` is unset, the server falls back to a local
> SQLite file (`server/suraksha-dev.db`) via `file:` — handy for a quick first run.

---

## 2. Run the backend (`/server`)

```bash
cd server
cp .env.example .env        # then fill in TURSO_DATABASE_URL and TURSO_AUTH_TOKEN
npm install
npm run db:init             # create tables
npm run db:seed             # insert seed data (NGOs, official, posts, shelters, ...)
npm run dev                 # API + Socket.IO on http://localhost:4000
```

Reset with a single command: `npm run db:reset`.

**Seed logins** (printed by `db:seed`) — with OTP, type `official@123` / `ngo@123`:

| Account              | Email                                         | Purpose             |
| -------------------- | --------------------------------------------- | ------------------- |
| District official    | `dm.chennai@example.gov.in` / `official@123` | District console    |
| NGO / rescue team    | `operations@chennairapidrescue.org` / `ngo@123` | NGO console        |

### Environment variables (`server/.env`)

| Variable                | Description                                            |
| ----------------------- | ------------------------------------------------------ |
| `TURSO_DATABASE_URL`    | Turso connection URL (e.g. `libsql://...`)                   |
| `TURSO_AUTH_TOKEN`      | Turso auth token                                       |
| `PORT`                  | API port (default `4000`)                              |
| `CLIENT_ORIGIN`         | CORS/Socket origin (default `http://localhost:5173`)         |
| `JWT_SECRET`            | JWT signing secret (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) |
| `JWT_EXPIRES_IN`        | Token lifetime (default `7d`)                          |
| `DEV_MODE`              | `true` = OTPs are logged + returned in API responses    |

> **Email OTP delivery:** in dev the 6-digit OTP is logged to the server console and also returned as `devCode` in
> the API response so the flow is fully testable. Production: wire a real provider (Resend / SendGrid / Postmark) in
> `server/services/emailService.js` (a comment marks the exact plug-in point).

---

## 3. Run the client (`/client`)

```bash
cd client
npm install
npm run dev                 # Vite on http://localhost:5173 (proxies /api + /socket.io to :4000)
```

The dev server proxies `/api` and `/socket.io` to the backend, so no CORS config is needed locally.

---

## What you can try right after seeding

Citizen (anonymous, no login anywhere):

- Landing page with a live **trust/impact strip** (real seeded numbers).
- `/report` — Report an Emergency shell (anonymous).
- `/track` — Track a report by token (try `trk_nagar_flood`).
- `/shelters` — verified shelters from the DB.

NGO:

- `/ngo/register` — open registration (starts unverified).
- `/ngo/login` — email + password → 6-digit email OTP → JWT → NGO console
  (Dashboard / Alerts / Dispatches / Team Status / Profile).

District:

- `/district/login` — seeded account → email OTP → district console
  (Overview / Incidents / Teams / Broadcasts / Audit Log).

Optional citizen magic-code account: `/citizen/login` (unlocks "My Reports" later; never gates any feature).

---

## API surface (Prompt 1)

Public (no auth):

- `GET /api/health`
- `GET /api/public/stats` — landing impact numbers
- `GET /api/public/shelters`
- `GET /api/public/track/:trackingToken` — shareable report tracking

Auth:

- `POST /api/auth/ngo/register` — open registration
- `POST /api/auth/ngo/login` → `{ needsOtp, devCode }`
- `POST /api/auth/ngo/verify-otp` → `{ token }`
- `POST /api/auth/district/login` → `{ needsOtp, devCode }`
- `POST /api/auth/district/verify-otp` → `{ token }`
- `POST /api/auth/citizen/request` + `POST /api/auth/citizen/verify` — optional magic-code

Protected:

- `GET /api/ngo/dashboard` `,/api/ngo/dispatches`, `/api/ngo/team-status` (JWT, role `ngo`)
- `GET /api/district/overview`, `/incidents`, `/teams`, `/broadcasts`, `/audit-log`, `POST /api/district/ngos/:id/verify` (JWT, role `district_official`)

---

## Socket.IO scaffold

A socket server is attached in `server/index.js`. The client `useSocket` hook (in `client/src/lib/socket.js`) connects
any visitor — anonymous citizens included — and can join a room scoped to `tracking:<token>` to later receive live
updates on their own report. A simple `ping`/`ping:result` proves the pipe works; real events land in Prompt 2.

---

## Database notes

- Uses the `@libsql/client` package (libSQL = SQLite-compatible).
- `INTEGER PRIMARY KEY AUTOINCREMENT` ids, `TEXT` for strings/enums/JSON columns, `REAL` for lat/lng,
  `TEXT` (ISO) for timestamps.
- Arrays/objects are stored as JSON in `TEXT` columns and go through `toJSON` / `fromJSON` in `server/models/db.js`. Work
  keep consistent everywhere.
- There is **no geo extension**; nearby search will use the haversine formula in Prompt 2.
- Schema + indexes: `server/db/migrations/001_init.sql`.