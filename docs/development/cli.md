# Intentra CLI

`intentra` is the command-line client for the Intentra control plane. It signs in through
Pocket ID without a browser on the client machine, covers the user contour (auth, projects, the
intent lifecycle, runners, today/search/notifications and memory reads), and keeps the existing
runner daemon commands under `intentra daemon`. `intentra-runner` stays as an alias for that
group.

The binary is the reference. `intentra help <command>` prints one command,
`intentra help <topic>` prints a topic, `intentra schema` prints the machine catalogue as JSON,
and `intentra agent-guide` prints a walkthrough for an agent. This page covers one-time setup,
the first session, the command groups, output, exit codes and the named gaps.

## Install

Releases are built from a `vX.Y.Z` tag and published on GitHub Releases. One archive per target
holds both binaries, the licence, the man pages and the shell completions:

```text
intentra-<version>-x86_64-unknown-linux-gnu.tar.gz
intentra-<version>-aarch64-unknown-linux-gnu.tar.gz
intentra-<version>-x86_64-apple-darwin.tar.gz
intentra-<version>-aarch64-apple-darwin.tar.gz
intentra-<version>-x86_64-pc-windows-msvc.zip
```

1. Download the archive for the host and verify its `.sha256` file. The release procedure and
   the checksum command are in [`docs/operations/releases.md`](../operations/releases.md).
2. Extract the archive and put `intentra` on `PATH`. Keep `intentra-runner` if an existing
   script calls the daemon under the old name.
3. Run `intentra --version` and `intentra help`. The first prints `intentra <version>`, the
   second prints the command groups and the first steps.

To build from source instead:

```bash
cargo build --release --locked --package intentra-runner
target/release/intentra --version
```

The release build bakes the control-plane origin from the repository variable `CENTER_URL` into
`intentra` as its default server. `INTENTRA_DEFAULT_SERVER` replaces that value at build time.
When no origin is baked in, pass `--server` or set `INTENTRA_SERVER`.

`intentra` updates itself the same way the daemon does. `intentra daemon update --apply`
replaces the binary that was invoked, so `intentra-runner update` keeps the legacy binary and
`intentra daemon update` keeps the CLI. Configuration, channels, pinning and rollback are in
[`docs/operations/updates.md`](../operations/updates.md).

## First login

The CLI uses the OIDC device authorization grant. The machine that runs it needs no browser; the
approval happens on a phone or another computer.

1. Run `intentra auth login --server https://intentra.example`. Without `--server` the CLI uses
   `INTENTRA_SERVER`, the current host in `~/.intentra/cli.json`, the daemon config
   `server_url`, or the baked default, in that order. With no server at all the command exits 3.
2. Open the verification URI that the command prints to stderr, enter the user code, and approve
   the request in Pocket ID.
3. Wait for the command to finish. It polls the API at the interval the server returns and
   stores the session in `~/.intentra/cli.json` when the request is approved: mode `0600` on
   Unix and a protected ACL on Windows. A denied or expired request exits 4 and stores nothing.

Signing in to a second server adds its host entry and makes it current. The first host keeps its
token, and `--server` selects one host for a single command. The token is never printed, and
there is no `--token` flag because it would appear in the process list.

A session lasts 14 days and is renewed on use while less than 13 days remain. When stdin and
stdout are both terminals and the token came from `cli.json`, the CLI runs the device login once
when the stored token gets a `401` and retries the command. Otherwise, or with `INTENTRA_TOKEN`, a
`401` exits 4 and the script must sign in again.

```bash
intentra auth status
intentra whoami
intentra auth logout
```

`auth status` prints the server, email, name and stored expiry. `whoami` prints the `Me` object
from `GET /api/auth/me`. `auth logout` revokes the current host's session, removes that host
from `cli.json`, and keeps the other hosts. With `INTENTRA_TOKEN` set, logout revokes the
environment token and leaves the file unchanged.

## Choose a workspace and a project

