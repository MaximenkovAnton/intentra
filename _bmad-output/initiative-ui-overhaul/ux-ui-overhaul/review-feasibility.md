# Feasibility Review — Intentra

Reviewer: implementation feasibility (delegated review)
Contract: `DESIGN.md`, `EXPERIENCE.md` — status `draft`, 2026-11-27
Repository: `/root/projects/intentra` @ `f5006b9` (untracked `_bmad-output/`, `_bmad/`)
Scope: can the Pulse UX contract be built in **this** repository as specified; what must be added.
No repository docs were changed by this review.

## Overall verdict

**Conditionally feasible — buildable as a multi-increment product change, not as one UI overhaul.**

- The **visual/behavioral shell is feasible** on the existing stack: React 19.3, TanStack Router 1.170, TanStack Query 5.108, react-i18next 18, CSS tokens, `openapi-fetch`, Vite 7. The router already supports nested layouts, `validateSearch`, `HeadContent` and `scrollRestoration`; Query already carries an optimistic escalation-answer mutation; SSE reconnect/backoff already exists.
- The **contract as a whole is a product expansion**: it adds Today, global intents, notifications over four channels, PWA/offline, command-palette search and first-class mobile with full parity. Five domains do not exist in the API/DB today: Today/inbox aggregation, notification read model + delivery, chat history + spec versions, AC/DoD completion status, and user/project settings. One v1 convention forbids the mobile surface entirely (see Critical: mobile scope conflict).
- The current tree is a functional scaffold, not a near-finished shell: `/` is the authenticated project list, all app routes share one auth layout, tabs are plain links, there are no dialog/sheet/palette primitives, no `aria-live`, no reduced-motion media query, no manifest/service worker, no font/icon assets, and no markdown or graph renderer.
- **Recommendation:** approve increments 0–3 (scope decision, shell/IA, read-model APIs, Today/Intents/Intent workspace) and defer notifications/PWA (increments 4–6) until the unresolved product decisions (Q1, Q5, Q6, Q11–Q13, A1, A7) and the notification threat model are settled. Do not accept a plan that treats this as a front-end-only board task: the DoD is unachievable without contracts, Drizzle migrations and new API endpoints.

Evidence of the starting point: `apps/web/src/router.tsx:29-285`, `apps/web/src/components/AuthenticatedLayout.tsx:15-33`, `apps/web/src/styles/app.css:479` (the only media query), `apps/web/package.json:16-39`, `apps/api/src/db/schema.ts:37-486`, `packages/contracts/src/openapi.ts:329-580`.

## Missing API/DB/contracts (table)

Legend: **Exists** = usable today; **Missing** = must be added before the surface can ship. All paths are `apps/api` / `packages/contracts` unless stated.

