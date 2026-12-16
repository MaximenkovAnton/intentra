use clap::Subcommand;
use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::auth::Session;
use crate::cli::catalog::CommandDoc;
use crate::cli::commands::projects::{
    call, confirm_or_abort, finish, finish_list, items, pagination, path_with_query,
    resolve_project, resolve_workspace, segment,
};
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::{OutputMode, Renderer};

pub const HELP_TOPICS: &[&str] = &["runner", "read-models"];

const MEMORY_KINDS: &[&str] = &[
    "intent",
    "spec",
    "ac",
    "decision",
    "rule",
    "fact",
    "escalation",
    "episode",
    "finding",
    "trap",
    "capability",
    "claim",
];
const NOTIFICATION_SORTS: &[&str] = &["newest", "unread_first"];
const ROW_LIMIT: std::ops::RangeInclusive<i64> = 1..=50;

#[derive(Subcommand, Debug)]
pub enum RunnersCommand {
    /// List the runners of the active project, or every runner with --all.
    List {
        #[arg(long, value_name = "CURSOR")]
        cursor: Option<String>,
        /// Maximum rows: 1 to 50.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u16).range(ROW_LIMIT))]
        limit: Option<u16>,
        /// List every runner the account can see instead of one project's runners.
        #[arg(long)]
        all: bool,
    },
    /// Show one runner.
    Show {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
    },
    /// Issue a one-time registration token for the active project.
    RegistrationToken,
    /// Rotate the runner token and print the new one.
    RotateToken {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
    },
    /// Rename a runner.
    Update {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
        #[arg(long)]
        name: String,
    },
    /// Pause or resume new batch offers on a runner.
    BatchPause {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
        /// true stops new batch offers, false offers them again.
        #[arg(long, action = clap::ArgAction::Set, value_name = "true|false")]
        paused: bool,
    },
    /// Set the version pin and the auto-update flag.
    UpdatePolicy {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
        /// Pin this version; omit to clear the pin.
        #[arg(long, value_name = "VERSION")]
        pinned_version: Option<String>,
        /// Let the runner update itself when a release is available.
        #[arg(long)]
        auto_update: bool,
    },
    /// Revoke a runner.
    Delete {
        #[arg(value_name = "RUNNER_ID")]
        id: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum NotificationsCommand {
    /// List notifications.
    List {
        #[arg(long, value_name = "CURSOR")]
        cursor: Option<String>,
        /// Maximum rows: 1 to 50.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u16).range(ROW_LIMIT))]
        limit: Option<u16>,
        /// Only unread notifications.
        #[arg(long)]
        unread: bool,
        /// Order: newest or unread_first.
        #[arg(long, default_value = "newest", value_parser = clap::builder::PossibleValuesParser::new(NOTIFICATION_SORTS))]
        sort: String,
    },
    /// Print the unread count.
    UnreadCount,
    /// Mark one notification read.
    Read {
        #[arg(value_name = "NOTIFICATION_ID")]
        id: String,
    },
    /// Mark every notification read.
    ReadAll,
    /// List the grouped active notifications of the active workspace, or of --workspace.
    Active {
        /// Workspace key; defaults to the active workspace.
        #[arg(long, value_name = "KEY")]
        workspace: Option<String>,
    },
}

#[derive(Subcommand, Debug)]
pub enum MemoryCommand {
    /// Search the memory of the active project.
    Search {
        #[arg(value_name = "QUERY")]
        query: String,
        /// Restrict the hits to one node kind.
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(MEMORY_KINDS))]
        kind: Option<String>,
        /// Maximum hits: 1 to 50.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u16).range(ROW_LIMIT))]
        limit: Option<u16>,
    },
    /// Print the memory graph of the active project.
    Graph,
    /// Print the memory bundle of the active project.
    Bundle,
    /// Print the memory service health.
    Health,
}

