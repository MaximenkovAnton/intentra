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

pub const HELP_TOPICS: &[&str] = &["project", "intent"];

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
const PRIORITIES: &[&str] = &["low", "normal", "high", "urgent"];

#[derive(Subcommand, Debug)]
pub enum RunnerGroupsCommand {
    /// Print the runner-group partition of an intent.
    Show {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Replace the runner-group partition from a JSON file.
    Set {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        /// Read the JSON body from a file, or from stdin with -.
        #[arg(long, value_name = "PATH")]
        file: String,
    },
    /// Clear the pin of one runner group and dispatch.
    ContinueOnAuto {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(value_name = "GROUP_ID")]
        group_id: String,
    },
}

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
    /// Answer every open question of a batch from a JSON file.
    Answers {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        /// Read the JSON batch body from a file, or from stdin with -.
        #[arg(long, value_name = "PATH")]
        file: String,
    },
    /// Change the priority of an intent.
    Update {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(PRIORITIES))]
        priority: String,
    },
    /// Start the work: create the intake stage and cancel queued discussion jobs.
    Start {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Pause the intent and stop offering its queued jobs.
    Pause {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Continue a paused intent and offer its queued jobs again.
    Continue {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Drop an intent before acceptance and record the reason.
    Drop {
        #[arg(value_name = "INTENT_ID")]
        id: String,
        #[arg(long)]
        reason: String,
    },
    /// Resume a blocked stage with a fresh round budget.
    ResumeStage {
        #[arg(value_name = "INTENT_ID")]
        id: String,
    },
    /// Read and replace the runner-group partition of an intent.
    RunnerGroups {
        #[command(subcommand)]
        command: RunnerGroupsCommand,
    },
    /// Print the memory bundle of an intent.
    Memory {
        #[arg(value_name = "INTENT_ID")]
        id: String,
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
            "intent list",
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
            "intent create",
        ),
        IntentsCommand::Messages { id } => finish_list(
            get(options, &id, "/messages").await,
            renderer,
            "intent messages",
            &["createdAt", "role", "body"],
        ),
        IntentsCommand::Message { id, body } => finish(
            post(options, &id, "/messages", Some(json!({"body": body}))).await,
            renderer,
            "intent message",
        ),
        IntentsCommand::Answer {
            id,
            escalation,
            option,
            text,
        } => finish(
            answer(options, &id, &escalation, option, text).await,
            renderer,
            "intent answer",
        ),
        IntentsCommand::Answers { id, file } => finish(
            answers(options, &id, &file).await,
            renderer,
            "intent answers",
        ),
        IntentsCommand::Update { id, priority } => finish(
            patch(options, &id, "", Some(json!({"priority": priority}))).await,
            renderer,
            "intent update",
        ),
        IntentsCommand::Start { id } => finish(
            post(options, &id, "/start", None).await,
            renderer,
            "intent start",
        ),
        IntentsCommand::Pause { id } => finish(
            post(options, &id, "/pause", None).await,
            renderer,
            "intent pause",
        ),
        IntentsCommand::Continue { id } => finish(
            post(options, &id, "/resume", None).await,
            renderer,
            "intent continue",
        ),
        IntentsCommand::Drop { id, reason } => finish(
            drop_intent(options, &id, reason).await,
            renderer,
            "intent drop",
        ),
        IntentsCommand::ResumeStage { id } => finish(
            post(options, &id, "/stages/resume", None).await,
            renderer,
            "intent resume-stage",
        ),
        IntentsCommand::RunnerGroups { command } => runner_groups(options, renderer, command).await,
        IntentsCommand::Memory { id } => finish(
            get(options, &id, "/memory").await,
            renderer,
            "intent memory",
        ),
        IntentsCommand::Spec { id } => {
            finish(get(options, &id, "/spec").await, renderer, "intent spec")
        }
        IntentsCommand::SpecAccept { id } => finish(
            post(options, &id, "/spec/accept", None).await,
            renderer,
            "intent spec-accept",
        ),
        IntentsCommand::SpecVersions { id } => finish_list(
            get(options, &id, "/spec/versions").await,
            renderer,
            "intent spec-versions",
            &["version", "status", "createdAt", "requirements", "dodRows"],
        ),
        IntentsCommand::Findings { id } => finish_list(
            get(options, &id, "/findings").await,
            renderer,
            "intent findings",
            &["id", "severity", "class", "status", "acId"],
        ),
        IntentsCommand::Plan { id } => {
            finish(get(options, &id, "/plan").await, renderer, "intent plan")
        }
        IntentsCommand::Jobs { id } => finish_list(
            get(options, &id, "/jobs").await,
            renderer,
            "intent jobs",
            &["id", "status", "attempt", "createdAt"],
        ),
        IntentsCommand::Evidence { id } => finish(
            get(options, &id, "/evidence").await,
            renderer,
            "intent evidence",
        ),
        IntentsCommand::Overview { id } => finish(
            get(options, &id, "/overview").await,
            renderer,
            "intent overview",
        ),
        IntentsCommand::Accept { id } => {
            if let Some(code) = confirm_or_abort("to accept an intent", "accept", options, renderer)
            {
                return code;
            }
            finish(
                post(options, &id, "/accept", None).await,
                renderer,
                "intent accept",
            )
        }
        IntentsCommand::Rework { id, reason, target } => finish(
            rework(options, &id, reason, target).await,
            renderer,
            "intent rework",
        ),
        IntentsCommand::Cancel { id } => {
            if let Some(code) = confirm_or_abort("to cancel an intent", "cancel", options, renderer)
            {
                return code;
            }
            finish(
                post(options, &id, "/cancel", None).await,
                renderer,
                "intent cancel",
            )
        }
        IntentsCommand::Retry { id } => finish(
            post(options, &id, "/retry", None).await,
            renderer,
            "intent retry",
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
            "intent wait",
        ),
        IntentsCommand::Watch => watch(options, renderer).await,
    }
}

fn show_result(result: Result<Value, CliError>, renderer: &Renderer) -> i32 {
    match result {
        Ok(value) => {
            renderer.emit_object("intent show", &show_view(&value, renderer));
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

async fn patch(
    options: &Options,
    id: &str,
    suffix: &str,
    body: Option<Value>,
) -> Result<Value, CliError> {
    let id = segment(id, "intent id")?;
    call(
        options,
        reqwest::Method::PATCH,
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

fn read_json_body(path: &str, label: &str) -> Result<Value, CliError> {
    let text = if path == "-" {
        let mut text = String::new();
        std::io::Read::read_to_string(&mut std::io::stdin(), &mut text).map_err(|error| {
            CliError::Failure(format!("cannot read the {label} from stdin: {error}"))
        })?;
        text
    } else {
        std::fs::read_to_string(path).map_err(|error| {
            CliError::Usage(format!("cannot read the {label} file {path}: {error}"))
        })?
    };
    serde_json::from_str(&text)
        .map_err(|error| CliError::Usage(format!("the {label} is not valid JSON: {error}")))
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

async fn answers(options: &Options, id: &str, file: &str) -> Result<Value, CliError> {
    let body = read_json_body(file, "batch body")?;
    post(options, id, "/answers", Some(body)).await
}

async fn drop_intent(options: &Options, id: &str, reason: String) -> Result<Value, CliError> {
    if reason.trim().is_empty() {
        return Err(CliError::Usage("--reason must not be empty".to_string()));
    }
    post(options, id, "/drop", Some(json!({"reason": reason}))).await
}

async fn runner_groups(
    options: &Options,
    renderer: &Renderer,
    command: RunnerGroupsCommand,
) -> i32 {
    match command {
        RunnerGroupsCommand::Show { id } => finish(
            get(options, &id, "/runner-groups").await,
            renderer,
            "intent runner-groups show",
        ),
        RunnerGroupsCommand::Set { id, file } => finish(
            set_runner_groups(options, &id, &file).await,
            renderer,
            "intent runner-groups set",
        ),
        RunnerGroupsCommand::ContinueOnAuto { id, group_id } => finish(
            continue_on_auto(options, &id, &group_id).await,
            renderer,
            "intent runner-groups continue-on-auto",
        ),
    }
}

async fn set_runner_groups(options: &Options, id: &str, file: &str) -> Result<Value, CliError> {
    let body = read_json_body(file, "runner-group body")?;
    let id = segment(id, "intent id")?;
    call(
        options,
        reqwest::Method::PUT,
        &format!("/api/intents/{id}/runner-groups"),
        Some(body),
    )
    .await
}

async fn continue_on_auto(options: &Options, id: &str, group_id: &str) -> Result<Value, CliError> {
    let group_id = segment(group_id, "group id")?;
    post(
        options,
        id,
        &format!("/runner-groups/{group_id}/continue-on-auto"),
        None,
    )
    .await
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
            "intent wait needs --status, --stage or --terminal".to_string(),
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
        path: "intent list",
        summary: "List the intents of the active project.",
        description: r#"Calls GET /api/intents?project=<key> for the project selected by
--project or the active project and prints one row per intent. The table shows id, status,
stage, title and the time of the last activity. An intent without a current stage prints an
empty stage."#,
        options: &["--project <KEY>", "--json", "--verbose", "--no-color"],
        examples: &["intentra intent list", "intentra intent list --json"],
        output: "stdout: an array of intents with id, status, stage, title and updated",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["intent", "project", "output"],
    },
    CommandDoc {
        path: "intent show",
        summary: "Show one intent with its open escalations.",
        description: r#"Calls GET /api/intents/<id> and prints the intent, the card, the
participants and the open escalations. Each open escalation carries its question and the option
ids, so `intent answer --option` can name one. JSON prints the IntentDetail object unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent show 3d0f1d10-0000-4000-8000-000000000001",
            "intentra intent show <intent-id> --json",
        ],
        output: "stdout: the IntentDetail object with openEscalations and their option ids",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "output"],
    },
    CommandDoc {
        path: "intent create",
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
            "intentra intent create --title \"Add search\" --statement \"Search boxes\"",
            "intentra intent create --title \"Add search\" --file - < statement.md",
        ],
        output: "stdout: the created Intent object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 7, 8],
        related_topics: &["intent", "project", "agent"],
    },
    CommandDoc {
        path: "intent messages",
        summary: "Print the conversation of an intent.",
        description: r#"Calls GET /api/intents/<id>/messages and prints the messages oldest
last with their author, role and body. JSON prints an array of IntentMessage objects."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent messages <intent-id>",
            "intentra intent messages <intent-id> --json",
        ],
        output: "stdout: an array of messages with role, body and createdAt",
        plain: "body",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent message",
        summary: "Post one message to an intent.",
        description: r#"Calls POST /api/intents/<id>/messages with the --body text and prints
the created message. The caller needs editor access to the intent's project."#,
        options: &["--body <TEXT>", "--json"],
        examples: &["intentra intent message <intent-id> --body \"Please keep the API stable\""],
        output: "stdout: the created IntentMessage object",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent answer",
        summary: "Answer an open escalation.",
        description: r#"Calls POST /api/intents/<id>/answer with the escalation id and either
--option <option-id> from `intent show` or --text <free answer>. Pass exactly one of the two.
An expired escalation exits 7; an unknown one exits 6."#,
        options: &[
            "--escalation <ESCALATION_ID>",
            "--option <OPTION_ID>",
            "--text <ANSWER>",
            "--json",
        ],
        examples: &[
            "intentra intent answer <intent-id> --escalation <escalation-id> --option a",
            "intentra intent answer <intent-id> --escalation <escalation-id> --text \"Use Postgres\"",
        ],
        output: "stdout: the answered escalation and the recorded decision",
        plain: "escalation",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intent", "agent"],
    },
    CommandDoc {
        path: "intent answers",
        summary: "Answer every open question of a batch from a JSON file.",
        description: r#"Calls POST /api/intents/<id>/answers with the JSON batch body read from
--file, or from stdin with --file -. The body carries batchId and the answers array; the server
validates it. This is the batch form; `intent answer` keeps the deprecated single-escalation
route. A question that is already resolved or an expired batch exits 7; a missing or hidden
intent exits 6."#,
        options: &["--file <PATH>", "--json"],
        examples: &[
            "intentra intent answers <intent-id> --file batch.json",
            "intentra intent answers <intent-id> --file - < batch.json",
        ],
        output: "stdout: the batchId and the answered escalations with their decisions",
        plain: "batchId",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intent", "agent"],
    },
    CommandDoc {
        path: "intent update",
        summary: "Change the priority of an intent.",
        description: r#"Calls PATCH /api/intents/<id> with the priority: low, normal, high or
urgent. The caller needs editor access. Prints the updated Intent."#,
        options: &["--priority <low|normal|high|urgent>", "--json"],
        examples: &[
            "intentra intent update <intent-id> --priority high",
            "intentra intent update <intent-id> --priority urgent --json",
        ],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 8],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent start",
        summary: "Start the work: create the intake stage and cancel queued discussion jobs.",
        description: r#"Calls POST /api/intents/<id>/start, which creates the intake stage and
cancels the queued discussion jobs. The caller needs editor access. An intent that is terminal,
accepted or already started exits 7. Prints the started Intent."#,
        options: &["--json"],
        examples: &["intentra intent start <intent-id>"],
        output: "stdout: the started Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent pause",
        summary: "Pause the intent and stop offering its queued jobs.",
        description: r#"Calls POST /api/intents/<id>/pause. The queued jobs stop being offered
and the running job finishes. An intent that is already paused or terminal exits 7. Prints the
paused Intent with pausedAt set."#,
        options: &["--json"],
        examples: &["intentra intent pause <intent-id>"],
        output: "stdout: the paused Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent continue",
        summary: "Continue a paused intent and offer its queued jobs again.",
        description: r#"Calls POST /api/intents/<id>/resume, which clears the pause and offers
the queued jobs again. An intent that is not paused or is terminal exits 7. Prints the resumed
Intent with pausedAt null."#,
        options: &["--json"],
        examples: &["intentra intent continue <intent-id>"],
        output: "stdout: the resumed Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent drop",
        summary: "Drop an intent before acceptance and record the reason.",
        description: r#"Calls POST /api/intents/<id>/drop with the reason and prints the dropped
Intent. A terminal or accepted intent exits 7; an empty reason exits 2 before a request."#,
        options: &["--reason <TEXT>", "--json"],
        examples: &["intentra intent drop <intent-id> --reason \"Superseded by the new plan\""],
        output: "stdout: the dropped Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent resume-stage",
        summary: "Resume a blocked stage with a fresh round budget.",
        description: r#"Calls POST /api/intents/<id>/stages/resume. A blocked spec_critic or
review stage has no automated exit, so a human decides to run it again. A stage that is not
blocked or a job that is active exits 7. Prints the updated Intent."#,
        options: &["--json"],
        examples: &["intentra intent resume-stage <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent runner-groups show",
        summary: "Print the runner-group partition of an intent.",
        description: r#"Calls GET /api/intents/<id>/runner-groups and prints the groups with
their id, runner, projects, state and reason. state is auto, pinned or waiting; a group pinned to
a runner that is offline, unbound or revoked shows waiting with the reason. JSON prints the
RunnerGroupList unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent runner-groups show <intent-id>",
            "intentra intent runner-groups show <intent-id> --json",
        ],
        output: "stdout: the groups with their projects, pin and computed state",
        plain: "groups",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "runner"],
    },
    CommandDoc {
        path: "intent runner-groups set",
        summary: "Replace the runner-group partition from a JSON file.",
        description: r#"Calls PUT /api/intents/<id>/runner-groups with the JSON body read from
--file, or from stdin with --file -. The body carries groups, each with projectIds and the
optional id and runnerId; a null runnerId leaves the group on auto. The server validates that
every project and runner belongs to the intent scope. Prints the stored partition."#,
        options: &["--file <PATH>", "--json"],
        examples: &[
            "intentra intent runner-groups set <intent-id> --file groups.json",
            "intentra intent runner-groups set <intent-id> --file - < groups.json",
        ],
        output: "stdout: the stored groups with their pin and computed state",
        plain: "groups",
        exit_codes: &[0, 1, 2, 3, 4, 6, 8],
        related_topics: &["intent", "runner"],
    },
    CommandDoc {
        path: "intent runner-groups continue-on-auto",
        summary: "Clear the pin of one runner group and dispatch.",
        description: r#"Calls POST
/api/intents/<id>/runner-groups/<groupId>/continue-on-auto, which clears the group pin and
dispatches its queued work on any matching runner. An unknown intent or group exits 6; a
malformed id exits 2 before a request. Prints the partition with the group on auto."#,
        options: &["GROUP_ID", "--json"],
        examples: &["intentra intent runner-groups continue-on-auto <intent-id> <group-id>"],
        output: "stdout: the groups with the group back on auto",
        plain: "groups",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "runner"],
    },
    CommandDoc {
        path: "intent memory",
        summary: "Print the memory bundle of an intent.",
        description: r#"Calls GET /api/intents/<id>/memory and prints the freshness claims and
the recent decisions scoped to the intent. The bundle is read-only; it creates no claim and
changes no graph state. JSON prints the MemoryBundle unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent memory <intent-id>",
            "intentra intent memory <intent-id> --json",
        ],
        output: "stdout: the claims and recent decisions of the intent",
        plain: "claims",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "read-models"],
    },
    CommandDoc {
        path: "intent spec",
        summary: "Print the agreed specification.",
        description: r#"Calls GET /api/intents/<id>/spec and prints the spec body with its
requirements and DoD rows. A missing spec exits 6."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent spec <intent-id>",
            "intentra intent spec <intent-id> --json",
        ],
        output: "stdout: the SpecBundle object",
        plain: "spec",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "output"],
    },
    CommandDoc {
        path: "intent spec-accept",
        summary: "Accept the specification.",
        description: r#"Calls POST /api/intents/<id>/spec/accept and prints the updated
Intent. The caller must be an owner of the intent; a spec that cannot be accepted exits 7."#,
        options: &["--json"],
        examples: &["intentra intent spec-accept <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent spec-versions",
        summary: "Print the specification version history.",
        description: r#"Calls GET /api/intents/<id>/spec/versions and prints one row per
version with the status, sha256, requirements and DoD row counts."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent spec-versions <intent-id>",
            "intentra intent spec-versions <intent-id> --json",
        ],
        output: "stdout: an array of spec versions",
        plain: "version",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent findings",
        summary: "Print the review findings.",
        description: r#"Calls GET /api/intents/<id>/findings and prints the findings with
their id, severity, class, status and acceptance criterion. A blocking finding keeps the intent
from being accepted."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent findings <intent-id>",
            "intentra intent findings <intent-id> --json",
        ],
        output: "stdout: an array of findings",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "agent"],
    },
    CommandDoc {
        path: "intent plan",
        summary: "Print the agreed plan.",
        description: r#"Calls GET /api/intents/<id>/plan and prints the plan tasks with their
dependencies, paths and acceptance criteria. A missing plan exits 6."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent plan <intent-id>",
            "intentra intent plan <intent-id> --json",
        ],
        output: "stdout: the Plan object with its tasks",
        plain: "tasks",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent jobs",
        summary: "Print the jobs of an intent.",
        description: r#"Calls GET /api/intents/<id>/jobs and prints the jobs with their id,