| # | Surface / component | What exists today | Missing (API / DB / contract) | Severity |
|---|---|---|---|---|
| 1 | Landing live block, public install | Static SPA; `/metrics` is Prometheus text and not proxied (only `/api/` is, `infra/compose/nginx.conf:97-106`; docs/development/commands.md) | A public read-only stats endpoint (or explicit decision that the landing is fully static). No public route/layout exists — `/` is authenticated (`router.tsx:61-65`). | low |
| 2 | **Today** (decisions, moving work, acceptances, gates, offline runners) | `GET /api/auth/me`, `GET /api/projects`, `GET /api/runners`; per-intent `openEscalations` only inside `GET /api/intents/:id` (`routes/intents.ts:140-154`) | **No aggregation endpoint.** No cross-project escalation query, no `awaiting_acceptance` filter, no stage/current-job/last-event data, no per-project counters, no unread count. `IntentSchema` has no project key/name, stage, runner, findings count or diff (`intent.ts:21-30`). | critical |
| 3 | **Intents** list (`/intents`, filters, `?project=`) | `GET /api/projects/:key/intents` (`routes/intents.ts:68-96`) returns `IntentList` with basic intent fields only (`intent.ts:21-37`); cursor+limit only | **No global `GET /api/intents`.** No `?project=`, `?status=`, `?stage=`, sort; no projectKey/projectName, current stage, runner, elapsed, findings count or diff summary in the row. | critical |
| 4 | Intent overview “Сейчас” / stage rail | `GET /api/intents/:id` = intent + card + open escalations (`routes/intents.ts:126-156`); `GET /evidence` = stages/jobs/findings/verdicts/decisions/gates/metrics (`packages/contracts/src/evidence.ts:24-36`) | No `overview` read model; the overview would have to call `/spec`, `/findings`, `/plan`, `/jobs`, `/evidence` and still has **no last-event/current-stage/active-job field**. Extra N+1 calls and no “live until” timestamp. | high |
| 5 | **Acceptance card** (AC/facts, consequence, Accept) | `GET /spec` (AC/DoD), `GET /evidence` (gates/verdicts), `POST /api/intents/:id/accept` (owner, `routes/intents.ts:216-236`) | `requirements.status` and `dod_rows.status` are **inserted only, never updated** (`intents/service.ts:282-305`; no `update(requirements)` / `update(dodRows)` in `apps/api/src`). AC status stays `open`, DoD `pending`, so “AC пройден/не пройден”, “что принимается” and the acceptance consequence cannot be truthful. | critical |
| 6 | **Spec** tab human summary, versions | `GET /api/intents/:id/spec` returns only the latest version (`intents/service.ts:202-226`) | No `GET /spec/versions`, no `?version=`, no version list/history; `specs.version` exists (`schema.ts:217-234`). No markdown renderer/sanitizer in web (see Medium: rich text/assets). | high |
| 7 | **Critic** tab | `GET /findings` + `GET /evidence` (verdicts, rounds, status) | Mostly sufficient; “what improved” must be derived from closed findings/rounds. No explicit endpoint needed. | low |
| 8 | **Plan** board statuses | `GET /plan` (task metadata only, `contracts/src/plan.ts:3-20`), jobs via `/evidence` (`payload.taskId`) | No board endpoint and no task status/runner on `PlanTask`; status must be derived by joining jobs client-side. Acceptable only as an explicit derivation rule. | medium |
| 9 | **Build** / diff summary | `GET /evidence` (+ jobs with `result.diffSummary`), `GET /findings`, `GET /runners`; parser in `apps/web/src/api/results.ts` | No missing endpoint for the privacy-safe diff (files/status/+−). Missing per-AC gate mapping. | low |
| 10 | **Memory** tab / `/memory` | `GET /api/projects/:key/memory/search` and `/graph` **do exist** (`routes/memory.ts:59-122`; `openapi.ts:550-580`) — `docs/development/web-ui.md:50-52` is stale | Search hit lacks typed date/source/freshness (`memory.ts:20-31`); graph nodes only id/kind/label (`memory.ts:33-50`), no `?focus=`, no node detail; no `degradedReason`; **claims are internal-token only** (`routes/memory.ts:124-210`), so freshness claims cannot be listed; no per-intent memory bundle. | high |
| 11 | **Notifications** inbox / bell / unread | None | **No tables** (`schema.ts:37-486`), **no contracts**, **no routes**, no read-model retention. In-app channel must be durable; the SSE bus is a 200-event in-memory ring (`events/bus.ts:3-30`). | critical |
| 12 | **Notification delivery** (Web Push, Telegram, Email, quiet hours) | None | No `push_subscriptions`, notification/preference tables, VAPID/SMTP/Telegram config (`config.ts:3-24`), no `web-push`/`nodemailer`/Telegram deps (`apps/api/package.json:16-26`), no worker/outbox kind, no `notification.*` SSE type (`contracts/src/events.ts:4-13`). | critical |
| 13 | **Command palette** entity search | Memory search only; projects/intents/runners local queries | No server search endpoint across intents/projects/runners/memory (`openapi.ts` path list, `:112-580`); no typed result union, no debounce/limit contract, no fallback contract. | high |
| 14 | **Runners** project tab / global cards | `GET /api/runners` is **user-scoped**, not project-scoped (`routes/runners.ts:144-188`); `project_runners` table exists but has **no endpoint** (`schema.ts:164-177`); `RunnerSchema` has no active job/branch/diff (`contracts/src/runner.ts:7-18`) | Add `GET /api/projects/:key/runners` (or `?project=`), runner detail with current job/elapsed/branch/diff, and `PATCH /api/runners/:id` for rename (card menu says “Переименовать”; only rotate/revoke/delete exist, `routes/runners.ts:190-270`). Currently `/projects/:key/runners` leaks every runner of the user across projects (`ProjectRunnersPage.tsx:24-140`). | high |
| 15 | **Project switcher / sidebar counters / roles** | `GET /api/projects` (no role/counts); role needs `GET /members` per project (`queries.ts:72-87`) | Project list lacks role, memberCount, runnerCount, activeIntentCount, unreadCount; no `GET /api/me/context`; N+1 member calls for Today/global lists. | high |
| 16 | **Settings / profile** | `GET /api/auth/me` read-only; `users.locale` exists (`schema.ts:37-55`) | No `PATCH /api/auth/me` or settings endpoint (auth routes: login/callback/logout/me only, `routes/auth.ts:27-133`); no timezone, theme mode, active project, notification prefs, push devices, Telegram link. Theme is localStorage only and defaults to system (`theme.ts:1-16`), contrary to “dark by default + System option” (DESIGN.md frontmatter; EXPERIENCE A10). | high |
| 17 | **Project settings** (gates, memory, notifications) | `PATCH /api/projects/:key` for name/description/repo/branch (`routes/projects.ts:124-158`) | No project gate/memory/notification fields or table; EXPERIENCE surface 16 promises “гейты, память, уведомления проекта”. | medium |
| 18 | **Evidence / cost** | `GET /evidence` metrics: duration, humanWait, attempts, tokens, gates (`contracts/src/evidence.ts:4-22`) | No UI cost/budget endpoint or unit/precision (Q15); `/metrics` is Prometheus text and not exposed via the single origin. Token counts exist; currency/“cost” is a product decision. | low |
| 19 | **Front office chat** | `POST /api/intents/:id/messages` (user only, `routes/intents.ts:158-186`); `intent_messages` table (`schema.ts:203-215`) | **No `GET` messages route.** Assistant replies are never persisted: `postMessage` supports `role`, but the only caller passes user (`intents/service.ts:145-166`); web returns `[]` (`queries.ts:146-151`). No project-level thread, no typing/stream event. | high |
| 20 | **SSE / live counters** | Project-scoped `GET /api/events?project=` (`routes/events.ts:22-30`), reconnect (`apps/web/src/api/events.ts:40-100`), in-memory replay (`events/bus.ts:3-30`) | No user-scoped stream; global Today/notifications/counters cannot subscribe without opening one stream per project (browser connection limits); replay is memory-only; API sets `Cache-Control: no-store` for every `/api/*` except events/openapi (`app.ts:35-40`), so SW/HTTP caching cannot be used for offline data. | critical |

