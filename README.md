# Walk-in Queue and Auto-expiring QR Token Manager

A full-stack **MERN** application (**TypeScript** Express 5 backend + React/Vite frontend + MongoDB Atlas) for managing live walk-in queues with scannable QR codes, atomic capacity-safe token issuance, auto-expiring check-in grace windows, and MongoDB aggregation analytics.

Built as a practical Software Developer Intern technical assessment for **Frigga Cloud**.

- **Author:** Durvesh Chavan
- **GitHub Repository:** https://github.com/DurveshChavan/walkin-queue-qr-manager
- **Live Frontend (Vercel):** https://walkin-queue-app.vercel.app
- **Live Backend API (Vercel):** https://walkin-queue-api.vercel.app/api/health

---

## 1. Problem & Core Features

Clinics, college admin desks, campus labs, and local service counters struggle with crowded physical lines, zero wait-time visibility, and missed turns when people step away.

This application solves that with two frictionless workflows:

- **Organizer Console (JWT Protected + 1-Click Demo Login):**
  - Launch instantly via **Instant demo login** (`POST /api/auth/demo` idempotently seeds the demo organizer and `City Clinic — Morning OPD`).
  - Create multiple service counters with custom `maxCapacity` (1–500) and check-in `graceMinutes` (1–60).
  - Toggle queues Open/Paused, adjust capacity and grace limits live, and copy or download printable **QR Code PNGs** encoding `/q/:slug` (stacked full-width actions prevent sidebar overflow).
  - Click **Simulate 5 walk-ins** *(demo organizer account only — hidden in UI and blocked with `403` on the backend for regular accounts)* to evaluate the entire lifecycle in seconds.
  - Manage turns from a 3-column live desk console: scrollable **Counters** list + **Desk QR pass** (left), Counter Header (with location/grace/capacity in the right corner) -> **Live queue board** with `Active` / `Closed` tabs (center), and vertically stacked **MongoDB Aggregation Analytics** (right).
  - Unified **light/dark design system** (`#EAE6DE` sand, `#050E14` deep ink, `#226192` blue, `#EF8557` orange reserved for `CALLED` & countdown timers) with an animated radial View Transition toggle, restrained micro-interactions, and a playable responsive **404 Brick Breaker** fallback on unknown routes.

- **Zero-Login Visitor Flow (`/q/:slug` & `/pass/:tokenId`):**
  - Scan the counter QR code or open the public link with **no account required**.
  - View live open/full status, people waiting, capacity meter, currently serving token, and estimated wait time.
  - Enter name (+ optional note) to receive a numbered ticket pass (`#1`, `#2`, ...).
  - Track live **People Ahead** via automatic 5-second polling (`useEffect` cleaned up on unmount).
  - When status flips to **`CALLED`**, a live **1-second ticking countdown timer** with smooth progress bar instructs the visitor to check in before expiration.
  - If a visitor presses Back, closes their tab, or re-scans the QR code, their active pass is automatically recovered from `localStorage` via a **Resume Your Live Pass** banner on `/q/:slug`.
  - If a pass expires or is cancelled, visitors can choose **Rejoin with Same Details** (1-click, no retyping) or **Use Different Details**.
  - Cancel safely anytime while `WAITING` via an inline two-step **Leave Queue** button authenticated with a per-token 32-char hex `publicSecret` stored in `sessionStorage`.

---

## 2. Technologies Used

