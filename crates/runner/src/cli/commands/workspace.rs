use clap::Subcommand;
use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::auth::Session;
use crate::cli::catalog::CommandDoc;
use crate::cli::commands::projects::{
    call, confirm_or_abort, finish, finish_list, pagination, path_with_query, resolve_workspace,
    segment,
};
use crate::cli::error::CliError;
use crate::cli::output::Renderer;

pub const WORK_SEGMENTS: &[&str] = &["all", "mine", "active", "queued", "done"];

#[derive(Subcommand, Debug)]
pub enum WorkspaceCommand {
    /// List the workspaces you belong to.
    List,
    /// Create a workspace.
    Create {
        /// Workspace key, a lowercase slug such as platform.
        #[arg(long)]
        key: String,
        /// Display name.
        #[arg(long)]
        name: String,
    },
    /// Show the active workspace, or the one named by --workspace.
    Show {
        /// Workspace key; defaults to the active workspace.
        #[arg(long, value_name = "KEY")]
        workspace: Option<String>,
    },
    /// Update the active workspace, or the one named by --workspace.
    Update {
        /// Workspace key; defaults to the active workspace.
        #[arg(long, value_name = "KEY")]
        workspace: Option<String>,
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        key: Option<String>,
        /// Share of the runner capacity reserved for interactive jobs: 0 to 100.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u8).range(0..=100))]
        reserved_interactive_share: Option<u8>,
    },
    /// Set the active workspace.
    Use {
        /// Workspace key.
        #[arg(value_name = "KEY")]
        key: String,
    },
    /// Accept an invitation link and join the workspace.
    Accept {
        #[arg(long)]
        token: String,
    },
    /// Manage the members of the active workspace.
    Members {
        #[command(subcommand)]
        command: WorkspaceMembersCommand,
    },
    /// Manage the invitations of the active workspace.
    Invitations {
        #[command(subcommand)]
        command: WorkspaceInvitationsCommand,
    },
}