## Route and shell changes

### Current shape

- Public: `/login` (`router.tsx:31-35`) and `/auth/error` (`:41-48`) only.
- Everything else sits under `authenticatedRoute` (`:55-58`, `:257-285`), whose layout calls `useMe()` and redirects to `/login` on any 401 **without `returnTo`** (`AuthenticatedLayout.tsx:15-33`); a global query-cache subscription also navigates on 401 (`:24-33`).
- `/` and `/projects` both render `ProjectsPage` (`router.tsx:61-70`); `/projects/:key/intents` and `/projects/:key/memory` are project sub-routes (`:128-143`); `/intents/:id` index renders `IntentOfficeTab` (`:161-169`); catch-all is inside the auth layout (`:251-255`).
- API already supports a redirect target on login: `GET /api/auth/login?redirect=…` (`routes/auth.ts:27-58`), sealed state with `redirectPath` (`auth/state.ts:3-30`); the web login link does **not** pass it (`LoginPage.tsx:21`).

### Required tree and redirects

```
root (public layout)
├── /                 landing (logged-in → /today)
├── /login            (logged-in → /today)
├── /auth/error
└── authenticated layout (guarded shell)
    ├── /today
    ├── /intents                    ?project=, ?status=, ?stage=
    ├── /intents/$id                overview (index), ?office=1 drawer
    ├── /intents/$id/{spec,critic,plan,build,memory,evidence}
    ├── /projects
    ├── /projects/$key[/members|settings|runners]
    ├── /runners
    ├── /memory                     ?project=
    ├── /notifications
    ├── /settings
    └── /$                          public 404
```

| Old | New | Rule |
|---|---|---|
| `/` (projects list) | `/` landing; `/projects` list | Logged-in `/` → `/today`; old project-list links use `/projects`. |
| `/projects/:key/intents` | `/intents?project=:key` | Redirect route preserving query; remove from project shell tabs. |
| `/projects/:key/memory` | `/memory?project=:key` | Redirect; remove from project shell tabs. |
| `/intents/:id` | same path, new **overview** | Keep all existing deep links; Office moves to `?office=1`. |
| `/intents/:id/{spec,critic,plan,build,memory,evidence}` | unchanged | Preserve; tab labels/order change. |
| `/runners`, `/memory`, `/settings`, `/auth/error` | unchanged | Re-skinned; `/memory` gains `?project=`. |
| — | `/today`, `/intents`, `/notifications` | New. |

Implementation notes:

- Add a **public layout route** for `/`, `/login`, `/auth/error`; the landing must not redirect on 401 and must not mount `AuthenticatedLayout`. The SPA entry itself is auth-agnostic (`apps/web/index.html:1-13`, `main.tsx:23-30`), so a public landing is compatible; only the router/layout split is missing.
- Auth guard must preserve the current path in `?returnTo=` (server accepts `redirect`), and `/login` must redirect a logged-in user to `/today`. The current query-cache 401 subscription navigates from *any* 401 query (`AuthenticatedLayout.tsx:24-33`) — scope it to the `me` query/route and avoid redirect loops on the public landing.
- Use typed search params (`validateSearch` already used for `auth/error`, `router.tsx:41-53`) for `?project=`, `?office=1`, `?returnTo=`, `?status=`, `?stage=`.
- The intent index becomes an overview page; `IntentShellPage` tabs (`IntentShellPage.tsx:272-328`) become overview + six tabs; Office opens a drawer from `?office=1` (history push/pop, focus return, `Esc`).
- Project shell currently tabs intents/memory (`ProjectShellPage.tsx:53-90`); remove those two and keep overview/members/settings/runners.
- Add per-route `head`/title (TanStack `HeadContent`), focus the `h1` on navigation, `scrollRestoration`, skip-link retained (`AuthenticatedLayout.tsx:64-67`).
- Redirects must preserve old notification/bookmark links: `/intents/:id` untouched; only the index content changes.

**What breaks:** the current route table (`apps/web/src/router.test.tsx:138-157` expects `/` → “Проекты”, `/projects/alpha/intents`, and the Memory placeholder text), both Playwright flows (`apps/web/e2e/full-flow.spec.ts:267-306`, `smoke.spec.ts:47-70`), and any test that relies on the current header nav. Plan these rewrites in the same increment as the shell, not later (Medium: IA redirects/tests).

## Notifications/PWA

### Notifications: data, contracts, API, dispatch

This is a new subsystem, not a UI layer. Minimum schema (Drizzle, generated migration):

| Table | Columns (minimum) |
|---|---|
| `notifications` | `id`, `user_id`, `project_id` (nullable), `intent_id`/`runner_id` (nullable), `type` (escalation, acceptance_ready, gate_failed, runner_offline, invitation…), `title`, `body` (nullable), `deep_link`, `read_at`, `created_at`, `dedupe_key` (unique per user/entity/time bucket) |
| `notification_preferences` | `user_id` PK, event×channel matrix `jsonb`, `quiet_hours_start`/`end`, `timezone`, `updated_at` |
| `push_subscriptions` | `id`, `user_id`, `endpoint` (unique, secret), `p256dh`, `auth`, `user_agent`, `created_at`, `last_used_at`, `revoked_at` |
| `telegram_links` / `telegram_link_tokens` | `user_id`/`chat_id`/`linked_at`; `token_hash`, `expires_at`, `used_at` |
| `notification_deliveries` | `notification_id`, `channel`, `status`, `attempts`, `next_attempt_at`, `last_error` (retry/observability; do not reuse the memory outbox, whose kinds are graph-specific — `memory/outbox.ts:20-100`) |
| `users` additions | `timezone`, `theme`, `active_project_id` (or a user-settings table) |