| Layer | Technologies |
| :--- | :--- |
| **Database** | MongoDB Atlas M0 + Mongoose 8 (typed schemas, native BSON `Date` fields, unique compound index, lookup index, 7-day TTL index, aggregation pipelines) |
| **Backend** | **TypeScript 5 (strict)**, Node.js 22+ LTS, Express 5 (ESM `"type": "module"`), Zod (`z.infer` DTO types), Helmet, strict CORS allowlist (including explicit `null` origin rejection), `express-rate-limit`, `express.json({ limit: '100kb' })`, `bcryptjs`, `jsonwebtoken`, `dotenv`, `tsx` |
| **Frontend** | React 19 (Vite 6, `.jsx`), `react-router-dom` 7, `qrcode`, `lucide-react`, responsive custom CSS |
| **Testing** | Vitest 3 + Supertest 7 (TypeScript test suite: unit, edge-case, and real MongoDB integration + concurrency race suite) |
| **Deployment** | Both `server/` (compiled TypeScript Express app on Vercel Functions with cached Mongoose pool) and `client/` (Vite SPA with `vercel.json` rewrite) hosted on **Vercel** + MongoDB Atlas |
| **AI Tooling** | **Code0 (`frigga.code0`)** VS Code Extension |

---

## 3. Application Architecture & Data Model

### System Architecture

```mermaid
flowchart LR
  Visitor["Visitor Mobile (/q/:slug, /pass/:tokenId)"] -->|REST JSON| API["Express 5 TypeScript API (Vercel Function)"]
  Organizer["Organizer Dashboard (/, /dashboard)"] -->|Bearer JWT + REST| API
  subgraph Server["server/src (Strict Typed ESM -> dist/)"]
    R["routes/*.ts"] --> M["middleware/*.ts (auth, rateLimiter, validate)"]
    M --> C["controllers/*.ts (thin RequestHandlers)"]
    C --> S["services/*.ts (atomic engine, state machine, analytics)"]
    S --> D["models/*.ts (User, Queue, Token)"]
  end
  API --> Server
  D --> DB[("MongoDB Atlas M0\n(Cached Mongoose Pool)")]
```

### Monorepo Structure

```text
walkin-queue-qr-manager/
├── .agents/skills/SKILL.md     # Architectural contract & Express 5 / MongoDB invariants
├── AGENTS.md                   # Project rules for coding & review agents
├── README.md
├── server/                     # Strict TypeScript Node.js 22+ ESM Express 5 API
│   ├── .env.example
│   ├── tsconfig.json           # Strict typechecking across src/ & tests/
│   ├── tsconfig.build.json     # Compiles src/ -> dist/
│   ├── src/
│   │   ├── types/express.d.ts  # Express Request augmentation (user, validated)
│   │   ├── config/             # env.ts (Zod fail-fast + trimming), db.ts (Vercel globalThis cache)
│   │   ├── middleware/         # auth.ts, validate.ts, rateLimiter.ts, errorHandler.ts
│   │   ├── models/             # User.ts, Queue.ts, Token.ts (typed Mongoose Models)
│   │   ├── schemas/            # authSchemas.ts, queueSchemas.ts (Zod + z.infer DTOs)
│   │   ├── services/           # authService.ts, queueService.ts, tokenService.ts
│   │   ├── controllers/        # Thin typed RequestHandlers
│   │   ├── routes/             # authRoutes.ts, queueRoutes.ts, tokenRoutes.ts
│   │   ├── utils/AppError.ts   # Shared typed error class (zero circular deps)
│   │   ├── app.ts              # Exported Express app (testable + Vercel default export)
│   │   └── server.ts           # Local entry (awaits connectDB before app.listen)
│   └── tests/
│       ├── health.test.ts      # Health, CORS (incl. Origin: null), 404, errorHandler (8 tests)
│       ├── edgeCases.test.ts   # Env validation, DB reconnect/cooldown, prod masking & DB outage (12 tests)
│       ├── auth.test.ts        # Models, indexes, JWT middleware, auth/demo routes (9 tests)
│       └── queue.test.ts       # Real MongoDB E2E + atomic concurrency race test (8 tests)
└── client/                     # React + Vite SPA
    ├── .env.example
    ├── vercel.json             # SPA rewrite (/(.*) -> /index.html) for QR scans
    └── src/
        ├── api/client.js       # Fetch wrapper, Bearer JWT, visitor localStorage/sessionStorage helpers
        ├── hooks/useTheme.js   # Persistent light/dark theme hook with radial View Transition
        ├── components/         # AnalyticsStrip, ArrowRelay, BrandMark, CursorRing, HealthBanner, QrCodeCard, RollText, ThemeToggle
        └── pages/              # AuthPage, DashboardPage, PublicJoinPage, VisitorPassPage, NotFoundPage (404 Brick Breaker)
```

