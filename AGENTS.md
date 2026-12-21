# Project Rules — Walk-in Queue and Auto-expiring QR Token Manager
- Stack: MongoDB (Mongoose), Express 5 (ESM), React (Vite), Node.js 22 LTS.
- Monorepo layout: /client (React frontend) and /server (Express backend).
- Backend layers: routes -> controllers -> services -> models + middleware + schemas (Zod).
- Express 5 rules: Use named wildcards (/*splat), never bare (*). Let async errors bubble to centralized error middleware.
- MongoDB rules: Enforce atomic token issuance via findOneAndUpdate, store real BSON Dates, and validate expiry at query time + TTL index.
- Security: Validate all inputs and env vars with Zod. Never hardcode secrets or open CORS to *.

# Project Contract: Walk-in Queue and Auto-expiring QR Token Manager

## 1. Naming & Stack
- Application Name: Walk-in Queue and Auto-expiring QR Token Manager
- Repository Slug: walkin-queue-qr-manager
- Stack: MongoDB (Mongoose), Express 5.x (ESM), React (Vite), Node.js 22 LTS.

## 2. Express 5 & Backend Layering
- Use ESM ("type": "module") across server/.
- NEVER use Express 4 bare wildcards like app.get('*'). Use named wildcards (/*splat) only if needed.
- Rely on Express 5 native async Promise error forwarding to centralized error middleware.
- Enforce strict layered architecture: routes -> controllers -> services -> models.
- Keep controllers thin (parse validated input, call service, send HTTP status + JSON). Put business logic in services.
- Validate all request payloads, route params, and startup env vars with Zod.
- Call app.listen() ONLY after mongoose.connect() resolves successfully.

## 3. MongoDB & Concurrency Invariants
- Store all timestamps as native BSON Date objects (never formatted strings).
- Use atomic Queue.findOneAndUpdate with $expr capacity guard ($lt: ['$activeCount', '$maxCapacity']) + $inc for issuing tokens (return 409 Conflict if closed or full).
- Enforce strict 6-state Token state machine: WAITING -> CALLED -> SERVING -> COMPLETED | EXPIRED | CANCELLED. Reject illegal jumps with 409 Conflict.
- Pair MongoDB 7-day TTL index on closedAt with query-time expiration checks (checkInExpiresAt <= now).

## 4. Security & Testing
- Apply helmet, strict CORS origin allowlist (CLIENT_ORIGIN), express-rate-limit on public token creation, and JWT owner checks on organizer endpoints.
- Cover all core write paths and the atomic concurrency guard with Vitest + Supertest integration tests.
