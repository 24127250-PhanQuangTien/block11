# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Multi-room realtime chat (HCMUS Web course, "Block 11"). This project is currently an exercise from the course slides: https://pub.nndkhoa9.win/web/week10/block11-realtime-chat-interactive.html (slide 34). Plain JavaScript ESM everywhere — no TypeScript. npm workspaces: `server/` (Express + raw `ws` + Prisma/PostgreSQL) and `client/` (React 18 + Vite + Tiptap). Project docs (README, `docs/DESIGN.md`) are in Vietnamese.

The authoritative spec is `PROMPT_block11_chat.md` (data model, HTTP/WS contracts, required server rules, test scenarios). `PROGRESS_FIX.md` is the current work checklist (spec audit done 2026-12-04; remaining open items are cosmetic UI in Phase C, marked "Hoãn"). Update these checklists and `AGENT_LOG.md` when completing phases.

## Commands

```bash
docker compose up -d                         # PostgreSQL 16 on :5433 (db block11_chat, postgres/postgres) + SeaweedFS (S3 :8333, filer UI :8888)
                                             # first time: cp seaweedfs/s3.example.json seaweedfs/s3.json and put the same keys in server/.env
npm install                                  # root installs both workspaces + Playwright

cd server
npx prisma migrate dev                       # apply migrations (schema: server/prisma/schema.prisma)
npm run prisma:seed                          # idempotent seed of rooms "Chung" and "Web"
npm run dev                                  # node --watch src/index.js, port 4000; DEBUG=1 enables [WS] logs

cd client && npm run dev                     # Vite on :5173, proxies /api, /uploads, /ws to :4000
cd client && npm run build                   # output in client/dist (committed)
```

Tests (from repo root, PostgreSQL migrated + seeded). `playwright.config.js` reuses running dev servers on :4000/:5173 or starts them via `webServer`; tests hardcode `http://localhost:4000` / `ws://localhost:4000/ws`. Each run uses unique data, so reruns are safe:

```bash
npm test                                     # playwright test: tests/e2e.spec.js + node-scripts.spec.js (runs hostile.mjs, two-clients.mjs)
npx playwright test -g "malicious HTML"      # single Playwright test by title
node tests/hostile.mjs                       # raw-WS security checks (PASS/FAIL output, needs server running)
node tests/two-clients.mjs                   # same-room / cross-room broadcast checks
```

Server reads `server/.env` (`PORT`, `DATABASE_URL`, `CLIENT_ORIGIN`, `STORAGE_DRIVER`, `S3_*`; see `.env.example`). Prisma (and `uploads/` when `STORAGE_DRIVER=local`) resolve relative to `process.cwd()`, so run the server from `server/`. The server exits at startup if the object store is unreachable (it creates the bucket if missing).

## Architecture

**Message flow** (spans client `App.jsx`, `server/src/api.js`, `websocket.js`, `sanitizer.js`):
1. Optional image: client `POST /api/images` (multipart field `image`) → magic-byte check via `file-type`, re-encode/strip metadata/cap 2000px with `sharp`, stored under key `<32-hex>.<ext>` in the object store (`server/src/storage/`: SeaweedFS via its S3 gateway with `@aws-sdk/client-s3`, or local disk; ported from Block10), `Image` row with `status: 'unattached'`. Returns `{imageId, url}`.
2. Client sends WS `message:send {clientMessageId, roomId, content, imageId?}` after a prior `join {roomId, displayName}` (displayName is stored per-connection at join time).
3. Server: zod-validate → reject if `roomId` ≠ joined room (`NOT_IN_ROOM`) → `sanitizeMessageContent` (allowlist `p br strong em ul ol li a`, links forced to http/https/mailto + `target=_blank rel=noopener noreferrer`) → empty-check on the derived plain text → Prisma transaction (claim image `unattached→attached`, create `Message`).
4. Only after DB success: `message:ack` to sender, `message:new` broadcast to the room's `Set` of sockets. Duplicate `clientMessageId` (Prisma `P2002`) re-acks the existing row without re-broadcasting — this is the idempotency/retry mechanism.
5. Client renders `contentHtml` via `dangerouslySetInnerHTML` after DOMPurify (defense in depth; the server sanitizer is the trust boundary).

**Key invariants**
- Room membership lives in in-memory `Map`s inside `setupWebSocket` (single-instance only). `roomId` must be a number end-to-end — a past bug came from string/number mismatch.
- `formatMessageResponse` (sanitizer.js) defines the single message shape used by HTTP history, ack, and broadcast; keep them identical.
- History API: `GET /api/rooms/:id/messages` with `beforeId` (older page) or `afterId` (catch-up after reconnect), always returned ascending by `id`. Client merges HTTP + WS results by `id`, and matches optimistic messages by `clientMessageId`.
- HTTP errors use `{error: {code, message}}`. WS error frames are `{type: 'error', code, message, clientMessageId?}`; the client marks the matching pending message failed ("Gửi lại" resends the same frame) or shows a toast.
- `message:new` goes to the other sockets in the room only; the sender gets `message:ack`. Client pure helpers (merge/sort by id, DOMPurify config, backoff) live in `client/src/chat.js`.
- `cleanup.js` deletes `unattached` images older than 24h, hourly (object first; the row is kept for retry if storage is down).
- Images are served by `media.js` at `GET /uploads/:key`: key regex check, `Image` row lookup (id = key prefix) for the Content-Type, then streamed from the object store (404 missing, 502 storage error). Always go through `getObjectStore()`, never `fs`, for image bytes.
