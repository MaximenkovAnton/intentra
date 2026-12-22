use std::collections::HashMap;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::mpsc;

use crate::git;
use crate::index::Index;
use crate::protocol::{JobFindings, JobSpecMessage, JobVerdict, RunnerMessage};
use crate::util::{random_token, validate_job_id};
use crate::verify::{self, Claim, GateSpec, ProducedFile};

pub const MAX_SKILLS: usize = 20;
pub const MAX_SKILL_TITLE_CHARS: usize = 200;
pub const MAX_SKILL_DESCRIPTION_CHARS: usize = 200;
pub const MAX_SKILL_BODY_CHARS: usize = 8192;
pub const MAX_SKILL_BODY_TOTAL_CHARS: usize = 49152;

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkillMaterial {
    pub slug: String,
    pub title: String,
    pub description: String,
    pub body: String,
}

impl std::fmt::Debug for SkillMaterial {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("SkillMaterial")
            .field("slug", &self.slug)
            .field("title", &self.title)
            .field("description", &self.description)
            .field("body_chars", &self.body.chars().count())
            .finish()
    }
}

#[derive(Debug, Clone)]
pub struct JobTools {
    pub job_id: String,
    pub worktree: PathBuf,
    pub repo_root: PathBuf,
    pub evidence_dir: PathBuf,
    pub role: Option<String>,
    pub skills: Vec<SkillMaterial>,
    pub intent_verify: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GeneratorAttestation {
    pub command: Vec<String>,
    pub files: Vec<ProducedFile>,
}

#[derive(Debug, Clone, Default)]
pub struct JobReport {
    pub card: Option<Value>,
    pub spec: Option<String>,
    pub plan: Option<Value>,
    pub report: Option<Value>,
    pub findings: Option<Value>,
    pub verdict: Option<Value>,
    pub study: Option<Value>,
}

#[derive(Debug)]
struct RegisteredJob {
    token: String,
    tools: JobTools,
}

#[derive(Default)]
pub struct Registry {
    jobs: Mutex<HashMap<String, RegisteredJob>>,
    outbox: Mutex<Option<mpsc::Sender<RunnerMessage>>>,
    next_seq: Mutex<HashMap<String, u64>>,
    reports: Mutex<HashMap<String, JobReport>>,
    generated: Mutex<HashMap<String, Vec<GeneratorAttestation>>>,
}

impl Registry {
    pub fn new() -> Arc<Registry> {
        Arc::new(Registry::default())
    }

    pub fn set_outbox(&self, sender: mpsc::Sender<RunnerMessage>) {
        *self.outbox.lock().expect("registry lock") = Some(sender);
    }

    pub fn emit(&self, mut message: RunnerMessage) {
        if let Some(job_id) = message.job_id().map(str::to_string) {
            let mut next = self.next_seq.lock().expect("registry lock");
            let seq = next.entry(job_id).or_insert(1);
            message.set_seq(*seq);
            *seq += 1;
        }
        if let Some(sender) = self.outbox.lock().expect("registry lock").as_ref() {
            let _ = sender.try_send(message);
        }
    }

    pub fn update_report(&self, job_id: &str, update: impl FnOnce(&mut JobReport)) {
        update(
            self.reports
                .lock()
                .expect("registry lock")
                .entry(job_id.to_string())
                .or_default(),
        );
    }

    pub fn take_report(&self, job_id: &str) -> JobReport {
        self.reports
            .lock()
            .expect("registry lock")
            .remove(job_id)
            .unwrap_or_default()
    }

    pub fn register(&self, job_id: &str, tools: JobTools) -> String {
        let token = random_token();
        self.generated.lock().expect("registry lock").remove(job_id);
        self.jobs.lock().expect("registry lock").insert(
            job_id.to_string(),
            RegisteredJob {
                token: token.clone(),
                tools,
            },
        );
        token
    }

    pub fn unregister(&self, job_id: &str) {
        self.jobs.lock().expect("registry lock").remove(job_id);
        self.next_seq.lock().expect("registry lock").remove(job_id);
        self.reports.lock().expect("registry lock").remove(job_id);
        self.generated.lock().expect("registry lock").remove(job_id);
    }

    pub fn record_generated(&self, job_id: &str, command: &[String], files: Vec<ProducedFile>) {
        if files.is_empty() {
            return;
        }
        self.generated
            .lock()
            .expect("registry lock")
            .entry(job_id.to_string())
            .or_default()
            .push(GeneratorAttestation {
                command: command.to_vec(),
                files,
            });
    }

    pub fn generated_attestations(&self, job_id: &str) -> Vec<GeneratorAttestation> {
        self.generated
            .lock()
            .expect("registry lock")
            .get(job_id)
            .cloned()
            .unwrap_or_default()
    }

    pub fn tools(&self, job_id: &str) -> Option<JobTools> {
        self.jobs
            .lock()
            .expect("registry lock")
            .get(job_id)
            .map(|registered| registered.tools.clone())
    }

    pub fn running_jobs(&self) -> Vec<String> {
        self.jobs
            .lock()
            .expect("registry lock")
            .keys()
            .cloned()
            .collect()
    }

    fn authenticate(&self, job_id: &str, token: &str) -> bool {
        self.jobs
            .lock()
            .expect("registry lock")
            .get(job_id)
            .is_some_and(|registered| registered.token == token)
    }
}

pub struct McpServer {
    pub addr: SocketAddr,
    pub registry: Arc<Registry>,
}

impl McpServer {
    pub async fn bind(registry: Arc<Registry>) -> std::io::Result<McpServer> {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
        let addr = listener.local_addr()?;
        let accept_registry = Arc::clone(&registry);
        tokio::spawn(async move {
            loop {
                let Ok((stream, _peer)) = listener.accept().await else {
                    break;
                };
                let connection_registry = Arc::clone(&accept_registry);
                tokio::spawn(async move {
                    let _ = serve_connection(connection_registry, stream).await;
                });
            }
        });
        Ok(McpServer { addr, registry })
    }