A workspace groups projects, members and invitations. `intentra workspace list --output plain`
prints the workspaces you belong to, and `intentra workspace use <workspace-key>` sends
`PATCH /api/me/context` with `{"workspaceKey":"<workspace-key>"}`. The active workspace is the
server-side default for `queue`, `work`, `notifications active` and the workspace member and
invitation commands. `--workspace <key>` reads another workspace in `workspace show`,
`workspace update`, `queue`, `work` and `notifications active`.

`intentra context` reads `GET /api/me/context` and prints the server, the active workspace, the
active project and every workspace membership.

Project-scoped commands default to the active project. The choice is stored on the server, so the
web UI and every machine read the same project.

```bash
intentra workspace use platform
intentra use demo
intentra context
intentra project list --output plain
```

`intentra use <project-key>` sends `PATCH /api/auth/me` with
`{"activeProject":"<project-key>"}`. `intentra context` reads the active project back from
`GET /api/me/context`; it prints `null` when no project is selected. `--project <key>` overrides
the stored choice for one command. A project the account cannot access exits 4.

## Global options

| Option | Effect |
| --- | --- |
| `--server <URL>` | API server for this command. It overrides `INTENTRA_SERVER` and the stored host. |
| `--project <KEY>` | Project for this command. It overrides the active project. |
| `--output <auto\|json\|table\|plain\|ndjson>` | Output renderer. The default is `auto`. |
| `--json` | Same as `--output json`. |
| `--yes` | Answer yes to a destructive prompt. Required unless stdin and stdout are both terminals. |
| `--verbose` | Enable debug logs for the daemon commands. |
| `--no-color` | Never colourise. `NO_COLOR` has the same effect. |
| `--help` | Print help for the command and exit 0. |
| `--version` | Print `intentra <version>` and exit 0. It is a top-level option. |

Environment variables:

| Variable | Effect |
| --- | --- |
| `INTENTRA_SERVER` | API server, used when `--server` is absent. |
| `INTENTRA_TOKEN` | Bearer session for this process. It replaces the stored token and is never written to disk. |
| `INTENTRA_CONFIG` | Daemon config path, used by the `daemon` group. |
| `INTENTRA_DEFAULT_SERVER` | Compile-time default server. It wins over `CENTER_URL` when both are set. |
| `NO_COLOR` | Remove colour, same as `--no-color`. |

`INTENTRA_TOKEN` is the supported way to run the CLI from CI or an agent process. It must be a
session token from the device flow; the CLI does not mint tokens from the environment.

## Command reference

`intentra help <command>` prints one command's summary, long description, examples, exit codes
and related topics. `<command> --help` adds the usage line, the positional arguments and the
options. A command path is one argument, so quote every path with more than one word:
`intentra help "intent answer"`. `intentra schema` is the machine form and also carries each
command's output note and plain field.

### Auth, identity and configuration

| Command | What it does |
| --- | --- |
| `auth login [--server URL] [--project KEY]` | Run the device flow. `--project` also sets the active project after approval. |
| `auth logout` | Revoke the selected host's session and remove its stored token. |
| `auth status` | Read `GET /api/auth/me` and print server, email, name and stored expiry. |
| `whoami` | Print the `Me` object. |
| `config show` | Print the resolved server and its source (`flag`, `env`, `current`, `daemon` or `baked`). It reads no network. |
| `doctor` | Check the server, the token source and one `GET /api/auth/me`. Prints `{ok, checks}`. Exit 1 on a failed check, 4 on auth failure. |
| `use <project-key>` | Set the active project on the server. |
| `context` | Read `GET /api/me/context` and print the server, the active workspace and project keys, and the workspace memberships. |

`intentra doctor` checks the CLI configuration and the session. `intentra daemon doctor` checks
the runner daemon config, token permissions, git and workspaces.

### Workspaces

