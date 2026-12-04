use std::time::{Duration, Instant};

use clap::Subcommand;
use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::auth::{self, Session, TokenSource};
use crate::cli::catalog::CommandDoc;
use crate::cli::client::sse::SseReader;
use crate::cli::commands::projects::{
    call, confirm_or_abort, finish, finish_list, items, resolve_project, segment,
};
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::Renderer;
use crate::cli::tty;

pub const HELP_TOPICS: &[&str] = &["projects", "intents"];

const POLL_INTERVAL: Duration = Duration::from_millis(500);
const INTENT_STATUSES: &[&str] = &[
    "draft",
    "clarifying",
    "specified",
    "critiqued",
    "planned",
    "building",
    "verifying",
    "awaiting_acceptance",
    "accepted",
    "rejected",
    "cancelled",
    "dropped",
];
const STAGE_KINDS: &[&str] = &[
    "intake",
    "spec",
    "spec_critic",
    "plan",
    "build",
    "review",
    "verify",
    "accept",
    "discuss",
    "research",
    "reproduce",
    "tests",
    "docs",
];

#[derive(Subcommand, Debug)]
pub enum IntentsCommand {
    /// List the intents of the active project.
    List,
    /// Show one intent with its open escalations.
    Show {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Create an intent in the active project.
    Create {
        #[arg(long)]
        title: String,
        /// The statement text.
        #[arg(long)]
        statement: Option<String>,
        /// Read the statement from a file, or from stdin with -.
        #[arg(long, value_name = "PATH")]
        file: Option<String>,
    },
    /// Print the conversation of an intent.
    Messages {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Post one message to an intent.
    Message {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long)]
        body: String,
    },
    /// Answer an open escalation.
    Answer {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long, value_name = "ESCALATION_ID")]
        escalation: String,
        /// Choose one option by its id.
        #[arg(long)]
        option: Option<String>,
        /// Answer in free text.
        #[arg(long)]
        text: Option<String>,
    },
    /// Print the agreed specification.
    Spec {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Accept the specification.
    SpecAccept {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the specification version history.
    SpecVersions {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the review findings.
    Findings {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the agreed plan.
    Plan {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the jobs of an intent.
    Jobs {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the evidence the stages registered.
    Evidence {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Print the overview with the stages.
    Overview {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Accept the intent.
    Accept {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Send the intent back for rework.
    Rework {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long)]
        reason: String,
        /// Rework target: build or plan.
        #[arg(long, default_value = "build", value_parser = clap::builder::PossibleValuesParser::new(["build", "plan"]))]
        target: String,
    },
    /// Cancel the intent.
    Cancel {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Retry the failed stage of an intent.
    Retry {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Resume the paused stage of an intent.
    Resume {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Poll until a status, stage or terminal state appears.
    Wait {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(INTENT_STATUSES))]
        status: Option<String>,
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(STAGE_KINDS))]
        stage: Option<String>,
        /// Stop when the intent is accepted, rejected, cancelled or dropped.
        #[arg(long)]
        terminal: bool,
        /// Stop after this many seconds.
        #[arg(long, value_name = "SECONDS")]
        timeout: Option<u64>,
    },
    /// Stream /api/events as NDJSON.
    Watch,
}

pub async fn run(options: &Options, renderer: &Renderer, command: IntentsCommand) -> i32 {
    match command {
        IntentsCommand::List => finish_list(
            list(options).await,
            renderer,
            "intents list",
            &["id", "status", "stage", "title", "updated"],
        ),
        IntentsCommand::Show { id } => show_result(get(options, &id, "").await, renderer),
        IntentsCommand::Create {
            title,
            statement,
            file,
        } => finish(
            create(options, title, statement, file).await,
            renderer,
            "intents create",
        ),
        IntentsCommand::Messages { id } => finish_list(
            get(options, &id, "/messages").await,
            renderer,
            "intents messages",
            &["createdAt", "role", "body"],
        ),
        IntentsCommand::Message { id, body } => finish(
            post(options, &id, "/messages", Some(json!({"body": body}))).await,
            renderer,
            "intents message",
        ),
        IntentsCommand::Answer {
            id,
            escalation,
            option,
            text,
        } => finish(
            answer(options, &id, &escalation, option, text).await,
            renderer,
            "intents answer",
        ),
        IntentsCommand::Spec { id } => {
            finish(get(options, &id, "/spec").await, renderer, "intents spec")
        }
        IntentsCommand::SpecAccept { id } => finish(
            post(options, &id, "/spec/accept", None).await,
            renderer,
            "intents spec-accept",
        ),
        IntentsCommand::SpecVersions { id } => finish_list(
            get(options, &id, "/spec/versions").await,
            renderer,
            "intents spec-versions",
            &["version", "status", "createdAt", "requirements", "dodRows"],
        ),
        IntentsCommand::Findings { id } => finish_list(
            get(options, &id, "/findings").await,
            renderer,
            "intents findings",
            &["id", "severity", "class", "status", "acId"],
        ),
        IntentsCommand::Plan { id } => {
            finish(get(options, &id, "/plan").await, renderer, "intents plan")
        }
        IntentsCommand::Jobs { id } => finish_list(
            get(options, &id, "/jobs").await,
            renderer,
            "intents jobs",
            &["id", "status", "attempt", "createdAt"],
        ),
        IntentsCommand::Evidence { id } => finish(
            get(options, &id, "/evidence").await,
            renderer,
            "intents evidence",
        ),
        IntentsCommand::Overview { id } => finish(
            get(options, &id, "/overview").await,
            renderer,
            "intents overview",
        ),
        IntentsCommand::Accept { id } => {
            if let Some(code) = confirm_or_abort("to accept an intent", "accept", options, renderer)
            {
                return code;
            }
            finish(
                post(options, &id, "/accept", None).await,
                renderer,
                "intents accept",
            )
        }
        IntentsCommand::Rework { id, reason, target } => finish(
            rework(options, &id, reason, target).await,
            renderer,
            "intents rework",
        ),
        IntentsCommand::Cancel { id } => {
            if let Some(code) = confirm_or_abort("to cancel an intent", "cancel", options, renderer)
            {
                return code;
            }
            finish(
                post(options, &id, "/cancel", None).await,
                renderer,
                "intents cancel",
            )
        }
        IntentsCommand::Retry { id } => finish(
            post(options, &id, "/retry", None).await,
            renderer,
            "intents retry",
        ),
        IntentsCommand::Resume { id } => finish(
            post(options, &id, "/stages/resume", None).await,
            renderer,
            "intents resume",
        ),
        IntentsCommand::Wait {
            id,
            status,
            stage,
            terminal,
            timeout,
        } => finish(
            wait(options, &id, status, stage, terminal, timeout).await,
            renderer,
            "intents wait",
        ),
        IntentsCommand::Watch => watch(options, renderer).await,
    }
}

fn show_result(result: Result<Value, CliError>, renderer: &Renderer) -> i32 {
    match result {
        Ok(value) => {
            renderer.emit_object("intents show", &show_view(&value, renderer));
            EXIT_OK
        }
        Err(error) => renderer.emit_error(&error),
    }
}

fn show_view(value: &Value, renderer: &Renderer) -> Value {
    if renderer.is_json() || renderer.mode == crate::cli::output::OutputMode::Ndjson {
        return value.clone();
    }
    let mut view = match value.get("intent") {
        Some(Value::Object(intent)) => intent.clone(),
        _ => serde_json::Map::new(),
    };
    view.insert(
        "openEscalations".to_string(),
        value.get("openEscalations").cloned().unwrap_or(Value::Null),
    );
    view.insert(
        "participants".to_string(),
        value.get("participants").cloned().unwrap_or(Value::Null),
    );
    Value::Object(view)
}

async fn list(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    let value = session
        .call(
            reqwest::Method::GET,
            &format!("/api/intents?project={key}"),
            None,
        )
        .await?;
    let rows = items(value)?.iter().map(summary_row).collect::<Vec<_>>();
    Ok(json!({"items": rows}))
}

fn summary_row(item: &Value) -> Value {
    json!({
        "id": item.get("id").cloned().unwrap_or(Value::Null),
        "status": item.get("status").cloned().unwrap_or(Value::Null),
        "stage": item.pointer("/stage/kind").cloned().unwrap_or(Value::Null),
        "title": item.get("title").cloned().unwrap_or(Value::Null),
        "updated": item.get("activeSince").cloned().unwrap_or(Value::Null),
    })
}

async fn get(options: &Options, id: &str, suffix: &str) -> Result<Value, CliError> {
    let id = segment(id, "intent id")?;
    call(
        options,
        reqwest::Method::GET,
        &format!("/api/intents/{id}{suffix}"),
        None,
    )
    .await
}

async fn post(
    options: &Options,
    id: &str,
    suffix: &str,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let id = segment(id, "intent id")?;
    call(
        options,
        reqwest::Method::POST,
        &format!("/api/intents/{id}{suffix}"),
        body,
    )
    .await
}

async fn create(
    options: &Options,
    title: String,
    statement: Option<String>,
    file: Option<String>,
) -> Result<Value, CliError> {
    if title.trim().is_empty() {
        return Err(CliError::Usage("--title must not be empty".to_string()));
    }
    let statement = match (statement, file) {
        (Some(_), Some(_)) => {
            return Err(CliError::Usage(
                "pass either --statement or --file, not both".to_string(),
            ));
        }
        (Some(text), None) => text,
        (None, Some(path)) => read_statement(&path)?,
        (None, None) => {
            return Err(CliError::Usage(
                "pass --statement <text> or --file <path>".to_string(),
            ));
        }
    };
    if statement.trim().is_empty() {
        return Err(CliError::Usage(
            "the statement must not be empty".to_string(),
        ));
    }
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    session
        .call(
            reqwest::Method::POST,
            &format!("/api/projects/{key}/intents"),
            Some(json!({"title": title, "statement": statement})),
        )
        .await
}

fn read_statement(path: &str) -> Result<String, CliError> {
    if path == "-" {
        let mut text = String::new();
        std::io::Read::read_to_string(&mut std::io::stdin(), &mut text).map_err(|error| {
            CliError::Failure(format!("cannot read the statement from stdin: {error}"))
        })?;
        return Ok(text);
    }
    std::fs::read_to_string(path)
        .map_err(|error| CliError::Usage(format!("cannot read the statement file {path}: {error}")))
}

async fn answer(
    options: &Options,
    id: &str,
    escalation: &str,
    option: Option<String>,
    text: Option<String>,
) -> Result<Value, CliError> {
    let escalation = segment(escalation, "escalation id")?;
    let mut body = json!({"escalationId": escalation});
    match (option, text) {
        (Some(option), None) => {
            body["optionId"] = json!(segment(&option, "option id")?);
        }
        (None, Some(text)) => {
            if text.trim().is_empty() {
                return Err(CliError::Usage("--text must not be empty".to_string()));
            }
            body["customAnswer"] = json!(text);
        }
        (Some(_), Some(_)) => {
            return Err(CliError::Usage(
                "pass either --option or --text, not both".to_string(),
            ));
        }
        (None, None) => {
            return Err(CliError::Usage(
                "pass --option <id> or --text <answer>".to_string(),
            ));
        }
    }
    post(options, id, "/answer", Some(body)).await
}

async fn rework(
    options: &Options,
    id: &str,
    reason: String,
    target: String,
) -> Result<Value, CliError> {
    if reason.trim().is_empty() {
        return Err(CliError::Usage("--reason must not be empty".to_string()));
    }
    post(
        options,
        id,
        "/rework",
        Some(json!({"reason": reason, "target": target})),
    )
    .await
}

async fn wait(
    options: &Options,
    id: &str,
    status: Option<String>,
    stage: Option<String>,
    terminal: bool,
    timeout: Option<u64>,
) -> Result<Value, CliError> {
    if status.is_none() && stage.is_none() && !terminal {
        return Err(CliError::Usage(
            "intents wait needs --status, --stage or --terminal".to_string(),
        ));
    }
    let path = format!("/api/intents/{}/overview", segment(id, "intent id")?);
    let deadline = timeout.map(|seconds| Instant::now() + Duration::from_secs(seconds));
    let mut session = Session::open(options.server.as_deref())?;
    loop {
        let overview = session.call(reqwest::Method::GET, &path, None).await?;
        if wait_matches(&overview, status.as_deref(), stage.as_deref(), terminal) {
            return Ok(overview);
        }
        if deadline.is_some_and(|deadline| Instant::now() >= deadline) {
            return Err(CliError::Conflict(format!(
                "timed out waiting for {}",
                wait_target(status.as_deref(), stage.as_deref(), terminal)
            )));
        }
        tokio::time::sleep(POLL_INTERVAL).await;
    }
}

fn wait_matches(
    overview: &Value,
    status: Option<&str>,
    stage: Option<&str>,
    terminal: bool,
) -> bool {
    let current = overview.pointer("/intent/status").and_then(Value::as_str);
    if status.is_some_and(|status| current == Some(status)) {
        return true;
    }
    if terminal
        && current.is_some_and(|status| {
            matches!(status, "accepted" | "rejected" | "cancelled" | "dropped")
        })
    {
        return true;
    }
    if let Some(stage) = stage {
        return overview
            .get("stages")
            .and_then(Value::as_array)
            .is_some_and(|stages| stages.iter().any(|entry| entry["kind"] == stage));
    }
    false
}

fn wait_target(status: Option<&str>, stage: Option<&str>, terminal: bool) -> String {
    let mut targets = Vec::new();
    if let Some(status) = status {
        targets.push(format!("status {status}"));
    }
    if let Some(stage) = stage {
        targets.push(format!("stage {stage}"));
    }
    if terminal {
        targets.push("a terminal status".to_string());
    }
    targets.join(" or ")
}

async fn watch(options: &Options, renderer: &Renderer) -> i32 {
    match watch_inner(options).await {
        Ok(()) => EXIT_OK,
        Err(error) => renderer.emit_error(&error),
    }
}

async fn watch_inner(options: &Options) -> Result<(), CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let key = resolve_project(options, &mut session).await?;
    let path = format!("/api/events?project={key}");
    let mut response = open_stream(&mut session, &path).await?;
    let mut pending = Vec::new();
    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| CliError::Failure(format!("the event stream failed: {error}")))?
    {
        pending.extend_from_slice(&chunk);
        while let Some(index) = pending.windows(2).position(|window| window == b"\n\n") {
            let frame: Vec<u8> = pending.drain(..index + 2).collect();
            let frame = String::from_utf8_lossy(&frame);
            for event in SseReader::new(std::io::Cursor::new(frame.as_bytes())) {
                if !event.data.is_empty() {
                    println!("{}", event.data);
                }
            }
        }
    }
    Ok(())
}

async fn open_stream(session: &mut Session, path: &str) -> Result<reqwest::Response, CliError> {
    let first = session.client.stream(path).await;
    let retry = matches!(&first, Err(CliError::Api { status: 401, .. }))
        && session.token_source == TokenSource::File
        && tty::interactive();
    if !retry {
        return first;
    }
    let login = auth::device_login(&session.server, None).await?;
    session.client.set_token(login.token);
    session.client.stream(path).await
}

pub const COMMANDS: &[CommandDoc] = &[
    CommandDoc {
        path: "intents list",
        summary: "List the intents of the active project.",
        description: r#"Calls GET /api/intents?project=<key> for the project selected by
--project or the active project and prints one row per intent. The table shows id, status,
stage, title and the time of the last activity. An intent without a current stage prints an
empty stage."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &["intentra intents list", "intentra intents list --json"],
        output: "stdout: an array of intents with id, status, stage, title and updated",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["intents", "projects", "output"],
    },
    CommandDoc {
        path: "intents show",
        summary: "Show one intent with its open escalations.",
        description: r#"Calls GET /api/intents/<id> and prints the intent, the card, the
participants and the open escalations. Each open escalation carries its question and the option
ids, so `intents answer --option` can name one. JSON prints the IntentDetail object unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents show 3d0f1d10-0000-4000-8000-000000000001",
            "intentra intents show <intent-id> --json",
        ],
        output: "stdout: the IntentDetail object with openEscalations and their option ids",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "output"],
    },
    CommandDoc {
        path: "intents create",
        summary: "Create an intent in the active project.",
        description: r#"Calls POST /api/projects/<key>/intents with the title and the
statement. The statement comes from --statement, from a file path, or from stdin with --file -;
pass exactly one source. The project is selected by --project or the active project. Prints the
created Intent."#,
        options: &[
            "--project <KEY>",
            "--title <TITLE>",
            "--statement <TEXT>",
            "--file <PATH>",
            "--json",
        ],
        examples: &[
            "intentra intents create --title \"Add search\" --statement \"Search boxes\"",
            "intentra intents create --title \"Add search\" --file - < statement.md",
        ],
        output: "stdout: the created Intent object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 7, 8],
        related_topics: &["intents", "projects", "agent"],
    },
    CommandDoc {
        path: "intents messages",
        summary: "Print the conversation of an intent.",
        description: r#"Calls GET /api/intents/<id>/messages and prints the messages oldest
last with their author, role and body. JSON prints an array of IntentMessage objects."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents messages <intent-id>",
            "intentra intents messages <intent-id> --json",
        ],
        output: "stdout: an array of messages with role, body and createdAt",
        plain: "body",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents message",
        summary: "Post one message to an intent.",
        description: r#"Calls POST /api/intents/<id>/messages with the --body text and prints
the created message. The caller needs editor access to the intent's project."#,
        options: &["--body <TEXT>", "--json"],
        examples: &["intentra intents message <intent-id> --body \"Please keep the API stable\""],
        output: "stdout: the created IntentMessage object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents answer",
        summary: "Answer an open escalation.",
        description: r#"Calls POST /api/intents/<id>/answer with the escalation id and either
--option <option-id> from `intents show` or --text <free answer>. Pass exactly one of the two.
An expired escalation exits 7; an unknown one exits 6."#,
        options: &[
            "--escalation <ESCALATION_ID>",
            "--option <OPTION_ID>",
            "--text <ANSWER>",
            "--json",
        ],
        examples: &[
            "intentra intents answer <intent-id> --escalation <escalation-id> --option a",
            "intentra intents answer <intent-id> --escalation <escalation-id> --text \"Use Postgres\"",
        ],
        output: "stdout: the answered escalation and the recorded decision",
        plain: "escalation",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intents", "agent"],
    },
    CommandDoc {
        path: "intents spec",
        summary: "Print the agreed specification.",
        description: r#"Calls GET /api/intents/<id>/spec and prints the spec body with its
requirements and DoD rows. A missing spec exits 6."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents spec <intent-id>",
            "intentra intents spec <intent-id> --json",
        ],
        output: "stdout: the SpecBundle object",
        plain: "spec",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "output"],
    },
    CommandDoc {
        path: "intents spec-accept",
        summary: "Accept the specification.",
        description: r#"Calls POST /api/intents/<id>/spec/accept and prints the updated
Intent. The caller must be an owner of the intent; a spec that cannot be accepted exits 7."#,
        options: &["--json"],
        examples: &["intentra intents spec-accept <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents spec-versions",
        summary: "Print the specification version history.",
        description: r#"Calls GET /api/intents/<id>/spec/versions and prints one row per
version with the status, sha256, requirements and DoD row counts."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents spec-versions <intent-id>",
            "intentra intents spec-versions <intent-id> --json",
        ],
        output: "stdout: an array of spec versions",
        plain: "version",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents findings",
        summary: "Print the review findings.",
        description: r#"Calls GET /api/intents/<id>/findings and prints the findings with
their id, severity, class, status and acceptance criterion. A blocking finding keeps the intent
from being accepted."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents findings <intent-id>",
            "intentra intents findings <intent-id> --json",
        ],
        output: "stdout: an array of findings",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "agent"],
    },
    CommandDoc {
        path: "intents plan",
        summary: "Print the agreed plan.",
        description: r#"Calls GET /api/intents/<id>/plan and prints the plan tasks with their
dependencies, paths and acceptance criteria. A missing plan exits 6."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents plan <intent-id>",
            "intentra intents plan <intent-id> --json",
        ],
        output: "stdout: the Plan object with its tasks",
        plain: "tasks",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents jobs",
        summary: "Print the jobs of an intent.",
        description: r#"Calls GET /api/intents/<id>/jobs and prints the jobs with their id,
