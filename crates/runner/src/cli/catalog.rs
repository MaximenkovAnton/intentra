use serde_json::{Value, json};

#[derive(Debug, Clone, Copy)]
pub struct CommandDoc {
    pub path: &'static str,
    pub summary: &'static str,
    pub description: &'static str,
    pub options: &'static [&'static str],
    pub examples: &'static [&'static str],
    pub output: &'static str,
    pub plain: &'static str,
    pub exit_codes: &'static [i32],
    pub related_topics: &'static [&'static str],
}

#[derive(Debug, Clone, Copy)]
pub struct Topic {
    pub id: &'static str,
    pub title: &'static str,
    pub body: &'static str,
}

pub const GLOBAL_ARGUMENTS: &[&str] = &["--server <URL>", "--output <MODE>"];
pub const GLOBAL_DEFAULTS: &[(&str, &str)] = &[("--output", "auto")];
pub const SCHEMA_VERSION: u32 = 1;

pub const COMMANDS: &[CommandDoc] = &[
    CommandDoc {
        path: "auth login",
        summary: "Sign in through the Pocket ID device code.",
        description: r#"Starts the OIDC device flow with POST /api/auth/device/start and prints
the user code and the verification URI to stderr. Then polls POST /api/auth/device/poll at
the interval the server returns until the request is approved, backing off once on
`slow_down`. On approval the bearer session is stored in `~/.intentra/cli.json` with mode
0600 under the entry for `--server`, and `--project` also sets the active project through
PATCH /api/auth/me. A denied or expired request exits 4 and stores nothing. Signing in to a
second server keeps the first host's token, and the token is never printed."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra auth login",
            "intentra auth login --server https://intentra.example --project demo",
        ],
        output: "stderr: the user code and the verification URI; stdout: server, email and expiresAt",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["auth", "project", "exit-codes"],
    },
    CommandDoc {
        path: "auth logout",
        summary: "Sign out of the selected server and revoke its token.",
        description: r#"Revokes the stored session with POST /api/auth/logout using the selected
host's bearer token, then removes that host from `~/.intentra/cli.json`. Hosts for other
servers keep their tokens. With INTENTRA_TOKEN set the CLI revokes the environment token and
leaves the file byte-identical. The command does not prompt, because signing in again is the
recovery."#,
        options: &["--json", "--verbose"],
        examples: &[
            "intentra auth logout",
            "intentra auth logout --server https://intentra.example",
        ],
        output: "stdout: the server that was signed out and the remaining host count",
        plain: "server",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["auth", "output"],
    },
    CommandDoc {
        path: "auth status",
        summary: "Print the stored session for the selected server.",
        description: r#"Reads GET /api/auth/me with the selected host's token and prints the
server URL, the stored expiresAt, and the email and name the server returns. `--server`
picks another host and its token. A host with no stored token exits 4 with the login command
for that host. The token itself is not printed."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra auth status",
            "intentra auth status --server https://other.example",
        ],
        output: "stdout: server, email, name and expiresAt for the selected host",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["auth", "output", "exit-codes"],
    },
    CommandDoc {
        path: "whoami",
        summary: "Print the signed-in user from GET /api/auth/me.",
        description: r#"Calls GET /api/auth/me once and prints the Me object with the nine
camelCase keys: id, email, name, avatarUrl, locale, isAdmin, theme, timezone and
activeProject. JSON is one object, the table is a key-value list, and plain prints the email.
An expired session exits 4 with the login command, and a missing token starts no request."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra whoami",
            "intentra whoami --output plain",
            "intentra whoami --json",
        ],
        output: "stdout: the Me object with the signed-in user; nothing goes to stderr on success",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["auth", "output", "scripting"],
    },
    CommandDoc {
        path: "config show",
        summary: "Print the resolved server and the source it came from.",
        description: r#"Resolves the server the next command would use and prints it with the
winning source: `--server`, INTENTRA_SERVER, the current host in `cli.json`, the daemon
config server_url, or the baked default. Also prints the active project when one is stored.
Reads no network and no daemon state; no source at all exits 3 with the login command."#,
        options: &["--json", "--verbose"],
        examples: &[
            "intentra config show",
            "INTENTRA_SERVER=https://intentra.example intentra config show --json",
        ],
        output: "stdout: server and serverSource, plus project when one is selected",
        plain: "server",
        exit_codes: &[0, 2, 3],
        related_topics: &["auth", "scripting", "output"],
    },
    CommandDoc {
        path: "doctor",
        summary: "Check the local configuration, the token and the session.",
        description: r#"Checks the CLI configuration and prints {ok, checks} with the checks
server_url, token and session. The token check reports file or INTENTRA_TOKEN, and the
session check makes one GET /api/auth/me with the selected host's token. It reads no daemon
state; `intentra daemon doctor` covers the runner instead. Exit 0 when every check passes, 1
on a failed non-auth check, 4 on an auth failure."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra doctor", "intentra doctor --json"],
        output: "stdout: {ok, checks} with the checks server_url, token and session",
        plain: "name",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["auth", "exit-codes", "daemon"],
    },
    CommandDoc {
        path: "use",
        summary: "Set the active project for the signed-in user.",
        description: r#"Sets the active project with PATCH /api/auth/me and the body
{"activeProject":"<project-key>"}. The value is stored on the server, so every machine and
the web UI read the same selection. Prints the server and the project. An unknown or
inaccessible project exits 4; an invalid project key exits 8."#,
        options: &["--project <KEY>", "--json", "--verbose"],
        examples: &["intentra use demo", "intentra use demo --json"],
        output: "stdout: server and project; stderr: nothing on success",
        plain: "project",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["project", "intent", "auth"],
    },
    CommandDoc {
        path: "context",
        summary: "Print the active workspace and project from GET /api/me/context.",
        description: r#"Reads GET /api/me/context and prints the server, the active workspace
key, the active project key and the workspaces the account belongs to, each with key, name, role
and projectCount. workspace and project are null when the user has none selected. It makes one
request and reads no daemon state. `intentra workspace use <key>` changes the active workspace
and `intentra use <project-key>` changes the active project."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra context", "intentra context --output plain"],
        output: "stdout: server, workspace, project and workspaces; workspace and project are null when unset",
        plain: "project",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["project", "read-models", "output"],
    },
    CommandDoc {
        path: "daemon register",
        summary: "Register this machine with the control plane and store the runner token.",
        description: r#"Registers this machine with the control plane. Sends POST
/api/runners/register with the one-time registration token and the runner name, stores the
returned runner token at `~/.intentra/token` and prints runnerId and tokenPath. The required
`--server` is the runner WebSocket URL (wss://<host>/api/runners/ws), not the API URL the
other commands use."#,
        options: &[
            "--server <WSS_URL>",
            "--token <TOKEN>",
            "--name <NAME>",
            "--config <PATH>",
            "--json",
            "--verbose",
        ],
        examples: &[
            "intentra daemon register --server wss://intentra.example/api/runners/ws --token <registration-token> --name build-01",
        ],
        output: "stdout: runnerId and tokenPath; stderr: register errors",
        plain: "runnerId",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["daemon", "runner", "exit-codes"],
    },
    CommandDoc {
        path: "daemon start",
        summary: "Connect to the control plane and accept jobs.",
        description: r#"Connects to the control plane over the configured WebSocket URL, serves
the MCP listener on loopback and accepts jobs for the configured workspaces. Startup
reconciles a pending update, writes the state file and logs to stderr. The daemon stops on
SIGINT or SIGTERM and removes the state file. A missing or invalid config exits 3; a missing
runner token exits 4."#,
        options: &["--config <PATH>", "--verbose", "--no-color", "--json"],
        examples: &[
            "intentra daemon start",
            "intentra daemon start --config ~/.intentra/config.toml",
        ],
        output: "stderr: tracing logs and the startup line; stdout: nothing while the daemon runs",
        plain: "serverUrl",
        exit_codes: &[0, 1, 3, 4],
        related_topics: &["daemon", "runner"],
    },
    CommandDoc {
        path: "daemon status",
        summary: "Report whether the daemon is running from its state file.",
        description: r#"Reports whether the daemon is running from its state file. When it is,
prints running, version, pid, startedAt, serverUrl, mcpAddr and the token state. Without a
state file it prints running false and stateDir and exits 5; an unreadable token exits 4.
Reads no network."#,
        options: &["--config <PATH>", "--json", "--verbose", "--no-color"],
        examples: &["intentra daemon status", "intentra daemon status --json"],
        output: "stdout: running and stateDir, plus version, pid, startedAt, serverUrl and mcpAddr when running",
        plain: "stateDir",
        exit_codes: &[0, 1, 3, 4, 5],
        related_topics: &["daemon", "runner", "exit-codes"],
    },
    CommandDoc {
        path: "daemon doctor",
        summary: "Check config, token permissions, git and workspaces.",
        description: r#"Checks the daemon environment: server_url, max_concurrent_jobs, the
runner token and its permissions, the git CLI, every allow_root, every workspace and the
state file. Prints {failures, checks} with name, ok and detail for each check. A missing or
invalid config exits 3; failed checks exit 1."#,
        options: &["--config <PATH>", "--json", "--no-color"],
        examples: &["intentra daemon doctor", "intentra daemon doctor --json"],
        output: "stdout: {failures, checks} with name, ok and detail for every check",
        plain: "name",
        exit_codes: &[0, 1, 3],
        related_topics: &["daemon", "runner", "exit-codes"],
    },
    CommandDoc {
        path: "daemon mcp",
        summary: "Serve the Intentra MCP tools for one job over stdio.",
        description: r#"Serves the Intentra MCP tools for one job over stdio and connects to the
daemon MCP listener on the loopback address. Reads JSON-RPC from stdin and writes responses
to stdout; INTENTRA_JOB_TOKEN is required. An invalid job id or socket exits 1; a rejected
job token exits 4."#,
        options: &["--job <ID>", "--socket <ADDR>", "--json"],
        examples: &["intentra daemon mcp --job job-1 --socket 127.0.0.1:4555"],
        output: "stdout: JSON-RPC frames for one job; stderr: mcp errors",
        plain: "jobId",
        exit_codes: &[0, 1, 4],
        related_topics: &["daemon", "runner"],
    },
    CommandDoc {
        path: "daemon update",
        summary: "Check the center for a newer runner release, or install it.",
        description: r#"Asks the center for a newer runner release through GET
/api/runners/update and prints current, latest, channel, available, pinnedVersion,
autoUpdate and reason. With `--apply` it installs the artifact, refuses while the daemon is
running, and needs `--yes` without a TTY. `intentra-runner update` and `intentra daemon update`
are equivalent: `--apply` replaces the binary that was invoked."#,
        options: &[
            "--apply",
            "--yes",
            "--config <PATH>",
            "--json",
            "--verbose",
            "--no-color",
        ],
        examples: &[
            "intentra daemon update",
            "intentra daemon update --apply --yes",
        ],
        output: "stdout: current, latest, channel, available, pinnedVersion, autoUpdate and reason",
        plain: "latest",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["daemon", "runner", "exit-codes"],
    },
    CommandDoc {
        path: "help",
        summary: "Print the overview, one command, or one topic.",
        description: r#"Prints the overview with first steps, the long help for one command, or
the body of one topic. `--json` prints the whole catalogue instead, which `intentra schema`
also prints. An unknown command or topic exits 2 with usage on stderr."#,
        options: &["--json"],
        examples: &[
            "intentra help",
            "intentra help auth",
            "intentra help whoami",
            "intentra help --json",
        ],
        output: "stdout: the overview, command help or topic body as text; with --json the catalogue",
        plain: "topic",
        exit_codes: &[0, 2],
        related_topics: &["scripting", "agent", "output"],
    },
    CommandDoc {
        path: "schema",
        summary: "Print the machine catalogue as JSON.",
        description: r#"Prints the machine catalogue as one JSON object: schemaVersion 1, every
command path with its summary, description, arguments, defaults, options, examples, output
note, plain field, exit codes and related topics, and every topic with its markdown body. The
bytes equal `intentra help --json`, so a generator can read either command. `--tree` prints
the same version with {"schemaVersion":1,"groups":[{"name","commands":[{"path","summary"}]}]}:
one group per first path token, the top-level commands under `general`."#,
        options: &["--tree"],
        examples: &["intentra schema", "intentra schema --tree"],
        output: "stdout: the catalogue JSON as one object; --tree prints the grouped command tree",
        plain: "schemaVersion",
        exit_codes: &[0, 2],
        related_topics: &["agent", "scripting"],
    },
    CommandDoc {
        path: "agent-guide",
        summary: "Print the markdown walkthrough for agents.",
        description: r#"Prints the markdown walkthrough an agent follows from a fresh machine to
an accepted intent: authenticate, choose a project, create an intent, answer questions, follow
a stage over GET /api/events, inspect evidence, accept or rework. It reads no configuration
and makes no request."#,
        options: &[],
        examples: &["intentra agent-guide"],
        output: "stdout: the markdown walkthrough",
        plain: "section",
        exit_codes: &[0],
        related_topics: &["agent", "intent", "scripting"],
    },
    CommandDoc {
        path: "completions",
        summary: "Print a shell completion script.",
        description: r#"Prints a completion script for bash, zsh, fish, powershell or elvish to
stdout, generated from the same clap command tree as help, so a new command completes without
a doc edit. Source it from the shell profile, for example
`intentra completions bash > /etc/bash_completion.d/intentra`. An unknown shell exits 2."#,
        options: &[],
        examples: &[
            "intentra completions bash",
            "intentra completions zsh > ~/.zfunc/_intentra",
        ],
        output: "stdout: the completion script for the requested shell",
        plain: "shell",
        exit_codes: &[0, 2],
        related_topics: &["repl", "scripting"],
    },
    CommandDoc {
        path: "man",
        summary: "Write one man page per command.",
        description: r#"Writes one roff man page per command path plus `intentra.1` into `./man`,
or into the directory given by `--output`. Here `--output` is a directory, not the render
mode, and the pages come from the same catalogue clap tree as help. A directory that cannot be
created exits 1; an unknown option exits 2."#,
        options: &["--output <DIR>"],
        examples: &["intentra man", "intentra man --output target/man"],
        output: "stdout: one summary line; the pages go to the directory",
        plain: "path",
        exit_codes: &[0, 1, 2],
        related_topics: &["output", "scripting"],
    },
    CommandDoc {
        path: "shell",
        summary: "Start the interactive Intentra shell.",
        description: r#"Starts the interactive shell. On a TTY it uses a line editor with history
in `~/.intentra/repl_history` and completion from the command tree. With piped stdin it runs
one command per line, keeps going after a failure, honours help, clear and exit, and exits 0
at end of input. Every command in this catalogue works inside the shell."#,
        options: &[],
        examples: &[
            "intentra shell",
            r#"printf 'whoami\nwhoami\n' | intentra shell"#,
        ],
        output: "stdout: command results and the prompt; stderr: errors, which keep the shell alive",
        plain: "command",
        exit_codes: &[0, 2],
        related_topics: &["repl", "scripting", "agent"],
    },
];

