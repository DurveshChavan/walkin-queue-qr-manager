# Code0 Activity 2 — MongoDB Models, Indexes, TypeScript Migration & Strict Layering

**Tool:** Code0 (`frigga.code0`) VS Code Extension  
**Project:** Walk-in Queue and Auto-expiring QR Token Manager (`walkin-queue-qr-manager`)  
**Scope:** `server/src/models/`, `server/src/schemas/`, `server/src/controllers/`, `server/src/services/`, `server/src/routes/`, `server/tsconfig*.json`

## Prompt & Goal
Audit the three Mongoose collections (`User`, `Queue`, `Token`), check strict separation of `routes -> controllers -> services -> models`, and plan a safe migration of the entire backend (`src/` and `tests/`) from JavaScript to strict TypeScript.

## How Code0 Helped
- Reviewed all model definitions against the project contract and confirmed `Token` requires three distinct indexes: unique `{ queueId: 1, tokenNumber: 1 }`, lookup `{ queueId: 1, status: 1, tokenNumber: 1 }`, and 7-day TTL on `closedAt` (`expireAfterSeconds: 604800`).
- Identified a redundant `index: true` on `Queue.slug` (already `unique: true`) and suggested keeping a shared `AppError` in `server/src/utils/AppError.ts` to eliminate circular imports between middleware and services.
- Verified one-way layering across the API: controllers parse validated input and return HTTP status + JSON, while business logic stays inside services (`queueService -> tokenService`).

## What I Independently Verified & Changed
- Migrated all `server/src/` and `server/tests/` files to strict TypeScript (`tsconfig.json`, `tsconfig.build.json`, `src/types/express.d.ts`).
- Inferred request DTO types directly from Zod schemas via `z.infer` and typed the 6-state token transition map as `Readonly<Record<TokenStatus, readonly TokenStatus[]>>`.
- Added compound index `{ queueId: 1, status: 1, checkInExpiresAt: 1 }` on `Token.ts` to speed up query-time grace expiry scans.
- Replaced the N+1 loop in `listOwnerQueues()` with parallel expiry checks and a single bulk `$group` aggregation, and switched read queries to `.lean()`.
- Verified `User.toJSON` strips `passwordHash` so credential hashes can never leak in responses.
- Fixed a Vercel TypeScript transpiler issue (`TS2688`) by adding `server/vercel.json` (`installCommand: "npm install --include=dev"`, `buildCommand: "npm run build"`) and removing explicit `"types": ["node"]` from `server/tsconfig.json`.

## Outcome
- Zero-error `npm run typecheck --prefix server` and `npm run build --prefix server`.
- Auth and model test suite (`tests/auth.test.ts`: 9/9) passing with all required indexes verified.
- Live compiled backend deployed on Vercel (`https://walkin-queue-api.vercel.app/api/health`).