| Command | What it does |
| --- | --- |
| `workspace list` | List the workspaces the account belongs to with key, name, role and project count. `--output plain` prints one key per line. |
| `workspace create --key KEY --name NAME` | Create a workspace. The caller must be an administrator and becomes its owner. |
| `workspace show [--workspace KEY]` | Print the workspace with its role and the project and member counts. |
| `workspace update [--workspace KEY] [--name NAME] [--key KEY] [--reserved-interactive-share N]` | Change the fields whose flags are given: the name, the key and the interactive reservation share, 0 to 100. With no field it exits 2. |
| `workspace use KEY` | Set the active workspace through `PATCH /api/me/context`. |
| `workspace accept --token TOKEN` | Accept an invitation link and join the workspace. An expired, revoked or unknown token exits 6; a fresh link for an existing member exits 7 and does not change the role. |
| `workspace members list` | List the members of the active workspace with email, name, role and userId. |
| `workspace members add --email EMAIL --role ROLE` | Add a member. The user must have signed in at least once. |
| `workspace members role USER_ID --role ROLE` | Change a member role. |
| `workspace members remove USER_ID [--yes]` | Remove a member. It asks when stdin and stdout are both terminals and needs `--yes` otherwise. Removing the last owner exits 7. |
| `workspace invitations list` | List the invitations with id, email, role, status and expiry. |
| `workspace invitations create [--email EMAIL] --role ROLE` | Create an invitation with a 7-day link. It sends the email only when `--email` is given. |
| `workspace invitations revoke INVITATION_ID [--yes]` | Revoke a pending invitation. An accepted invitation exits 7. It asks on a terminal and needs `--yes` otherwise. |

### Projects

| Command | What it does |
| --- | --- |
| `project list` | List the projects the account can access. The table shows key, name, id and createdAt; `--output plain` prints one key per line. |
| `project show [--project KEY]` | Print the selected project. |
| `project create --key KEY --name NAME [--description TEXT] [--repo-url URL] [--default-branch BRANCH]` | Create a project. The creator becomes its owner. |
| `project update [--project KEY] [--name NAME] [--description TEXT] [--repo-url URL] [--default-branch BRANCH]` | Change the fields whose flags are given. With no field it exits 2. |
| `project archive [--project KEY] [--yes]` | Set `archivedAt`. It asks when stdin and stdout are both terminals and needs `--yes` otherwise. |
| `project members list [--project KEY]` | List members with email, name, role and userId. |
| `project members add [--project KEY] --email EMAIL [--role viewer\|editor\|owner]` | Add a member. The role defaults to viewer. |
| `project members remove [--project KEY] USER_ID [--yes]` | Remove a member. Removing the last owner exits 7. |

### Intents

| Command | What it does |
| --- | --- |
| `intent list [--project KEY]` | List the intents of the active project with id, status, stage, title and last activity. |
| `intent show INTENT_ID` | Print the intent, its card, participants and open escalations with their option ids. |
| `intent create --title TITLE (--statement TEXT \| --file PATH)` | Create an intent. Pass exactly one statement source; `--file -` reads stdin. |
| `intent messages INTENT_ID` | Print the conversation with role, body and createdAt. |
| `intent message INTENT_ID --body TEXT` | Post one message to the intent. |
| `intent answer INTENT_ID --escalation ID (--option OPTION_ID \| --text ANSWER)` | Answer one open escalation. Pass exactly one of `--option` and `--text`. |
| `intent answers INTENT_ID --file PATH` | Answer a batch of open questions with a JSON body carrying `batchId` and `answers`; `--file -` reads stdin. |
| `intent update INTENT_ID --priority low\|normal\|high\|urgent` | Change the priority of the intent. |
| `intent start INTENT_ID` | Start the work: create the intake stage and cancel the queued discussion jobs. |
| `intent pause INTENT_ID` | Pause the intent and stop offering its queued jobs; the running job finishes. |
| `intent continue INTENT_ID` | Continue a paused intent and offer its queued jobs again. |
| `intent drop INTENT_ID --reason TEXT` | Drop the intent before acceptance and record the reason. |
| `intent resume-stage INTENT_ID` | Run a blocked spec_critic or review stage again with a fresh round budget. |
| `intent spec INTENT_ID` | Print the agreed specification with its requirements and DoD rows. |
| `intent spec-accept INTENT_ID` | Accept the specification. The caller must be an owner. |
| `intent spec-versions INTENT_ID` | Print the specification history with status, sha256, requirement count and DoD row count. |
| `intent findings INTENT_ID` | Print the review findings with id, severity, class, status and acceptance criterion. |
| `intent plan INTENT_ID` | Print the plan tasks with their dependencies, paths and acceptance criteria. |
| `intent jobs INTENT_ID` | Print the jobs with id, status, attempt and timestamps. `--json` includes payload and result. |
| `intent evidence INTENT_ID` | Print decisions, findings, verdicts, stages, jobs, gates, metrics and the acceptance summary. |
| `intent overview INTENT_ID` | Print the intent, its stages, the active job, the last event and the next stage. |
| `intent accept INTENT_ID [--yes]` | Accept the intent. It asks when stdin and stdout are both terminals and needs `--yes` otherwise. A blocking finding exits 7. |
| `intent rework INTENT_ID --reason TEXT [--target build\|plan]` | Send the intent back. The target defaults to build. |
| `intent cancel INTENT_ID [--yes]` | Cancel the intent. It asks when stdin and stdout are both terminals and needs `--yes` otherwise. |
| `intent retry INTENT_ID` | Retry the failed stage. |
| `intent wait INTENT_ID [--status STATUS] [--stage STAGE] [--terminal] [--timeout SECONDS]` | Poll every 500 ms until one requested condition appears. On timeout it exits 7. |
| `intent watch [--project KEY]` | Stream `GET /api/events` for the project as one JSON event per line until interrupted. |
| `intent runner-groups show INTENT_ID` | Print the runner-group partition with each group's projects, pin and computed state (`auto`, `pinned` or `waiting`). |
| `intent runner-groups set INTENT_ID --file PATH` | Replace the partition with a JSON body of `groups`; `--file -` reads stdin. A null `runnerId` leaves a group on auto. |
| `intent runner-groups continue-on-auto INTENT_ID GROUP_ID` | Clear one group's pin and dispatch its queued work on any matching runner. |
| `intent memory INTENT_ID` | Print the freshness claims and recent decisions scoped to the intent. |

