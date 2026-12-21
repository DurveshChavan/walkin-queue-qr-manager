# Code0 Activity 3 — Atomic Concurrency Guard, State Machine, Security & Deployment Audit

**Tool:** Code0 (`frigga.code0`) VS Code Extension  
**Project:** Walk-in Queue and Auto-expiring QR Token Manager (`walkin-queue-qr-manager`)  
**Scope:** `server/src/services/queueService.ts`, `server/src/services/tokenService.ts`, `server/src/middleware/`, `client/src/pages/`, `client/vercel.json`, `.gitignore`

## Prompt & Goal
Cross-check the core write paths (`POST /api/queues/:slug/tokens`, `PATCH /api/queues/:slug/next`, `GET /api/tokens/:id`, `PATCH /api/tokens/:id/status`, `POST /api/queues/:slug/simulate`), visitor security, frontend polling cleanup, and deployment hygiene prior to final shipping.

## How Code0 Helped
- Highlighted that Express 5 leaves `req.body` as `undefined` on empty `POST` requests, so validation middleware and handlers must guard with `req.body ?? {}`.
- Flagged the race window between `Queue.findOneAndUpdate` incrementing `activeCount` and `Token.create(...)` failing: if token creation throws, `activeCount` must be rolled back atomically.
- Reviewed visitor self-cancellation authentication and recommended constant-time comparison (`crypto.timingSafeEqual`) for `publicSecret` plus ensuring `publicSecret` is stripped from all read endpoints.
- Flagged that `POST /api/queues/:slug/simulate` should only be available to the demo organizer account (`demo@walkinqueue.dev`) rather than real organizer accounts.

## What I Independently Verified & Changed
- Verified the atomic capacity guard (`Queue.findOneAndUpdate` with `$expr: { $lt: ['$activeCount', '$maxCapacity'] }` and `$inc`) against real MongoDB Atlas in `tests/queue.test.ts`: 8 simultaneous joins on `maxCapacity: 5` returned exactly **5x `201`** (sequential tokens `[1, 2, 3, 4, 5]`) and **3x `409 Conflict` (`QUEUE_FULL`)**.
- Enforced query-time grace expiry on `GET /api/tokens/:id`, `PATCH /api/queues/:slug/next`, `GET /api/queues/:slug`, and `GET /api/queues/:slug/tokens`, clamping `activeCount >= 0` to prevent double decrements.
- Restricted `POST /api/queues/:slug/simulate` to `demo@walkinqueue.dev` on both backend (`403 DEMO_ONLY`) and frontend UI.
- Verified `client/vercel.json` rewrites `/(.*) -> /index.html` so direct QR scans on `/q/:slug` and `/pass/:tokenId` work without server 404s, and added a responsive playable **404 Brick Breaker** route for unknown client paths.
- Audited all React `setInterval`/`setTimeout` hooks for unmount cleanup, verified `localStorage` active-pass recovery (`Resume live pass`) and 1-click expired rejoin (`Rejoin as <name>` vs `Use different details`), and fixed the `Copy link` button overflow in `QrCodeCard.jsx`.
- Verified `git ls-files` tracks only `.env.example` templates and contains zero secrets, temp files, or stray review notes.

## Outcome
- Full Vitest + Supertest suite passing: **4 files, 37/37 tests passed**.
- Clean Vite production build (`client/dist/`) and dual Vercel production deployment (`walkin-queue-api` and `walkin-queue-app`).