pub const TOPICS: &[Topic] = &[
    Topic {
        id: "auth",
        title: "Authentication",
        body: r#"# Authentication

The CLI signs in with the OIDC device authorization grant through Pocket ID, so the machine
that runs it needs no browser.

1. `intentra auth login` calls `POST /api/auth/device/start`, then prints the user code and
   the verification URI to stderr.
2. Open the URI, enter the code and approve the request in Pocket ID.
3. The CLI polls `POST /api/auth/device/poll` at the returned interval, increases the interval
   once on `slow_down`, and stops on `authorized`, `denied` or `expired`.
4. The bearer session goes into `~/.intentra/cli.json` with mode 0600, under the host key for
   the server.

`GET /api/auth/me` reads the session, `PATCH /api/auth/me` changes the active project, and
`POST /api/auth/logout` revokes it. Each server keeps its own token, so signing in to a second
server keeps the first working. A session lasts 14 days.

`INTENTRA_TOKEN` replaces the stored token for one process and `--server` selects a host for
one command. The token is never printed, and an unreadable or group-readable `cli.json` exits 3
before any request is sent."#,
    },
    Topic {
        id: "project",
        title: "Projects",
        body: r#"# Projects

A project groups intents, runners and read models. The active project is the default target of
every domain command.

`intentra use <project-key>` sends `PATCH /api/auth/me` with
`{"activeProject":"<project-key>"}` and stores the choice on the server, so every machine and
the web UI agree. `intentra context` prints the stored project and workspace keys from
`GET /api/me/context`, and `intentra config show` prints the resolved server.

A workspace groups the projects, the members and the invitations. `intentra workspace list`
prints the workspaces the user belongs to, `intentra workspace use <workspace-key>` sets the
active one, and `--workspace <key>` reads another one in `workspace show`, `workspace update`,
`queue`, `work` and `notifications active`.

`intentra project list` prints the projects the user can access, one key per line with
`--output plain`. `--project <key>` overrides the stored project for one command. A key that
does not exist or that the user cannot access exits 4."#,
    },
    Topic {
        id: "intent",
        title: "Intents",
        body: r#"# Intents

An intent is one request with a statement, acceptance criteria, a stage and the evidence each
stage leaves behind.

`intentra intent list` and `intentra intent show <id>` read intents. `intentra intent create
--title <title> --statement <text>` creates one in the active project; `--file -` reads the
statement from stdin. `intentra intent overview <id>` prints the screen the web UI shows.

Open questions arrive as escalations: `intentra intent show <id>` lists them with option ids,
`intentra intent answer <id>` takes `--escalation <id>` with `--option <id>` or `--text
<answer>`, `intentra intent answers <id> --file <body>` answers a whole batch, and `intentra
intent messages <id>` prints the conversation.

`intentra intent start|pause|continue|drop <id>` moves the work through its lifecycle,
`intentra intent update <id> --priority <priority>` changes the priority, and `intentra intent
resume-stage <id>` runs a blocked stage again. `intentra intent runner-groups show|set` reads and
replaces the runner-group partition, and `intentra intent memory <id>` prints the memory bundle
of the intent.

`intentra intent watch <id>` streams `GET /api/events` as NDJSON, and `intentra intent wait
<id>` polls until a status, stage or terminal state appears or `--timeout` expires. `accept`,
`rework`, `cancel` and `retry` change the state; they confirm on a TTY and need `--yes` without
one."#,
    },
    Topic {
        id: "runner",
        title: "Runners",
        body: r#"# Runners

A runner is a machine that accepts jobs from the control plane. One machine runs one daemon.

`intentra daemon register` posts to `POST /api/runners/register` with a one-time registration
token and stores the runner token. `intentra daemon start` connects over the configured
WebSocket URL (`wss://<host>/api/runners/ws`), serves the MCP listener on loopback and accepts
jobs. `intentra daemon status` reads the state file, and `intentra-runner` routes to the same
daemon group, so existing scripts keep working.

The daemon config is `~/.intentra/config.toml`; `INTENTRA_CONFIG` or `--config` replaces the
path. The runner token lives in `~/.intentra/token` with mode 0600. Releases are found through
`GET /api/runners/update`.

`intentra runner list` prints the runners of the active project, and `--all` prints
every runner the user can see. `intentra runner show <id>` prints one runner with its current
job and heartbeat. `intentra runner registration-token` issues a one-time token for a new
machine, `intentra runner rotate-token <id>` replaces the token of a registered runner,
`intentra runner update <id> --name <name>` renames it, `intentra runner update-policy <id>` sets
the version pin and auto-update, `intentra runner batch-pause <id> --paused <true|false>` stops or
resumes its new batch offers, and `intentra runner delete <id>` revokes a stale one. Token and
destructive commands confirm on a TTY and need `--yes` without one."#,
    },
    Topic {
        id: "read-models",
        title: "Read models",
        body: r#"# Read models

A read model is a projection the control plane serves over HTTP for the web UI, the CLI and
agents. Every read is scoped to the projects the caller can access.

`GET /api/today` returns the work that needs attention, and `GET /api/search?q=<query>`
searches intents, projects, runners and memory. `intentra today` and `intentra search <query>`
print those read models. `intentra context` reads `GET /api/me/context` and prints the selected
server, the active workspace, the active project and the workspace memberships.

`GET /api/workspaces/<key>/queue`, `/work` and `/notifications/active` back `intentra queue`,
`intentra work` and `intentra notifications active`; `GET /api/workflows` backs
`intentra workflow list`.

`GET /api/notifications` and its `unread-count`, `read` and `read-all` routes back `intentra
notifications list|unread-count|read|read-all`. The memory reads `GET
/api/projects/<key>/memory/search`, `/graph`, `/bundle` and `GET /api/memory/health` back
`intentra memory search|graph|bundle|health`; `GET /api/intents/<id>/memory` backs `intentra
intent memory`.

The CLI renders a read model as one JSON object, a table on a TTY, or one value per line with
`--output plain`. A read model never writes state."#,
    },
    Topic {
        id: "daemon",
        title: "Daemon",
        body: r#"# Daemon

`intentra daemon` holds the six daemon commands: register, start, status, doctor, mcp and
update. They are the old `intentra-runner` commands with the same flags and exit codes.

The daemon config is `~/.intentra/config.toml`; `INTENTRA_CONFIG` or `--config` replaces the
path. `daemon register` takes its own required `--server <WSS_URL>` because it registers the
runner, not the CLI. The other daemon commands ignore the global `--server` because the daemon
config owns that URL.

`daemon status` exits 5 when no state file exists. `daemon start` runs in the foreground and
stops on SIGINT or SIGTERM. `daemon update --apply` needs `--yes` without a TTY; the old
`intentra-runner update --apply` is the same command, and both replace the invoked binary."#,
    },
    Topic {
        id: "output",
        title: "Output",
        body: r#"# Output

`--output auto|json|table|plain|ndjson` selects the renderer and defaults to `auto`; `--json`
is the same as `--output json`. `auto` prints a table on a TTY and JSON when stdout is piped.

JSON is one value for a single result and an array for a list. ndjson is one object per line.
plain is one value per line from the command's plain field, and null is an empty line. A table
prints `key  value` lines for one object and an upper-case header with two spaces between
columns for a list.

Colour appears only on a TTY, and `NO_COLOR` or `--no-color` removes it. A failure writes one
`{"error":{"code":"<CODE>","message":"<MESSAGE>"}}` line to stderr in JSON mode and
`error: <message>` in text mode; stdout stays empty. `--verbose` raises the daemon stderr log
level."#,
    },
    Topic {
        id: "exit-codes",
        title: "Exit codes",
        body: r#"# Exit codes

| Code | Meaning |
| --- | --- |
| 0 | success |
| 1 | failure |
| 2 | usage |
| 3 | config |
| 4 | auth |
| 5 | daemon not running |
| 6 | not found |
| 7 | conflict |
| 8 | validation |

`1` covers a transport error, `429` and every `5xx`. `2` covers an unknown command, topic or
option. `3` covers a missing, unreadable or invalid `cli.json` or daemon `config.toml`, and a
token file with a mode wider than 0600. `4` covers `401`, `403` and a disabled device login.
`6` covers `404`. `7` covers `409` and `410`. `8` covers `400` and `422`.

A script retries `1`. Codes `2`, `3` and `4` need a fix from the caller or a new token. Codes
`6` to `8` mean the request reached the server and was rejected."#,
    },
    Topic {
        id: "scripting",
        title: "Scripting",
        body: r#"# Scripting

Piped stdout is JSON, so a script needs no flag to parse it:

    intentra whoami --output json | jq -r .email

Point `INTENTRA_TOKEN` at a session and `INTENTRA_SERVER` at the server to skip the config
file, and check the exit code instead of parsing stderr. `--output ndjson` streams one object
per line from list commands, `--output plain` prints one value per line, and `--no-color` keeps
output free of escapes even on a TTY.

Destructive commands (`intentra intent accept`, `cancel`, `daemon update --apply`) confirm on
a TTY and require `--yes` without one. There is no `--token` flag, because it would appear in
the process list.

The event stream at `GET /api/events` takes the same bearer token:

    curl -N -H "Authorization: Bearer $INTENTRA_TOKEN" \
      "https://intentra.example/api/events?project=demo""#,
    },
    Topic {
        id: "agent",
        title: "Agent",
        body: r#"# Agent

An agent reads the catalogue instead of a manual. `intentra schema` prints every command with
its arguments, options, examples, output note and exit codes as JSON, `intentra help <command>`
prints the long help for one of them, and `intentra agent-guide` prints the walkthrough from
authentication to an accepted intent.

The walkthrough uses `intentra auth login` and `intentra whoami` to prove the session,
`intentra use` to select a project, then the `intentra intent` commands to create an intent,
answer escalations, watch the stage over `GET /api/events`, read evidence and accept or
rework. Parse JSON with `--output json` and branch on the exit code."#,
    },
    Topic {
        id: "repl",
        title: "REPL",
        body: r#"# REPL

`intentra shell` starts an interactive session with the same command tree.

On a TTY it uses a line editor: the prompt starts with `intentra`, history is saved in
`~/.intentra/repl_history`, and Tab completes commands and topics from the catalogue. `help`
prints the overview, `clear` clears the screen, and `exit` or `quit` ends the session.

With piped stdin the same lines run without a line editor, a failed command prints its error
and the shell keeps going, and the process exits 0 at end of input. That makes the shell usable
from a script:

    printf 'whoami\nwhoami\n' | intentra shell"#,
    },
];