`wait` accepts the intent statuses `draft`, `clarifying`, `specified`, `critiqued`, `planned`,
`building`, `verifying`, `awaiting_acceptance`, `accepted`, `rejected` and `cancelled`, and the
stage kinds `intake`, `spec`, `spec_critic`, `plan`, `build`, `review`, `verify` and `accept`.
`--terminal` stops on accepted, rejected or cancelled. A `409` or `410` exits 7, which means the
intent changed between the read and the write; read it again before answering.

### Runners

| Command | What it does |
| --- | --- |
| `runner list [--project KEY] [--all] [--cursor CURSOR] [--limit N]` | List the project's runners, or every runner the account can see with `--all`. |
| `runner show RUNNER_ID` | Print the runner, its owner, projects, jobs, heartbeat, branch, commit, pull request URL and diff summary. |
| `runner registration-token [--project KEY] [--yes]` | Issue a one-time token for a new machine. It expires after 15 minutes. |
| `runner rotate-token RUNNER_ID [--yes]` | Replace the runner token and print the new one. The old token stops working immediately. |
| `runner update RUNNER_ID --name NAME` | Rename a runner. Only the owner of the runner can rename it. |
| `runner batch-pause RUNNER_ID --paused true\|false` | Stop or resume new batch offers on the runner; the interactive jobs keep running. |
| `runner update-policy RUNNER_ID [--pinned-version VERSION] [--auto-update]` | Set the version pin and the auto-update flag. Without `--pinned-version` the pin is cleared. |
| `runner delete RUNNER_ID [--yes]` | Revoke the runner. Its project bindings stay and it remains listed with status `revoked`. |

### Queue, work and workflows

| Command | What it does |
| --- | --- |
| `queue [--workspace KEY]` | Print the workspace queue: the totals, the per-project waiting items with lane, position, reason and wait, and the runner capacity with the reserved share. |
| `work [--workspace KEY] [--project KEY] [--segment all\|mine\|active\|queued\|done] [--cursor CURSOR] [--limit N]` | Print the Work read model: the attention list, the segment counts, the intents page, the queue and the runner health. The limit is 1 to 50. |
| `workflow list` | List the workflow definitions with id, title, scope and stages. |

### Today, search, notifications and memory

