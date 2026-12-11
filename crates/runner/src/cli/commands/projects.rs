use clap::Subcommand;
use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::auth::Session;
use crate::cli::catalog::CommandDoc;
use crate::cli::commands::confirm;
use crate::cli::error::{CliError, EXIT_FAILURE, EXIT_OK};
use crate::cli::output::Renderer;

#[derive(Subcommand, Debug)]
pub enum ProjectsCommand {
    /// List the projects you can access.
    List,
    /// Show the project selected by --project or the active project.
    Show,
    /// Create a project.
    Create {
        /// Project key, a lowercase slug such as demo.
        #[arg(long)]
        key: String,
        /// Display name.
        #[arg(long)]
        name: String,
        #[arg(long)]
        description: Option<String>,
        #[arg(long, value_name = "URL")]
        repo_url: Option<String>,
        #[arg(long, value_name = "BRANCH")]
        default_branch: Option<String>,
    },
    /// Update the project selected by --project or the active project.
    Update {
        #[arg(long)]
        name: Option<String>,
        #[arg(long)]
        description: Option<String>,
        #[arg(long, value_name = "URL")]
        repo_url: Option<String>,
        #[arg(long, value_name = "BRANCH")]
        default_branch: Option<String>,
    },
    /// Archive the project selected by --project or the active project.
    Archive,
    /// Manage the members of the selected project.
    Members {
        #[command(subcommand)]
        command: MembersCommand,
    },
}

#[derive(Subcommand, Debug)]
pub enum MembersCommand {
    /// List the project members.
    List,
    /// Add a member by email.
    Add {
        #[arg(long)]
        email: String,
        /// Member role: owner, editor or viewer.
        #[arg(long, default_value = "viewer")]
        role: String,
    },
    /// Remove a member by user id.
    Remove {
        #[arg(value_name = "USER_ID")]
        user_id: String,
    },
}

pub async fn run(options: &Options, renderer: &Renderer, command: ProjectsCommand) -> i32 {
    match command {
        ProjectsCommand::List => finish_list(
            list(options).await,
            renderer,
            "projects list",
            &["key", "name", "id", "createdAt"],
        ),
        ProjectsCommand::Show => finish(show(options).await, renderer, "projects show"),
        ProjectsCommand::Create {
            key,
            name,
            description,
            repo_url,
            default_branch,
        } => {
            let mut body = json!({"key": key, "name": name});
            if let Some(value) = description {
                body["description"] = json!(value);
            }
            if let Some(value) = repo_url {
                body["repoUrl"] = json!(value);
            }
            if let Some(value) = default_branch {
                body["defaultBranch"] = json!(value);
            }
            finish(create(options, body).await, renderer, "projects create")
        }
        ProjectsCommand::Update {
            name,
            description,
            repo_url,
            default_branch,
        } => {
            let mut body = serde_json::Map::new();
            if let Some(value) = name {
                body.insert("name".to_string(), json!(value));
            }
            if let Some(value) = description {
                body.insert("description".to_string(), json!(value));
            }
            if let Some(value) = repo_url {
                body.insert("repoUrl".to_string(), json!(value));
            }
            if let Some(value) = default_branch {
                body.insert("defaultBranch".to_string(), json!(value));
            }
            if body.is_empty() {
                return renderer.emit_error(&CliError::Usage(
                    "projects update needs --name, --description, --repo-url or --default-branch"
                        .to_string(),
                ));
            }
            finish(
                update(options, Value::Object(body)).await,
                renderer,
                "projects update",
            )
        }
        ProjectsCommand::Archive => {
            if let Some(code) =
                confirm_or_abort("to archive a project", "archive", options, renderer)
            {
                return code;
            }
            finish(archive(options).await, renderer, "projects archive")
        }
        ProjectsCommand::Members { command } => members(options, renderer, command).await,
    }
}

async fn members(options: &Options, renderer: &Renderer, command: MembersCommand) -> i32 {
    match command {
        MembersCommand::List => finish_list(
            workspace_members(options, reqwest::Method::GET, String::new(), None).await,
            renderer,
            "projects members list",
            &["email", "name", "role", "userId"],
        ),
        MembersCommand::Add { email, role } => finish(
            workspace_members(
                options,
                reqwest::Method::POST,
                String::new(),
                Some(json!({"email": email, "role": role})),
            )
            .await,
            renderer,
            "projects members add",
        ),
        MembersCommand::Remove { user_id } => {
            let user_id = match segment(&user_id, "user id") {
                Ok(user_id) => user_id,
                Err(error) => return renderer.emit_error(&error),
            };
            if let Some(code) =
                confirm_or_abort("to remove a project member", "remove", options, renderer)
            {
                return code;
            }
            finish(
                workspace_members(
                    options,
                    reqwest::Method::DELETE,
                    format!("/{user_id}"),
                    None,
                )
                .await
                .map(|_| json!({"userId": user_id, "removed": true})),
                renderer,
                "projects members remove",
            )
        }
    }
}

