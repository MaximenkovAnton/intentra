# UX review: final design handoff

Evidence paths are relative to `_bmad-output/initiative-ui-overhaul/ux-ui-overhaul/`.

## Findings

| id | severity | evidence (file:line) | issue | required change |
|---|---|---|---|---|
| B1 | blocking | `EXPERIENCE.md:300`, `EXPERIENCE.md:456`, `mockups/ux-overhaul-v6-final.html:6970-6993`, `:4828` | The mock `/register` is a self-service "Создайте рабочее пространство" form with an email field, and `/login` links to it. The contract says `/register` explains that registration is closed and links to Pocket ID, with no registration. A build cannot satisfy both. | Replace the mock register form and the login "Создать пространство" link with the closed notice and the Pocket ID action. Keep workspace creation as the open Q1 decision or specify it. |
| B2 | blocking | `EXPERIENCE.md:47`, `EXPERIENCE.md:634`, `mockups/ux-overhaul-v6-final.html:6665-6674`, `:6736`, `:4106-4113` | Pressing "Начать работу" on a draft, including a newly created intent, moves it to `working` without opening the question batch. `scopeConfirmed` stays false, so the question card never renders and plan, execution and checks stay hidden. The fixed decision "questions arrive as one batch" is not met on the create path, and the intent has no way to confirm its scope. | Make start put the intent in `waiting` with the scope question first, or seed the batch on the created intent. Keep plan and execution hidden until the answer, but provide the scope confirmation path. |
| B3 | blocking | `EXPERIENCE.md:215-217`, `EXPERIENCE.md:339-340`, `DESIGN.md:672-673`, `mockups/ux-overhaul-v6-final.html:3190-3203`, `:4187-4214`, `:6597-6611` | The contract specifies the scope question as toggleable project chips that accept any subset. The mock renders it as a single-select radio list of three canned sets. A free-text scope answer is recorded but never applied to the intent projects, because `submitAnswers` maps only `scope2`, `scope3` and `scope4`. The two artifacts specify different controls for the same decision. | Render the scope question as toggleable project chips. Mark the detected set as recommended without preselecting it, and apply any custom answer to the intent scope. |
| B4 | blocking | `EXPERIENCE.md:152`, `EXPERIENCE.md:253`, `EXPERIENCE.md:281`, `EXPERIENCE.md:668`, `mockups/ux-overhaul-v6-final.html:3460-3473`, `:3508-3513`, `:3566`, `:5797-5806` | A runner-offline notification is a stated kind whose target is "`/runners?runner=<id>` (runner sheet)". No IA row or Overlays entry defines the runner sheet, and the mock has neither the kind nor the sheet. The mock's `/runners` route ignores `?runner=`. The exact-target rule cannot be implemented from the handoff. | Add the runner sheet to the IA and the Overlays spec, describe its content and actions, and add the runner-offline kind to the mock. Alternatively retarget runner-offline to the runner row and name the kind there. |
| N1 | nit | `EXPERIENCE.md:486`, `EXPERIENCE.md:500-506`, `mockups/ux-overhaul-v6-final.html:4658-4667` | The shared stale notice shows text only: it has no as-of time and no "Обновить" action. Only Work has a separate refresh control, so most surfaces present a stale state without a way to refresh. | Show the as-of time and an "Обновить" action in the stale notice on every surface, per the state matrix. |
| N2 | nit | `EXPERIENCE.md:84`, `EXPERIENCE.md:117`, `EXPERIENCE.md:697`, `mockups/ux-overhaul-v6-final.html:3569`, `:3754-3757` | On phone, `/workspace` is classified as a root. It keeps the bottom bar and has no back row or sticky action, while the IA marks workspace settings as a detail surface. | Treat `/workspace` as a detail surface on phone: back row, no bottom bar, sticky primary action. |
| N3 | nit | `DESIGN.md:176-183`, `.working/light-theme.md:67`, `mockups/ux-overhaul-v6-final.html:2523-2527` | `DESIGN.md` keeps `button-primary` on `accent` fill with `accent-contrast` ink in both themes. The light handoff and the mock use `accent-strong` fill with a `surface` label for light primary actions. The token layer and the approved light screen disagree. | Add a light `button-primary` override to the `DESIGN.md` token layer, or change the handoff and the mock to the `DESIGN.md` pair. |
| N4 | nit | `EXPERIENCE.md:393`, `EXPERIENCE.md:395`, `mockups/ux-overhaul-v6-final.html:5903-5919`, `:6771-6786` | The workspace member sheet allows the owner to remove or demote any member, including themselves. The contract says the last owner cannot be removed. The mock can produce an ownerless workspace. | Disable remove and demote for the last owner, and show the guard with an inline reason in the member sheet. |
| N5 | nit | `EXPERIENCE.md:215`, `EXPERIENCE.md:340`, `DESIGN.md:673`, `mockups/ux-overhaul-v6-final.html:4201` | The recommendation is rendered as a rounded tag ("Рекомендация"), and there is no "Почему это рекомендуется: …" line. The contract asks for a text label, not a badge, plus one reason. | Render the recommendation as text and add the one-line reason for the recommended option. |
| N6 | nit | `EXPERIENCE.md:179`, `EXPERIENCE.md:334`, `EXPERIENCE.md:606`, `DESIGN.md:668` | The scope summary string "весь workspace" mixes the Russian term with the English word. The terms table makes "Пространство" the Russian term and asks for one term per concept. | Use "всё пространство" or an equivalent Russian phrase in both documents and in any mock state that shows all projects selected. |
| N7 | nit | `EXPERIENCE.md:372`, `EXPERIENCE.md:384`, `DESIGN.md:700`, `mockups/ux-overhaul-v6-final.html:4865`, `:4876` | The Projects list is one full-row link, so rows open on click. The contract says rows never open on click and only the row title is a link. The filter set is "Все / Нужен раннер / С раннером" and omits the specified "Есть открытые интенты" filter. | Make only the project title a link with separate 44 px actions, and add the open-intents filter or align the contract. |
| N8 | nit | `EXPERIENCE.md:78-90`, `EXPERIENCE.md:284-296`, `EXPERIENCE.md:756`, `DESIGN.md:718`, `mockups/ux-overhaul-v6-final.html:3575` | The IA surface map has no CLI row or route, although the DESIGN surface layouts, the CLI section and Mock Coverage all treat the `/cli` transcript page as a surface. | Add the CLI row to the IA surface map with its route, phone form and owner. |
| N9 | nit | `EXPERIENCE.md:131`, `EXPERIENCE.md:462-469`, `mockups/ux-overhaul-v6-final.html:5931` | The phone "Ещё" sheet lists "Агенты" for every role, while the contract lists it only for an instance admin. A non-admin lands on the forbidden-agents panel. | Show "Агенты" only for an instance admin, or replace the entry with the explanation of the required role. |
| N10 | nit | `EXPERIENCE.md:36`, `EXPERIENCE.md:49`, `EXPERIENCE.md:157`, `mockups/ux-overhaul-v6-final.html:4099` | The intent aside shows "Живые обновления SSE" at the first level for every reader. The contract keeps technical depth behind "Детали" and asks to explain a technical term in human words the first time. | Replace "SSE" with "живые обновления" and keep the protocol name in the details panel. |