| Command | What it does |
| --- | --- |
| `today [--project KEY]` | Print the open escalations, intents awaiting acceptance, intents in motion, runners and the acceptance week. |
| `search QUERY [--limit N]` | Search intents, projects, runners and memory. The query must be 2 to 200 characters; the limit is 1 to 50. |
| `notifications list [--unread] [--sort newest\|unread_first] [--cursor CURSOR] [--limit N]` | List the account's notifications. |
| `notifications unread-count` | Print the unread count. |
| `notifications read NOTIFICATION_ID` | Mark one notification read. |
| `notifications read-all` | Mark every notification read. |
| `notifications active [--workspace KEY]` | List the grouped active notifications of the workspace with their kind, title and notification ids. |
| `memory search QUERY [--project KEY] [--kind KIND] [--limit N]` | Search the project memory. The limit is 1 to 50. `--kind` accepts the contract kinds; `rule` and `fact` map to the stored `trap` and `claim` rows. |
| `memory graph [--project KEY]` | Print the memory graph nodes, edges, updatedAt and degraded state. |
| `memory bundle [--project KEY]` | Print the freshness claims and recent decisions of the project. |
| `memory health` | Print whether the memory layer is degraded and the state of FalkorDB, Qdrant and Ollama. |

The memory commands are read-only. They do not create claims or change the graph.

### Daemon

| Command | What it does |
| --- | --- |
| `daemon register --server URL --token TOKEN --name NAME` | Register this machine, store the runner token at `~/.intentra/token` and print runnerId and tokenPath. `--server` accepts the runner WebSocket URL (`wss://<host>/api/runners/ws`) or the control-plane origin. |
| `daemon start [--config PATH]` | Connect to the control plane, serve the MCP listener on loopback and accept jobs. It runs in the foreground and stops on SIGINT or SIGTERM. |
| `daemon status [--config PATH]` | Read the state file and print running, version, pid, startedAt, serverUrl and mcpAddr. Without a state file it exits 5. |
| `daemon doctor [--config PATH]` | Check server_url, concurrency, the runner token and its permissions, git, every allow_root, every workspace and the state file. |
| `daemon mcp --job JOB_ID --socket ADDR` | Serve the MCP tools for one job over stdio. `INTENTRA_JOB_TOKEN` is required. |
| `daemon update [--apply] [--yes]` | Ask the centre for a newer release. `--apply` installs it, refuses while the daemon runs, and needs `--yes` unless stdin and stdout are both terminals. |

`intentra daemon register` takes its own required `--server` because it registers the runner, not
the CLI. It accepts `wss://`, `ws://`, `https://` or `http://` and maps the URL to the
control-plane origin. The other daemon commands read `server_url` from
`~/.intentra/config.toml` and ignore the global `--server`. `INTENTRA_CONFIG` or `--config`
replaces the config path.

`intentra-runner` routes its arguments to the daemon group, so `intentra-runner start` and
`intentra daemon start` are the same command; its `--version` and `--help` describe that group.
`intentra-runner update --apply` and `intentra daemon update --apply` are equivalent, and each
replaces the binary that was invoked.

### Help, agent use and the shell

| Command | What it does |
| --- | --- |
| `help` | Print the overview: usage, command groups, global options and first steps. |
| `help COMMAND` | Print one command's summary, description, examples, exit codes and related topics. Quote every path with more than one word: `help "intent answer"`. |
| `help TOPIC` | Print one topic: `auth`, `project`, `intent`, `runner`, `read-models`, `daemon`, `output`, `exit-codes`, `scripting`, `agent` or `repl`. |
| `help --json` | Print the whole catalogue as JSON. |
| `schema [--tree]` | Print the machine catalogue as one JSON object. The bytes equal `help --json`. `--tree` prints the grouped command tree: one group per first path token, the top-level commands under `general`, and each command reduced to `path` and `summary`. |
| `agent-guide` | Print the markdown walkthrough from a fresh machine to an accepted intent. |
| `completions SHELL` | Write a completion script for `bash`, `zsh`, `fish`, `powershell` or `elvish`. |
| `man [--output DIR]` | Write one roff man page per command plus `intentra.1`. The default directory is `./man`. |
| `shell` | Start the interactive shell. |