### 3 MongoDB Collections & Indexes

1. **`users`**: `name`, `email` (unique, lowercase, trimmed), `passwordHash` (stripped via `toJSON` and never returned in API responses), `timestamps`.
2. **`queues`**: `ownerId` (ref `User`, indexed), `name`, `locationLabel`, `slug` (unique), `isOpen`, `maxCapacity` (1–500), `graceMinutes` (1–60), `lastTokenNumber`, `activeCount`, `timestamps`.
3. **`tokens`**: `queueId`, `tokenNumber`, `visitorName`, `visitorNote`, `status` (`WAITING | CALLED | SERVING | COMPLETED | EXPIRED | CANCELLED`), native BSON `Date` fields (`issuedAt`, `calledAt`, `checkInExpiresAt`, `servedAt`, `completedAt`, `closedAt`), `publicSecret` (32-char hex).
   - **Unique compound index:** `{ queueId: 1, tokenNumber: 1 }`
   - **Lookup index:** `{ queueId: 1, status: 1, tokenNumber: 1 }`
   - **Grace-expiry index:** `{ queueId: 1, status: 1, checkInExpiresAt: 1 }`
   - **TTL index:** `{ closedAt: 1 }` with `expireAfterSeconds: 604800` (7 days)

### Key Backend Invariants

- **Atomic Concurrency Guard:** Tokens are issued using a single `Queue.findOneAndUpdate({ slug, isOpen: true, $expr: { $lt: ['$activeCount', '$maxCapacity'] } }, { $inc: { lastTokenNumber: 1, activeCount: 1 } }, { new: true })`. Simultaneous walk-ins never receive duplicate numbers or exceed capacity (`409 Conflict`).
- **Strict Typed 6-State Machine (`Readonly<Record<TokenStatus, readonly TokenStatus[]>>`):**
  - `WAITING -> CALLED` (owner via Call Next)
  - `CALLED -> SERVING -> COMPLETED` (owner)
  - `CALLED -> EXPIRED` (owner skip or query-time grace expiry)
  - `WAITING -> CANCELLED` (visitor via constant-time `publicSecret` check, or owner)
  - Illegal jumps (e.g. `WAITING -> COMPLETED`) are rejected with `409 Conflict`.
- **Query-Time Expiry + Non-Negative `activeCount`:** Because MongoDB's background TTL monitor sweeps roughly every 60 seconds, `GET /api/tokens/:id`, `PATCH /api/queues/:slug/next`, `GET /api/queues/:slug`, and `GET /api/queues/:slug/tokens` immediately expire overdue `CALLED` tokens atomically and clamp `activeCount >= 0`.
- **Hardened Express 5 Security:** Explicit `express.json({ limit: '100kb' })`, strict CORS allowlist rejecting both unknown origins and literal `Origin: null`, `helmet()`, Zod fail-fast env validation (including `NODE_ENV` whitespace trimming), and production masking of unhandled 4xx/5xx error messages.

---