pub async fn run_runners(options: &Options, renderer: &Renderer, command: RunnersCommand) -> i32 {
    match command {
        RunnersCommand::List { cursor, limit, all } => {
            let mut session = match Session::open(options.server.as_deref()) {
                Ok(session) => session,
                Err(error) => return renderer.emit_error(&error),
            };
            match runners_list(options, &mut session, all, cursor, limit).await {
                Ok(value) => finish_list(Ok(value), renderer, "runner list", RUNNER_COLUMNS),
                Err(error) => renderer.emit_error(&error),
            }
        }
        RunnersCommand::Show { id } => match runner(options, &id).await {
            Ok(value) => {
                renderer.emit_object("runner show", &runner_view(&value, renderer));
                EXIT_OK
            }
            Err(error) => renderer.emit_error(&error),
        },
        RunnersCommand::RegistrationToken => {
            if let Some(code) = confirm_or_abort(
                "to issue a runner token",
                "registration-token",
                options,
                renderer,
            ) {
                return code;
            }
            finish(
                registration_token(options).await,
                renderer,
                "runner registration-token",
            )
        }
        RunnersCommand::RotateToken { id } => {
            if let Some(code) = confirm_or_abort(
                "to rotate a runner token",
                "rotate-token",
                options,
                renderer,
            ) {
                return code;
            }
            finish(
                rotate_token(options, &id).await,
                renderer,
                "runner rotate-token",
            )
        }
        RunnersCommand::Update { id, name } => finish(
            update_runner(options, &id, name).await,
            renderer,
            "runner update",
        ),
        RunnersCommand::BatchPause { id, paused } => finish(
            batch_pause(options, &id, paused).await,
            renderer,
            "runner batch-pause",
        ),
        RunnersCommand::UpdatePolicy {
            id,
            pinned_version,
            auto_update,
        } => finish(
            update_policy(options, &id, pinned_version, auto_update).await,
            renderer,
            "runner update-policy",
        ),
        RunnersCommand::Delete { id } => {
            if let Some(code) = confirm_or_abort("to delete a runner", "delete", options, renderer)
            {
                return code;
            }
            finish(delete_runner(options, &id).await, renderer, "runner delete")
        }
    }
}

pub async fn run_notifications(
    options: &Options,
    renderer: &Renderer,
    command: NotificationsCommand,
) -> i32 {
    match command {
        NotificationsCommand::List {
            cursor,
            limit,
            unread,
            sort,
        } => finish_list(
            notifications_list(options, cursor, limit, unread, sort).await,
            renderer,
            "notifications list",
            &["id", "status", "kind", "title", "createdAt"],
        ),
        NotificationsCommand::UnreadCount => finish(
            call(
                options,
                reqwest::Method::GET,
                "/api/notifications/unread-count",
                None,
            )
            .await,
            renderer,
            "notifications unread-count",
        ),
        NotificationsCommand::Read { id } => finish(
            notification_read(options, &id).await,
            renderer,
            "notifications read",
        ),
        NotificationsCommand::ReadAll => finish(
            call(
                options,
                reqwest::Method::POST,
                "/api/notifications/read-all",
                None,
            )
            .await,
            renderer,
            "notifications read-all",
        ),
        NotificationsCommand::Active { workspace } => finish_list(
            active_notifications(options, workspace.as_deref()).await,
            renderer,
            "notifications active",
            &["id", "kind", "title", "intentId", "createdAt"],
        ),
    }
}

pub async fn run_memory(options: &Options, renderer: &Renderer, command: MemoryCommand) -> i32 {
    match command {
        MemoryCommand::Search { query, kind, limit } => {
            memory_search(options, renderer, query, kind, limit).await
        }
        MemoryCommand::Graph => finish(
            memory_get(options, "/memory/graph").await,
            renderer,
            "memory graph",
        ),
        MemoryCommand::Bundle => finish(
            memory_get(options, "/memory/bundle").await,
            renderer,
            "memory bundle",
        ),
        MemoryCommand::Health => finish(
            call(options, reqwest::Method::GET, "/api/memory/health", None).await,
            renderer,
            "memory health",
        ),
    }
}