pub const AGENT_GUIDE: &str = r#"# Intentra agent guide

This walkthrough takes an agent from a fresh machine to an accepted intent. Every step names the
command, the request it sends and the value to parse. `intentra schema` prints the same catalogue
as JSON, and `intentra help <command>` prints the long help for any command below.

## Authenticate

Run `intentra auth login --server https://intentra.example`. The CLI prints a code such as
`ABCD-EFGH` and a verification URI to stderr, starts the device flow with
`POST /api/auth/device/start`, and polls `POST /api/auth/device/poll` until you approve the
request in Pocket ID. The bearer token is stored in `~/.intentra/cli.json` with mode 0600 and is
never printed.

Confirm the session with `intentra whoami`. It calls `GET /api/auth/me` and prints the `Me`
object with `id`, `email`, `name` and `activeProject`. Exit `0` means the token works; exit `4`
means it is missing or expired, and `intentra auth login` fixes it.

When `INTENTRA_TOKEN` is set, the CLI uses that token instead of the stored one and leaves
`cli.json` unchanged. That is how a CI job or an agent process runs every command.

## Choose a project

`intentra workspace list --output plain` prints the workspaces you belong to and
`intentra workspace use <workspace-key>` sends `PATCH /api/me/context` with
`{"workspaceKey":"<workspace-key>"}` to make one active. The active workspace is the server-side
default for `queue`, `work`, `notifications active` and the workspace member and invitation
commands.

