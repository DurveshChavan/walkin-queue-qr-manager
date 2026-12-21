# Code0 Activity 1 — Phase 1 Scaffold, Express 5 Audit & Error Hardening

**Tool:** Code0 (`frigga.code0`) VS Code Extension  
**Project:** Walk-in Queue and Auto-expiring QR Token Manager (`walkin-queue-qr-manager`)  
**Scope:** `server/src/server.ts`, `server/src/app.ts`, `server/src/config/env.ts`, `server/src/config/db.ts`, `server/src/middleware/errorHandler.ts`

## Prompt & Goal
Run a read-only Express 5 and deployment-readiness audit on the Phase 1 backend scaffold against `AGENTS.md`:
- Verify ESM module imports and Express 5 routing (no bare `*` wildcards).
- Trace `GET /api/health` and `GET /api/health/ready` from HTTP entry through Mongoose connection state.
- Check serverless Mongoose connection caching for Vercel Functions.
- Surface any error-handling, CORS, or startup edge cases.

## How Code0 Helped
- Traced startup order to confirm `app.listen()` only executes after `mongoose.connect()` resolves during local runs (`server/src/server.ts`), while `server/src/app.ts` exports the bare Express instance for Supertest and Vercel serverless invocation.
- Flagged that Express 5 forwards rejected async promises directly to error middleware, so the centralized `errorHandler.ts` must avoid leaking raw internal 4xx/5xx error messages when `NODE_ENV=production`.
- Highlighted missing body-size caps and literal `Origin: null` handling in the initial CORS allowlist.

## What I Independently Verified & Changed
- Added explicit `express.json({ limit: '100kb' })` to block oversized JSON payloads (`413`).
- Updated CORS configuration to explicitly reject unknown origins and literal `Origin: null` with `403 CORS_FORBIDDEN`.
- Wrapped `NODE_ENV` in `z.preprocess(...)` inside `server/src/config/env.ts` and trimmed `process.env.NODE_ENV?.trim()` inside `server/src/middleware/errorHandler.ts` so trailing whitespace or `\r\n` from CLI env uploads never bypasses startup validation or production error masking.
- Added `server/tests/edgeCases.test.ts` (12 tests) covering env validation failures, Mongoose connection pooling and retry cooldown, malformed JSON (`400`), oversized payload (`413`), object `CastError` sanitization, nested `11000` duplicate keys, and production DB outage (`503`).

## Outcome
- Clean `GET /api/health` and `GET /api/health/ready` endpoints backed by `globalThis.__mongooseCache`.
- Zero Express 4 bare wildcard routes anywhere in `server/src/`.
- All health and edge-case tests passing in Vitest + Supertest (`tests/health.test.ts`: 8/8, `tests/edgeCases.test.ts`: 12/12).
