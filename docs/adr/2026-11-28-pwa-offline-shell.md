# 2026-11-28: PWA: offline shell, persisted reads and updates

Status: accepted

## Context

The web SPA is a first-class mobile target, but it had no web app manifest, no install surface and
no offline shell. The only service worker was the push worker created by `pulse-channels`, and a
launch without network rendered the boot error. The product decision (`fd8c4cbc`, `1d742503`,
`af2a5d82`, `7a59818b`, `fa3d8683`, `93d0763b`, `bf9a122c`) is: installable app, offline shell plus
the last read data of the root screens for 7 days (cap ~4 MB), update toast, caches cleared on
sign-out, and proof on the built image via `CDP Page.getInstallabilityErrors` instead of Lighthouse
(Lighthouse 13 no longer ships the PWA category).

## Decision

- Keep the hand-written `apps/web/public/sw.js` and inject the precache list at build time: the
  marker `/* __PRECACHE__ */ []` and `/* __BUILD_ID__ */ "dev"` are replaced by
  `apps/web/scripts/build-sw.mjs` from `dist/.vite/manifest.json`; `BUILD_ID` is 12 hex of sha256
  over the sorted URL list, caches are `intentra-precache-<BUILD_ID>` and
  `intentra-runtime-<BUILD_ID>`, and `activate` deletes every other `intentra-*` cache. No Workbox
  or `vite-plugin-pwa`.
- Navigation is network-first with the precached `/index.html` fallback and `/offline.html` when the
  shell is missing; only same-origin 2xx `text/html` responses are stored as the shell. `/api/*`,
  cross-origin and non-GET requests bypass the worker; other `/assets/` responses are cache-first.
- Persist reads with `@tanstack/query-persist-client-core` and `idb-keyval` in the IndexedDB
  `intentra.read-cache` (`keyval-store`/`keyval`), envelope `{buster: "intentra-pwa-v1", ownerId,
  createdAt, timestamp, clientState}`. The allow-list covers root reads (`["me"]`,
  `["me","context"]`, `["today"]`, `["intents","search"]`, `["projects"]`, `["projects","detail"]`,
  `["projects","runners"]`, `["runners"]`, `["runners","detail"]`, `["memory","bundle"|"graph"|
  "health"|"search"]`, `["notifications","list"|"unread-count"]`); intent detail/spec/evidence/
  messages/plan/findings/overview/versions, project members, `["memory","intent",id]`,
  `["search",q]` and `["settings"]` are never persisted. TTL is 604800000 ms, serialized cap is
  4194304 bytes with oldest-query eviction.
- Boot restores before the router is created. `readCache.restore(queryClient, {resolveOwner})`
  compares the envelope `ownerId` with the network `GET /api/auth/me` id: another account's
  snapshot is discarded before any authenticated render; a network failure keeps the snapshot for
  the offline shell; a 401 clears it.
- Sign-out is best-effort and ordered: revoke push, `readCache.clear()`, runtime Cache Storage
  clear, `BroadcastChannel("intentra.session")` announcement, then logout. `readCache.clear()` writes
  the synchronous `localStorage["intentra.read-cache.voided"] = "1"` marker before deleting, removes
  it only after a successful delete, and disables further persistence; the marker blocks the next
  restore and retries the delete. A 401 query or boot request does the same clear. The second tab
  drops its in-memory query cache, clears the persisted store and goes to `/login`.
- Install is offered only from «Ещё» and `/settings` (no automatic banner), with the iOS
  `Поделиться → На экран «Домой»` instruction; `beforeinstallprompt` is captured at startup.
  Updates: a waiting worker shows the non-auto-dismissing `Доступна новая версия` toast with
  `Обновить`; `SKIP_WAITING` is deferred while a dialog/sheet or one of the four inline forms is
  dirty, and the restore point (scroll and focus id) lives in `sessionStorage["intentra.pwa.update"]`.
- IdP avatars stay initials; `img-src 'self' data:` is not widened (`93d0763b`). Icons are one
  self-contained SVG declared twice (`purpose: any` and `purpose: maskable`), which Chromium accepts.
- The rollback path: redeploy the previous image; the old worker deletes unknown `intentra-*` caches on
  `activate`, a different `buster` is ignored, and the previous build does not read
  `intentra.read-cache` (accepted risk, data lives until TTL or sign-out).

## Consequences

- Every new root read must be added to the allow-list and the read-cache test; a new form outside
  `Dialog`/`Sheet` must call `useUnsavedWork` and get a component test.
- The precache budget is 2097152 bytes and fails the build; the initial JS budget still applies, so
  the PWA client stays small.
- The update and offline paths are proven by `pnpm -w e2e:pwa` on the built image (CDP installability,
  offline reload, update toast, cross-tab sign-out); actual installation remains a manual Chrome
  checklist.