#[derive(Subcommand, Debug)]
pub enum WorkspaceMembersCommand {
    /// List the workspace members.
    List,
    /// Add a member by email.
    Add {
        #[arg(long)]
        email: String,
        /// Member role: owner, editor or viewer.
        #[arg(long)]
        role: String,
    },
    /// Change a member role.
    Role {
        #[arg(value_name = "USER_ID")]
        user_id: String,
        /// Member role: owner, editor or viewer.
        #[arg(long)]
        role: String,
    },
    /// Remove a member by user id.
    Remove {
        #[arg(value_name = "USER_ID")]
        user_id: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum WorkspaceInvitationsCommand {
    /// List the workspace invitations.
    List,
    /// Create an invitation link.
    Create {
        /// Send the link to this email address.
        #[arg(long)]
        email: Option<String>,
        /// Invited role: owner, editor or viewer.
        #[arg(long)]
        role: String,
    },
    /// Revoke a pending invitation.
    Revoke {
        #[arg(value_name = "INVITATION_ID")]
        id: String,
    },
}

#[derive(Subcommand, Debug)]
pub enum WorkflowCommand {
    /// List the workflow definitions.
    List,
}

pub async fn run(options: &Options, renderer: &Renderer, command: WorkspaceCommand) -> i32 {
    match command {
        WorkspaceCommand::List => finish_list(
            call(options, reqwest::Method::GET, "/api/workspaces", None).await,
            renderer,
            "workspace list",
            &["key", "name", "role", "projectCount"],
        ),
        WorkspaceCommand::Create { key, name } => finish(
            call(
                options,
                reqwest::Method::POST,
                "/api/workspaces",
                Some(json!({"key": key, "name": name})),
            )
            .await,
            renderer,
            "workspace create",
        ),
        WorkspaceCommand::Show { workspace } => finish(
            with_workspace(
                options,
                reqwest::Method::GET,
                workspace.as_deref(),
                "",
                None,
            )
            .await,
            renderer,
            "workspace show",
        ),
        WorkspaceCommand::Update {
            workspace,
            name,
            key,
            reserved_interactive_share,
        } => {
            let mut body = serde_json::Map::new();
            if let Some(value) = name {
                body.insert("name".to_string(), json!(value));
            }
            if let Some(value) = key {
                body.insert("key".to_string(), json!(value));
            }
            if let Some(value) = reserved_interactive_share {
                body.insert("reservedInteractiveShare".to_string(), json!(value));
            }
            if body.is_empty() {
                return renderer.emit_error(&CliError::Usage(
                    "workspace update needs --name, --key or --reserved-interactive-share"
                        .to_string(),
                ));
            }
            finish(
                with_workspace(
                    options,
                    reqwest::Method::PATCH,
                    workspace.as_deref(),
                    "",
                    Some(Value::Object(body)),
                )
                .await,
                renderer,
                "workspace update",
            )
        }
        WorkspaceCommand::Use { key } => finish(
            use_workspace(options, &key).await,
            renderer,
            "workspace use",
        ),
        WorkspaceCommand::Accept { token } => finish(
            call(
                options,
                reqwest::Method::POST,
                "/api/invitations/accept",
                Some(json!({"token": token})),
            )
            .await,
            renderer,
            "workspace accept",
        ),
        WorkspaceCommand::Members { command } => members(options, renderer, command).await,
        WorkspaceCommand::Invitations { command } => invitations(options, renderer, command).await,
    }
}

pub async fn run_queue(options: &Options, renderer: &Renderer, workspace: Option<String>) -> i32 {
    finish(
        with_workspace(
            options,
            reqwest::Method::GET,
            workspace.as_deref(),
            "/queue",
            None,
        )
        .await,
        renderer,
        "queue",
    )
}

pub async fn run_work(
    options: &Options,
    renderer: &Renderer,
    workspace: Option<String>,
    segment_value: Option<String>,
    cursor: Option<String>,
    limit: Option<u16>,
) -> i32 {
    finish(
        work(options, workspace.as_deref(), segment_value, cursor, limit).await,
        renderer,
        "work",
    )
}

pub async fn run_workflow(options: &Options, renderer: &Renderer, command: WorkflowCommand) -> i32 {
    match command {
        WorkflowCommand::List => finish_list(
            call(options, reqwest::Method::GET, "/api/workflows", None).await,
            renderer,
            "workflow list",
            &["id", "title", "scope"],
        ),
    }
}

async fn members(options: &Options, renderer: &Renderer, command: WorkspaceMembersCommand) -> i32 {
    match command {
        WorkspaceMembersCommand::List => finish_list(
            with_workspace(options, reqwest::Method::GET, None, "/members", None).await,
            renderer,
            "workspace members list",
            &["email", "name", "role", "userId"],
        ),
        WorkspaceMembersCommand::Add { email, role } => finish(
            with_workspace(
                options,
                reqwest::Method::POST,
                None,
                "/members",
                Some(json!({"email": email, "role": role})),
            )
            .await,
            renderer,
            "workspace members add",
        ),
        WorkspaceMembersCommand::Role { user_id, role } => {
            let user_id = match segment(&user_id, "user id") {
                Ok(user_id) => user_id,
                Err(error) => return renderer.emit_error(&error),
            };
            finish(
                with_workspace(
                    options,
                    reqwest::Method::PATCH,
                    None,
                    &format!("/members/{user_id}"),
                    Some(json!({"role": role})),
                )
                .await,
                renderer,
                "workspace members role",
            )
        }
        WorkspaceMembersCommand::Remove { user_id } => {
            let user_id = match segment(&user_id, "user id") {
                Ok(user_id) => user_id,
                Err(error) => return renderer.emit_error(&error),
            };
            if let Some(code) =
                confirm_or_abort("to remove a workspace member", "remove", options, renderer)
            {
                return code;
            }
            finish(
                with_workspace(
                    options,
                    reqwest::Method::DELETE,
                    None,
                    &format!("/members/{user_id}"),
                    None,
                )
                .await
                .map(|_| json!({"userId": user_id, "removed": true})),
                renderer,
                "workspace members remove",
            )
        }
    }
}

async fn invitations(
    options: &Options,
    renderer: &Renderer,
    command: WorkspaceInvitationsCommand,
) -> i32 {
    match command {
        WorkspaceInvitationsCommand::List => finish_list(
            with_workspace(options, reqwest::Method::GET, None, "/invitations", None).await,
            renderer,
            "workspace invitations list",
            &["id", "email", "role", "status", "expiresAt"],
        ),
        WorkspaceInvitationsCommand::Create { email, role } => {
            let mut body = serde_json::Map::new();
            body.insert("role".to_string(), json!(role));
            if let Some(email) = email {
                body.insert("email".to_string(), json!(email));
            }
            finish(
                with_workspace(
                    options,
                    reqwest::Method::POST,
                    None,
                    "/invitations",
                    Some(Value::Object(body)),
                )
                .await,
                renderer,
                "workspace invitations create",
            )
        }
        WorkspaceInvitationsCommand::Revoke { id } => {
            let id = match segment(&id, "invitation id") {
                Ok(id) => id,
                Err(error) => return renderer.emit_error(&error),
            };
            if let Some(code) =
                confirm_or_abort("to revoke an invitation", "revoke", options, renderer)
            {
                return code;
            }
            finish(
                with_workspace(
                    options,
                    reqwest::Method::DELETE,
                    None,
                    &format!("/invitations/{id}"),
                    None,
                )
                .await
                .map(|_| json!({"id": id, "revoked": true})),
                renderer,
                "workspace invitations revoke",
            )
        }
    }
}

async fn use_workspace(options: &Options, key: &str) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = segment(key, "workspace key")?;
    session
        .call(
            reqwest::Method::PATCH,
            "/api/me/context",
            Some(json!({"workspaceKey": key})),
        )
        .await?;
    Ok(json!({"server": session.server, "workspace": key}))
}

async fn work(
    options: &Options,
    explicit: Option<&str>,
    segment_value: Option<String>,
    cursor: Option<String>,
    limit: Option<u16>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_workspace(&mut session, explicit).await?;
    let mut query: Vec<(&'static str, String)> = Vec::new();
    if let Some(project) = options.project.as_deref() {
        query.push(("project", segment(project, "project key")?));
    }
    if let Some(value) = segment_value {
        query.push(("segment", value));
    }
    query.extend(pagination(cursor, limit));
    let path = path_with_query(&format!("/api/workspaces/{key}/work"), &query);
    session.call(reqwest::Method::GET, &path, None).await
}

async fn with_workspace(
    options: &Options,
    method: reqwest::Method,
    explicit: Option<&str>,
    suffix: &str,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_workspace(&mut session, explicit).await?;
    session
        .call(method, &format!("/api/workspaces/{key}{suffix}"), body)
        .await
}

pub const COMMANDS: &[CommandDoc] = &[
    CommandDoc {
        path: "workspace list",
        summary: "List the workspaces you belong to.",
        description: r#"Calls GET /api/workspaces and prints the workspaces the account belongs
to with key, name, role and projectCount. JSON is an array of WorkspaceRef objects; the table
shows key, name, role and projectCount, and --output plain prints one key per line."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra workspace list", "intentra workspace list --json"],
        output: "stdout: an array of WorkspaceRef objects",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["project", "read-models", "output"],
    },
    CommandDoc {
        path: "workspace create",
        summary: "Create a workspace.",
        description: r#"Calls POST /api/workspaces with the key and name. The caller must be
an administrator and becomes the owner of the new workspace. A key that already exists exits 7;
an invalid key exits 8. Prints the WorkspaceDetail with the role and the project and member
counts."#,
        options: &["--key <KEY>", "--name <NAME>", "--json"],
        examples: &[
            "intentra workspace create --key platform --name Platform",
            "intentra workspace create --key platform --name Platform --json",
        ],
        output: "stdout: the created WorkspaceDetail object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 7, 8],
        related_topics: &["project", "exit-codes"],
    },
    CommandDoc {
        path: "workspace show",
        summary: "Show the active workspace or the one named by --workspace.",
        description: r#"Calls GET /api/workspaces/<key> for the workspace selected by
--workspace, or for the active workspace read from GET /api/me/context. Prints the
WorkspaceDetail: id, key, name, reservedInteractiveShare, createdAt, role and the project and
member counts. An unknown workspace exits 4; a malformed key exits 2 before a request."#,
        options: &["--workspace <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra workspace show",
            "intentra workspace show --workspace platform --json",
        ],
        output: "stdout: the WorkspaceDetail object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["project", "output"],
    },
    CommandDoc {
        path: "workspace update",
        summary: "Update the active workspace or the one named by --workspace.",
        description: r#"Calls PATCH /api/workspaces/<key> with only the fields whose flags are
given: --name, --key and --reserved-interactive-share, a share from 0 to 100. The workspace is
selected by --workspace or by the active workspace. Passing no field exits 2 without a request.
The caller must be an owner; otherwise the server answers 403 and the CLI exits 4. A key that
already exists exits 7."#,
        options: &[
            "--workspace <KEY>",
            "--name <NAME>",
            "--key <KEY>",
            "--reserved-interactive-share <N>",
            "--json",
        ],
        examples: &[
            "intentra workspace update --name Renamed",
            "intentra workspace update --workspace platform --reserved-interactive-share 20",
        ],
        output: "stdout: the updated WorkspaceDetail object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 7, 8],
        related_topics: &["project", "exit-codes"],
    },
    CommandDoc {
        path: "workspace use",
        summary: "Set the active workspace.",
        description: r#"Sets the active workspace with PATCH /api/me/context and the body
{"workspaceKey":"<workspace-key>"}. The value is stored on the server, so every machine and the
web UI read the same workspace. Prints the server and the workspace. A workspace the account
does not belong to exits 4; a malformed key exits 2 before a request."#,
        options: &["KEY", "--json", "--verbose"],
        examples: &[
            "intentra workspace use platform",
            "intentra workspace use platform --json",
        ],
        output: "stdout: server and workspace",
        plain: "workspace",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["project", "auth"],
    },
    CommandDoc {
        path: "workspace accept",
        summary: "Accept an invitation link and join the workspace.",
        description: r#"Calls POST /api/invitations/accept with the invitation token and joins
the workspace. The user must be signed in with the invited email. Prints the WorkspaceRef with
key, name, role and projectCount. An expired, revoked or unknown token exits 6; a fresh link for
an existing member exits 7 and does not change the role. The token is sent in the request body
and never printed."#,
        options: &["--token <TOKEN>", "--json", "--verbose"],
        examples: &[
            "intentra workspace accept --token <invitation-token>",
            "intentra workspace accept --token <invitation-token> --json",
        ],
        output: "stdout: the joined WorkspaceRef object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["project", "exit-codes"],
    },
    CommandDoc {
        path: "workspace members list",
        summary: "List the members of the active workspace.",
        description: r#"Resolves the active workspace from GET /api/me/context and calls
GET /api/workspaces/<key>/members. Prints the members with email, name, role and userId; the
table shows those columns. A paginated server response prints the current page."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra workspace members list",
            "intentra workspace members list --json",
        ],
        output: "stdout: an array of Member objects",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["project", "output"],
    },
    CommandDoc {
        path: "workspace members add",
        summary: "Add a workspace member by email.",
        description: r#"Calls POST /api/workspaces/<key>/members with the email and role. The
role is one of owner, editor or viewer. The user must have signed in at least once, otherwise
the server answers 404 and the CLI exits 6. An existing member exits 7. The caller must be an
owner; otherwise the server answers 403 and the CLI exits 4."#,
        options: &["--email <EMAIL>", "--role <ROLE>", "--json"],
        examples: &[
            "intentra workspace members add --email ada@example.com --role editor",
            "intentra workspace members add --email bob@example.com --role viewer --json",
        ],
        output: "stdout: the added Member object",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["project"],
    },
    CommandDoc {
        path: "workspace members role",
        summary: "Change a workspace member role.",
        description: r#"Calls PATCH /api/workspaces/<key>/members/<userId> with the new role,
one of owner, editor or viewer. Prints the updated Member. The caller must be an owner; removing
the last owner exits 7."#,
        options: &["USER_ID", "--role <ROLE>", "--json"],
        examples: &[
            "intentra workspace members role <user-id> --role editor",
            "intentra workspace members role <user-id> --role owner --json",
        ],
        output: "stdout: the updated Member object",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["project"],
    },
    CommandDoc {
        path: "workspace members remove",
        summary: "Remove a workspace member by user id.",
        description: r#"Calls DELETE /api/workspaces/<key>/members/<userId>. The command
confirms on a TTY and needs --yes without one. Removing the last owner exits 7; the caller must
be an owner. Prints the removed user id."#,
        options: &["USER_ID", "--yes", "--json", "--verbose"],
        examples: &[
            "intentra workspace members remove <user-id> --yes",
            "intentra workspace members remove <user-id> --yes --json",
        ],
        output: "stdout: the removed userId",
        plain: "userId",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["project", "exit-codes"],
    },
    CommandDoc {
        path: "workspace invitations list",
        summary: "List the invitations of the active workspace.",
        description: r#"Calls GET /api/workspaces/<key>/invitations for the active workspace
and prints the invitations with id, email, role, status, createdAt, expiresAt, acceptedAt and
revokedAt. status is pending, accepted, expired or revoked. The caller must be an owner;
otherwise the server answers 403 and the CLI exits 4."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra workspace invitations list",
            "intentra workspace invitations list --json",
        ],
        output: "stdout: an array of Invitation objects",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["project", "read-models"],
    },
    CommandDoc {
        path: "workspace invitations create",
        summary: "Create a workspace invitation link.",
        description: r#"Calls POST /api/workspaces/<key>/invitations with the role and, when
--email is given, the email address. The role is one of owner, editor or viewer. The invitation
expires after 7 days. Prints the Invitation, the shareable token and link, and emailSent. Email
is sent only with --email. The caller must be an owner."#,
        options: &["--email <EMAIL>", "--role <ROLE>", "--json"],
        examples: &[
            "intentra workspace invitations create --role editor",
            "intentra workspace invitations create --email ada@example.com --role viewer --json",
        ],
        output: "stdout: the Invitation, token, link and emailSent",
        plain: "token",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["project"],
    },
    CommandDoc {
        path: "workspace invitations revoke",
        summary: "Revoke a pending workspace invitation.",
        description: r#"Calls DELETE /api/workspaces/<key>/invitations/<id>, which sets
revokedAt and revokedBy and makes the link useless. Revoking an already revoked invitation exits
0 and changes nothing; revoking an accepted invitation exits 7. The command confirms on a TTY
and needs --yes without one. The caller must be an owner."#,
        options: &["INVITATION_ID", "--yes", "--json", "--verbose"],
        examples: &[
            "intentra workspace invitations revoke <invitation-id> --yes",
            "intentra workspace invitations revoke <invitation-id> --yes --json",
        ],
        output: "stdout: the revoked invitation id",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["project", "exit-codes"],
    },
    CommandDoc {
        path: "queue",
        summary: "Print the queue of the active workspace.",
        description: r#"Calls GET /api/workspaces/<key>/queue for the workspace selected by
--workspace or by the active workspace. Prints the QueueView: the totals, the per-project waiting
items with lane, position, reason and wait, and the runner capacity with the reserved share. The
active workspace comes from GET /api/me/context when --workspace is absent."#,
        options: &["--workspace <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra queue",
            "intentra queue --workspace platform --json",
        ],
        output: "stdout: the QueueView object",
        plain: "workspaceKey",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["read-models", "output"],
    },
    CommandDoc {
        path: "work",
        summary: "Print the Work read model of the active workspace.",
        description: r#"Calls GET /api/workspaces/<key>/work for the workspace selected by
--workspace or by the active workspace. Prints the WorkView: the attention list, the segment
counts, the intents page, the queue and the runner health. --project limits the view to one
project, --segment picks all, mine, active, queued or done, and --cursor and --limit page through
the intents; the limit is 1 to 50."#,
        options: &[
            "--workspace <KEY>",
            "--project <KEY>",
            "--segment <all|mine|active|queued|done>",
            "--cursor <CURSOR>",
            "--limit <N>",
            "--json",
            "--verbose",
            "--no-color",
        ],
        examples: &[
            "intentra work",
            "intentra work --project demo --segment active --limit 10 --json",
        ],
        output: "stdout: the WorkView object",
        plain: "generatedAt",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["read-models", "intent", "output"],
    },
    CommandDoc {
        path: "workflow list",
        summary: "List the workflow definitions.",
        description: r#"Calls GET /api/workflows and prints the workflow definitions with id,
title, scope and stages. The intent and task scopes are the built-in workflows every intent can
use; no write command changes them."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra workflow list", "intentra workflow list --json"],
        output: "stdout: an array of Workflow objects",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["read-models", "intent"],
    },
];
