# 2026-12-12: Remaining surfaces and the delivery proof

- Status: Accepted
- Date: 2026-12-12
- Superseded in part on 2026-12-16: `/cli` is an authenticated page with the four-job transcript
  and command cards that use the shipped command names; the generated CLI catalogue is a CLI and
  test artifact and no longer feeds the page. `/memory` now fans out the project bundles and
  search across the active workspace; the project view stays under `?project=`. The rest of this
  ADR remains the record of the 2026-12-12 slice. See `docs/capabilities/web-auth-entry.md` and
  `docs/capabilities/web-memory.md`.
- Keeps intact: `docs/adr/2026-12-09-workspace-membership.md`,
  `docs/adr/2026-12-10-intent-scope-and-workspace-settings.md`,
  `docs/adr/2026-12-10-runner-binding-and-intent-groups.md`,
  `docs/adr/2026-12-12-queue-lane-and-read-model.md`,
  `docs/adr/2026-12-12-single-intent-screen-and-journal.md`,
  `docs/adr/2026-12-12-work-home-and-read-model.md`,
  `docs/adr/2026-12-09-notifications-and-journal.md` and
  `docs/adr/2026-12-11-batched-questions-and-runner-protocol.md`.

## Context

The UX contract has three screens without a web surface: workspace settings, the invitation accept
page and the CLI page. It also has three debts that earlier decisions hand to this slice.

The first debt is inherited access. `docs/adr/2026-12-09-workspace-membership.md` made
`workspace_members` the access boundary, and migration 0015 turned `project_members` into a derived
view. The project member `POST` and `DELETE` routes answer `403 FORBIDDEN` and stay in the OpenAPI
document as deprecated operations until this change. The web still carries `AddMemberForm`,
`useAddMember` and `useRemoveMember`, so the project members tab offers writes the server rejects.

The second debt is the bell. `docs/adr/2026-12-12-single-intent-screen-and-journal.md` recorded the
shortcut "the bell keeps one row per event. Upgrade: a read model grouped by intent." Five unread
rows of one intent fill the popover with duplicates and hide the other decisions.

The third debt is the push tag. Web Push replaces a notification with the same tag. Without a tag,
a later push of one intent stacks another system notification beside the earlier one.

The AA state matrix also names the 120 ms skeleton threshold (`docs/development/web-ui.md` listed
it as a known gap). `apps/web/src/ui/primitives/Skeleton.tsx` renders at once, so a fast read
flashes a skeleton the contract says must not appear before 120 ms.

The API needed by the surfaces already exists: the workspace and invitation routes, the queue read
model with its total and runner list, the batch pause, the runner bindings, the project list and
the derived `project_members` view. This change adds the seams the web needs and no new service,
no migration and no new environment variable.

## Decision

1. **The slice adds three routes.** `/workspace`, `/invite` and `/cli` are registered in
   `apps/web/src/router.tsx`. `/workspace` is authenticated and composes the workspace settings
   surface: the header, the name, key and `reservedInteractiveShare` inline edits, the member table
   with role change and removal, the invitation list with status and expiry, the project list from
   `GET /api/projects` filtered by `workspaceKey`, and the invite button. Member reads accept the
   workspace role `viewer`; edits and invitation creation need the workspace `owner`.
   `/invite` and `/cli` are public routes registered before the `/$` catch-all, so the catch-all
   does not swallow them.
2. **The invite token lives only in the link fragment.** `InvitePage` reads
   `window.location.hash`, rejects an empty token or one longer than 200 characters, stores the
   token in `sessionStorage["intentra.invite.token"]` and clears the fragment with
   `history.replaceState(null, "", "/invite")`. The token never enters `location.search`, the page
   text, a log or an audit row. On a `401` from `GET /api/auth/me` the page redirects to
   `/login?returnTo=%2Finvite`; the authenticated visit calls `POST /api/invitations/accept`
   `{ token }`, removes the item, calls `PATCH /api/me/context { workspaceKey }` and opens `/work`.
   A `404` renders the invalid invitation, a `403` the wrong-address message and a `409` the
   already-a-member message. There is no retry loop. The fragment rule is a trade-off: a token
   stored in `sessionStorage` and lost needs a reissue from `/workspace`, and nothing is written
   server-side until the accept call.
3. **Project access is inherited and the project member writes are gone.**
   `POST /api/projects/{key}/members` and `DELETE /api/projects/{key}/members/{userId}` are deleted
   from `apps/api/src/routes/members.ts`; `GET /api/projects/{key}/members` stays as the inherited
   list over the derived `project_members` view. The web deletes `AddMemberForm`, `useAddMember`
   and `useRemoveMember`. The project members tab renders the inherited list, the line
   "Доступ наследуется от пространства." and a link to `/workspace`. The OpenAPI pin moves from 93
   to 92: two authenticated operations removed and one added.