status, attempt and timestamps. The payload and result are printed in JSON mode."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents jobs <intent-id>",
            "intentra intents jobs <intent-id> --json",
        ],
        output: "stdout: an array of jobs",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "daemon"],
    },
    CommandDoc {
        path: "intents evidence",
        summary: "Print the evidence the stages registered.",
        description: r#"Calls GET /api/intents/<id>/evidence and prints the decisions,
findings, verdicts, stages, jobs, gates, metrics and the acceptance summary. JSON prints the
Evidence object unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents evidence <intent-id>",
            "intentra intents evidence <intent-id> --json",
        ],
        output: "stdout: the Evidence object",
        plain: "stages",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "agent"],
    },
    CommandDoc {
        path: "intents overview",
        summary: "Print the overview with the stages.",
        description: r#"Calls GET /api/intents/<id>/overview and prints the intent, its
project, every stage, the active job, the last event and the next stage. This is the read the
web UI shows on the intent page."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intents overview <intent-id>",
            "intentra intents overview <intent-id> --json",
        ],
        output: "stdout: the IntentOverview object",
        plain: "intent",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intents", "read-models"],
    },
    CommandDoc {
        path: "intents accept",
        summary: "Accept the intent.",
        description: r#"Calls POST /api/intents/<id>/accept. The command confirms on a TTY and
needs --yes without one. The caller must be an owner; an intent that is not awaiting acceptance
or still has a blocking finding exits 7. Prints the accepted Intent."#,
        options: &["--yes", "--json"],
        examples: &["intentra intents accept <intent-id> --yes"],
        output: "stdout: the accepted Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents", "exit-codes"],
    },
    CommandDoc {
        path: "intents rework",
        summary: "Send the intent back for rework.",
        description: r#"Calls POST /api/intents/<id>/rework with the reason and the target:
build or plan. The default target is build. The caller must be an owner; a wrong state exits 7.
Prints the updated Intent."#,
        options: &["--reason <TEXT>", "--target <build|plan>", "--json"],
        examples: &[
            "intentra intents rework <intent-id> --reason \"Cover the empty input\"",
            "intentra intents rework <intent-id> --reason \"Replan\" --target plan",
        ],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents cancel",
        summary: "Cancel the intent.",
        description: r#"Calls POST /api/intents/<id>/cancel. The command confirms on a TTY and
needs --yes without one. A finished intent exits 7. Prints the cancelled Intent."#,
        options: &["--yes", "--json"],
        examples: &["intentra intents cancel <intent-id> --yes"],
        output: "stdout: the cancelled Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents", "exit-codes"],
    },
    CommandDoc {
        path: "intents retry",
        summary: "Retry the failed stage of an intent.",
        description: r#"Calls POST /api/intents/<id>/retry and prints the updated Intent. A
stage that is not failed exits 7; a hidden intent exits 6."#,
        options: &["--json"],
        examples: &["intentra intents retry <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents resume",
        summary: "Resume the paused stage of an intent.",
        description: r#"Calls POST /api/intents/<id>/stages/resume and prints the updated
Intent. A stage that is not paused exits 7."#,
        options: &["--json"],
        examples: &["intentra intents resume <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents"],
    },
    CommandDoc {
        path: "intents wait",
        summary: "Poll until a status, stage or terminal state appears.",
        description: r#"Polls GET /api/intents/<id>/overview every 500 ms until one of the
requested conditions appears: --status <status>, --stage <stage> or --terminal for accepted,
rejected, cancelled or dropped. Without --timeout it polls until the condition appears; with --timeout
<seconds> it exits 7 when the time runs out. Prints the final IntentOverview."#,
        options: &[
            "--status <STATUS>",
            "--stage <STAGE>",
            "--terminal",
            "--timeout <SECONDS>",
            "--json",
        ],
        examples: &[
            "intentra intents wait <intent-id> --status accepted --timeout 300",
            "intentra intents wait <intent-id> --stage review --terminal",
        ],
        output: "stdout: the IntentOverview that matched the condition",
        plain: "intent",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intents", "scripting"],
    },
    CommandDoc {
        path: "intents watch",
        summary: "Stream /api/events as NDJSON.",
        description: r#"Calls GET /api/events?project=<key> for the project selected by
--project or the active project and prints one JSON event per line until the stream ends or the
process is interrupted. The bearer token is sent in the Authorization header; no cookie is
needed."#,
        options: &["--project <KEY>", "--verbose"],
        examples: &[
            "intentra intents watch",
            "intentra intents watch --project demo | jq -c 'select(.type==\"intent.updated\")'",
        ],
        output: "stdout: one JSON event per line",
        plain: "type",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["intents", "scripting", "output"],
    },
];