`intentra use <project-key>` sends `PATCH /api/auth/me` with
`{"activeProject":"<project-key>"}` and prints
`{"server":"https://intentra.example","project":"demo"}`. The selection is stored on the server,
so the next command in any process uses the same project.

`intentra context` reads both back from `GET /api/me/context`; it prints `"project":null` when
the user has no project yet. `intentra project list --output plain` prints one key per line when
you need to pick a project.

## Create an intent

`intentra intent create --title "<title>" --statement "<statement>"` creates the intent in the
active project and prints its `id`. Use `--file -` to read a long statement from stdin, or pass a
file path instead of `--statement`.

Keep the `id` from the output: every later step needs it. `intentra intent show <id>` prints the
intent with its project, stage and status.

## Answer questions

An agent asks for input through escalations. `intentra intent show <id>` lists the open
escalations with their option ids. Answer one with
`intentra intent answer <id> --escalation <escalation-id> --option <option-id>`, or with free
text through `--text "<answer>"`.

`intentra intent messages <id>` prints the conversation, and `intentra intent wait <id>` polls
until the status or stage changes. Exit `7` means the intent changed between your read and your
write: read it again before answering.

## Follow a stage

`intentra intent watch <id>` streams `GET /api/events` as NDJSON, one event object per line,
with the event `id`, `type` and `payload`. Without the stream, poll
`intentra intent show <id>` and read `stage` and `status`.