## What works

- One workspace switcher per breakpoint: bottom of the desktop sidebar, bottom of the tablet rail, phone top bar. The Work header is a non-interactive label.
- Priority uses a chip with the word in the intent header and composer, and a glyph-only row button with tooltip. The four-option menu carries labels and consequences, and no four-segment control is rendered.
- Scope defaults to "Ассистент определит". The menu order and the explicit "Все проекты (N)" choice match the fixed decision.
- The notification lifecycle is coherent: opening marks seen and clears the bell, Work keeps the card, an answer or acceptance resolves it, and the Journal keeps the row.
- The light theme uses a muted canvas and off-white cards. No page or card is pure white, and the token pairs I recomputed pass.
- Create opens the intent with the discussion card, and the Work to intent path plus the intent actions form a coherent primary flow.

## Verdict

CHANGES (4 blocking, 10 nit).

## Re-check (2026-12-09)

This section supersedes the first verdict. Canonical mock: `mockups/ux-overhaul.html`, sha256 `5b31a3af3cf40bba49e7027db68b314bfe98ae51c8c72e5a91acea374e562bce`, identical to `ux-overhaul-v7-final.html`. `mockups/tests/report.json` records 163 of 163 cases passed, 0 failed, including `register`, `flow-start-draft`, `flow-answer-scope` and `runners-target`.

