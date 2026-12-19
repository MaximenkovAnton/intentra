# 2026-12-15: External skill sources and refresh

## Status

Accepted.

## Context

The catalogue ships external skills as committed snapshots. `modern-web-guidance` is copied from
the GoogleChrome skill repository, so a deploy cannot update it when the upstream instructions
change. The upstream CLI also fetches the guides themselves at task time, but the wrapper skill
still carries the workflow and fallback rules.

The seed inserts the built-in catalogue only into an empty database. An existing installation
therefore misses a new seeded skill and any later change to its body, while the administrator
owns the catalogue and must keep their local edits.

## Decision

A skill may carry an optional `sourceUrl`, an HTTPS URL to the upstream `SKILL.md` file, and a
`sourceUpdatedAt` timestamp that records the last successful refresh. The seed sets the URL for
`modern-web-guidance`; a fresh seed leaves the timestamp empty. The administrator edits the URL
in the skill form and can refresh a skill from the skills list.

The refresh endpoint `POST /api/admin/skills/{id}/refresh-source` is an explicit administrator
action:

- The server fetches the URL only for an instance administrator, with a 10 second timeout and a
  64 KiB response cap. Redirects are not followed, the URL must use HTTPS on the default port
  and contain no credentials, and the resolved address is connected directly after every DNS
  result is checked against private, loopback, link-local, multicast and documentation ranges.
- An HTML response is rejected; any other body is read as UTF-8 markdown. A leading YAML front
  matter block is removed; the remaining body is trimmed and must fit the 8192 character skill
  body limit and the 48 KiB catalogue limit of every bound agent.
- A refresh replaces only the skill body and sets `sourceUpdatedAt` to the time of the update.
  The skill name and description stay as the administrator set them.
- A manual change to the body or the source URL clears `sourceUpdatedAt`, because the body no
  longer claims to match the source. The source URL itself stays, so the administrator can
  refresh again.
- The action writes a `skill.refresh` audit entry with the source URL. A missing source URL, an
  invalid or private source URL, and an upstream failure return 400 or 502 and keep the stored
  body unchanged.

The server never refreshes on its own. A refresh needs an explicit administrator action, so a
malicious or broken upstream document cannot change a prompt without a human request. Upstream
guide content that the skill CLI retrieves at task time is not stored in the catalogue.

## Consequences

- The source URL is ordinary catalogue content: the admin UI shows it as a link, and the
  optional fields arrive in the seed migration `0021_skill_source`.
- Existing databases need the migration and a one-time update of the seeded skill rows, because
  the seed still inserts only into an empty catalogue. Later edits keep the seed policy.
- The source URL tracks the branch or tag the administrator enters. A pinned commit URL keeps a
  reproducible snapshot but cannot advance; a branch URL updates on the next refresh.
- A server-side fetch cannot reach an internal host through a public hostname that resolves to
  a private address, and a redirect to such a host is never followed.