A stage that waits for input sets `status` to `waiting`; a stage that fails reports the failure
in its payload. Neither ends the intent. `intentra intent plan <id>` and
`intentra intent jobs <id>` show the plan and the run behind the current stage.

## Inspect evidence

`intentra intent evidence <id>` prints the records a stage registered: the research notes, the
specification, the tests and the gate log. `intentra intent findings <id>` prints the review
findings with their ids, `intentra intent spec <id>` the agreed specification, and
`intentra intent spec-versions <id>` its history.

Read the evidence before you judge a stage: a finding that names a file, a test or an acceptance
criterion is the part the next stage must answer.

## Accept or rework

`intentra intent accept <id>` accepts the intent and `intentra intent rework <id>` sends it
back with a reason. Both confirm on a TTY and need `--yes` without one; both print the new status
as JSON.

`intentra intent accept` exits `7` while a blocking finding is open, so read
`intentra intent findings <id>` first. `intentra intent cancel <id>` stops the work,
`intentra intent retry <id>` retries a failed stage, `intentra intent resume-stage <id>` runs a
blocked stage again, and `intentra intent continue <id>` continues a paused intent."#;

pub fn commands() -> impl Iterator<Item = &'static CommandDoc> {
    COMMANDS
        .iter()
        .chain(crate::cli::commands::projects::COMMANDS)
        .chain(crate::cli::commands::intents::COMMANDS)
        .chain(crate::cli::commands::platform::COMMANDS)
        .chain(crate::cli::commands::workspace::COMMANDS)
}