## 4. REST API Reference

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Liveness & Mongoose connection state |
| `GET` | `/api/health/ready` | Public | Readiness probe (`200` connected / `503` disconnected) |
| `POST` | `/api/auth/register` | Public | Register organizer (`bcryptjs`, returns JWT) |
| `POST` | `/api/auth/login` | Public | Sign in organizer (returns JWT) |
| `POST` | `/api/auth/demo` | Public | Idempotently seeds demo organizer + sample counter and returns JWT |
| `POST` | `/api/queues` | JWT Owner | Create a service counter with unique URL-safe slug |
| `GET` | `/api/queues` | JWT Owner | List owner's queues with live counts |
| `GET` | `/api/queues/:slug` | Public | Public queue summary, waiting count, active token & EWT |
| `PATCH` | `/api/queues/:slug` | JWT Owner | Toggle `isOpen` or update `maxCapacity` / `graceMinutes` |
| `GET` | `/api/queues/:slug/tokens` | JWT Owner | Active + recent closed tokens for the live board (no `publicSecret`) |
| `POST` | `/api/queues/:slug/tokens` | Public (Rate-Limited) | Atomically issue a walk-in token (`201` / `409` full or closed / `429`) |
| `PATCH` | `/api/queues/:slug/next` | JWT Owner | Expire overdue `CALLED` tokens and call lowest `WAITING` token |
| `GET` | `/api/queues/:slug/analytics` | JWT Owner | MongoDB aggregation: rolling avg wait, served, no-show %, 24h volume |
| `POST` | `/api/queues/:slug/simulate` | Demo Organizer JWT | Add up to 5 realistic walk-ins via the atomic issuance service (`403 DEMO_ONLY` for non-demo accounts) |
| `GET` | `/api/tokens/:id` | Public | Live visitor pass status, `positionAhead`, `remainingSeconds`, query-time expiry |
| `PATCH` | `/api/tokens/:id/status` | JWT Owner / `publicSecret` | Strict state-machine transitions & visitor cancellation |

---

## 5. Setup, Installation & Running Locally

### Prerequisites
- Node.js 22+ LTS
- MongoDB Atlas M0 cluster (or local MongoDB instance)

### 1. Clone & Install

```bash
git clone https://github.com/DurveshChavan/walkin-queue-qr-manager.git
cd walkin-queue-qr-manager

npm install --prefix server
npm install --prefix client
```

### 2. Configure Environment Variables

Copy both example templates and fill in real values:

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

- `server/.env`:
  ```env
  NODE_ENV=development
  PORT=5000
  MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/walkin_queue?retryWrites=true&w=majority
  JWT_SECRET=replace_with_at_least_16_random_characters
  CLIENT_ORIGIN=http://localhost:5173
  ```
- `client/.env`:
  ```env
  VITE_API_URL=http://localhost:5000
  ```

### 3. Run Locally

```bash
# Terminal 1 — TypeScript Backend API (http://localhost:5000)
npm run dev --prefix server

# Terminal 2 — Frontend SPA (http://localhost:5173)
npm run dev --prefix client
```

---

## 6. Testing & Verification

```bash
# Typecheck + compile TypeScript backend
npm run typecheck --prefix server
npm run build --prefix server

# Full Vitest + Supertest suite (4 files, 37 tests incl. real MongoDB concurrency race)
npm test --prefix server

# Build React production bundle
npm run build --prefix client
```

### Verified Test Coverage Summary

- **`tests/health.test.ts` (8 tests):** `/api/health`, strict CORS rejection (including literal `Origin: null`), JSON 404 fallback, errorHandler mappings.
- **`tests/edgeCases.test.ts` (12 tests):** Wildcard/null/path/credential rejection in `CLIENT_ORIGIN`, `NODE_ENV` whitespace trimming, Mongoose connection pooling & retry cooldown, production error masking, malformed JSON (`400`), payload size limit (`413`), production DB outage (`503`), object `CastError` sanitization, nested cause `11000` duplicate keys.
- **`tests/auth.test.ts` (9 tests):** `User`, `Queue`, `Token` schemas & required indexes, `passwordHash` stripping, `requireAuth` JWT validation, register/login/409/401, idempotent `POST /api/auth/demo`.
- **`tests/queue.test.ts` (8 real MongoDB tests against isolated `walkin_queue_test` DB):**
  1. `GET /api/health` connected check.
  2. Zod payload & malformed ObjectId validation (`400`).
  3. Unauthenticated (`401`) and non-owner (`403`) organizer route protection.
  4. **Concurrency Race Test:** 8 simultaneous `POST /api/queues/:slug/tokens` requests on `maxCapacity: 5` produce **exactly 5x `201`** (sequential tokens `[1, 2, 3, 4, 5]`) and **exactly 3x `409 Conflict` (`QUEUE_FULL`)**.
  5. State machine rejects illegal jumps (`WAITING -> COMPLETED` → `409`), enforces constant-time `publicSecret` on visitor cancel, and never leaks `publicSecret`.
  6. Query-time check-in grace expiry transitions overdue `CALLED` tokens to `EXPIRED` and prevents double-decrement of `activeCount`.
  7. MongoDB Aggregation Pipeline computes exact `totalServed`, `totalExpired`, `noShowRatePercent`, `activeWaiting`, and `hourlyVolume`.
  8. `POST /api/queues/:slug/simulate` respects remaining capacity and stops cleanly with `QUEUE_FULL`.