status, attempt and timestamps. The payload and result are printed in JSON mode."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent jobs <intent-id>",
            "intentra intent jobs <intent-id> --json",
        ],
        output: "stdout: an array of jobs",
        plain: "id",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "daemon"],
    },
    CommandDoc {
        path: "intent evidence",
        summary: "Print the evidence the stages registered.",
        description: r#"Calls GET /api/intents/<id>/evidence and prints the decisions,
findings, verdicts, stages, jobs, gates, metrics and the acceptance summary. JSON prints the
Evidence object unchanged."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent evidence <intent-id>",
            "intentra intent evidence <intent-id> --json",
        ],
        output: "stdout: the Evidence object",
        plain: "stages",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "agent"],
    },
    CommandDoc {
        path: "intent overview",
        summary: "Print the overview with the stages.",
        description: r#"Calls GET /api/intents/<id>/overview and prints the intent, its
project, every stage, the active job, the last event and the next stage. This is the read the
web UI shows on the intent page."#,
        options: &["--json", "--verbose", "--no-color"],
        examples: &[
            "intentra intent overview <intent-id>",
            "intentra intent overview <intent-id> --json",
        ],
        output: "stdout: the IntentOverview object",
        plain: "intent",
        exit_codes: &[0, 1, 2, 3, 4, 6],
        related_topics: &["intent", "read-models"],
    },
    CommandDoc {
        path: "intent accept",
        summary: "Accept the intent.",
        description: r#"Calls POST /api/intents/<id>/accept. The command confirms on a TTY and
needs --yes without one. The caller must be an owner; an intent that is not awaiting acceptance
or still has a blocking finding exits 7. Prints the accepted Intent."#,
        options: &["--yes", "--json"],
        examples: &["intentra intent accept <intent-id> --yes"],
        output: "stdout: the accepted Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent rework",
        summary: "Send the intent back for rework.",
        description: r#"Calls POST /api/intents/<id>/rework with the reason and the target:
build or plan. The default target is build. The caller must be an owner; a wrong state exits 7.
Prints the updated Intent."#,
        options: &["--reason <TEXT>", "--target <build|plan>", "--json"],
        examples: &[
            "intentra intent rework <intent-id> --reason \"Cover the empty input\"",
            "intentra intent rework <intent-id> --reason \"Replan\" --target plan",
        ],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7, 8],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent cancel",
        summary: "Cancel the intent.",
        description: r#"Calls POST /api/intents/<id>/cancel. The command confirms on a TTY and