const RUNNER_COLUMNS: &[&str] = &[
    "id",
    "name",
    "status",
    "os",
    "arch",
    "version",
    "lastSeenAt",
];

async fn runners_list(
    options: &Options,
    session: &mut Session,
    all: bool,
    cursor: Option<String>,
    limit: Option<u16>,
) -> Result<Value, CliError> {
    let query = pagination(cursor, limit);
    if all {
        let path = path_with_query("/api/runners", &query);
        return session.call(reqwest::Method::GET, &path, None).await;
    }
    let key = resolve_project(options, session).await?;
    let path = path_with_query(&format!("/api/projects/{key}/runners"), &query);
    session.call(reqwest::Method::GET, &path, None).await
}

async fn runner(options: &Options, id: &str) -> Result<Value, CliError> {
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::GET,
        &format!("/api/runners/{id}"),
        None,
    )
    .await
}

async fn registration_token(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    session
        .call(
            reqwest::Method::POST,
            &format!("/api/projects/{key}/runners/registration-token"),
            None,
        )
        .await
}

async fn rotate_token(options: &Options, id: &str) -> Result<Value, CliError> {
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::POST,
        &format!("/api/runners/{id}/rotate-token"),
        None,
    )
    .await
}

async fn update_runner(options: &Options, id: &str, name: String) -> Result<Value, CliError> {
    if name.trim().is_empty() {
        return Err(CliError::Usage("--name must not be empty".to_string()));
    }
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::PATCH,
        &format!("/api/runners/{id}"),
        Some(json!({"name": name})),
    )
    .await
}

async fn batch_pause(options: &Options, id: &str, paused: bool) -> Result<Value, CliError> {
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::PUT,
        &format!("/api/runners/{id}/batch-pause"),
        Some(json!({"paused": paused})),
    )
    .await
}

async fn update_policy(
    options: &Options,
    id: &str,
    pinned_version: Option<String>,
    auto_update: bool,
) -> Result<Value, CliError> {
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::PUT,
        &format!("/api/runners/{id}/update-policy"),
        Some(json!({"pinnedVersion": pinned_version, "autoUpdate": auto_update})),
    )
    .await?;
    Ok(json!({
        "id": id,
        "pinnedVersion": pinned_version,
        "autoUpdate": auto_update,
    }))
}

async fn delete_runner(options: &Options, id: &str) -> Result<Value, CliError> {
    let id = segment(id, "runner id")?;
    call(
        options,
        reqwest::Method::DELETE,
        &format!("/api/runners/{id}"),
        None,
    )
    .await?;
    Ok(json!({"id": id, "revoked": true}))
}

fn runner_view(value: &Value, renderer: &Renderer) -> Value {
    if renderer.is_json() || renderer.mode == OutputMode::Ndjson {
        return value.clone();
    }
    let mut view = match value.get("runner") {
        Some(Value::Object(runner)) => runner.clone(),
        _ => serde_json::Map::new(),
    };
    for key in [
        "ownerName",
        "projectKeys",
        "activeJobs",
        "lastJob",
        "heartbeat",
        "branch",
        "commit",
        "prUrl",
        "diff",
    ] {
        view.insert(
            key.to_string(),
            value.get(key).cloned().unwrap_or(Value::Null),
        );
    }
    Value::Object(view)
}

async fn today(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let project = match options.project.as_deref() {
        Some(project) => Some(segment(project, "project key")?),
        None => match session.me().await?.active_project {
            Some(project) => Some(segment(&project, "project key")?),
            None => None,
        },
    };
    let query: Vec<(&str, String)> = project
        .into_iter()
        .map(|project| ("project", project))
        .collect();
    let path = path_with_query("/api/today", &query);
    session.call(reqwest::Method::GET, &path, None).await
}