    pub fn endpoint(&self) -> String {
        self.addr.to_string()
    }
}

async fn serve_connection(registry: Arc<Registry>, stream: TcpStream) -> std::io::Result<()> {
    let (read_half, mut write_half) = stream.into_split();
    let mut reader = BufReader::new(read_half);
    let mut line = String::new();
    if reader.read_line(&mut line).await? == 0 {
        return Ok(());
    }
    let auth: Value = serde_json::from_str(line.trim_end()).unwrap_or(Value::Null);
    let job_id = auth
        .get("jobId")
        .and_then(Value::as_str)
        .unwrap_or_default();
    let token = auth
        .get("token")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if auth.get("type").and_then(Value::as_str) != Some("auth")
        || !validate_job_id(job_id)
        || !registry.authenticate(job_id, token)
    {
        let reply = json!({"type": "auth", "ok": false, "error": "invalid job token"});
        write_half
            .write_all(format!("{reply}\n").as_bytes())
            .await?;
        return Ok(());
    }
    write_half
        .write_all(b"{\"type\":\"auth\",\"ok\":true}\n")
        .await?;
    let Some(tools) = registry.tools(job_id) else {
        return Ok(());
    };
    loop {
        line.clear();
        if reader.read_line(&mut line).await? == 0 {
            return Ok(());
        }
        let request: Value = match serde_json::from_str(line.trim_end()) {
            Ok(request) => request,
            Err(error) => {
                let reply = json!({"type": "result", "id": null, "ok": false, "error": format!("invalid request: {error}")});
                write_half
                    .write_all(format!("{reply}\n").as_bytes())
                    .await?;
                continue;
            }
        };
        let id = request.get("id").cloned().unwrap_or(Value::Null);
        let tool = request
            .get("tool")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let args = request.get("args").cloned().unwrap_or_else(|| json!({}));
        let reply = match call_tool(&registry, &tools, tool, &args).await {
            Ok(result) => json!({"type": "result", "id": id, "ok": true, "result": result}),
            Err(error) => json!({"type": "result", "id": id, "ok": false, "error": error}),
        };
        write_half
            .write_all(format!("{reply}\n").as_bytes())
            .await?;
    }
}

fn required_str(args: &Value, key: &str) -> Result<String, String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::to_string)
        .ok_or_else(|| format!("missing string argument {key}"))
}