async fn list(options: &Options) -> Result<Value, CliError> {
    call(options, reqwest::Method::GET, "/api/projects", None).await
}

async fn show(options: &Options) -> Result<Value, CliError> {
    with_project(options, reqwest::Method::GET, String::new()).await
}

async fn create(options: &Options, body: Value) -> Result<Value, CliError> {
    call(options, reqwest::Method::POST, "/api/projects", Some(body)).await
}

async fn update(options: &Options, body: Value) -> Result<Value, CliError> {
    with_project_body(options, reqwest::Method::PATCH, String::new(), Some(body)).await
}

async fn archive(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    session
        .call(
            reqwest::Method::DELETE,
            &format!("/api/projects/{key}"),
            None,
        )
        .await?;
    Ok(json!({"key": key, "archived": true}))
}

async fn workspace_members(
    options: &Options,
    method: reqwest::Method,
    suffix: String,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let project_key = resolve_project(options, &mut session).await?;
    let project = session
        .call(
            reqwest::Method::GET,
            &format!("/api/projects/{project_key}"),
            None,
        )
        .await?;
    let workspace_key = project
        .get("workspaceKey")
        .and_then(Value::as_str)
        .ok_or_else(|| CliError::Failure("the project response has no workspaceKey".to_string()))?;
    let workspace_key = segment(workspace_key, "workspace key")?;
    session
        .call(
            method,
            &format!("/api/workspaces/{workspace_key}/members{suffix}"),
            body,
        )
        .await
}

async fn with_project(
    options: &Options,
    method: reqwest::Method,
    suffix: String,
) -> Result<Value, CliError> {
    with_project_body(options, method, suffix, None).await
}

async fn with_project_body(
    options: &Options,
    method: reqwest::Method,
    suffix: String,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    session
        .call(method, &format!("/api/projects/{key}{suffix}"), body)
        .await
}

pub(crate) async fn call(
    options: &Options,
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    session.call(method, path, body).await
}

pub(crate) async fn resolve_project(
    options: &Options,
    session: &mut Session,
) -> Result<String, CliError> {
    if let Some(project) = options.project.as_deref() {
        return segment(project, "project key");
    }
    match session.me().await?.active_project {
        Some(project) => segment(&project, "project key"),
        None => Err(CliError::Usage(
            "no active project; pass --project <key> or run intentra use <key>".to_string(),
        )),
    }
}

pub(crate) fn segment(value: &str, label: &str) -> Result<String, CliError> {
    if value
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || character == '-')
    {
        Ok(value.to_string())
    } else {
        Err(CliError::Usage(format!("invalid {label}: {value}")))
    }
}

pub(crate) fn confirm_or_abort(
    action: &str,
    label: &str,
    options: &Options,
    renderer: &Renderer,
) -> Option<i32> {
    match confirm(action, options.yes) {
        Ok(true) => None,
        Ok(false) => {
            eprintln!("{label}: aborted");
            Some(EXIT_FAILURE)
        }
        Err(error) => Some(renderer.emit_error(&error)),
    }
}

pub(crate) fn finish(result: Result<Value, CliError>, renderer: &Renderer, path: &str) -> i32 {
    match result {
        Ok(value) => {
            renderer.emit_object(path, &value);
            EXIT_OK
        }
        Err(error) => renderer.emit_error(&error),
    }
}

pub(crate) fn finish_list(
    result: Result<Value, CliError>,
    renderer: &Renderer,
    path: &str,
    columns: &[&str],
) -> i32 {
    match result.and_then(items) {
        Ok(rows) => {
            renderer.emit_list(path, &rows, columns);
            EXIT_OK
        }
        Err(error) => renderer.emit_error(&error),
    }
}

pub(crate) fn items(value: Value) -> Result<Vec<Value>, CliError> {
    match value.get("items").and_then(Value::as_array) {
        Some(items) => Ok(items.clone()),
        None => Err(CliError::Failure(
            "unexpected list response: items is missing".to_string(),
        )),
    }
}