pub async fn run_today(options: &Options, renderer: &Renderer) -> i32 {
    finish(today(options).await, renderer, "today")
}

pub async fn run_search(
    options: &Options,
    renderer: &Renderer,
    query: String,
    limit: Option<u16>,
) -> i32 {
    let result = search_request(options, query, limit).await;
    match result {
        Ok(value) => {
            if renderer.is_json() || renderer.mode == OutputMode::Ndjson {
                renderer.emit_object("search", &value);
                return EXIT_OK;
            }
            match search_rows(&value) {
                Ok(rows) => {
                    renderer.emit_list("search", &rows, &["kind", "title", "projectKey", "score"]);
                    EXIT_OK
                }
                Err(error) => renderer.emit_error(&error),
            }
        }
        Err(error) => renderer.emit_error(&error),
    }
}

async fn search_request(
    options: &Options,
    query: String,
    limit: Option<u16>,
) -> Result<Value, CliError> {
    let mut request = vec![("q", query)];
    if let Some(limit) = limit {
        request.push(("limit", limit.to_string()));
    }
    let mut session = Session::open(options.server.as_deref())?;
    let path = path_with_query("/api/search", &request);
    session.call(reqwest::Method::GET, &path, None).await
}

fn search_rows(value: &Value) -> Result<Vec<Value>, CliError> {
    let mut rows = Vec::new();
    for group in ["projects", "intents", "runners", "memory"] {
        let hits = value.get(group).and_then(Value::as_array).ok_or_else(|| {
            CliError::Failure(format!("unexpected search response: {group} is missing"))
        })?;
        rows.extend(hits.iter().cloned());
    }
    Ok(rows)
}

async fn notifications_list(
    options: &Options,
    cursor: Option<String>,
    limit: Option<u16>,
    unread: bool,
    sort: String,
) -> Result<Value, CliError> {
    let mut query = pagination(cursor, limit);
    if unread {
        query.push(("unread", "true".to_string()));
    }
    query.push(("sort", sort));
    let mut session = Session::open(options.server.as_deref())?;
    let path = path_with_query("/api/notifications", &query);
    session.call(reqwest::Method::GET, &path, None).await
}

async fn notification_read(options: &Options, id: &str) -> Result<Value, CliError> {
    let id = segment(id, "notification id")?;
    call(
        options,
        reqwest::Method::PATCH,
        &format!("/api/notifications/{id}/read"),
        None,
    )
    .await
}

async fn active_notifications(
    options: &Options,
    explicit: Option<&str>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let workspace = resolve_workspace(&mut session, explicit).await?;
    session
        .call(
            reqwest::Method::GET,
            &format!("/api/workspaces/{workspace}/notifications/active"),
            None,
        )
        .await
}

async fn memory_get(options: &Options, suffix: &str) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    session
        .call(
            reqwest::Method::GET,
            &format!("/api/projects/{key}{suffix}"),
            None,
        )
        .await
}

async fn memory_search(
    options: &Options,
    renderer: &Renderer,
    query: String,
    kind: Option<String>,
    limit: Option<u16>,
) -> i32 {
    let result = memory_search_request(options, query, kind, limit).await;
    match result {
        Ok(value) => {
            if renderer.is_json() || renderer.mode == OutputMode::Ndjson {
                renderer.emit_object("memory search", &value);
                return EXIT_OK;
            }
            match items(value) {
                Ok(rows) => {
                    renderer.emit_list("memory search", &rows, &["id", "kind", "score", "text"]);
                    EXIT_OK
                }
                Err(error) => renderer.emit_error(&error),
            }
        }
        Err(error) => renderer.emit_error(&error),
    }
}

async fn memory_search_request(
    options: &Options,
    query: String,
    kind: Option<String>,
    limit: Option<u16>,
) -> Result<Value, CliError> {
    let mut request = vec![("q", query)];
    if let Some(kind) = kind {
        request.push(("kind", kind));
    }
    if let Some(limit) = limit {
        request.push(("limit", limit.to_string()));
    }
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    let path = path_with_query(&format!("/api/projects/{key}/memory/search"), &request);
    session.call(reqwest::Method::GET, &path, None).await
}