---

## 7. Screenshots

| Light Mode Landing | Dark Mode Landing |
| :---: | :---: |
| ![Landing page light mode](docs/screenshots/01-landing-light-desktop.png) | ![Landing page dark mode](docs/screenshots/02-landing-dark-desktop.png) |

| Organizer Call Board & Stacked QR Card | Mobile Public Join (`/q/:slug`) |
| :---: | :---: |
| ![Organizer dashboard live board](docs/screenshots/03-dashboard-live-board.png) | ![Mobile public join page](docs/screenshots/04-public-join-mobile.png) |

| Live Pass (`CALLED` Countdown) | Playable 404 Brick Breaker |
| :---: | :---: |
| ![Live visitor pass countdown](docs/screenshots/05-live-pass-called-countdown.png) | ![404 Brick Breaker fallback](docs/screenshots/06-404-brick-breaker.png) |

| Automated Tests (`37/37` Passing) | Code0 (`frigga.code0`) VS Code Session |
| :---: | :---: |
| ![Vitest 37 passing tests](docs/screenshots/07-tests-37-passing.png) | ![Code0 VS Code session](docs/screenshots/08-code0-vscode-session.png) |

---

## 8. 30-Second Evaluator Walkthrough

1. Open **https://walkin-queue-app.vercel.app** and click **Instant demo login**.
2. In the dashboard, click **Simulate 5 walk-ins** and then **Call next**.
3. Click **Open public join page** (or scan the Desk QR PNG on your phone) to grab a live pass at `/q/:slug`.
4. Watch `/pass/:tokenId` auto-poll every 5 seconds, tick down when called, and allow **Leave queue** while waiting.
5. Return to the dashboard and click **Start serving → Complete** or **Mark expired** to watch the MongoDB analytics strip and 24-hour volume chart update live.

---

## 9. AI Development Experience — Code0 (`frigga.code0`)

This project used **Code0 (`frigga.code0`)** inside VS Code for architectural planning, code review, flow tracing, and verification audits, governed by shared contract files (`AGENTS.md` and `.agents/skills/SKILL.md`).

Detailed standalone logs are published in [`docs/`](docs/):
- [Code0 Activities Summary](docs/code0-activities-summary.md)
- [Activity 1 — Phase 1 Scaffold, Express 5 Audit & Error Hardening](docs/code0-activity-1.md)
- [Activity 2 — MongoDB Models, Indexes, TypeScript Migration & Strict Layering](docs/code0-activity-2.md)
- [Activity 3 — Atomic Concurrency Guard, State Machine, Security & Deployment Audit](docs/code0-activity-3.md)

### 5 Documented Code0 Activities

1. **Phase 1 Scaffold & Express 5 Review (Read-Only Audit)**
   - **How Code0 Helped:** Traced `GET /api/health` across `server/src/server.ts`, `app.ts`, `config/env.ts`, `config/db.ts`, and `middleware/errorHandler.ts` to audit Express 5 compatibility, Vercel connection caching, and error handling.
   - **What I Independently Verified:** Fixed potential production error message leakage in `errorHandler.ts`, added `express.json({ limit: '100kb' })`, explicitly rejected `Origin: null` in CORS, and added `tests/edgeCases.test.ts` covering DB retry cooldown, `CastError` sanitization, and production DB outages.
   - **Outcome:** Resilient health/readiness endpoints (`/api/health` and `/api/health/ready`), safe serverless Mongoose caching via `globalThis.__mongooseCache`, and strict CORS origin allowlisting verified live.

