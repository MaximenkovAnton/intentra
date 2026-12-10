# web-pwa

status: delivered
owner: pulse-pwa

## What it is

The installable, offline-capable shell of the web SPA. It ships the web app manifest and icon,
`theme-color` for both themes, the generated service worker (precache of the built bundle, shell
navigation fallback, offline page, runtime asset cache, `SKIP_WAITING`, `pushsubscriptionchange`),
the install surface in «Ещё» and `/settings` (with the iOS instruction), the update toast that
defers on unsaved work and restores focus/scroll, the persisted read cache of the root screens,
and the cache clearing on sign-out, 401 and account switch. The manifest declares
`start_url=/work`, and the offline page copy is unchanged.
It owns acceptance criteria
`AC-PWA-01`…`AC-PWA-21`; the slice-4 criterion it covers is AC-6 (the installed app opens `/work`
and serves the existing self-contained offline page). Decisions are recorded in
`docs/adr/2026-11-28-pwa-offline-shell.md`, and the
deployed nginx headers/CSP plus the built-image e2e prove the production contract.

## Entry points

entry points:
- `apps/web/public/manifest.webmanifest`
- `apps/web/public/icons/intentra-512.png`
- `apps/web/public/sw.js`
- `apps/web/public/offline.html`
- `apps/web/scripts/build-sw.mjs`
- `apps/web/src/pwa/runtime.ts`
- `apps/web/src/pwa/readCache.ts`
- `apps/web/src/pwa/updateManager.ts`
- `apps/web/src/pwa/install.ts`
- `apps/web/src/pwa/session.ts`
- `apps/web/src/pwa/unsavedWork.ts`
- `apps/web/src/components/pwa/PwaUpdateToast.tsx`
- `apps/web/src/components/pwa/PwaInstallRow.tsx`
- `apps/web/src/ui/primitives/modalStack.ts`
- `apps/web/src/main.tsx`
- `apps/web/playwright.pwa.config.ts`
- `apps/web/e2e/pwa.spec.ts`
- `apps/web/e2e/pwa-push.spec.ts`
- `scripts/e2e-pwa-image.sh`
- `infra/compose/nginx.conf`

## Tests

tests:
- `apps/web/src/pwa/manifest.test.ts`
- `apps/web/src/pwa/sw.test.ts`
- `apps/web/src/pwa/offline-page.test.ts`
- `apps/web/src/pwa/readCache.test.ts`
- `apps/web/src/pwa/updateManager.test.ts`
- `apps/web/src/pwa/install.test.ts`
- `apps/web/src/pwa/session.test.ts`
- `apps/web/scripts/build-sw.test.mjs`
- `apps/web/src/components/pwa/PwaUpdateToast.test.tsx`
- `apps/web/src/pages/SettingsPage.test.tsx`
- `apps/web/src/pages/ProjectSettingsPage.test.tsx`
- `apps/web/src/components/RunnerCard.test.tsx`
- `apps/web/src/pages/IntentShellPage.test.tsx`
- `apps/web/src/pages/ProjectMembersPage.test.tsx`
- `apps/web/src/components/shell/MoreSheet.test.tsx`
- `apps/web/src/components/shell/AppShell.test.tsx`
- `apps/web/src/components/SessionExpiryRedirect.test.tsx`
- `apps/web/src/router.test.tsx`
- `apps/web/src/pages/OverviewPage.test.tsx`
- `apps/web/src/pages/IntentsPage.test.tsx`
- `apps/web/src/pages/ProjectsPage.test.tsx`
- `apps/web/src/pages/MemorySurfacePage.test.tsx`
- `apps/web/src/pages/NotificationsPage.test.tsx`
- `apps/web/src/theme/theme.test.ts`
- `apps/web/src/docs/deploy.test.ts`
- `apps/web/e2e/pwa.spec.ts`