pub fn command(path: &str) -> Option<&'static CommandDoc> {
    commands().find(|doc| doc.path == path)
}

pub fn topic(id: &str) -> Option<&'static Topic> {
    TOPICS.iter().find(|entry| entry.id == id)
}

pub fn catalogue() -> Value {
    let commands: Vec<Value> = commands().map(command_value).collect();
    let topics: Vec<Value> = TOPICS.iter().map(topic_value).collect();
    json!({
        "schemaVersion": SCHEMA_VERSION,
        "commands": commands,
        "topics": topics,
    })
}

pub fn tree() -> Value {
    let mut groups: Vec<(&'static str, Vec<Value>)> = vec![("general", Vec::new())];
    for doc in commands() {
        let name = doc
            .path
            .split_once(' ')
            .map_or("general", |(group, _)| group);
        let index = match groups.iter().position(|(existing, _)| *existing == name) {
            Some(index) => index,
            None => {
                groups.push((name, Vec::new()));
                groups.len() - 1
            }
        };
        groups[index]
            .1
            .push(json!({"path": doc.path, "summary": doc.summary}));
    }
    let groups: Vec<Value> = groups
        .into_iter()
        .map(|(name, commands)| json!({"name": name, "commands": commands}))
        .collect();
    json!({
        "schemaVersion": SCHEMA_VERSION,
        "groups": groups,
    })
}

fn command_value(doc: &CommandDoc) -> Value {
    json!({
        "path": doc.path,
        "summary": doc.summary,
        "description": doc.description,
        "arguments": GLOBAL_ARGUMENTS,
        "defaults": global_defaults(),
        "options": doc.options,
        "examples": doc.examples,
        "output": doc.output,
        "plain": doc.plain,
        "exitCodes": doc.exit_codes,
        "relatedTopics": doc.related_topics,
    })
}

fn topic_value(topic: &Topic) -> Value {
    json!({
        "id": topic.id,
        "title": topic.title,
        "body": topic.body,
    })
}

fn global_defaults() -> Value {
    let mut defaults = serde_json::Map::new();
    for (flag, value) in GLOBAL_DEFAULTS {
        defaults.insert((*flag).to_string(), Value::String((*value).to_string()));
    }
    Value::Object(defaults)
}