pub async fn call_tool(
    registry: &Registry,
    tools: &JobTools,
    tool: &str,
    args: &Value,
) -> Result<Value, String> {
    match tool {
        "repo_outline" => {
            let index = build_index(tools)?;
            let path = args.get("path").and_then(Value::as_str);
            let entries = index.outline(path).map_err(|error| error.to_string())?;
            serde_json::to_value(entries).map_err(|error| error.to_string())
        }
        "repo_search" => {
            let query = required_str(args, "query")?;
            let limit = args
                .get("limit")
                .and_then(Value::as_u64)
                .unwrap_or(50)
                .clamp(1, 500) as usize;
            let index = build_index(tools)?;
            match args.get("mode").and_then(Value::as_str).unwrap_or("prefix") {
                "prefix" => serde_json::to_value(index.search(&query, limit))
                    .map_err(|error| error.to_string()),
                "regex" => {
                    let hits = index
                        .grep(&query, limit)
                        .map_err(|error| error.to_string())?;
                    serde_json::to_value(hits).map_err(|error| error.to_string())
                }
                other => Err(format!("unknown search mode {other}")),
            }
        }
        "repo_snippet" => {
            let path = required_str(args, "path")?;
            let start = args
                .get("startLine")
                .and_then(Value::as_u64)
                .map(|line| line as u32);
            let end = args
                .get("endLine")
                .and_then(Value::as_u64)
                .map(|line| line as u32);
            let index = build_index(tools)?;
            serde_json::to_value(
                index
                    .snippet(&path, start, end)
                    .map_err(|error| error.to_string())?,
            )
            .map_err(|error| error.to_string())
        }
        "gate_run" => {
            let spec: GateSpec = serde_json::from_value(args.clone())
                .map_err(|error| format!("invalid gate_run arguments: {error}"))?;
            let outcome = if tools.intent_verify
                && let Some(paths) =
                    crate::job::documented_generator_outputs(&tools.worktree, &spec.command)
            {
                let before = crate::job::snapshot_generated_paths(&tools.worktree, &paths);
                let mut outcome =
                    verify::run_gate_with_cache_policy(&tools.worktree, &spec, None, true)
                        .await
                        .map_err(|error| error.to_string())?;
                if outcome.status == "passed" {
                    let after = crate::job::snapshot_generated_paths(&tools.worktree, &paths);
                    outcome.produced_files = crate::job::produced_generated_files(&before, &after);
                    registry.record_generated(
                        &tools.job_id,
                        &spec.command,
                        outcome.produced_files.clone(),
                    );
                }
                outcome
            } else {
                verify::run_gate_with_policy(&tools.worktree, &spec, tools.intent_verify)
                    .await
                    .map_err(|error| error.to_string())?
            };
            verify::record_gate(&tools.evidence_dir, &outcome)
                .map_err(|error| error.to_string())?;
            serde_json::to_value(outcome).map_err(|error| error.to_string())
        }
        "claim_verify" => {
            let claim: Claim = serde_json::from_value(args.clone())
                .map_err(|error| format!("invalid claim_verify arguments: {error}"))?;
            let outcome = verify::verify_claim(&tools.worktree, &claim)
                .await
                .map_err(|error| error.to_string())?;
            verify::record_claim(&tools.evidence_dir, &outcome)
                .map_err(|error| error.to_string())?;
            serde_json::to_value(outcome).map_err(|error| error.to_string())
        }
        "diff_summary" => {
            let base = args.get("base").and_then(Value::as_str);
            let summary =
                verify::diff_summary(&tools.worktree, base).map_err(|error| error.to_string())?;
            serde_json::to_value(summary).map_err(|error| error.to_string())
        }
        "submit_intent_card" => {
            validate_card(args)?;
            registry.update_report(&tools.job_id, |report| report.card = Some(args.clone()));
            Ok(json!({"accepted": "intent_card"}))
        }
        "submit_spec" => {
            let body = required_str(args, "bodyMd")?;
            if body.len() > 24 * 1024 {
                return Err("bodyMd must stay under 24 KB".to_string());
            }
            registry.update_report(&tools.job_id, |report| report.spec = Some(body.clone()));
            registry.emit(RunnerMessage::JobSpec(JobSpecMessage {
                job_id: tools.job_id.clone(),
                seq: None,
                body_md: body,
            }));
            Ok(json!({"accepted": "spec"}))
        }
        "submit_plan" => {
            let plan = args
                .get("plan")
                .filter(|plan| plan.is_object())
                .cloned()
                .ok_or_else(|| "plan must be an object".to_string())?;
            registry.update_report(&tools.job_id, |report| report.plan = Some(plan));
            Ok(json!({"accepted": "plan"}))
        }
        "submit_report" => {
            if !args.is_object() {
                return Err("report must be an object".to_string());
            }
            registry.update_report(&tools.job_id, |report| {
                report.report = Some(args.clone());
            });
            Ok(json!({"accepted": "report"}))
        }
        "submit_study" => {
            crate::adapter::validate_study_result(args)?;
            crate::adapter::validate_study_code_refs(&tools.worktree, args)?;
            registry.update_report(&tools.job_id, |report| report.study = Some(args.clone()));
            Ok(json!({"accepted": "study"}))
        }
        "submit_findings" => {
            let findings = args
                .get("findings")
                .and_then(Value::as_array)
                .filter(|findings| !findings.is_empty())
                .cloned()
                .ok_or_else(|| "findings must be a non-empty array".to_string())?;
            validate_findings(&findings)?;
            let role = review_role(tools)?;
            registry.update_report(&tools.job_id, |report| {
                report.findings = Some(Value::Array(findings.clone()));
            });
            registry.emit(RunnerMessage::JobFindings(JobFindings {
                job_id: tools.job_id.clone(),
                seq: None,
                role,
                findings: Value::Array(findings),
            }));
            Ok(json!({"accepted": "findings"}))
        }
        "submit_verdict" => {
            let decision = required_str(args, "decision")?;
            if !matches!(decision.as_str(), "approve" | "changes" | "block") {
                return Err("decision must be approve, changes or block".to_string());
            }
            let artifact_sha256 = match args.get("artifactSha256") {
                None | Some(Value::Null) => None,
                Some(Value::String(sha))
                    if sha.len() == 64 && sha.chars().all(|c| c.is_ascii_hexdigit()) =>
                {
                    Some(sha.clone())
                }
                Some(_) => return Err("artifactSha256 must be 64 hex characters".to_string()),
            };
            let role = review_role(tools)?;
            registry.update_report(&tools.job_id, |report| {
                report.verdict = Some(json!({
                    "decision": decision,
                    "artifactSha256": artifact_sha256,
                }));
            });
            registry.emit(RunnerMessage::JobVerdict(JobVerdict {
                job_id: tools.job_id.clone(),
                seq: None,
                role,
                decision,
                artifact_sha256,
            }));
            Ok(json!({"accepted": "verdict"}))
        }
        "skills_list" => Ok(json!({
            "skills": tools
                .skills
                .iter()
                .map(|skill| json!({
                    "slug": skill.slug,
                    "title": skill.title,
                    "description": skill.description,
                }))
                .collect::<Vec<_>>()
        })),
        "skill_load" => {
            let slug = required_str(args, "slug")?;
            let skill = tools
                .skills
                .iter()
                .find(|skill| skill.slug == slug)
                .ok_or_else(|| format!("unknown skill {slug}"))?;
            Ok(json!({
                "slug": skill.slug,
                "title": skill.title,
                "body": skill.body,
            }))
        }
        other => Err(format!("unknown tool {other}")),
    }
}

fn review_role(tools: &JobTools) -> Result<String, String> {
    tools
        .role
        .clone()
        .ok_or_else(|| "findings and verdicts are only accepted for review stages".to_string())
}

fn validate_card(card: &Value) -> Result<(), String> {
    let object = card.as_object().ok_or("intent card must be an object")?;
    let kind = object
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if !matches!(
        kind,
        "feature" | "bugfix" | "quick-fix" | "research" | "project-setup"
    ) {
        return Err("intent card kind is required".to_string());
    }
    let purpose = object
        .get("purpose")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if purpose.is_empty() {
        return Err("intent card purpose is required".to_string());
    }
    let expected_outcome = object
        .get("expectedOutcome")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if expected_outcome.is_empty() {
        return Err("intent card expectedOutcome is required".to_string());
    }
    if !object
        .get("alternatives")
        .and_then(Value::as_array)
        .is_some_and(|list| !list.is_empty() && list.iter().all(|item| item.as_str().is_some()))
    {
        return Err("intent card alternatives must be a non-empty array".to_string());
    }
    let objective = object
        .get("objective")
        .and_then(Value::as_str)
        .unwrap_or_default();
    if objective.is_empty() {
        return Err("intent card objective is required".to_string());
    }
    for key in [
        "users",
        "jobs",
        "inScope",
        "outOfScope",
        "constraints",
        "successSignals",
        "assumptions",
        "risks",
        "openQuestions",
    ] {
        let list = object
            .get(key)
            .and_then(Value::as_array)
            .ok_or_else(|| format!("intent card {key} must be an array"))?;
        if list.iter().any(|item| item.as_str().is_none()) {
            return Err(format!("intent card {key} must contain strings"));
        }
    }
    Ok(())
}

