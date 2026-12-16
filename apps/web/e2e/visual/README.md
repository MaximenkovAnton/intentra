# Visual regression gate

The visual suite compares the production web build with committed PNG baselines. It catches
layout, colour, typography and overlay regressions that the contract tests and interaction tests
do not see.

## What the baselines represent

The baselines are the reviewed accepted state of the UI. The final mock is the visual target. Where
the contract or the UX audit allows a difference from the mock, the accepted baseline records that
difference. A UI change that alters a baseline needs a review of the new image before the baseline
is updated. Review the pixels, not only the test result.

The gate locks the built app at three viewports, both themes, the main shell screens and the states
and overlays listed below. It uses only the mocked API fixtures in `e2e/support/pulse.ts`; no API
process is required.

## Coverage

The suite has 56 baselines:

- Shell screens at 1440x1000, 1024x1000 and 390x844 in dark: Work, Intent with an open question,
  Runners, Workspace, Projects, Project detail and Settings. The same screens at 1440x1000 in light.
- Work empty and error states; Intent building and accepted states.
- Spec, plan, execution, checks and acceptance panels; the spec panel at phone width.
- Accept confirmation dialog, priority menu and the phone priority sheet, command palette at
  desktop and the full-screen phone palette, workspace delete confirmation, connect-runner sheet
  with a registration token and command, runner detail sheet, invite sheet, project create sheet
  and the phone More sheet.
- Landing at desktop dark, phone dark and desktop light; CLI; Agents admin in light; Memory in
  workspace scope at desktop and phone.

The Journal is not captured because its fixture data uses the current date.

## How the suite works

`playwright.visual.config.ts` starts `vite preview` on the production build at
`http://127.0.0.1:4180`. The dev-server suite in `playwright.config.ts` ignores this directory.

Before navigation each test sets `intentra.language=ru`, `intentra.theme` and
`intentra.motion=off` in localStorage. It freezes `Date` at 2026-01-05 12:00 UTC with
`page.clock`, replaces `EventSource` with a stream that opens and stays open, blocks service
workers, and waits for fonts, images and pending skeletons. The screenshot assertion disables
animations and the caret, uses CSS pixels, and allows a ratio of 0.001 different pixels with the
default YIQ threshold of 0.2.

Snapshots are stored in `__screenshots__/<platform>/<name>.png`. The committed set is
`__screenshots__/linux/`. The screenshot names contain the surface, viewport and theme so a
changed baseline is easy to identify.

## Run

The production build needs the contracts first. The root command builds both and runs the suite:

```bash
pnpm -w e2e:visual
```

If the build is current, run only the suite:

```bash
pnpm --filter @intentra/web visual
```

The suite needs the Chromium build that matches the installed Playwright version:

```bash
pnpm --filter @intentra/web exec playwright install chromium
```

## Update baselines

Update the baselines only after you review the UI change and accept it. Rebuild first, then
regenerate:

```bash
pnpm --filter @intentra/contracts build
pnpm --filter @intentra/web build
pnpm --filter @intentra/web visual:update
```

The equivalent explicit command is:

```bash
pnpm --filter @intentra/web exec playwright test --config playwright.visual.config.ts --update-snapshots
```

Inspect the changed PNG files and the diff from the failed run in `apps/web/test-results`, then
commit the baselines with the UI change. Do not update the snapshots to make an unexplained
failure pass. A UI change without a reviewed baseline update fails CI.

## Platform baselines

`snapshotPathTemplate` includes `{platform}`. CI runs on Linux and uses
`__screenshots__/linux/`; that is the canonical baseline. A local run on macOS or Windows uses
another directory, so it cannot compare with the Linux baseline. Generate and review platform
snapshots separately, or run the suite on Linux. Do not copy snapshots between platform
directories.

## CI

The `web-visual` job in `.github/workflows/ci.yml` installs dependencies, builds the contracts and
the web app, installs Chromium and runs the suite. The job fails when a screenshot differs. It
uploads `apps/web/test-results` and `apps/web/playwright-report` even when the job fails.

## Limits

- The fixtures and the test clock freeze relative time and absolute dates at 2026-01-05. A fixture
  that needs a new date needs a deliberate clock or fixture change.
- The suite replaces `EventSource` with an open stream to keep the accepted live-state UI stable.
  It does not test reconnects, offline mode or server-sent events.
- Service workers are blocked. PWA install, update and offline behaviour stay in `pwa.spec.ts` and
  `pwa-push.spec.ts`.
- The current baselines lock known differences from the final mock that the contract and the UX
  audit record. Fix a gap and update its baseline in the same reviewed change.
- Pixel comparison catches changes in Chromium on Linux. It does not replace the contract tests,
  accessibility tests or visual review.