pub const COMMANDS: &[CommandDoc] = &[
    CommandDoc {
        path: "projects list",
        summary: "List the projects you can access.",
        description: r#"Calls GET /api/projects and prints the projects the account can
access. JSON is an array of Project objects; the table shows key, name, id and createdAt. A
paginated server response prints the current page; the CLI does not request further pages."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &["intentra projects list", "intentra projects list --json"],
        output: "stdout: an array of projects; the table shows key, name, id and createdAt",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["projects", "output", "exit-codes"],
    },
    CommandDoc {
        path: "projects show",
        summary: "Show the selected project.",
        description: r#"Calls GET /api/projects/<key> for the project selected by --project,
or by the active project from intentra use. Prints the Project object with id, key, name,
description, repoUrl, defaultBranch, createdAt and archivedAt."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra projects show",
            "intentra projects show --project demo --json",
        ],
        output: "stdout: the Project object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["projects", "output"],
    },
    CommandDoc {
        path: "projects create",
        summary: "Create a project.",
        description: r#"Calls POST /api/projects with the key and name, plus description,
repoUrl and defaultBranch when the flags are given. The creator becomes the owner. A key that
already exists exits 7; an invalid key exits 8. Prints the created Project."#,
        options: &[
            "--key <KEY>",
            "--name <NAME>",
            "--description <TEXT>",
            "--repo-url <URL>",
            "--default-branch <BRANCH>",
            "--json",
        ],
        examples: &[
            "intentra projects create --key demo --name Demo",
            "intentra projects create --key demo --name Demo --default-branch main",
        ],
        output: "stdout: the created Project object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 7, 8],
        related_topics: &["projects", "intents"],
    },
    CommandDoc {
        path: "projects update",
        summary: "Update the selected project.",
        description: r#"Calls PATCH /api/projects/<key> with only the fields whose flags are
given: --name, --description, --repo-url and --default-branch. The project is selected by
--project or the active project. Passing no field exits 2 without a request. The caller must be
an owner; otherwise the server answers 403 and the CLI exits 4."#,
        options: &[
            "--project <KEY>",
            "--name <NAME>",
            "--description <TEXT>",
            "--repo-url <URL>",
            "--default-branch <BRANCH>",
            "--json",
        ],
        examples: &[
            "intentra projects update --name Renamed",
            "intentra projects update --project demo --default-branch trunk",
        ],
        output: "stdout: the updated Project object",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["projects"],
    },
    CommandDoc {
        path: "projects archive",
        summary: "Archive the selected project.",
        description: r#"Calls DELETE /api/projects/<key>, which sets archivedAt. The project is
selected by --project or the active project. The command confirms on a TTY and needs --yes
without one. Calling it again on an archived project is a no-op. The caller must be an owner."#,
        options: &["--project <KEY>", "--yes", "--json", "--verbose"],
        examples: &[
            "intentra projects archive --yes",
            "intentra projects archive --project demo --yes --json",
        ],
        output: "stdout: the archived project key",
        plain: "key",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["projects", "exit-codes"],
    },
    CommandDoc {
        path: "projects members list",
        summary: "List the members of the selected project.",
        description: r#"Resolves the project's workspaceKey through GET /api/projects/<key>,
then calls GET /api/workspaces/<workspaceKey>/members and prints the members with email, name,
role and userId. The project is selected by --project or the active project. The caller needs
viewer access."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &[
            "intentra projects members list",
            "intentra projects members list --project demo --json",
        ],
        output: "stdout: an array of members",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["projects"],
    },
    CommandDoc {
        path: "projects members add",
        summary: "Add a project member by email.",
        description: r#"Resolves the project's workspaceKey through GET /api/projects/<key>,
then calls POST /api/workspaces/<workspaceKey>/members with the email and role. The role defaults
to viewer; owner and editor are also accepted. The user must have signed in at least once,
otherwise the server answers 404 and the CLI exits 6. An existing member exits 7. The caller must
be an owner."#,
        options: &[
            "--project <KEY>",
            "--email <EMAIL>",
            "--role <ROLE>",
            "--json",
        ],
        examples: &[
            "intentra projects members add --email ada@example.com",
            "intentra projects members add --email bob@example.com --role editor",
        ],
        output: "stdout: the added member with email, name, role and userId",
        plain: "email",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["projects"],
    },
    CommandDoc {
        path: "projects members remove",
        summary: "Remove a project member by user id.",
        description: r#"Resolves the project's workspaceKey through GET /api/projects/<key>,
then calls DELETE /api/workspaces/<workspaceKey>/members/<userId>. The command confirms on a TTY
and needs --yes without one. Removing the last owner exits 7; the caller must be an owner. Prints
the removed user id."#,
        options: &["--project <KEY>", "USER_ID", "--yes", "--json", "--verbose"],
        examples: &[
            "intentra projects members remove 3d0f1d10-0000-4000-8000-000000000001 --yes",
            "intentra projects members remove --project demo <user-id> --yes",
        ],
        output: "stdout: the removed userId",
        plain: "userId",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["projects", "exit-codes"],
    },
];