fn validate_findings(findings: &[Value]) -> Result<(), String> {
    for finding in findings {
        let object = finding.as_object().ok_or("a finding must be an object")?;
        let class = object
            .get("class")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if !matches!(
            class,
            "ambiguous"
                | "missing-evidence"
                | "contradiction"
                | "unprovable"
                | "stale-doc"
                | "scope"
        ) {
            return Err(format!("unknown finding class {class}"));
        }
        let severity = object
            .get("severity")
            .and_then(Value::as_str)
            .unwrap_or_default();
        if !matches!(severity, "blocking" | "nit") {
            return Err(format!("unknown finding severity {severity}"));
        }
        if object
            .get("requirement")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .is_empty()
        {
            return Err("a finding needs a requirement".to_string());
        }
    }
    Ok(())
}

fn build_index(tools: &JobTools) -> Result<Index, String> {
    let tree_hash = git::tree_hash_at(&tools.worktree).map_err(|error| error.to_string())?;
    Index::build(&tools.worktree, &tree_hash).map_err(|error| error.to_string())
}

pub fn tool_definitions() -> Value {
    json!([
        {
            "name": "repo_outline",
            "description": "Symbol outline of the worktree, optionally for one path.",
            "inputSchema": {
                "type": "object",
                "properties": {"path": {"type": "string"}},
                "additionalProperties": false
            }
        },
        {
            "name": "repo_search",
            "description": "Search symbols by name prefix, or grep lines by regular expression.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": {"type": "string"},
                    "mode": {"type": "string", "enum": ["prefix", "regex"]},
                    "limit": {"type": "integer", "minimum": 1, "maximum": 500}
                },
                "required": ["query"],
                "additionalProperties": false
            }
        },
        {
            "name": "repo_snippet",
            "description": "Read at most 80 numbered lines from a source file in the worktree.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "path": {"type": "string"},
                    "startLine": {"type": "integer", "minimum": 1},
                    "endLine": {"type": "integer", "minimum": 1}
                },
                "required": ["path"],
                "additionalProperties": false
            }
        },
        {
            "name": "gate_run",
            "description": "Run one project gate in the worktree, or independent test packages concurrently with isolated ports and databases; returns exit status and a 4KB output tail.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "criterion": {"type": "string"},
                    "command": {"type": "array", "items": {"type": "string"}, "minItems": 1},
                    "cwd": {"type": "string"},
                    "timeoutSeconds": {"type": "integer", "minimum": 1, "maximum": 86400},
                    "inputPaths": {"type": "array", "items": {"type": "string"}},
                    "env": {"type": "object", "additionalProperties": {"type": "string"}},
                    "packages": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": {"type": "string"},
                                "command": {"type": "array", "items": {"type": "string"}, "minItems": 1},
                                "cwd": {"type": "string"},
                                "env": {"type": "object", "additionalProperties": {"type": "string"}}
                            },
                            "required": ["name", "command"],
                            "additionalProperties": false
                        }
                    }
                },
                "required": ["criterion", "command"],
                "additionalProperties": false
            }
        },
        {
            "name": "claim_verify",
            "description": "Verify a claim against the current worktree: file line, symbol or command.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"},
                    "blobSha": {"type": "string"},
                    "probe": {"type": "object"}
                },
                "required": ["id", "probe"],
                "additionalProperties": false
            }
        },
        {
            "name": "diff_summary",
            "description": "Files, additions, deletions and status versus HEAD (or a base commit); no content.",
            "inputSchema": {
                "type": "object",
                "properties": {"base": {"type": "string"}},
                "additionalProperties": false
            }
        },
        {
            "name": "submit_intent_card",
            "description": "Report the structured intent card of this intake stage.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "kind": {
                        "type": "string",
                        "enum": ["feature", "bugfix", "quick-fix", "research", "project-setup"]
                    },
                    "purpose": {"type": "string"},
                    "expectedOutcome": {"type": "string"},
                    "alternatives": {"type": "array", "items": {"type": "string"}},
                    "objective": {"type": "string"},
                    "users": {"type": "array", "items": {"type": "string"}},
                    "jobs": {"type": "array", "items": {"type": "string"}},
                    "inScope": {"type": "array", "items": {"type": "string"}},
                    "outOfScope": {"type": "array", "items": {"type": "string"}},
                    "constraints": {"type": "array", "items": {"type": "string"}},
                    "successSignals": {"type": "array", "items": {"type": "string"}},
                    "assumptions": {"type": "array", "items": {"type": "string"}},
                    "risks": {"type": "array", "items": {"type": "string"}},
                    "openQuestions": {"type": "array", "items": {"type": "string"}}
                },
                "required": [
                    "kind",
                    "purpose",
                    "expectedOutcome",
                    "alternatives",
                    "objective",
                    "users",
                    "jobs",
                    "inScope",
                    "outOfScope",
                    "constraints",
                    "successSignals",
                    "assumptions",
                    "risks",
                    "openQuestions"
                ],
                "additionalProperties": false
            }
        },
        {
            "name": "submit_spec",
            "description": "Submit the markdown spec of this spec stage.",
            "inputSchema": {
                "type": "object",
                "properties": {"bodyMd": {"type": "string", "minLength": 1, "maxLength": 24576}},
                "required": ["bodyMd"],
                "additionalProperties": false
            }
        },
        {
            "name": "submit_plan",
            "description": "Submit the build plan of this plan stage.",
            "inputSchema": {
                "type": "object",
                "properties": {"plan": {"type": "object"}},
                "required": ["plan"],
                "additionalProperties": false
            }
        },
        {
            "name": "submit_report",
            "description": "Submit the gate and claim report of this verify stage.",
            "inputSchema": {"type": "object"}
        },
        {
            "name": "submit_findings",
            "description": "Submit review findings of this spec_critic or review stage.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "findings": {
                        "type": "array",
                        "minItems": 1,
                        "items": {
                            "type": "object",
                            "properties": {
                                "acId": {"type": "string"},
                                "class": {
                                    "type": "string",
                                    "enum": ["ambiguous", "missing-evidence", "contradiction", "unprovable", "stale-doc", "scope"]
                                },
                                "severity": {"type": "string", "enum": ["blocking", "nit"]},
                                "requirement": {"type": "string"},
                                "evidence": {"type": "string"},
                                "requiredChange": {"type": "string"}
                            },
                            "required": ["class", "severity", "requirement"],
                            "additionalProperties": false
                        }
                    }
                },
                "required": ["findings"],
                "additionalProperties": false
            }
        },
        {
            "name": "submit_verdict",
            "description": "Submit the verdict of this spec_critic or review stage.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "decision": {"type": "string", "enum": ["approve", "changes", "block"]},
                    "artifactSha256": {"type": "string", "pattern": "^[a-f0-9]{64}$"}
                },
                "required": ["decision"],
                "additionalProperties": false
            }
        },
        {
            "name": "submit_study",
            "description": "Submit the study result of this research stage: a summary, source-linked claims and the paths it could not read.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "summary": {"type": "string", "minLength": 1, "maxLength": 4096},
                    "claims": {
                        "type": "array",
                        "maxItems": 200,
                        "items": {
                            "type": "object",
                            "properties": {
                                "key": {"type": "string", "minLength": 1, "maxLength": 200},
                                "statement": {"type": "string", "minLength": 1, "maxLength": 8000},
                                "probe": {
                                    "type": "object",
                                    "properties": {
                                        "type": {
                                            "type": "string",
                                            "enum": ["test", "command", "grep", "file-exists"]
                                        },
                                        "spec": {"type": "string", "minLength": 1, "maxLength": 2000}
                                    },
                                    "required": ["type", "spec"],
                                    "additionalProperties": false
                                },
                                "expected": {"type": "string", "minLength": 1, "maxLength": 2000},
                                "codeRef": {
                                    "type": "object",
                                    "properties": {
                                        "path": {"type": "string", "minLength": 1, "maxLength": 1000},
                                        "symbol": {"type": "string", "minLength": 1, "maxLength": 500},
                                        "blobSha": {"type": "string", "minLength": 1, "maxLength": 200}
                                    },
                                    "required": ["path", "blobSha"],
                                    "additionalProperties": false
                                }
                            },
                            "required": ["key", "statement", "probe", "expected", "codeRef"],
                            "additionalProperties": false
                        }
                    },
                    "missingPaths": {
                        "type": "array",
                        "maxItems": 500,
                        "items": {"type": "string", "minLength": 1, "maxLength": 500}
                    },
                    "reason": {"type": "string", "minLength": 1, "maxLength": 2000}
                },
                "required": ["summary", "claims", "missingPaths"],
                "additionalProperties": false
            }
        },
        {
            "name": "skills_list",
            "description": "List this job's skill catalogue: slug, title and description. Load a body with skill_load.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            }
        },
        {
            "name": "skill_load",
            "description": "Load the full body of one skill of this job's catalogue.",
            "inputSchema": {
                "type": "object",
                "properties": {"slug": {"type": "string"}},
                "required": ["slug"],
                "additionalProperties": false
            }
        }
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn local_auth(
        stream: &mut TcpStream,
        job_id: &str,
        token: &str,
    ) -> std::io::Result<bool> {
        let request = json!({"type": "auth", "jobId": job_id, "token": token});
        stream.write_all(format!("{request}\n").as_bytes()).await?;
        let mut reader = BufReader::new(stream);
        let mut line = String::new();
        reader.read_line(&mut line).await?;
        let reply: Value = serde_json::from_str(line.trim_end()).unwrap_or(Value::Null);
        Ok(reply.get("ok").and_then(Value::as_bool).unwrap_or(false))
    }

    fn catalogue() -> Vec<SkillMaterial> {
        vec![
            SkillMaterial {
                slug: "rust-edition-2024".to_string(),
                title: "Rust edition 2024".to_string(),
                description: "Rust 2024 edition rules".to_string(),
                body: "BODY-SENTINEL".to_string(),
            },
            SkillMaterial {
                slug: "testing".to_string(),
                title: "Testing".to_string(),
                description: "Unit and integration tests".to_string(),
                body: "TEST-SENTINEL".to_string(),
            },
        ]
    }

    fn worktree() -> (tempfile::TempDir, JobTools) {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        std::fs::write(dir.path().join("lib.ts"), "export function find_me() {}\n").unwrap();
        crate::git::tests_support::run(dir.path(), &["add", "."]);
        crate::git::tests_support::run(dir.path(), &["commit", "-q", "-m", "lib"]);
        let repo_root = dir.path().canonicalize().unwrap();
        let tools = JobTools {
            job_id: "job-1".to_string(),
            worktree: repo_root.clone(),
            evidence_dir: repo_root.join(".intentra/evidence/job-1"),
            repo_root,
            role: None,
            skills: Vec::new(),
            intent_verify: false,
        };
        (dir, tools)
    }

    fn full_intent_card() -> Value {
        json!({
            "kind": "feature",
            "purpose": "Capture the settled intent before a spec is written",
            "expectedOutcome": "A complete card a spec writer can turn into requirements",
            "alternatives": ["free-text intake", "reuse the previous card"],
            "objective": "Ship the structured intent card",
            "users": ["operator"],
            "jobs": ["review intake"],
            "inScope": ["card validation"],
            "outOfScope": ["spec writing"],
            "constraints": ["no new dependencies"],
            "successSignals": ["the card is accepted"],
            "assumptions": ["the intake has settled"],
            "risks": ["a stale card"],
            "openQuestions": []
        })
    }

    #[tokio::test]
    async fn registry_requires_the_job_token() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        let token = registry.register("job-1", tools);
        assert!(registry.authenticate("job-1", &token));
        assert!(!registry.authenticate("job-1", "wrong"));
        assert!(!registry.authenticate("job-2", &token));
        registry.unregister("job-1");
        assert!(registry.tools("job-1").is_none());
    }

    #[tokio::test]
    async fn local_tools_answer_over_a_real_socket() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        let token = registry.register("job-1", tools.clone());
        let server = McpServer::bind(Arc::clone(&registry)).await.unwrap();
        let mut stream = TcpStream::connect(server.addr).await.unwrap();
        assert!(local_auth(&mut stream, "job-1", &token).await.unwrap());
        drop(stream);
        let outline = call_tool(&registry, &tools, "repo_outline", &json!({}))
            .await
            .unwrap();
        assert!(outline.to_string().contains("find_me"));
        let search = call_tool(&registry, &tools, "repo_search", &json!({"query": "find"}))
            .await
            .unwrap();
        assert!(search.to_string().contains("find_me"));
        let diff = call_tool(&registry, &tools, "diff_summary", &json!({}))
            .await
            .unwrap();
        assert_eq!(diff["files"], 0);
        assert!(
            call_tool(&registry, &tools, "made_up", &json!({}))
                .await
                .is_err()
        );
    }

    #[tokio::test]
    async fn a_bad_token_is_refused_before_any_tool_call() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        registry.register("job-1", tools);
        let server = McpServer::bind(Arc::clone(&registry)).await.unwrap();
        let mut stream = TcpStream::connect(server.addr).await.unwrap();
        assert!(!local_auth(&mut stream, "job-1", "nope").await.unwrap());
    }

    #[tokio::test]
    async fn skills_list_returns_names_and_descriptions_only() {
        let (_dir, mut tools) = worktree();
        tools.skills = catalogue();
        let registry = Registry::new();
        let result = call_tool(&registry, &tools, "skills_list", &json!({}))
            .await
            .unwrap();
        assert_eq!(
            result,
            json!({"skills": [
                {"slug": "rust-edition-2024", "title": "Rust edition 2024", "description": "Rust 2024 edition rules"},
                {"slug": "testing", "title": "Testing", "description": "Unit and integration tests"}
            ]})
        );
        let encoded = result.to_string();
        assert!(!encoded.contains("BODY-SENTINEL"), "{encoded}");
        assert!(!encoded.contains("TEST-SENTINEL"), "{encoded}");
        for skill in result["skills"].as_array().unwrap() {
            assert!(skill.get("body").is_none(), "{skill}");
        }
    }

    #[tokio::test]
    async fn skill_load_returns_the_body_and_refuses_an_unknown_skill() {
        let (_dir, mut tools) = worktree();
        tools.skills = catalogue();
        let registry = Registry::new();
        let loaded = call_tool(
            &registry,
            &tools,
            "skill_load",
            &json!({"slug": "rust-edition-2024"}),
        )
        .await
        .unwrap();
        assert_eq!(
            loaded,
            json!({"slug": "rust-edition-2024", "title": "Rust edition 2024", "body": "BODY-SENTINEL"})
        );
        assert_eq!(loaded.as_object().unwrap().len(), 3);
        let unknown = call_tool(
            &registry,
            &tools,
            "skill_load",
            &json!({"slug": "no-such-skill"}),
        )
        .await
        .unwrap_err();
        assert_eq!(unknown, "unknown skill no-such-skill");
        let missing = call_tool(&registry, &tools, "skill_load", &json!({}))
            .await
            .unwrap_err();
        assert!(missing.contains("slug"), "{missing}");
    }

    #[tokio::test]
    async fn no_skills_is_an_empty_list() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        let result = call_tool(&registry, &tools, "skills_list", &json!({}))
            .await
            .unwrap();
        assert_eq!(result, json!({"skills": []}));
        let error = call_tool(
            &registry,
            &tools,
            "skill_load",
            &json!({"slug": "no-such-skill"}),
        )
        .await
        .unwrap_err();
        assert_eq!(error, "unknown skill no-such-skill");
    }

    #[test]
    fn debug_output_hides_the_skill_body() {
        let debug = format!(
            "{:?}",
            SkillMaterial {
                slug: "rust-edition-2024".to_string(),
                title: "Rust edition 2024".to_string(),
                description: "Rust 2024 edition rules".to_string(),
                body: "BODY-SENTINEL".to_string(),
            }
        );
        assert!(debug.contains("rust-edition-2024"), "{debug}");
        assert!(debug.contains("body_chars"), "{debug}");
        assert!(!debug.contains("BODY-SENTINEL"), "{debug}");
    }

    #[test]
    fn tool_definitions_are_json_schemas() {
        let definitions = tool_definitions();
        let array = definitions.as_array().expect("tool definitions is a list");
        assert_eq!(array.len(), 15);
        let names: Vec<&str> = array
            .iter()
            .filter_map(|definition| definition["name"].as_str())
            .collect();
        assert!(names.contains(&"skills_list"), "{names:?}");
        assert!(names.contains(&"skill_load"), "{names:?}");
        assert!(names.contains(&"submit_study"), "{names:?}");
        for definition in array {
            assert!(definition["name"].is_string());
            assert_eq!(definition["inputSchema"]["type"], "object");
        }
        let skill_load = array
            .iter()
            .find(|definition| definition["name"] == "skill_load")
            .expect("skill_load is declared");
        assert_eq!(skill_load["inputSchema"]["required"], json!(["slug"]));
        assert_eq!(
            skill_load["inputSchema"]["properties"]["slug"]["type"],
            "string"
        );
        let gate_run = array
            .iter()
            .find(|definition| definition["name"] == "gate_run")
            .expect("gate_run is declared");
        let properties = &gate_run["inputSchema"]["properties"];
        assert_eq!(properties["inputPaths"]["type"], "array");
        assert_eq!(properties["inputPaths"]["items"]["type"], "string");
        assert_eq!(properties["env"]["type"], "object");
        assert_eq!(properties["env"]["additionalProperties"]["type"], "string");
    }

    #[test]
    fn intent_card_requires_kind_purpose_outcome_and_alternatives() {
        let definitions = tool_definitions();
        let schema = definitions
            .as_array()
            .expect("tool definitions is a list")
            .iter()
            .find(|definition| definition["name"] == "submit_intent_card")
            .expect("submit_intent_card is declared")["inputSchema"]
            .clone();
        assert_eq!(
            schema["properties"]["kind"]["enum"],
            json!([
                "feature",
                "bugfix",
                "quick-fix",
                "research",
                "project-setup"
            ])
        );
        assert_eq!(schema["properties"]["kind"]["type"], "string");
        assert_eq!(schema["properties"]["purpose"]["type"], "string");
        assert_eq!(schema["properties"]["expectedOutcome"]["type"], "string");
        assert_eq!(schema["properties"]["alternatives"]["type"], "array");
        assert_eq!(
            schema["properties"]["alternatives"]["items"]["type"],
            "string"
        );
        let required: Vec<&str> = schema["required"]
            .as_array()
            .expect("required is a list")
            .iter()
            .filter_map(Value::as_str)
            .collect();
        assert_eq!(
            required,
            [
                "kind",
                "purpose",
                "expectedOutcome",
                "alternatives",
                "objective",
                "users",
                "jobs",
                "inScope",
                "outOfScope",
                "constraints",
                "successSignals",
                "assumptions",
                "risks",
                "openQuestions",
            ]
        );
        assert_eq!(validate_card(&full_intent_card()), Ok(()));

        let mut without_kind = full_intent_card();
        without_kind.as_object_mut().unwrap().remove("kind");
        assert_eq!(
            validate_card(&without_kind).unwrap_err(),
            "intent card kind is required"
        );
        let mut unknown_kind = full_intent_card();
        unknown_kind["kind"] = json!("idea");
        assert_eq!(
            validate_card(&unknown_kind).unwrap_err(),
            "intent card kind is required"
        );
        let mut non_string_kind = full_intent_card();
        non_string_kind["kind"] = json!(3);
        assert_eq!(
            validate_card(&non_string_kind).unwrap_err(),
            "intent card kind is required"
        );

        let mut without_purpose = full_intent_card();
        without_purpose.as_object_mut().unwrap().remove("purpose");
        assert_eq!(
            validate_card(&without_purpose).unwrap_err(),
            "intent card purpose is required"
        );
        let mut empty_purpose = full_intent_card();
        empty_purpose["purpose"] = json!("");
        assert_eq!(
            validate_card(&empty_purpose).unwrap_err(),
            "intent card purpose is required"
        );

        let mut without_outcome = full_intent_card();
        without_outcome
            .as_object_mut()
            .unwrap()
            .remove("expectedOutcome");
        assert_eq!(
            validate_card(&without_outcome).unwrap_err(),
            "intent card expectedOutcome is required"
        );
        let mut empty_outcome = full_intent_card();
        empty_outcome["expectedOutcome"] = json!("");
        assert_eq!(
            validate_card(&empty_outcome).unwrap_err(),
            "intent card expectedOutcome is required"
        );

        let mut without_alternatives = full_intent_card();
        without_alternatives
            .as_object_mut()
            .unwrap()
            .remove("alternatives");
        assert_eq!(
            validate_card(&without_alternatives).unwrap_err(),
            "intent card alternatives must be a non-empty array"
        );
        let mut empty_alternatives = full_intent_card();
        empty_alternatives["alternatives"] = json!([]);
        assert_eq!(
            validate_card(&empty_alternatives).unwrap_err(),
            "intent card alternatives must be a non-empty array"
        );
        let mut non_string_alternatives = full_intent_card();
        non_string_alternatives["alternatives"] = json!(["free-text intake", 3]);
        assert_eq!(
            validate_card(&non_string_alternatives).unwrap_err(),
            "intent card alternatives must be a non-empty array"
        );
    }

    fn study_result() -> Value {
        json!({
            "summary": "Read the README and the module list.",
            "claims": [{
                "key": "readme-lists-gates",
                "statement": "The README lists the gates.",
                "probe": {"type": "grep", "spec": "gates"},
                "expected": "the README names the gates",
                "codeRef": {
                    "path": "lib.ts",
                    "symbol": "find_me",
                    "blobSha": "0123456789abcdef"
                }
            }],
            "missingPaths": ["docs/removed.md"]
        })
    }

    #[tokio::test]
    async fn submit_study_is_declared_and_stores_the_result() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        registry.register("job-1", tools.clone());
        let definitions = tool_definitions();
        let schema = definitions
            .as_array()
            .expect("tool definitions is a list")
            .iter()
            .find(|definition| definition["name"] == "submit_study")
            .expect("submit_study is declared")["inputSchema"]
            .clone();
        assert_eq!(
            schema["required"],
            json!(["summary", "claims", "missingPaths"])
        );
        assert_eq!(schema["properties"]["claims"]["maxItems"], 200);
        assert_eq!(schema["properties"]["missingPaths"]["maxItems"], 500);

        let study = study_result();
        let accepted = call_tool(&registry, &tools, "submit_study", &study)
            .await
            .unwrap();
        assert_eq!(accepted, json!({"accepted": "study"}));
        let report = registry.take_report("job-1");
        assert_eq!(report.study, Some(study));
    }

    #[tokio::test]
    async fn a_study_claim_must_reference_an_existing_relative_file() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        registry.register("job-1", tools.clone());

        let mut missing = study_result();
        missing["claims"][0]["codeRef"]["path"] = json!("missing.ts");
        let error = call_tool(&registry, &tools, "submit_study", &missing)
            .await
            .unwrap_err();
        assert!(error.contains("missing file"), "{error}");

        for path in ["../outside.ts", "/etc/passwd"] {
            let mut escaped = study_result();
            escaped["claims"][0]["codeRef"]["path"] = json!(path);
            assert!(
                call_tool(&registry, &tools, "submit_study", &escaped)
                    .await
                    .is_err(),
                "{path} was accepted"
            );
        }

        let mut escaped_missing = study_result();
        escaped_missing["missingPaths"] = json!(["../removed.md"]);
        let error = call_tool(&registry, &tools, "submit_study", &escaped_missing)
            .await
            .unwrap_err();
        assert!(error.contains("worktree"), "{error}");

        assert!(registry.take_report("job-1").study.is_none());
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn a_study_claim_cannot_leave_the_worktree_through_a_symlink() {
        let (dir, tools) = worktree();
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(
            outside.path().join("secret.ts"),
            "export const secret = 1;\n",
        )
        .unwrap();
        std::os::unix::fs::symlink(
            outside.path().join("secret.ts"),
            dir.path().join("linked.ts"),
        )
        .unwrap();
        let registry = Registry::new();
        registry.register("job-1", tools.clone());

        let mut escaped = study_result();
        escaped["claims"][0]["codeRef"]["path"] = json!("linked.ts");
        let error = call_tool(&registry, &tools, "submit_study", &escaped)
            .await
            .unwrap_err();
        assert!(error.contains("inside the worktree"), "{error}");
        assert!(registry.take_report("job-1").study.is_none());
    }

    #[tokio::test]
    async fn a_study_without_claims_needs_a_reason() {
        let (_dir, tools) = worktree();
        let registry = Registry::new();
        registry.register("job-1", tools.clone());

        let mut empty = study_result();
        empty["claims"] = json!([]);
        let error = call_tool(&registry, &tools, "submit_study", &empty)
            .await
            .unwrap_err();
        assert!(error.contains("reason"), "{error}");

        empty["reason"] = json!("The repository had no readable files.");
        let accepted = call_tool(&registry, &tools, "submit_study", &empty)
            .await
            .unwrap();
        assert_eq!(accepted, json!({"accepted": "study"}));
        assert_eq!(
            registry.take_report("job-1").study.unwrap()["reason"],
            "The repository had no readable files."
        );
    }

    #[test]
    fn a_study_result_is_checked_against_the_centre_limits() {
        assert_eq!(
            crate::adapter::validate_study_result(&study_result()),
            Ok(())
        );

        let mut empty_summary = study_result();
        empty_summary["summary"] = json!("  ");
        assert!(crate::adapter::validate_study_result(&empty_summary).is_err());

        let mut long_summary = study_result();
        long_summary["summary"] = json!("a".repeat(4097));
        assert!(crate::adapter::validate_study_result(&long_summary).is_err());

        let mut unknown_probe = study_result();
        unknown_probe["claims"][0]["probe"]["type"] = json!("bogus");
        assert!(crate::adapter::validate_study_result(&unknown_probe).is_err());

        let mut missing_hash = study_result();
        missing_hash["claims"][0]["codeRef"]
            .as_object_mut()
            .unwrap()
            .remove("blobSha");
        assert!(crate::adapter::validate_study_result(&missing_hash).is_err());

        let mut too_many_claims = study_result();
        too_many_claims["claims"] = Value::Array(vec![study_result()["claims"][0].clone(); 201]);
        assert!(crate::adapter::validate_study_result(&too_many_claims).is_err());

        let mut too_many_paths = study_result();
        too_many_paths["missingPaths"] = Value::Array(vec![json!("docs/removed.md"); 501]);
        assert!(crate::adapter::validate_study_result(&too_many_paths).is_err());

        let mut unknown_study_field = study_result();
        unknown_study_field["extra"] = json!(true);
        assert!(crate::adapter::validate_study_result(&unknown_study_field).is_err());

        let mut unknown_claim_field = study_result();
        unknown_claim_field["claims"][0]["extra"] = json!(true);
        assert!(crate::adapter::validate_study_result(&unknown_claim_field).is_err());

        let mut missing_paths = study_result();
        missing_paths
            .as_object_mut()
            .unwrap()
            .remove("missingPaths");
        assert!(crate::adapter::validate_study_result(&missing_paths).is_err());
    }

    #[test]
    fn unregistered_jobs_have_no_tools() {
        let registry = Registry::new();
        assert!(registry.tools("job-1").is_none());
        assert!(registry.running_jobs().is_empty());
    }
}