`<command> --help` prints the same description, examples, exit codes and related topics as
`intentra help <command>`, plus the usage line, the positional arguments and the options.

## Output modes

`--output auto` prints a table on a terminal and JSON when stdout is piped, so a script that
pipes the CLI needs no flag to get JSON. `--json` is the same as `--output json`.

| Mode | Behaviour |
| --- | --- |
| `auto` | Table on a TTY, JSON otherwise. |
| `json` | One JSON value for a single result, one JSON array for a list. Stable for scripts. |
| `table` | `key  value` lines for one object, an upper-case header with two spaces between columns for a list. |
| `plain` | One value per line from the command's plain field. A null value prints an empty line. |
| `ndjson` | One JSON object per line for lists and for `intent watch`. |

A failure writes one `{"error":{"code":"<CODE>","message":"<MESSAGE>"}}` line to stderr in JSON
mode and `error: <message>` in text mode. stdout stays empty. Colour appears only on a terminal,
and `NO_COLOR` or `--no-color` removes it.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | success |
| 1 | failure |
| 2 | usage |
| 3 | config |
| 4 | auth or permission |
| 5 | daemon not running |
| 6 | not found |
| 7 | conflict or wrong state |
| 8 | validation or server error |

`1` covers a transport error, `429` and every `5xx`. `2` covers an unknown command, topic or
option, and a destructive command without `--yes` when stdin or stdout is not a terminal. `3`
covers a missing or invalid `cli.json` or daemon `config.toml`, an unreadable token file, and a
token file that is not private: a mode other than `0600` on Unix, or a DACL that is not protected
on Windows. `4` covers `401`, `403` and a disabled device login. `6` covers `404`. `7` covers `409`
and `410`. `8` covers `400` and `422`.

## Scripts and agents

Piped stdout is JSON, so a script parses it without a flag:

```bash
intentra whoami --output json | jq -r .email
intentra intent list --output json | jq -r '.[].id'
intentra project list --output plain
```

Set `INTENTRA_TOKEN` and `INTENTRA_SERVER` to skip the config file. Check the exit code instead of
parsing stderr. Destructive commands confirm only when stdin and stdout are both terminals;
otherwise they need `--yes`. Scripts should not use the REPL.

An agent reads the catalogue instead of this page:

```bash
intentra schema > catalogue.json
intentra help "intent answer"
intentra agent-guide
```

The walkthrough uses `intentra auth login` and `intentra whoami` to prove the session,
`intentra use` to select a project, then the `intentra intent` commands to create an intent,
answer escalations, follow the stage over `GET /api/events`, read evidence and accept or rework.
Parse JSON with `--output json` and branch on the exit code.

## REPL

`intentra shell` starts an interactive session over the same command tree.

On a terminal the prompt is `intentra> `. History is saved in `~/.intentra/repl_history`, and Tab
completes command names from the command tree. `help` prints the overview, `clear` clears the
screen, and `exit` or `quit` ends the session.

When stdin or stdout is not a terminal, the same lines run without a line editor. `help` or `?`
prints the overview, `clear` does nothing, a failed command prints its error and the shell keeps
going, and the process exits 0 at end of input:

```bash
printf 'whoami\nintent list --output plain\n' | intentra shell
```

The REPL splits a line on whitespace and does not parse quotes. Run a command that needs an
argument with spaces outside the REPL, or use a form without spaces.

## Completions and man pages

Generate the completion script for the shell you use:

```bash
intentra completions bash > /etc/bash_completion.d/intentra
intentra completions zsh > ~/.zfunc/_intentra
intentra completions fish > ~/.config/fish/completions/intentra.fish
```

The release archive already contains `completions/intentra.bash`, `intentra.zsh` and
`intentra.fish`, plus one man page per command under `man/`. The binary also generates completion
scripts for PowerShell and elvish.

`intentra man` writes into `./man`; `intentra man --output DIR` writes into `DIR`. In this one
command `--output` is a directory, not the render mode. A directory that cannot be created exits
1, and an unknown option exits 2.

## Command coverage

