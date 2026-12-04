# 2026-12-03: CLI client: one binary, device login, bearer sessions and layered help

Status: accepted
Date: 2026-12-03

## Context

The product had a browser SPA and an `intentra-runner` binary with six daemon commands. A user
or an agent on the machine with the code could not sign in, select a project, create an intent,
answer an escalation, follow a stage or accept work without the SPA. The API authenticated user
routes only from the session cookie (`apps/api/src/auth/rbac.ts`), and the daemon binary was not
a client.

The human agreed on 2026-12-03 to ship a CLI for the user contour: auth, projects, the full
intent lifecycle, runners, today/search/notifications and read-only memory. The admin agent and
skill catalogue, release publishing, notification channel settings and memory claim writes stay
in the web.

## Decision

**D1 — One binary, one daemon alias.** The crate builds `intentra`
(`crates/runner/src/bin/intentra.rs`) next to `intentra-runner` (`crates/runner/src/main.rs`).
Both call the same entry point. When the executable name is not `intentra`, the argument vector
gets the `daemon` subcommand inserted after the program name, so `intentra-runner start` is
`intentra daemon start` and existing scripts keep working. The six daemon commands live under
`intentra daemon register`/`start`/`status`/`doctor`/`mcp`/`update`. Self-update replaces the
binary that was invoked, so `intentra-runner update` keeps the legacy binary and
`intentra daemon update` keeps the CLI.

**D2 — Device-code login and bearer sessions.** `intentra auth login` starts an OIDC device
authorization through Pocket ID and never needs a browser on the client host. The CLI calls
`POST /api/auth/device/start`, prints the user code and verification URI to stderr, and polls
`POST /api/auth/device/poll` at the server interval, backing off once on `slow_down`. The API
validates the ID token, provisions the user, creates a session with `authMethod: 'device'`,
returns the session token once and marks the flow row `consumed`; expired, denied and failed
rows are deleted. Device flows live in Postgres, so an API restart or a second replica does not
lose a login in progress.

The session token is stored in `~/.intentra/cli.json` — mode `0600` on Unix, a protected ACL on
Windows — under a host entry keyed by server URL, with a `current` host and the stored user.
Signing in to a second server adds an entry and keeps the first. `INTENTRA_TOKEN` replaces the
stored token for one process. There is no `--token` flag, because a command-line token appears in
the process list. The token is never printed or logged.

`requireUser` accepts `Authorization: Bearer <session token>` in addition to the web cookie, and
both resolve to the same user, project role and RBAC checks. The web cookie and the Origin check
for unsafe cookie requests are unchanged; a bearer-only request never enters the cookie CSRF
path. A session lasts 14 days and is renewed on use while less than 13 days remain. When stdin
and stdout are both terminals and the token came from the file, the CLI runs the device login
once after a `401` and retries the command; otherwise, or with `INTENTRA_TOKEN`, it exits 4.

**D3 — Layered help is the contract.** One catalogue in
`crates/runner/src/cli/catalog.rs` drives human help, topics, `help --json`, `schema` and
`agent-guide`. `intentra help` prints the root long help: usage, command groups, global options
and first steps. `intentra help <command>` prints the summary, the long description, examples,
exit codes and related topics of one command; a nested command path is one argument, so it is
quoted (`intentra help "intents answer"`). `<command> --help` prints the same text plus the usage
line, the positional arguments and the options. The catalogue entry in `intentra help --json` and
`intentra schema` is the machine form: it adds the per-command `output` note and `plain` field,
and `intentra schema` prints the same bytes. A command without a summary, an example or a
catalogue entry fails `help_catalogue_is_complete` in
`crates/runner/tests/cli_foundation.rs`. `intentra agent-guide` prints a markdown walkthrough from
a fresh machine to an accepted intent.

**D4 — Output and exit codes are a script contract.** `--output auto` prints a table on a TTY
and JSON when stdout is piped. `--output json` is stable for scripts and agents, `--output plain`
prints one value per line from the command's plain field, and `--output ndjson` prints one JSON
object per line for lists and `intents watch`. Errors go to stderr as one JSON line in JSON mode
and `error: <message>` in text mode; stdout stays empty. Exit codes are `0` success, `1` failure,
`2` usage, `3` config, `4` auth or permission, `5` daemon not running, `6` not found, `7`
conflict or wrong state, `8` validation or server error. Destructive commands confirm only when
stdin and stdout are both terminals and need `--yes` otherwise.

**D5 — Scope.** v1 is the user contour named in Context. The CLI names its gaps in
`docs/development/cli.md` and does not offer an admin catalogue, release publishing, notification
channel settings, memory claim writes, a TUI or a browser loopback login.

**D6 — English and generated clients.** Commands and help are English. `intentra shell` starts a
REPL over the same command tree, with history in `~/.intentra/repl_history`, Tab completion and a
line-by-line mode when stdin or stdout is not a terminal. `intentra completions <shell>` and `intentra man` generate the
shell clients from the same clap tree, so a new command appears without a separate doc edit.
Release archives contain both binaries, the man pages and the bash, zsh and fish completions.

## Consequences

- The API has two session transports. Bearer and cookie sessions resolve to the same user and
  the same RBAC, so project access, admin guards and read models need no second path.
- Scripts and agents get stable JSON and exit codes instead of parsing human text.
- The man pages and completions follow the command tree; a command is covered when the catalogue
  test passes.
- The CLI keeps `intentra-runner` in the archives until every script moves, and self-update
  preserves whichever binary was invoked.
- A Pocket ID client that does not allow the device grant makes `auth login` fail with exit 4.
  A browser loopback login is a follow-up, not a silent fallback.
- Two command groups edit shared command registration. Each group owns its module, catalogue
  entries and tests, so the command tree stays one source.

## Alternatives

- Browser loopback login: requires a browser on the client host, which the headless case does
  not have.
- A separate CLI crate: duplicates the client, help and release plumbing. The existing crate
  already owns the daemon and the release target.
- Hand-written per-command reference pages: they drift from the binary. The generated catalogue
  is tested instead.
- A TUI: a full-screen client is a different surface and out of v1.

## Rollback

Remove the `intentra` bin target and the device routes from the API; `intentra-runner` keeps
working as before. The CLI writes `~/.intentra/cli.json` and `~/.intentra/repl_history`; the
daemon owns `~/.intentra/config.toml`, the runner token and its state file. Deleting `cli.json`
removes the local copy but does not revoke the server session: run `intentra auth logout`, or let
the 14-day TTL expire it. Release archives keep the `intentra-runner` entry, so an old script is
unaffected.