4. **The Runners surface composes the delivered read models.** `RunnersPage` keeps the delivered
   list and adds three blocks. `CapacityHero` renders `QueueView.totals` with capacity, active,
   queued, free and reserved slots and the pause legend. `QueueTable` renders one section per
   project with position, reason, wait or unknown, and lane, and reads the same
   `GET /api/workspaces/{key}/queue` as the Work queue strip. The runner row gains its active
   `projectKeys` as names and its `staleProjectKeys` with a stale mark. The pause control is the
   delivered `PUT /api/runners/{id}/batch-pause` and renders only for the runner owner, so the
   workspace owner sees the connect action while the runner owner sees the pause. No endpoint is
   added. The `?workspace=` parameter selects the queue read and `?project=` narrows the queue
   table.
5. **The memory surface gains the workspace scope.** `MemorySurfacePage` reads `?workspace=` over
   `GET /api/projects`, and the active workspace stays the switcher value. Search and claim rows
   stay project-scoped: `GET /api/projects/{key}/memory/search` needs one project. «Почему так»
   reuses `ClaimDetailSheet` unchanged. A workspace-scoped search is the upgrade named by
   `docs/adr/2026-12-12-work-home-and-read-model.md` and stays out of this slice.
6. **`/cli` is a static page.** `CliPage` is a transcript of `work`, `open`, `answer` and `retry`
   plus `runners`, `memory`, `help`, `--json` and `--no-color`, with the exit codes, the exact web
   target and copy buttons. It imports no module under `apps/web/src/api/` and makes no request.
7. **The bell reads grouped active decisions, the Work count stays decisions.** The read model
   `activeNotificationGroups` in `apps/api/src/read-models/notifications.ts` reads unresolved rows
   (`resolvedAt IS NULL`, `readAt IS NULL`) and groups them. An intent-scoped row groups by
   `intentId` into `id = "intent:<id>"`; a `runner_offline` row groups by `runnerId` into
   `id = "runner:<id>"`; a row with neither groups into `id = "notification:<id>"`. The group takes
   the first kind in the order escalation, acceptance, gate_failed, runner_offline, the union of
   its `projectKeys` sorted, the oldest `createdAt`, the title of the oldest row, the `questionId`
   of the oldest escalation, the escalation row count as `questionCount`, and the underlying row
   ids in `notificationIds`. The sort is escalation, acceptance, gate_failed, runner_offline, then
   oldest first. `GET /api/workspaces/{key}/notifications/active` is guarded by
   `workspaceAccess('viewer')` and returns `{ items, total, generatedAt }` where `total` is
   `items.length`. `NotificationBell` renders one `ActiveNotificationRow` per item, the badge is
   `total`, and opening an item marks every id in `notificationIds` read through the existing
   `POST /api/notifications/{id}/read`. The Work attention count stays the unresolved decisions,
   so the two counts may differ: a read but unresolved decision leaves the Work count and leaves
   the bell. A project without a runner is a state, not a notification kind, so it stays in Work
   and on the runner surface. The Journal keeps one row per event.
8. **The push tag is derived from the source.** `renderNotification` and `renderDigest` set
   `PushPayload.tag` to `intent:<intentId>` when the source carries an intent id, else
   `runner:<runnerId>` when it carries a runner id, else `digest`. `apps/web/public/sw.js` passes
   the tag to `self.registration.showNotification(title, { body, tag, data })`. A later push of the
   same intent replaces the earlier one. The tag is an id, never content, and stays inside the
   existing 2048 byte payload bound. The digest push keeps `digest`.
9. **The Skeleton waits 120 ms.** `Skeleton` returns `null` until 120 ms have passed since mount,
   then renders. The caller keeps `aria-busy` on its container from the first render, so the state
   is announced even while the placeholder is absent. This closes the known gap in
   `docs/development/web-ui.md` and makes AA item 16 a pass.
10. **No migration.** `WorkspaceRef.projectCount` is a count over `projects.workspace_id`; the
    open-intent count is a count over the intents whose status is not in the terminal set derived
    from `INTENT_TRANSITIONS`; the active list groups existing `notifications`, `intent_projects`,
    `projects` and `escalations` rows; the push tag is derived in memory. The contract gain is
    four shapes: `WorkspaceRef.projectCount`, `MeContextProject.counts.openIntents`,
    `ActiveNotificationItem` with `ActiveNotificationList`, and `PushPayload.tag`.
    `openapi.json` and `schema.d.ts` are regenerated with the pin at 92.