Every session-authenticated operation in `packages/contracts/openapi.json` must have one of two
things: a shipped command path, or an entry in the exclusion list with a reason.
`cargo test -p intentra-runner --test cli_coverage` builds the audited set from the committed
OpenAPI document and fails with the uncovered operations when a route has neither. The same test
fails when a mapped operation disappeared, when a mapped command path is not in the catalogue, and
when a command description cites an operation the document does not have. The two lists are
`COVERAGE` and `EXCLUDED` in `crates/runner/src/cli/coverage.rs`.

`intentra schema --tree` prints the command set grouped for tooling: one group per first path
token, the top-level commands under `general`, and each command reduced to `path` and `summary`.
The committed `apps/web/src/generated/cli-catalogue.json` is a CLI and test artifact.
`scripts/cli-catalogue.sh` writes it from the real binary:

```bash
scripts/cli-catalogue.sh
cargo test -p intentra-runner --test cli_catalogue
```

The committed file is not generated at build time. `cli_catalogue` compares it with
`catalog::tree()` as a JSON value, so a command rename or a new command fails until the script
runs again and the file is committed. The `/cli` web page does not read that file. It is an
authenticated page with a four-job transcript and command cards that use the shipped command
names and flags.

## Not in the CLI

These session-authenticated operations stay in the web UI or behind the administrator token. The
coverage test reads the same list from `crates/runner/src/cli/coverage.rs`, so the reasons and the
mapping cannot drift apart.

| Operation | Reason |
| --- | --- |
| `GET /api/admin/agents` | administrator-only catalogue, kept in the web |
| `POST /api/admin/agents` | administrator-only catalogue, kept in the web |
| `PATCH /api/admin/agents/{id}` | administrator-only catalogue, kept in the web |
| `DELETE /api/admin/agents/{id}` | administrator-only catalogue, kept in the web |
| `DELETE /api/admin/agents/{id}/skills/{slug}` | administrator-only catalogue, kept in the web |
| `GET /api/admin/skills` | administrator-only catalogue, kept in the web |
| `POST /api/admin/skills` | administrator-only catalogue, kept in the web |
| `PATCH /api/admin/skills/{id}` | administrator-only catalogue, kept in the web |
| `POST /api/admin/skills/{id}/refresh-source` | administrator-only catalogue, kept in the web |
| `DELETE /api/admin/skills/{id}` | administrator-only catalogue, kept in the web |
| `GET /api/channels` | browser and account delivery settings, kept in the web |
| `PATCH /api/channels` | browser and account delivery settings, kept in the web |
| `POST /api/channels/push/subscriptions` | browser and account delivery settings, kept in the web |
| `DELETE /api/channels/push/subscriptions/{id}` | browser and account delivery settings, kept in the web |
| `POST /api/channels/telegram/link` | browser and account delivery settings, kept in the web |
| `DELETE /api/channels/telegram/link` | browser and account delivery settings, kept in the web |
| `GET /api/projects/{key}/sources` | the project study state and source set are web memory surfaces; the CLI memory commands are read-only |
| `PUT /api/projects/{key}/sources` | the project study state and source set are web memory surfaces; the CLI memory commands are read-only |
| `GET /api/projects/{key}/study` | the project study state and source set are web memory surfaces; the CLI memory commands are read-only |
| `POST /api/projects/{key}/study/refresh` | the project study state and source set are web memory surfaces; the CLI memory commands are read-only |

Release publishing and yank are administrator token actions, not session operations. The CLI has
no full-screen TUI, no browser loopback login, no paging beyond the server page, and no per-intent
event filter: `intent watch` streams the project's events. The memory commands are read-only.

## Related documentation

- [`docs/architecture/overview.md`](../architecture/overview.md) for the component map.
- [`docs/operations/releases.md`](../operations/releases.md) for release archives and checksums.
- [`docs/operations/updates.md`](../operations/updates.md) for self-update, channels and rollback.
- [`docs/development/commands.md`](commands.md) for repository scripts and the Rust gates.
- [`docs/adr/2026-12-03-cli-client.md`](../adr/2026-12-03-cli-client.md) for the CLI decisions.