Contracts to add: `Notification`, `NotificationList`, `UnreadCount`, `MarkReadInput/Result`, `PushSubscriptionInput`, `VapidPublicKey`, `NotificationPreferences`, `TelegramLinkStart/Status`, plus read-model additions (`TodaySnapshot`, `IntentListItem`, `IntentDetail.overview`, `SpecVersionList`, `IntentMemoryBundle`, `RunnerDetail`, `ProjectListItem`). `EventTypeSchema` must gain `notification.created` / `notification.read`; `SseEvent.projectId` is currently required (`contracts/src/events.ts:16-22`) and cannot express a user-level event without a contract change.

API endpoints to add: `GET /api/notifications` (filter unread, cursor), `GET /api/notifications/unread-count`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`, `GET/PUT /api/settings/notifications`, `GET /api/push/public-key`, `POST/DELETE /api/push/subscriptions`, `POST /api/integrations/telegram/link`, `DELETE /api/integrations/telegram/link`, `POST /api/integrations/telegram/webhook` (public, secret-verified), and a user-level SSE (e.g. `GET /api/events?scope=user` or `/api/events/user`) returning only notification/counter events. Delivery worker: create notification rows in the same transaction as the domain event where possible, then a poller (`next_attempt_at`, capped attempts/backoff) for push/Telegram/email with quiet-hours deferral; expose counters in `/metrics`.

Config additions (validated, optional in dev/test): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `SMTP_URL`/`SMTP_FROM` (or host/port/user/pass/from), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `PUSH_TTL_SECONDS`, `NOTIFICATION_OUTBOX_INTERVAL_MS`. Compose must pass them (`infra/compose/docker-compose.yml:31-51`), `.env.example` must document them, and `config.test.ts` must keep them optional unless a channel is enabled. Dependencies: `web-push`, `nodemailer` (or a small SMTP client) and a Telegram HTTP call (plain `fetch`, no SDK required). None are present (`apps/api/package.json:16-26`).

Security/privacy specifics that must be decided or implemented:

- Push `endpoint` is a bearer capability: store it as a secret-equivalent, never log it or return it from the settings API (list devices by label/createdAt only); delete on 403/404/410 from the push service.
- VAPID private key and SMTP/bot secrets only in validated env (`config.ts:3-24`); never in compose defaults, logs or the web bundle. Q6 (generation/rotation) still unresolved.
- Telegram link code: high entropy, hashed at rest, single-use, short TTL, bound to the authenticated user; the webhook verifies a secret header and never trusts a client-supplied chat id. Q1 (bot ownership per self-host installation) is a product/ops decision.
- Email: only to the IdP email; use the `email_verified` claim (`auth/oidc.ts:73-79`) or trust the IdP explicitly; templates RU/EN; unsubscribe/disable link; no user content in subject; Q12 (domain/templates) unresolved.
- Quiet hours need a **timezone per user** (Q13); `users` has only `locale` today (`schema.ts:43-47`). Store the IANA zone, not a browser offset.
- Push/lock-screen payloads must respect the privacy promise: send event type + deep link + minimal title; do not put specs, findings text, file paths or diffs in push/Telegram/email bodies. Decide whether intent titles are acceptable on a lock screen (product).
- CSRF is already enforced for cookie mutations by the Origin/Referer hook (`app.ts:52-68`); the Telegram webhook must be treated as a non-cookie, signature-verified route. Add audit entries for link/unlink/channel changes.
- Offline/SW caching of specs/findings is device-local data: clear caches on logout/unlink and version the cache per user (see PWA below).

### PWA: manifest, service worker, offline, update

Nothing exists today: no `manifest`, no `serviceWorker` registration, no `public/` directory, no icons, no self-hosted fonts (`grep` over `apps/web`; `apps/web/index.html:1-13`; no `*.woff2`/`*.ttf`/`*.svg` in `apps/web/src`). The nginx image serves only the Vite `dist` (`infra/compose/Dockerfile.web:26-37`) and has no SW/index cache policy (`nginx.conf:108-118`).

Required:

1. **Manifest** with `name`, `short_name`, `start_url` (`/today` or `/`), `scope: "/"`, `display: "standalone"`, token-derived `theme_color`/`background_color`, 192/512 + maskable icons, `lang`, `dir`, `categories`; link it and add `theme-color`, `apple-touch-icon`, `favicon.svg` in `index.html`. Add the icon/logo source assets (Design specifies an SVG mark, `DESIGN.md` logo/orb section; the repo currently has none).
2. **Service worker** (hand-rolled or `vite-plugin-pwa`/Workbox): precache the hashed shell + fonts/icons, navigation fallback to the cached shell, runtime cache for a strict allow-list of GETs, offline page, `push`/`notificationclick` handlers, `pushsubscriptionchange` re-subscribe, and `message` handling for `SKIP_WAITING`.
3. **Update flow**: register with `updateViaCache: "none"`; when `waiting` appears show a toast “Доступна новая версия” with Update; never auto-reload while the answer form/editor is dirty (EXPERIENCE PWA update); activate on user action and optionally refresh queries. `index.html` and `sw.js` must be `Cache-Control: no-cache`; hashed assets stay `1y` (`nginx.conf:108-113`).
4. **Offline/data policy**: the API deliberately returns `no-store` (`app.ts:35-40`). Caching user data therefore requires an explicit Cache API/IndexedDB policy (TanStack Query persister or SW), a versioned cache key per user, and clearing on logout/unlink. Decide which endpoints are cacheable (Today/Intents/spec/findings?) and which never are (`/api/auth/*`, push subscriptions, notifications). Do not cache the landing only and call it done — the contract promises “последние данные проекта”.
5. **CSP/deployment**: `script-src 'self'` blocks inline SW-registration scripts, so register from a bundled module (or adjust CSP); `style-src 'self'` (`nginx.conf:57`) blocks inline `style` attributes used by floating/popover positioning libraries — add `style-src-attr 'unsafe-inline'` or use a positioning approach without inline styles; `img-src 'self' data:` blocks an external Pocket ID `avatarUrl` (the profile menu needs it) — proxy/allow-list the IdP origin or omit the image. Explicitly add `worker-src 'self'` and `manifest-src 'self'` (fallbacks work today but are implicit); gzip `application/manifest+json`.
6. **Constraints**: service workers and Push require a secure context; production already expects TLS in front (`docs/runbook.md`), but plain-HTTP self-host/development (except `localhost`) cannot use them. iOS requires an installed PWA (16.4+ for push) and has no `beforeinstallprompt`; the contract’s “install after second visit” must degrade to an instruction sheet. Playwright currently serves the **Vite dev server** (`playwright.config.ts:14-18`), which cannot exercise a production SW; PWA tests need `vite build` + `vite preview` (or the nginx container).

## Increments and dependencies

The split below keeps each increment independently reviewable and avoids front-end work that depends on non-existent APIs. Sizes are board-task-sized; contracts/migrations land before their UI.

| Incr. | Scope | Depends on | Exit criteria |
|---|---|---|---|
| **0. Decisions + foundations** | Resolve the mobile scope conflict and the product decisions (see below); amend `.agile/spec.md`/`AGENTS.md` if mobile stays; add Pulse tokens (light/dark), self-hosted Inter/JetBrains Mono subsets, logo/icons, public layout + landing + login `returnTo`, route head/focus/scroll, shell skeleton, component primitives decision (custom vs Radix/React Aria), markdown/graph dependency decision. | — | A signed scope decision; landing/login/redirects pass; tokens and fonts render AA; primitives spike (dialog/sheet/palette/tabs) with keyboard tests. |
| **1. Read-model APIs + contracts** | `GET /api/me/context` (projects with role/counts), `GET /api/intents` (project/status/stage filters, row projection), `GET /api/today`, `GET /api/intents/:id/overview` (stages/activeJob/lastEvent), runner detail + rename + project binding, user settings (`PATCH /api/auth/me`), `users.timezone/theme/active_project_id`; OpenAPI + web types; migrations. | 0 | Contract tests, OpenAPI paths, RBAC tests; web generated client compiles. |
| **2. Shell + Today + Intents + Projects/Runners** | Sidebar/rail/bottom bar, project switcher, counters, Today sections, intents table→cards, project list/overview, runners (global + project), empty/loading/error/offline states, notifications bell placeholder. | 0, 1 | 390/768/1200 layouts; Today/Intents loaded from one aggregate call; no horizontal page scroll at 390. |
| **3. Intent workspace** | Overview (“now”, rail, requires-you, next, spec summary, memory block), tabs restyle (roving keys), Spec (markdown, versions), Critic, Plan (derived statuses), Build (diff/gates), Evidence/acceptance card; **AC/DoD status update in verify** + acceptance facts; front-office drawer (persist assistant messages + `GET` history). | 1, 2 | Acceptance card truthful; chat history loads; spec version switch; all tabs deep-link and survive refresh. |
| **4. Memory surface** | `/memory?project=`, search (debounce 250, filters, degraded reason), graph (focus, node details), claim freshness/source, intent memory block. | 1, 2 | Degraded and empty states; claims no longer internal-only; graph lazy-loaded. |
| **5. In-app notifications** | Tables + read model + service, inbox `/notifications`, bell popover, unread counts, read/read-all (optimistic), retention/cleanup, user-level SSE/read counters, toasts. | 1, 2 | Notification created for escalation/acceptance/gate/runner events; survives restart; unread count correct across projects; no cross-user leakage. |
| **6. Channels + settings** | Web Push (VAPID, subscriptions, SW push, device list), Telegram link/bot, Email SMTP/templates, preferences matrix, quiet hours/timezone, install/updates settings, security review/audit. | 5, PWA SW | Push delivered end-to-end on desktop + installed PWA; 410 cleanup; Telegram link single-use; email opt-out; quiet-hours test with injected clock. |
| **7. PWA/offline** | Manifest, icons, SW shell/offline/update, install prompt, offline banner, Query persistence policy, cache clearing on logout, nginx/Docker headers. | 2 (and 5 for push payloads) | Installed app runs offline; update toast; no stale data after logout; Lighthouse PWA installable; nginx headers verified in container. |
| **8. Palette + hardening** | Server search + command palette, global hotkeys, axe/keyboard/390/320/200% zoom/reduced-motion tests, bundle budget/lazy routes, RU/EN audit, docs/tests update. | 2–7 | A11y gate green; e2e matrix in CI; bundle size agreed. |

**Product decisions, not implementation** (must be recorded before the affected increment):

1. Mobile scope: mobile-first full parity vs v1 “no mobile UI” / mobile read-only. Amend `.agile/spec.md:84,522` and `AGENTS.md:56-58` or constrain the contract.
2. Notification channels/ownership: Telegram bot per installation (Q1), SMTP/domain/templates (Q12), VAPID generation/rotation (Q6), retention (Q11).
3. Payload privacy: whether intent titles/questions may appear on lock screens, Telegram, email.
4. Cross-project scope for Today/Intents (Q5) and active-project persistence in profile vs local (A1).
5. Notification defaults matrix (A7) and quiet hours/timezone semantics (Q13).
6. Landing content: pricing/analytics/public stats (Q2/Q4) — static is acceptable only if stated.
7. Theme default and the `System` option; profile persistence (A10).
8. Cost display unit/precision (Q15/A6).
9. Offline data-cache policy and device-cache privacy.
10. Component-library choice (custom primitives vs Radix/React Aria) and markdown/graph libraries.

## Risks / findings

### Critical

- **[critical] The contract reverses the v1 mobile decision without amending the spec or repo conventions.** `EXPERIENCE.md` Form-factor/Responsive & Platform: mobile is “первоклассная поверхность с полным паритетом” (`EXPERIENCE.md:25`, `:412-424`); `.agile/spec.md:84` says v1 is “без мобильного UI”, `:522` says “мобильный — read-only”; `AGENTS.md:56-58` says “do not add a mobile UI (out of scope for v1)”. The UX memlog records the decision (“v1's 'no mobile UI' convention is superseded”) but the repository contract was not changed. *Fix:* explicit human decision; if mobile stays, amend spec/AGENTS and the v1 exit criteria before planning; otherwise scope mobile to read-only and drop mobile-only behaviors (bottom bar, sheets, pull-to-refresh).
- **[critical] The notification subsystem is missing end-to-end.** No tables (`apps/api/src/db/schema.ts:37-486`), no contracts, no routes (`packages/contracts/src/openapi.ts:112-580`), no event types (`contracts/src/events.ts:4-13`), no VAPID/SMTP/Telegram config (`apps/api/src/config.ts:3-24`), no dependencies (`apps/api/package.json:16-26`). Surfaces 20/21/24/25, unread counters, quiet hours and the four channels cannot be implemented as UI. *Fix:* freeze the data/contract design (notifications, preferences, subscriptions, deliveries, Telegram links), decide channels/ownership, then build increment 5–6; do not promise the flows in Flow 1/2 until push exists.
- **[critical] Today and the global Intents list have no read model.** The only list endpoint is project-scoped and returns `IntentSchema` (`routes/intents.ts:68-96`, `contracts/src/intent.ts:21-37`) with no project key/name, stage, runner, elapsed, findings count or diff summary. Escalations are readable only inside one intent (`routes/intents.ts:140-154`); there is no cross-project escalation or acceptance query. Today’s cards, sidebar counters and project switcher counts cannot be assembled without N+1 requests and still lack stage data. *Fix:* add `GET /api/today`, `GET /api/intents` (filters/sort/projection), `GET /api/me/context`; extend the row contract; test RBAC and empty states.
- **[critical] The acceptance card cannot show truthful AC/DoD status.** `requirements` and `dod_rows` are inserted from the spec (`intents/service.ts:282-305`) and never updated; there is no code path setting `status` to `met`/`pass`/`fail` anywhere in `apps/api/src`. Build/verify update `jobs.result` gates and findings, not requirements. The contract promises AC statuses (“в работе / ждёт проверки / пройден / не пройден”) and “what is accepted” (`EXPERIENCE.md` Acceptance card, Spec/AC section). *Fix:* define the mapping from verify/findings to AC/DoD status, update it in the verify/rework transactions, expose acceptance facts in `Evidence`, and test the negative case (blocking finding must keep the AC failed).
- **[critical] Realtime is project-scoped and ephemeral, while the new shell is global.** SSE requires `project` (`routes/events.ts:22-30`), the client opens one stream per project shell (`apps/web/src/api/events.ts:40-62`), and the bus keeps 200 events in memory (`events/bus.ts:3-30`). Today/notifications/counters span projects (or at least a user’s project list), so opening one stream per project is not viable and notifications cannot be recovered after a restart. The API also marks every `/api/*` response `no-store` (`app.ts:35-40`), so offline caching cannot rely on HTTP cache. *Fix:* add a user-scoped stream (or a single active-project stream + a separate notification stream), persist the notification read model, and define an explicit offline cache policy.

### High

- **[high] The public landing and authenticated shell need a router/auth split that does not exist.** `/` is authenticated and renders the project list (`router.tsx:61-65`); all app routes are children of `AuthenticatedLayout` (`:257-285`), which requires `useMe` and redirects on 401 without `returnTo` (`AuthenticatedLayout.tsx:15-33`). The login link drops the redirect target (`LoginPage.tsx:21`) even though the API supports it (`routes/auth.ts:27-58`, `auth/state.ts:3-30`); logged-in users are not redirected away from `/login`. *Fix:* public layout for `/`, `/login`, `/auth/error`; optional `me` on the landing; `returnTo` on 401 and login; redirect logged-in `/login` to `/today`; scope the cache-401 subscription; add per-route titles.
- **[high] Front-office history is not persisted, so the drawer’s “history” is fiction.** Only `POST /api/intents/:id/messages` exists (`routes/intents.ts:158-186`); `postMessage` accepts `role: "assistant"` but no caller passes it (`intents/service.ts:145-166`), and the web query returns `[]` (`queries.ts:146-151`). The Office tab tells the user “Показаны сообщения этой сессии” while only the user’s messages exist, and the FO prompt has no assistant turns to continue from (`orchestrator/flow.ts:130-138`). *Fix:* persist assistant replies from the intake job result, add `GET /api/intents/:id/messages` with cursor (contract `IntentMessageListSchema` already exists but is unused, `contracts/src/intent.ts:54-58`), feed them back into the prompt, and update the drawer copy.
- **[high] PWA infrastructure is entirely absent and the deployment policy conflicts with it.** `index.html` has no manifest/theme/icon (`apps/web/index.html:1-13`); there is no `public/`, service worker, icons or self-hosted fonts; nginx has no `sw.js`/`index.html` cache rule (`nginx.conf:108-118`); CSP `style-src 'self'` (`:57`) blocks inline style attributes used by popover positioning libraries; `img-src 'self' data:` blocks an external Pocket ID avatar. *Fix:* add manifest/icons/SW/offline/update flow, `no-cache` for shell/SW, explicit `worker-src`/`manifest-src` and a justified `style-src-attr`/avatar policy; test in the built image, not the dev server.
- **[high] The accessibility floor needs primitives and test infrastructure the repo does not have.** No `aria-live`, `role="tablist"`, `aria-selected`, `aria-sort`, `prefers-reduced-motion` or focus-trap library exists (`grep` over `apps/web/src`); tabs are plain links with `aria-current` (`IntentShellPage.tsx:272-328`); dialogs are hand-rolled (a button-only trap in `IntentShellPage.tsx:91-170`, no trap at all in `CreateProjectDialog.tsx:30-90`); Playwright runs only desktop Chromium (`playwright.config.ts:20-25`), no axe dependency, and e2e is not in CI (`.github/workflows/ci.yml:1-100`). The contract demands 390/320, 200% zoom, reduced motion, keyboard-only, focus traps, roving tabs, history-aware layers and throttled live announcements. *Fix:* choose/implement primitives (dialog/sheet/popover/tabs/menu/toast) once, add a central `aria-live` announcer, route focus management, and build the Playwright matrix (mobile viewport, reduced motion, 200% text, axe) before polishing surfaces.
- **[high] Runner surfaces lack the fields and scope the contract shows.** `RunnerSchema` has no active job/branch/diff/current intent (`contracts/src/runner.ts:7-18`); `GET /api/runners` is user-scoped with no project filter (`routes/runners.ts:144-188`); `project_runners` has no endpoint (`schema.ts:164-177`), so `/projects/:key/runners` lists every runner of the user (a project-isolation leak in the UI, even if the API permits it); the card menu’s “Переименовать” has no `PATCH /api/runners/:id`. *Fix:* add project-scoped runner list/binding, runner detail (job/elapsed/branch/diff/heartbeat), rename endpoint, and an explicit privacy test for cross-project leak.
- **[high] User/profile settings are read-only and the theme model contradicts the contract.** `users` has only `locale` (`schema.ts:37-55`); there is no `PATCH /api/auth/me` or settings route (`routes/auth.ts:27-133`); theme lives only in localStorage and defaults to the system preference (`theme.ts:1-16`), with no `system` option (`Theme = "light" | "dark"`, `theme.ts:1`). The contract requires dark by default, a System mode, language/theme in the profile, timezone, active project and notification preferences. *Fix:* add profile/settings contract + endpoint, a `Theme = "light" | "dark" | "system"` model, timezone/active-project fields, and migrate the initial theme without a flash.
- **[high] Notification security/privacy is not specified, and several decisions are open.** No decision exists for VAPID ownership/rotation (Q6), Telegram bot ownership (Q1), email domain/templates (Q12), retention (Q11) or quiet-hours timezone (Q13); there is no token/secret model for link codes, push endpoints, SMTP or bot tokens, and no rule for what may appear on a lock screen. `users.email` is taken from the IdP (`auth/oidc.ts:73-79`, `provisioning.ts:10-20`); the channel needs an explicit verified-email/consent rule. *Fix:* threat model + product decisions, then env schema, link-token TTL/single-use, webhook secret, subscription ownership checks, audit log, redacted payloads, and tests for 403/410 and cross-user isolation.
- **[high] Secondary read-model gaps remain after the core APIs.** Spec history: `latestSpecRow` only, no version list (`intents/service.ts:202-226`); memory claims are internal-token only (`routes/memory.ts:124-210`), hits lack typed date/source/freshness (`contracts/src/memory.ts:20-31`), graph nodes lack source/date and `?focus=` (`:33-50`, spec §7.1); no palette search endpoint; no project settings for gates/memory/notifications (`PATCH /api/projects/:key` only, `routes/projects.ts:124-158`). *Fix:* add `GET /spec/versions`, a user-facing claims/bundle endpoint, typed memory metadata + `focus`, `GET /api/search`, and project settings fields; otherwise remove those claims from the UX copy.

### Medium

- **[medium] IA redirects and existing tests/e2e will fail in a broad, easy-to-understand way.** `router.test.tsx:138-157` asserts `/` = “Проекты”, `/projects/alpha/intents`, and the Memory placeholder; `full-flow.spec.ts:267-306` and `smoke.spec.ts:47-70` follow the old nav/flow. Any shell PR must land the redirects and rewrite these tests together; otherwise the gate is red for unrelated work. *Fix:* add redirect routes (`/projects/:key/intents`, `/projects/:key/memory`), keep `/intents/:id` deep links, rewrite fixtures/mocks and add regression cases for old links.
- **[medium] The contract and the existing API limits disagree on several facts.** Message limit is 32 KB in the UX and spec (`EXPERIENCE.md:122,239`, `.agile/spec.md:536`) but 20,000 characters in the contract (`intent.ts:61`); spec says 24 KB (`spec.md:536`) but `SubmitSpecInput` accepts 200,000; graph `?focus=` is promised (`spec.md` §7.1) but absent (`routes/memory.ts:86-122`); `?project=`, `?office=1`, `?returnTo=` and the `System` theme are not yet in the router/theme. *Fix:* align the contracts/copy in increment 0; do not show a 32 KB counter over a 20 KB API.
- **[medium] Rich text, graph, icon and font assets are missing from the web stack.** No markdown/rehype dependency (`apps/web/package.json:16-24`), and the Spec renders `<pre>` (`IntentSpecTab.tsx:72-75`); no graph library; no icon library; no font files, although DESIGN requires local Inter/JetBrains Mono (`DESIGN.md` Typography, `tokens.css:3-4`). *Fix:* add `react-markdown` + `rehype-sanitize` (spec §11 already says sanitize), a small SVG icon set or library, a graph renderer (or simple SVG), and self-hosted WOFF2 subsets with preload; lazy-load heavy routes.
- **[medium] Mobile interactions and PWA browser support are custom/risky.** Pull-to-refresh, swipe-to-close sheets (>40%), history-backed overlays, `visualViewport` keyboard handling, safe-area insets and `scroll-padding-bottom` are required (`EXPERIENCE.md:317-366,412-424`) but none exist; iOS PWA push requires installation (16.4+), no `beforeinstallprompt`, and service workers/push need HTTPS. *Fix:* spike these behaviors early on real iOS/Android; provide button fallbacks for every gesture; accept graceful degradation on unsupported browsers.
- **[medium] Gate/test harness needs new infrastructure, and the environment has known traps.** New tables need a generated Drizzle migration + snapshot; `TEST_DATABASE_URL` is shared and truncated per suite, so concurrent board tasks need a per-task database (`.agile/PROJECT.md:32`); Playwright needs `install chromium` + `install-deps` (`.agile/PROJECT.md:23`); e2e is absent from CI; the Playwright server is Vite dev, not a production build (`playwright.config.ts:14-18`). *Fix:* update CI to run e2e (or an explicit PWA job), use a dedicated test DB, build before PWA tests, and add config tests for optional notification env.
- **[medium] Documentation is stale or contradictory and will mislead implementers.** `docs/development/web-ui.md:45-62` says the memory endpoints do not exist and the web task may not change the API/DB, while `routes/memory.ts:59-122` and `openapi.ts:550-580` exist; the screen/route table (`:12-24`) predates this contract; `.agile/spec.md:507-525` lists the old IA and read-only mobile. *Fix:* update docs/spec/AGENTS in increment 0 after the scope decision (not done in this review, per instructions).

### Low

- **[low] The `AUTH_MODE=dev` badge (Q10) remains impossible without an API field.** `MeSchema` has no auth mode (`contracts/src/auth.ts:4-12`), and the API deliberately keeps `AUTH_MODE` server-side (`config.ts:10`). *Fix:* keep it omitted (EXPERIENCE already says so) or add a boolean to `Me` only if a dev indicator is a real requirement.
- **[low] The landing’s live block/pricing/analytics are unspecified.** There is no public API for live counts (Q4), no pricing in v1 (Q2), and `/metrics` is not proxied (`nginx.conf:97-106`). *Fix:* make the landing fully static in v1 with an explicit note; add public stats only with a product decision.
- **[low] “Cost” has no unit or precision (Q15/A6).** Evidence exposes duration/humanWait/attempts/input/output tokens (`contracts/src/evidence.ts:4-22`), but no currency/billing. *Fix:* display tokens/time as numbers with a stated unit; do not add currency.

## Gate impact summary

| Gate | Impact |
|---|---|
| `pnpm -w typecheck` | Contracts changes ripple through `apps/web/src/api/schema.d.ts`; `INVALIDATION_PREFIXES` is a `Record<SseEvent["type"], …>` and will fail until new event types are mapped (`apps/web/src/api/events.ts:20-30`). |
| `pnpm -w test` | Web route tests (`router.test.tsx:138-157`), page tests and API OpenAPI/my-route tests must be updated; new API integration tests need `TEST_DATABASE_URL`. |
| `pnpm -w e2e` | Both specs break with the new IA; Playwright needs the mobile/reduced-motion/PWA projects and a production build for SW tests; currently not run in CI. |
| `pnpm -w lint`/`build` | New dependencies and font/asset imports must respect ESM/`verbatimModuleSyntax` and CSP; no raw hex/px in new tokens. |
| DB | One or more generated migrations + journal snapshots; `migrate.test.ts` must still pass; migration runs in `global-setup.ts:9`. |
| Docker | New API env vars in compose/.env.example; web image must include manifest/SW/icons and cache headers; healthchecks unchanged. |

## Bottom line

The Pulse experience is **implementable** on this stack, and most of the visual/behavioral specification is ordinary (if large) front-end work. The plan fails only if it is scheduled as a UI-only overhaul: Today, global intents, notifications, chat history, spec versions, acceptance status, PWA and profile settings each require contracts, migrations and API work. Freeze the scope decision (the mobile scope conflict) and the notification/PWA product decisions first; then build increments 0–3 behind a real API read model, and treat the four-channel notification system and offline PWA as separate deliverables with their own security review.