11. **The single-letter shortcuts obey one setting.** `/` opens the command palette and `?` opens
    the keyboard shortcuts dialog; both ignore an input, textarea, select, contenteditable and an
    open menu, listbox or combobox. `/settings` gains the «Клавиатура» card with the persisted
    «Сочетания клавиш» switch (`localStorage["intentra.shortcuts"]`); off disables `/` and `?`
    everywhere, while the `Cmd/Ctrl+K` alias stays. The switch state crosses components through
    `useSyncExternalStore`, so toggling it takes effect without a reload.

## Consequences

The UX contract has every surface it names. The workspace settings page is the one place that
edits workspace membership, and the project tab explains inherited access instead of offering a
write that fails. A demoted or removed project member keeps no mutation path in the web.

The bell becomes a decision list. One intent with three open questions is one row with
`questionCount: 3`, so the five visible slots carry up to five decisions. The badge and the Work
attention count now answer different questions: unseen decisions for the bell, unresolved decisions
for Work. The capability rows and the Journal paragraph state that difference.

The push tag gives the platform notification list one entry per intent. A user who ignores the
first push sees the updated one in its place rather than a stack.

The project filter reads the open-intent count, so a project whose intents are all accepted,
rejected, cancelled or dropped no longer answers `Есть открытые интенты` while still answering
`Все`. The single-letter shortcuts are a per-device preference: off is stored in the browser, not
in the profile, because AA item 6 only requires that the setting survives a reload.

The costs are small and named. The invite page cannot recover a token lost from `sessionStorage`,
so `/workspace` must reissue it. The runners page reads the queue and the runner list separately
and refetches both; the queue read is unpaginated, which is the shortcut already recorded for the
queue. The skeleton hides the first 120 ms of every loading state, so a read that resolves faster
shows no placeholder at all, which is the intent.

The project member writes return with a revert only. No client outside this repository is known to
call them, and the OpenAPI document marks them removed, so a contract consumer reads the 92
operation pin.

## Alternatives

- Keep the project member writes as a compatibility path. Rejected: the server rejects every write
  and access is inherited, so a second mutation path would describe a model the database does not
  have.
- Read the invite token from `?token=`. Rejected: query strings reach referrers, proxy logs and
  browser history, and the contract forbids the token in any of them.
- Keep the per-event bell list and the unread count. Rejected: five rows of one intent hide the
  other decisions, and the badge would count rows rather than decisions.
- Add a second notification table for groups. Rejected: grouping is a read over existing rows, and
  a second table would give one decision two sources.
- Derive the push tag from the title or a content hash. Rejected: a changed title must still
  replace the earlier notification, so the tag has to be the id.
- Show the skeleton immediately and hide it early. Rejected: the flash under 120 ms is the state
  the AA matrix calls a defect.
- Add a migration for `projectCount` or the grouping. Rejected: both are reads over existing
  columns and rows.
- Count open intents in the client from the intent statuses. Rejected: `GET /api/me/context`
  carries counts, not rows, and fetching every project's intents to apply a local filter would
  add one request per project.
- Store the shortcuts preference in the profile. Rejected: it is a per-device convenience, and
  `localStorage` makes it available before the session loads.

## Shortcuts and upgrade conditions

- The invite token is held in `sessionStorage` and reissued from `/workspace` when lost. Upgrade: a
  server-side pending accept when the accept must survive a second device.
- `/workspace` composes five workspace and project endpoints and refetches after every write.
  Upgrade: one workspace settings read model when the page needs more than five reads.
- The bell refetches the active list every 30 s beside the SSE invalidation. Upgrade: drop the
  interval when the `notification.*` events cover every decision change.
- A row with neither an intent id nor a runner id groups as `notification:<id>`. Upgrade: a stable
  group key when a kind needs multi-row grouping without an intent.
- The project member writes are removed, not restored behind a flag. Upgrade: none planned; the
  workspace member routes are the only mutation path.
- The memory search stays project-scoped. Upgrade: a workspace-scoped search route when memory
  must answer across projects without a project choice.
- The push tag falls back to `runner:<id>` and then `digest`. Upgrade: an intent-keyed tag once
  every notification kind carries an intent id.
- The Skeleton threshold is a constant. Upgrade: a route-aware threshold when a slow route reports
  a placeholder that arrives too late.

## Rollback

Rollback is `git revert` of the merged branch. The three routes, the grouped bell, the push tag,
the skeleton gate, the open-intent count, the shortcuts setting, the regenerated `openapi.json`
and `schema.d.ts` and these documents revert together, and the OpenAPI pin returns to 93. The deleted project member handlers return with the
revert. No migration runs, so no schema rollback is needed and no data is rewritten. A grouped
bell reads only existing `notifications` rows, so reverting the route loses no state. A pending
invite token in a browser is dropped on rollback; the invitation stays valid in
`workspace_invitations` until it is reissued from `/workspace` or expires after 7 days.