2. **Schema, Index & Auth Safety Verification**
   - **How Code0 Helped:** Reviewed `server/src/models/` (`User.ts`, `Queue.ts`, `Token.ts`) and the auth service/middleware layer against our `AGENTS.md` contract.
   - **What I Independently Verified:** Confirmed `Token` defines all three required indexes (unique `{ queueId: 1, tokenNumber: 1 }`, lookup `{ queueId: 1, status: 1, tokenNumber: 1 }`, and 7-day TTL on `closedAt`), `User.toJSON` strips `passwordHash`, and `POST /api/auth/demo` is idempotent with duplicate-key fallback.
   - **Outcome:** Eliminated a redundant `index: true` on `Queue.slug` and verified 9/9 auth & model tests pass.

3. **Strict Layer Separation & TypeScript Migration**
   - **How Code0 Helped:** Audited backend imports across `routes -> controllers -> services -> models` to verify thin controllers and zero circular dependencies before migrating the entire backend to strict TypeScript.
   - **What I Independently Verified:** Kept `AppError` in `utils/AppError.ts`, enforced one-way service dependencies (`queueService -> tokenService`), inferred request DTO types directly from Zod schemas (`z.infer`), and typed the state machine with `Readonly<Record<TokenStatus, readonly TokenStatus[]>>`.
   - **Outcome:** Clean zero-error `tsc --noEmit` typecheck and `dist/` production build compiled for Vercel.

4. **Atomic Concurrency, State Machine & Security Hardening**
   - **How Code0 Helped:** Cross-checked `POST /api/queues/:slug/tokens`, `GET /api/tokens/:id`, and `PATCH /api/tokens/:id/status` for race conditions, secret leaks, ObjectId errors, and Express 5 pitfalls.
   - **What I Independently Verified:** Handled Express 5's `undefined` `req.body` on empty `POST` requests (`req.body ?? {}`), added constant-time `crypto.timingSafeEqual` for visitor `publicSecret` checks, ensured `publicSecret` is stripped from read endpoints, and added rollback logic if `Token.create` fails after incrementing `activeCount`.
   - **Outcome:** 37/37 Vitest + Supertest tests passing, including the real MongoDB `Promise.all` concurrency race test (5× `201`, 3× `409`).

5. **Deployment Hygiene & Repository Audit**
   - **How Code0 Helped:** Reviewed `.gitignore`, `.env.example` templates, wildcard route patterns, and React timer cleanup before publishing.
   - **What I Independently Verified:** Checked `git ls-files` to confirm only `.env.example` files are tracked (zero secrets in Git), confirmed zero bare `*` Express 4 wildcards in `server/src/`, verified every React `setInterval`/`setTimeout` cleans up on unmount, and verified `client/vercel.json` rewrites prevent 404s on direct QR scans.
   - **Outcome:** Clean public GitHub commit history and dual Vercel production deployment (`server/` + `client/`) verified end-to-end.

---

## 10. Known Limitations

- **Serverless Rate Limiter Store:** Because the Express backend runs on Vercel Functions, `express-rate-limit`'s default in-memory store resets on cold instances and is not shared across concurrent lambda containers. A production scale-up would back it with Redis / Upstash.
- **5-Second Polling vs. WebSockets:** Visitor passes poll `GET /api/tokens/:id` every 5 seconds (and the dashboard refreshes every 8 seconds) for stateless reliability on serverless hosting rather than persistent WebSockets.
- **MongoDB TTL Sweep Interval:** MongoDB's background TTL monitor runs roughly every 60 seconds for 7-day cleanup of `closedAt` documents; active check-in grace deadlines are enforced immediately at query time on every read/transition.
- **Cold-Start Latency:** Initial requests to a cold serverless function or Atlas M0 wake-up may pause briefly, mitigated by the frontend `/api/health` warm-up banner.