pub const COMMANDS: &[CommandDoc] = &[
    CommandDoc {
        path: "runner list",
        summary: "List the runners of the active project or every runner.",
        description: r#"Calls GET /api/projects/<key>/runners for the project selected by --project,
or by the active project from intentra use. With --all it calls GET /api/runners instead and
lists every runner the account can see. --cursor and --limit page through the response; the
table shows id, name, status, os, arch, version and lastSeenAt."#,
        options: &[
            "--project <KEY>",
            "--all",
            "--cursor <CURSOR>",
            "--limit <N>",
            "--json",
            "--verbose",
            "--no-color",
        ],
        examples: &[
            "intentra runner list",
            "intentra runner list --all --limit 10",
            "intentra runner list --project demo --json",
        ],
        output: "stdout: an array of RunnerSummary objects",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["runner", "output"],
    },
    CommandDoc {
        path: "runner show",
        summary: "Show one runner.",
        description: r#"Calls GET /api/runners/<id> and prints the RunnerDetail: the runner, its
owner, project keys, active and last job, heartbeat, branch, commit, pull request URL and diff
summary. JSON prints the response unchanged; the table flattens the runner fields."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra runner show <runner-id>",
            "intentra runner show <runner-id> --json",
        ],
        output: "stdout: the RunnerDetail object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["runner", "output"],
    },
    CommandDoc {
        path: "runner registration-token",
        summary: "Issue a one-time registration token for the active project.",
        description: r#"Calls POST /api/projects/<key>/runners/registration-token for the
project selected by --project or by the active project. The caller must be an owner. The token
expires after 15 minutes and can register one runner. The command confirms on a TTY and needs
--yes without one; it prints the token and its expiry."#,
        options: &["--project <KEY>", "--yes", "--json", "--verbose"],
        examples: &[
            "intentra runner registration-token --yes",
            "intentra runner registration-token --project demo --yes --json",
        ],
        output: "stdout: the token and expiresAt",
        plain: "token",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["runner", "exit-codes"],
    },
    CommandDoc {
        path: "runner rotate-token",
        summary: "Rotate the runner token and print the new one.",
        description: r#"Calls POST /api/runners/<id>/rotate-token, which replaces the stored
token and returns the new one. The old token stops working immediately, so the runner daemon
must be registered again. The caller must own the runner. The command confirms on a TTY and
needs --yes without one."#,
        options: &["RUNNER_ID", "--yes", "--json", "--verbose"],
        examples: &["intentra runner rotate-token <runner-id> --yes"],
        output: "stdout: the new token",
        plain: "token",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["runner", "exit-codes"],
    },
    CommandDoc {
        path: "runner update",
        summary: "Rename a runner.",
        description: r#"Calls PATCH /api/runners/<id> with the new name and prints the runner.
Only the owner of the runner can rename it; a missing or invisible runner exits 6 and a name
outside 1 to 120 characters exits 8. Renaming changes no project binding and no token."#,
        options: &["--name <NAME>", "--json"],
        examples: &[
            "intentra runner update <runner-id> --name build-02",
            "intentra runner update <runner-id> --name build-02 --json",
        ],
        output: "stdout: the renamed runner object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["runner", "exit-codes"],
    },
    CommandDoc {
        path: "runner update-policy",
        summary: "Set the version pin and the auto-update flag.",
        description: r#"Calls PUT /api/runners/<id>/update-policy with the version pin and the
auto-update flag. --pinned-version pins a release, and omitting it clears the pin. --auto-update
lets the runner update itself; without the flag auto-update is off. The caller must own the
runner and the runner must not be revoked."#,
        options: &[
            "RUNNER_ID",
            "--pinned-version <VERSION>",
            "--auto-update",
            "--json",
        ],
        examples: &[
            "intentra runner update-policy <runner-id> --auto-update",
            "intentra runner update-policy <runner-id> --pinned-version 0.4.0",
        ],
        output: "stdout: the applied id, pinnedVersion and autoUpdate",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["runner", "daemon"],
    },
    CommandDoc {
        path: "runner batch-pause",
        summary: "Pause or resume new batch offers on a runner.",
        description: r#"Calls PUT /api/runners/<id>/batch-pause with {paused}. With --paused
true the runner takes no new batch jobs and keeps the interactive ones; with --paused false it
takes them again. The command is idempotent and only the owner can change it. Prints the runner
with batchPausedAt set or cleared."#,
        options: &["--paused <true|false>", "--json"],
        examples: &[
            "intentra runner batch-pause <runner-id> --paused true",
            "intentra runner batch-pause <runner-id> --paused false --json",
        ],
        output: "stdout: the runner object with batchPausedAt",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["runner", "queue"],
    },
    CommandDoc {
        path: "runner delete",
        summary: "Revoke a runner.",
        description: r#"Calls DELETE /api/runners/<id>, which revokes the runner and sets its
status to revoked. The token stops working, so the runner can no longer take jobs. The project
bindings stay, so the runner remains in the project runner list with status revoked. Revoking
an already revoked runner succeeds and changes nothing. The caller must own the runner. The
command confirms on a TTY and needs --yes without one."#,
        options: &["RUNNER_ID", "--yes", "--json", "--verbose"],
        examples: &["intentra runner delete <runner-id> --yes"],
        output: "stdout: the revoked runner id",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["runner", "exit-codes"],
    },
    CommandDoc {
        path: "today",
        summary: "Print the work that needs attention.",
        description: r#"Calls GET /api/today for the project selected by --project or by the
active project. The response holds the open escalations, the intents awaiting acceptance, the
intents in motion, the runners and the acceptance week. JSON prints the response unchanged."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &["intentra today", "intentra today --project demo --json"],
        output: "stdout: the Today object",
        plain: "project",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["read-models", "output"],
    },
    CommandDoc {
        path: "search",
        summary: "Search intents, projects, runners and memory.",
        description: r#"Calls GET /api/search with the query text and prints the hits grouped
by kind. The query is trimmed by the server and must be 2 to 200 characters. --limit caps the
hits: 1 to 50. JSON prints the SearchResponse unchanged; the table lists every hit with kind,
title, projectKey and score."#,
        options: &["QUERY", "--limit <N>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra search \"add search\"",
            "intentra search deploy --limit 10 --json",
        ],
        output: "stdout: the SearchResponse object, or the combined hits",
        plain: "title",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["read-models", "intent"],
    },
    CommandDoc {
        path: "notifications list",
        summary: "List the notifications of the account.",
        description: r#"Calls GET /api/notifications and prints the notifications with id,
status, kind, title and createdAt. --cursor and --limit page through the response, --unread
keeps only unread notifications, and --sort picks newest or unread_first. A cursor is not
supported with unread_first."#,
        options: &[
            "--cursor <CURSOR>",
            "--limit <N>",
            "--unread",
            "--sort <newest|unread_first>",
            "--json",
            "--verbose",
            "--no-color",
        ],
        examples: &[
            "intentra notifications list",
            "intentra notifications list --unread --limit 10",
        ],
        output: "stdout: an array of NotificationItem objects",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["read-models", "output"],
    },
    CommandDoc {
        path: "notifications unread-count",
        summary: "Print the unread notification count.",
        description: r#"Calls GET /api/notifications/unread-count and prints the count. It is
the number the web UI shows on the bell."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra notifications unread-count"],
        output: "stdout: the count",
        plain: "count",
        exit_codes: &[0, 1, 3, 4],
        related_topics: &["read-models"],
    },
    CommandDoc {
        path: "notifications read",
        summary: "Mark one notification read.",
        description: r#"Calls PATCH /api/notifications/<id>/read and prints the id, the new
status, readAt and unreadCount. A notification that is not visible to the account exits 6."#,
        options: &["NOTIFICATION_ID", "--json"],
        examples: &["intentra notifications read <notification-id>"],
        output: "stdout: the NotificationReadAck object",
        plain: "id",
        exit_codes: &[0, 1, 3, 4, 6],
        related_topics: &["read-models"],
    },
    CommandDoc {
        path: "notifications read-all",
        summary: "Mark every notification read.",
        description: r#"Calls POST /api/notifications/read-all and prints the number of rows
updated and the remaining unread count."#,
        options: &["--json"],
        examples: &["intentra notifications read-all"],
        output: "stdout: updated and unreadCount",
        plain: "updated",
        exit_codes: &[0, 1, 3, 4],
        related_topics: &["read-models"],
    },
    CommandDoc {
        path: "notifications active",
        summary: "List the active notifications of the workspace.",
        description: r#"Calls GET /api/workspaces/<key>/notifications/active for the
workspace selected by --workspace or by the active workspace from intentra workspace use. The
response groups the notifications that still need attention by kind: question, acceptance,
gate_failed, runner_offline and missing_runner. Each row carries the id, kind, title, intentId,
questionId, questionCount, taskId, runnerId, projectKeys, createdAt, ageMs and the notification
ids behind it. The table shows id, kind, title, intentId and createdAt."#,
        options: &["--workspace <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra notifications active",
            "intentra notifications active --workspace demo-ws --json",
        ],
        output: "stdout: an array of ActiveNotificationItem objects",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["read-models", "output"],
    },
    CommandDoc {
        path: "memory search",
        summary: "Search the memory of the active project.",
        description: r#"Calls GET /api/projects/<key>/memory/search with the query text. --kind
restricts the hits to one node kind and --limit caps them: 1 to 50. The contract kinds rule and
fact map to the stored trap and claim rows; the stored kinds remain accepted. JSON prints the
MemorySearchResult unchanged; the table lists id, kind, score and text. The response says when
the memory service is degraded."#,
        options: &[
            "--project <KEY>",
            "QUERY",
            "--kind <KIND>",
            "--limit <N>",
            "--json",
            "--verbose",
            "--no-color",
        ],
        examples: &[
            "intentra memory search \"deploy\"",
            "intentra memory search root cause --kind rule --limit 5",
        ],
        output: "stdout: the MemorySearchResult object, or the hits",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["read-models"],
    },
    CommandDoc {
        path: "memory graph",
        summary: "Print the memory graph of the active project.",
        description: r#"Calls GET /api/projects/<key>/memory/graph and prints the nodes, the
edges, updatedAt and whether the graph is degraded to postgres."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra memory graph",
            "intentra memory graph --project demo --json",
        ],
        output: "stdout: the MemoryGraph object",
        plain: "updatedAt",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["read-models"],
    },
    CommandDoc {
        path: "memory bundle",
        summary: "Print the memory bundle of the active project.",
        description: r#"Calls GET /api/projects/<key>/memory/bundle for the project selected by
--project or by the active project and prints the freshness claims and the recent decisions. The
bundle is read-only; it creates no claim and changes no graph state. JSON prints the MemoryBundle
unchanged."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra memory bundle",
            "intentra memory bundle --project demo --json",
        ],
        output: "stdout: the freshness claims and the recent decisions",
        plain: "claims",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["read-models", "project"],
    },
    CommandDoc {
        path: "memory health",
        summary: "Print the memory service health.",
        description: r#"Calls GET /api/memory/health and prints whether the memory layer is
degraded plus the state of falkordb, qdrant and ollama."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra memory health"],
        output: "stdout: the MemoryHealth object",
        plain: "degraded",
        exit_codes: &[0, 1, 3, 4],
        related_topics: &["read-models"],
    },
];