needs --yes without one. A finished intent exits 7. Prints the cancelled Intent."#,
        options: &["--yes", "--json"],
        examples: &["intentra intent cancel <intent-id> --yes"],
        output: "stdout: the cancelled Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "exit-codes"],
    },
    CommandDoc {
        path: "intent retry",
        summary: "Retry the failed stage of an intent.",
        description: r#"Calls POST /api/intents/<id>/retry and prints the updated Intent. A
stage that is not failed exits 7; a hidden intent exits 6."#,
        options: &["--json"],
        examples: &["intentra intent retry <intent-id>"],
        output: "stdout: the updated Intent object",
        plain: "status",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent"],
    },
    CommandDoc {
        path: "intent wait",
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
            "intentra intent wait <intent-id> --status accepted --timeout 300",
            "intentra intent wait <intent-id> --stage review --terminal",
        ],
        output: "stdout: the IntentOverview that matched the condition",
        plain: "intent",
        exit_codes: &[0, 1, 2, 3, 4, 6, 7],
        related_topics: &["intent", "scripting"],
    },
    CommandDoc {
        path: "intent watch",
        summary: "Stream /api/events as NDJSON.",
        description: r#"Calls GET /api/events?project=<key> for the project selected by
--project or the active project and prints one JSON event per line until the stream ends or the
process is interrupted. The bearer token is sent in the Authorization header; no cookie is
needed."#,
        options: &["--project <KEY>", "--verbose"],
        examples: &[
            "intentra intent watch",
            "intentra intent watch --project demo | jq -c 'select(.type==\"intent.updated\")'",
        ],
        output: "stdout: one JSON event per line",
        plain: "type",
        exit_codes: &[0, 1, 2, 3, 4],
        related_topics: &["intent", "scripting", "output"],
    },
];