**Blocking ids**

- B1 closed: `/register` is the closed notice with a Pocket ID action (`mockups/ux-overhaul.html:7235-7243`); `/login` says "Нет доступа? Как попасть" (`:4909`). The contract keeps registration closed (`EXPERIENCE.md:305`, `:465`) and D8 (`:804`).
- B2 closed: `startIntent` now branches an unconfirmed intent to `waiting` with `ensureScopeQuestion` (`mockups/ux-overhaul.html:6813-6834`, `:4239`). The `flow-start-draft` case expects `status: waiting`, `scopeConfirmed: false`, `questions: 1` and passes (`mockups/tests/run.mjs:40`; `mockups/tests/report.json`).
- B3 closed: the scope field renders toggleable chips (`mockups/ux-overhaul.html:4264`) with a toggle handler (`:6137-6148`), free-text application in `submitAnswers` (`:6738-6743`), and a text recommendation with a reason (`:4262`). The `flow-answer-scope` case passes (`mockups/tests/run.mjs:41`).
- B4 closed: the runner-offline row exists (`mockups/ux-overhaul.html:3508`), links to `/runners?runner=<id>` (`:3550`), and the target row is highlighted and scrolled into view (`:5197`, `:7195-7196`). The `runners-target` case passes (`mockups/tests/screens.mjs:61`). D10 (`EXPERIENCE.md:806`) and the notification table (`:256`) say there is no runner sheet. Residual nit: `EXPERIENCE.md:260`, `:286` and `:673` still mention a "runner sheet"; remove or retarget those lines.

**Nit ids**

- N1 closed: the stale notice has "Обновлено 6 минут назад" and an "Обновить" action (`mockups/ux-overhaul.html:4744`, `:4748`).
- N2 closed for the route: `/workspace` is `detail` on phone (`mockups/ux-overhaul.html:3607`), so it has a back row and no bottom bar. Residual nit: the sticky action is still intent-only (`:3795`), so workspace settings, settings and project detail lack the contract's sticky action (`EXPERIENCE.md:118`).
- N3 closed: `DESIGN.md:178` adds the light `button-primary` pair, `:430` explains it, and the mock applies it (`mockups/ux-overhaul.html:2535-2542`).
- N4 closed: the member sheet detects the last owner, disables the other roles, save and remove, and explains why (`mockups/ux-overhaul.html:5991-6001`).
- N5 closed: the recommendation is text plus a reason line (`mockups/ux-overhaul.html:4282`); the scope question uses a text recommendation (`:4262`).
- N6 closed: "всё пространство" replaces the mixed-language string (`EXPERIENCE.md:339`, `:592`, `:611`; `DESIGN.md:670`).
- N7 closed: the project title is the link, the open action is separate, and the "Есть открытые интенты" filter exists (`mockups/ux-overhaul.html:4946`, `:4960`).
- N8 closed: the CLI row is in the IA (`EXPERIENCE.md:90`), and the `/cli` route exists (`mockups/ux-overhaul.html:3613`).
- N9 closed for the More sheet: "Агенты" renders only for an admin (`mockups/ux-overhaul.html:6016`). Residual nit: the command palette still lists "Агенты" for every role (`:6053`).
- N10 closed: the intent aside says "Живые обновления приходят сами; протокол — в «Деталях»" and no longer shows "SSE" (`mockups/ux-overhaul.html:4137`).

**Final verdict: PASS** (0 blocking, 3 residual nits: stale runner-sheet lines, non-intent sticky action, palette Agents entry).
