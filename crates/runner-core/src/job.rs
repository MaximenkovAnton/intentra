use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, Mutex};

use regex::Regex;
use serde_json::{Map, Value, json};
use tokio::sync::watch;

use crate::adapter::{
    AdapterRegistry, AgentAdapter, AgentResult, JobLimits, JobSpec, McpEndpoint, Permission,
};
use crate::adapters::host::RunnerHost;
use crate::daemon::{
    JobTools, MAX_SKILL_BODY_CHARS, MAX_SKILL_BODY_TOTAL_CHARS, MAX_SKILL_DESCRIPTION_CHARS,
    MAX_SKILL_TITLE_CHARS, MAX_SKILLS, McpServer, SkillMaterial,
};
use crate::git::{GitError, MergeAttempt, MergeConflict, Repo, Worktree, WorktreeMode};
use crate::protocol::{
    JobDiffEntry, JobDiffSummary, JobLink, JobOffer, JobResult, JobResultStatus, JobStatus,
    JobStatusMessage, RunnerMessage,
};
use crate::util::{self, slug, validate_job_id};
use crate::verify;

pub const DEFAULT_JOB_TIMEOUT_SECONDS: u64 = 3600;
/// The resolver session gets time to read a large conflicted merge, resolve every file and run
/// narrow checks. A base sync of a long-lived branch can conflict in dozens of files; 600 seconds
/// cut off a resolver that had already resolved all 28 conflicts and was finishing its checks.
pub const MERGE_RESOLUTION_TIMEOUT_SECONDS: u64 = 1800;

static SKILL_SLUG: LazyLock<Regex> =
    LazyLock::new(|| Regex::new("^[a-z0-9][a-z0-9-]{0,63}$").expect("skill slug regex"));

fn skill_field<'a>(
    entry: &'a Map<String, Value>,
    name: &str,
    position: usize,
) -> Result<&'a str, String> {
    entry.get(name).and_then(Value::as_str).ok_or_else(|| {
        format!("skill catalogue: skill {position} is malformed: {name} is missing or not a string")
    })
}

fn parse_skill_catalogue(value: Option<&Value>) -> Result<Vec<SkillMaterial>, String> {
    let Some(value) = value else {
        return Ok(Vec::new());
    };
    let entries = value
        .as_array()
        .ok_or_else(|| "skill catalogue: skills must be an array".to_string())?;
    if entries.len() > MAX_SKILLS {
        return Err(format!(
            "skill catalogue: {} skills exceed the limit of {MAX_SKILLS}",
            entries.len()
        ));
    }
    let mut skills = Vec::with_capacity(entries.len());
    for (index, entry) in entries.iter().enumerate() {
        let position = index + 1;
        let Some(entry) = entry.as_object() else {
            return Err(format!("skill catalogue: skill {position} is malformed"));
        };
        let skill = SkillMaterial {
            slug: skill_field(entry, "slug", position)?.to_string(),
            title: skill_field(entry, "title", position)?.to_string(),
            description: skill_field(entry, "description", position)?.to_string(),
            body: skill_field(entry, "body", position)?.to_string(),
        };
        if !SKILL_SLUG.is_match(&skill.slug) {
            return Err(format!(
                "skill catalogue: skill {position} has an invalid slug"
            ));
        }
        let title_chars = skill.title.chars().count();
        if !(1..=MAX_SKILL_TITLE_CHARS).contains(&title_chars) {
            return Err(format!(
                "skill catalogue: skill {position} title has {title_chars} chars, the limit is 1..={MAX_SKILL_TITLE_CHARS}"
            ));
        }
        let description_chars = skill.description.chars().count();
        if description_chars > MAX_SKILL_DESCRIPTION_CHARS {
            return Err(format!(
                "skill catalogue: skill {position} description has {description_chars} chars, the limit is {MAX_SKILL_DESCRIPTION_CHARS}"
            ));
        }
        let body_chars = skill.body.chars().count();
        if body_chars > MAX_SKILL_BODY_CHARS {
            return Err(format!(
                "skill catalogue: skill {position} body has {body_chars} chars, the limit is {MAX_SKILL_BODY_CHARS}"
            ));
        }
        skills.push(skill);
    }
    let mut seen: HashSet<&str> = HashSet::new();
    for skill in &skills {
        if !seen.insert(skill.slug.as_str()) {
            return Err(format!("skill catalogue: duplicate slug {}", skill.slug));
        }
    }
    let total: usize = skills.iter().map(|skill| skill.body.chars().count()).sum();
    if total > MAX_SKILL_BODY_TOTAL_CHARS {
        return Err(format!(
            "skill catalogue: skill bodies total {total} chars, the limit is {MAX_SKILL_BODY_TOTAL_CHARS}"
        ));
    }
    Ok(skills)
}

fn contract_status(status: &str) -> &str {
    match status {
        "added" | "deleted" | "renamed" => status,
        "copied" => "added",
        _ => "modified",
    }
}

/// How a job uses the intent branch. A `Shared` job checks the branch out directly, which is what
/// every runner did before parallel jobs. A `Task` job gets its own branch and worktree off the
/// intent branch and merges back when it succeeds.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Isolation {
    Shared,
    Task,
}

impl Isolation {
    fn parse(value: Option<&Value>) -> Result<Isolation, String> {
        match value.and_then(Value::as_str) {
            None | Some("shared") => Ok(Isolation::Shared),
            Some("task") => Ok(Isolation::Task),
            Some(other) => Err(format!("unknown job isolation {other}")),
        }
    }
}

/// How an isolated job's branch is prepared. `fresh` resets the task branch to the integration
/// tip; `resume` attaches to the branch that holds the task's previous stage.
fn parse_worktree_mode(value: Option<&Value>) -> Result<WorktreeMode, String> {
    match value.and_then(Value::as_str) {
        None | Some("fresh") => Ok(WorktreeMode::Fresh),
        Some("resume") => Ok(WorktreeMode::Resume),
        Some(other) => Err(format!("unknown job worktree mode {other}")),
    }
}

/// A report passes when it contains no failing gate, no contradicted claim and no failing DoD
/// row. Other statuses, such as a skipped gate or a stale claim, do not block a merge.
fn report_passes(report: &Value) -> bool {
    let has_status = |field: &str, status: &str| {
        report
            .get(field)
            .and_then(Value::as_array)
            .is_some_and(|entries| {
                entries
                    .iter()
                    .any(|entry| entry.get("status").and_then(Value::as_str) == Some(status))
            })
    };
    !has_status("gates", "fail")
        && !has_status("claims", "contradicted")
        && !has_status("dodRows", "fail")
}

/// The merge gate of an isolated job: a verify job must submit a passing report, and any report
/// that was submitted must pass. Another stage merges as before when it submits no report.
fn merge_allowed(kind: Option<&str>, report: Option<&Value>) -> bool {
    match report {
        Some(report) => report_passes(report),
        None => kind != Some("verify"),
    }
}

/// A task verify judges a build's branch and must leave its bytes alone. An intent verify, which
/// carries no task id, runs on the intent branch and may commit a cross-task integration fix.
fn is_task_verify(payload: &Value) -> bool {
    payload.get("kind").and_then(Value::as_str) == Some("verify")
        && payload.get("taskId").and_then(Value::as_str).is_some()
}

const TASK_VERIFY_MODIFIED_WORKTREE: &str =
    "the task verify modified the worktree; a task verify only checks the branch";

#[derive(Default)]
struct FinishOutcome {
    result: Option<Value>,
    task_verify_modified: bool,
}

#[derive(Debug, Clone)]
pub struct ExecutorConfig {
    pub roots: Vec<PathBuf>,
    pub workspaces: BTreeMap<String, PathBuf>,
    pub max_concurrent_jobs: u32,
}

#[derive(Default)]
struct JobState {
    running: HashMap<String, watch::Sender<bool>>,
    reservations: HashSet<String>,
    updating: bool,
}

type MergeLockKey = (PathBuf, String);
type MergeLock = Arc<tokio::sync::Mutex<()>>;
type MergeLocks = Mutex<HashMap<MergeLockKey, MergeLock>>;

pub struct JobManager {
    config: ExecutorConfig,
    adapters: AdapterRegistry,
    mcp: Arc<McpServer>,
    host: Arc<RunnerHost>,
    state: Mutex<JobState>,
    merge_locks: MergeLocks,
}

#[derive(Clone)]
pub struct AcceptedOffer {
    pub repo: Repo,
    pub workspace: PathBuf,
    pub task: String,
    pub task_label: String,
    pub task_id: Option<String>,
    pub intent_short: String,
    pub isolation: Isolation,
    pub worktree_mode: WorktreeMode,
    pub merge_on_success: bool,
    pub sync_base: bool,
    pub work_branch: String,
    pub integration_branch: Option<String>,
    pub prompt: String,
    pub timeout_seconds: u64,
    pub rework: bool,
    pub skills: Vec<SkillMaterial>,
    adapter: Arc<dyn AgentAdapter>,
}

impl std::fmt::Debug for AcceptedOffer {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("AcceptedOffer")
            .field("repo", &self.repo.root)
            .field("workspace", &self.workspace)
            .field("task", &self.task)
            .field("task_label", &self.task_label)
            .field("task_id", &self.task_id)
            .field("intent_short", &self.intent_short)
            .field("isolation", &self.isolation)
            .field("worktree_mode", &self.worktree_mode)
            .field("merge_on_success", &self.merge_on_success)
            .field("sync_base", &self.sync_base)
            .field("work_branch", &self.work_branch)
            .field("timeout_seconds", &self.timeout_seconds)
            .field("rework", &self.rework)
            .field("skills", &self.skills.len())
            .field("adapter", &self.adapter.info().id)
            .finish()
    }
}

impl JobManager {
    pub fn new(
        config: ExecutorConfig,
        adapters: AdapterRegistry,
        mcp: Arc<McpServer>,
        host: Arc<RunnerHost>,
    ) -> Arc<JobManager> {
        Arc::new(JobManager {
            config,
            adapters,
            mcp,
            host,
            state: Mutex::new(JobState::default()),
            merge_locks: Mutex::new(HashMap::new()),
        })
    }

    fn merge_lock(&self, root: &std::path::Path, integration: &str) -> Arc<tokio::sync::Mutex<()>> {
        let mut locks = self.merge_locks.lock().expect("merge lock map");
        Arc::clone(
            locks
                .entry((root.to_path_buf(), integration.to_string()))
                .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(()))),
        )
    }

    pub fn answer(&self, job_id: &str, answer: Value) -> bool {
        self.host.answer(job_id, answer)
    }

    pub fn registry(&self) -> Arc<crate::daemon::Registry> {
        Arc::clone(&self.mcp.registry)
    }

    pub fn active_jobs(&self) -> u32 {
        self.state.lock().expect("job lock").running.len() as u32
    }

    pub fn running_ids(&self) -> Vec<String> {
        self.state
            .lock()
            .expect("job lock")
            .running
            .keys()
            .cloned()
            .collect()
    }

    pub fn begin_update(&self) -> bool {
        let mut state = self.state.lock().expect("job lock");
        if state.updating || !state.running.is_empty() || !state.reservations.is_empty() {
            return false;
        }
        state.updating = true;
        true
    }

    pub fn end_update(&self) {
        self.state.lock().expect("job lock").updating = false;
    }

    pub fn accept(&self, offer: &JobOffer) -> Result<AcceptedOffer, String> {
        if !validate_job_id(&offer.job_id) {
            return Err("invalid job id".to_string());
        }
        {
            let state = self.state.lock().expect("job lock");
            if state.updating {
                return Err("runner is updating".to_string());
            }
            if state.running.contains_key(&offer.job_id)
                || state.reservations.contains(&offer.job_id)
            {
                return Err("job is already running".to_string());
            }
            if state.running.len() + state.reservations.len()
                >= self.config.max_concurrent_jobs as usize
            {
                return Err("runner is busy".to_string());
            }
        }
        let lease_ok = util::parse_iso(&offer.lease_until)
            .map(|lease| lease > util::now_utc())
            .unwrap_or(false);
        if !lease_ok {
            return Err("lease expired or unparsable".to_string());
        }
        let Some(adapter) = self.adapters.select(&offer.runtime) else {
            return Err(format!("no adapter for runtime {}", offer.runtime));
        };
        let payload = &offer.payload;
        let workspace = payload
            .get("workspace")
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| {
                payload
                    .get("projectKey")
                    .and_then(Value::as_str)
                    .and_then(|key| self.config.workspaces.get(key))
                    .map(|path| path.display().to_string())
            })
            .ok_or_else(|| "offer names no workspace".to_string())?;
        let repo = Repo::open(&PathBuf::from(&workspace), &self.config.roots)
            .map_err(|error| error.to_string())?;
        let task = payload
            .get("task")
            .and_then(Value::as_str)
            .map(slug)
            .filter(|task| !task.is_empty())
            .unwrap_or_else(|| "task".to_string());
        let task_id = payload
            .get("taskId")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(str::to_string);
        let intent_short = payload
            .get("intentShort")
            .and_then(Value::as_str)
            .map(slug)
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| slug(&offer.intent_id));
        let isolation = Isolation::parse(payload.get("isolation"))?;
        let worktree_mode = parse_worktree_mode(payload.get("worktreeMode"))?;
        let merge_on_success = payload
            .get("mergeOnSuccess")
            .and_then(Value::as_bool)
            .unwrap_or(true);
        let sync_base = payload
            .get("syncBase")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        // The intent branch keeps the name the first job of the intent created; the task label
        // names the task branch and the commit, so two tasks of one build never share a branch.
        let label = payload
            .get("taskLabel")
            .and_then(Value::as_str)
            .map(slug)
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| slug(&offer.stage));
        let (task, work_branch, integration_branch) = match isolation {
            Isolation::Shared => {
                let branch = format!("intentra/{}-{}", slug(&intent_short), slug(&task));
                (task, branch, None)
            }
            Isolation::Task => {
                let integration = format!("intentra/{}-task", slug(&intent_short));
                let branch = format!("{integration}--{label}");
                (label.clone(), branch, Some(integration))
            }
        };
        let prompt = payload
            .get("prompt")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();
        let timeout_seconds = payload
            .get("timeoutSeconds")
            .and_then(Value::as_u64)
            .or_else(|| {
                payload
                    .get("limits")
                    .and_then(|limits| limits.get("timeoutSeconds"))
                    .and_then(Value::as_u64)
            })
            .unwrap_or(DEFAULT_JOB_TIMEOUT_SECONDS);
        let rework = payload
            .get("rework")
            .and_then(Value::as_bool)
            .unwrap_or(false);
        let skills = parse_skill_catalogue(payload.get("skills"))?;
        {
            let mut state = self.state.lock().expect("job lock");
            if state.updating {
                return Err("runner is updating".to_string());
            }
            if state.running.len() + state.reservations.len()
                >= self.config.max_concurrent_jobs as usize
            {
                return Err("runner is busy".to_string());
            }
            if !state.reservations.insert(offer.job_id.clone()) {
                return Err("job is already running".to_string());
            }
        }
        Ok(AcceptedOffer {
            repo,
            workspace: PathBuf::from(workspace),
            task,
            task_label: label,
            task_id,
            intent_short,
            isolation,
            worktree_mode,
            merge_on_success,
            sync_base,
            work_branch,
            integration_branch,
            prompt,
            timeout_seconds,
            rework,
            skills,
            adapter,
        })
    }

    pub fn spawn(self: &Arc<Self>, offer: JobOffer, accepted: AcceptedOffer) {
        let (cancel_tx, cancel_rx) = watch::channel(false);
        {
            let mut state = self.state.lock().expect("job lock");
            state.reservations.remove(&offer.job_id);
            state.running.insert(offer.job_id.clone(), cancel_tx);
        }
        let manager = Arc::clone(self);
        let job_id = offer.job_id.clone();
        tokio::spawn(async move {
            manager.run_job(offer, accepted, cancel_rx).await;
            manager
                .state
                .lock()
                .expect("job lock")
                .running
                .remove(&job_id);
        });
    }

    pub fn release(&self, job_id: &str) {
        self.state
            .lock()
            .expect("job lock")
            .reservations
            .remove(job_id);
    }

    pub fn cancel(&self, job_id: &str) -> bool {
        self.state
            .lock()
            .expect("job lock")
            .running
            .get(job_id)
            .map(|cancel| cancel.send(true).is_ok())
            .unwrap_or(false)
    }

    async fn run_job(
        &self,
        offer: JobOffer,
        accepted: AcceptedOffer,
        mut cancel_rx: watch::Receiver<bool>,
    ) {
        let emit = |message: RunnerMessage| self.mcp.registry.emit(message);
        emit(RunnerMessage::JobStatus(JobStatusMessage {
            job_id: offer.job_id.clone(),
            seq: None,
            status: JobStatus::Running,
            detail: None,
        }));
        if accepted.sync_base
            && let (Isolation::Task, Some(integration)) =
                (accepted.isolation, accepted.integration_branch.as_deref())
            && let Err(error) = self.sync_base(&offer, &accepted, integration).await
        {
            tracing::warn!(job = %offer.job_id, error = %error, "base sync failed");
            emit(RunnerMessage::JobResult(JobResult {
                job_id: offer.job_id.clone(),
                seq: None,
                status: JobResultStatus::Failed,
                result: None,
                error: Some(error),
            }));
            return;
        }
        let created = match (accepted.isolation, accepted.integration_branch.as_deref()) {
            (Isolation::Task, Some(integration)) => {
                accepted.repo.ensure_branch(integration).and_then(|()| {
                    accepted.repo.worktree_add(
                        &offer.job_id,
                        &accepted.work_branch,
                        integration,
                        accepted.worktree_mode,
                    )
                })
            }
            _ => accepted.repo.worktree_add(
                &offer.job_id,
                &accepted.work_branch,
                "HEAD",
                WorktreeMode::Keep,
            ),
        };
        let worktree = match created {
            Ok(worktree) => worktree,
            Err(error) => {
                tracing::warn!(job = %offer.job_id, error = %error, "worktree failed");
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error.to_string()),
                }));
                return;
            }
        };
        let evidence_dir = match verify::evidence_dir(&accepted.repo.root, &offer.job_id) {
            Ok(dir) => dir,
            Err(error) => {
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error.to_string()),
                }));
                return;
            }
        };
        let role = match offer.stage.as_str() {
            "spec_critic" => Some("spec-critic".to_string()),
            "review" => Some("review".to_string()),
            _ => None,
        };
        let tools = JobTools {
            job_id: offer.job_id.clone(),
            worktree: worktree.path.clone(),
            repo_root: accepted.repo.root.clone(),
            evidence_dir,
            role,
            skills: accepted.skills.clone(),
        };
        let token = self.mcp.registry.register(&offer.job_id, tools);
        let spec = JobSpec {
            id: offer.job_id.clone(),
            intent_id: offer.intent_id.clone(),
            stage: offer.stage.clone(),
            prompt: accepted.prompt.clone(),
            context: offer.payload.get("context").cloned().unwrap_or(Value::Null),
            cwd: worktree.path.clone(),
            limits: JobLimits {
                timeout_seconds: accepted.timeout_seconds,
            },
            tools: McpEndpoint {
                socket: self.mcp.endpoint(),
                token,
            },
            model: offer
                .payload
                .get("model")
                .and_then(Value::as_str)
                .map(str::to_string),
            permission: Permission::WorkspaceWrite,
            env: BTreeMap::new(),
            interactive: true,
        };
        let timeout_seconds = accepted
            .timeout_seconds
            .clamp(1, verify::MAX_GATE_TIMEOUT_SECONDS);
        let timeout = std::time::Duration::from_secs(timeout_seconds);
        let outcome = tokio::select! {
            result = tokio::time::timeout(timeout, accepted.adapter.run(spec)) => Some(result),
            _ = cancel_rx.changed() => None,
        };
        let (mut status, result) = match outcome {
            Some(Ok(Ok(result))) => (result.status, Some(result)),
            Some(Ok(Err(error))) => {
                tracing::warn!(job = %offer.job_id, error = %error, "adapter failed");
                (
                    JobResultStatus::Failed,
                    Some(AgentResult {
                        status: JobResultStatus::Failed,
                        summary: Some(error.to_string()),
                        findings: None,
                        verdict: None,
                        study: None,
                        usage: crate::adapter::Usage::default(),
                        links: Vec::new(),
                    }),
                )
            }
            Some(Err(_)) => (
                JobResultStatus::Failed,
                Some(AgentResult {
                    status: JobResultStatus::Failed,
                    summary: Some(format!("job timed out after {}s", accepted.timeout_seconds)),
                    findings: None,
                    verdict: None,
                    study: None,
                    usage: crate::adapter::Usage::default(),
                    links: Vec::new(),
                }),
            ),
            None => {
                accepted.adapter.cancel(&offer.job_id).await;
                (JobResultStatus::Cancelled, None)
            }
        };
        let mut error = if status == JobResultStatus::Failed {
            result.as_ref().and_then(|agent| agent.summary.clone())
        } else {
            None
        };
        let (summary, finish_failed, task_verify_modified) =
            match self.finish_job(&offer, &accepted, &worktree, result).await {
                Ok(outcome) => (outcome.result, false, outcome.task_verify_modified),
                Err(finish) => {
                    status = JobResultStatus::Failed;
                    error = Some(finish.to_string());
                    (None, true, false)
                }
            };
        if task_verify_modified {
            status = JobResultStatus::Failed;
            error = Some(TASK_VERIFY_MODIFIED_WORKTREE.to_string());
        }
        emit(RunnerMessage::JobResult(JobResult {
            job_id: offer.job_id.clone(),
            seq: None,
            status,
            result: summary,
            error,
        }));
        self.mcp.registry.unregister(&offer.job_id);
        self.host.forget(&offer.job_id);
        if !accepted.rework && !finish_failed {
            let _ = accepted.repo.worktree_remove(&worktree);
        }
    }

    async fn finish_job(
        &self,
        offer: &JobOffer,
        accepted: &AcceptedOffer,
        worktree: &Worktree,
        result: Option<AgentResult>,
    ) -> Result<FinishOutcome, GitError> {
        let Some(agent) = result else {
            return Ok(FinishOutcome::default());
        };
        // The agent may commit its own work, so the branch tip, not the result of this call, is
        // what the job produced. A task verify only judges the build's bytes: it must not create a
        // commit and must leave the branch at the build's tip.
        let task_verify = is_task_verify(&offer.payload);
        let task_verify_modified = task_verify && worktree.has_uncommitted_changes()?;
        let diff = worktree.diff_summary(Some(&worktree.base))?;
        let change_description = commit_description(
            agent.summary.as_deref(),
            &offer.stage,
            &accepted.task,
            &accepted.task_label,
            &crate::git::describe_diff(&diff),
        );
        if !task_verify {
            worktree.commit_all(accepted.task_id.as_deref(), &change_description)?;
        }
        let head = worktree.head()?;
        let tree_hash = worktree.tree_hash()?;
        let report = self.mcp.registry.take_report(&offer.job_id);
        let kind = offer.payload.get("kind").and_then(Value::as_str);
        let submitted = report.report.as_ref().filter(|value| value.is_object());
        let effective_status = if task_verify_modified {
            JobResultStatus::Failed
        } else {
            agent.status
        };
        // An isolated job republishes the intent branch with its work merged in; the merge commit
        // is what the centre records as the job's commit. A shared job keeps pushing its own
        // branch, which is the only branch it ever wrote to. An isolated job that must keep its
        // branch, or whose report fails the merge gate, reports its own tip instead, so the
        // centre can rework this task alone.
        let mut merge_resolution: Option<Value> = None;
        let (branch, published, link) =
            match (effective_status, accepted.integration_branch.as_deref()) {
                (JobResultStatus::Succeeded, Some(integration)) => {
                    if !accepted.merge_on_success || !merge_allowed(kind, submitted) {
                        (worktree.branch.clone(), Some(head), None)
                    } else {
                        let lock = self.merge_lock(&accepted.repo.root, integration);
                        let _guard = lock.lock().await;
                        match accepted.repo.integrate_begin(
                            &offer.job_id,
                            integration,
                            &worktree.branch,
                            &accepted.task,
                            accepted.task_id.as_deref(),
                            &change_description,
                        )? {
                            MergeAttempt::Merged { commit } => {
                                let link = match commit {
                                    Some(_) => accepted.repo.push_branch(integration)?,
                                    None => None,
                                };
                                (integration.to_string(), commit, link)
                            }
                            MergeAttempt::Conflict(conflict) => {
                                let resolved = self
                                    .resolve_conflict(offer, accepted, &conflict)
                                    .await
                                    .map_err(|reason| conflict.failure(Some(&reason)))
                                    .and_then(|resolution| {
                                        let description = commit_description(
                                            resolution.summary.as_deref(),
                                            "merge",
                                            &accepted.task,
                                            &accepted.task_label,
                                            &conflict_commit_description(&conflict),
                                        );
                                        let commit = accepted.repo.finish_conflict(
                                            &conflict,
                                            accepted.task_id.as_deref(),
                                            &description,
                                        )?;
                                        let link = match commit {
                                            Some(_) => accepted.repo.push_branch(integration)?,
                                            None => None,
                                        };
                                        merge_resolution = Some(json!({
                                            "conflictFiles": conflict.files.clone(),
                                            "resolved": true,
                                            "summary": resolution.summary,
                                            "usage": resolution.usage,
                                        }));
                                        Ok((integration.to_string(), commit, link))
                                    });
                                match resolved {
                                    Ok(outcome) => outcome,
                                    Err(error) => {
                                        accepted.repo.abort_conflict(&conflict);
                                        return Err(error);
                                    }
                                }
                            }
                        }
                    }
                }
                (JobResultStatus::Succeeded, None) => {
                    let link = worktree.push()?;
                    (worktree.branch.clone(), Some(head), link)
                }
                _ => (worktree.branch.clone(), Some(head), None),
            };
        self.mcp
            .registry
            .emit(RunnerMessage::JobDiffSummary(JobDiffSummary {
                job_id: offer.job_id.clone(),
                seq: None,
                files: diff
                    .entries
                    .iter()
                    .map(|entry| JobDiffEntry {
                        path: entry.path.clone(),
                        status: contract_status(&entry.status).to_string(),
                        additions: entry.additions,
                        deletions: entry.deletions,
                        binary: entry.binary,
                    })
                    .collect(),
            }));
        if let Some(url) = &link {
            self.mcp.registry.emit(RunnerMessage::JobLink(JobLink {
                job_id: offer.job_id.clone(),
                seq: None,
                branch: Some(branch.clone()),
                commit: published.clone(),
                pr_url: Some(url.clone()),
            }));
        }
        let mut result = json!({
            "summary": agent.summary,
            "branch": branch,
            "commit": published,
            "treeHash": tree_hash,
            "diffSummary": diff,
            "link": link,
            "usage": agent.usage,
            "links": agent.links,
            "findings": agent.findings.or(report.findings),
            "verdict": agent.verdict.or(report.verdict),
            "workspace": accepted.workspace.display().to_string(),
        });
        if let Some(study) = agent.study.or(report.study) {
            result["study"] = study;
        }
        if let Some(card) = report.card {
            result["card"] = card;
        }
        if let Some(plan) = report.plan {
            result["plan"] = plan;
        }
        if let Some(report) = report.report {
            result["report"] = report;
        }
        if let Some(resolution) = merge_resolution {
            result["mergeResolution"] = resolution;
        }
        if task_verify_modified {
            result["summary"] = json!(TASK_VERIFY_MODIFIED_WORKTREE);
        }
        Ok(FinishOutcome {
            result: Some(result),
            task_verify_modified,
        })
    }

    /// Bring the integration branch up to the primary checkout's base before a job is cut from it.
    /// The base is merged into the integration branch by the same merge machinery a task merge
    /// uses, so a conflict goes to the merge resolver. A base that integration already contains is
    /// a no-op.
    async fn sync_base(
        &self,
        offer: &JobOffer,
        accepted: &AcceptedOffer,
        integration: &str,
    ) -> Result<(), String> {
        let lock = self.merge_lock(&accepted.repo.root, integration);
        let _guard = lock.lock().await;
        accepted
            .repo
            .ensure_branch(integration)
            .map_err(|error| error.to_string())?;
        let base = accepted.repo.head().map_err(|error| error.to_string())?;
        let base_summary = accepted
            .repo
            .change_summary(&base)
            .map_err(|error| format!("cannot describe the base change: {error}"))?;
        let base_diff = accepted
            .repo
            .change_diff_summary(&base)
            .map_err(|error| format!("cannot describe the base diff: {error}"))?;
        let description = commit_description(
            Some(&base_summary),
            "base",
            &accepted.task,
            &accepted.task_label,
            &base_diff,
        );
        let sync_id = base_sync_job_id(&offer.job_id);
        match accepted
            .repo
            .integrate_begin(
                &sync_id,
                integration,
                &base,
                "base",
                accepted.task_id.as_deref(),
                &description,
            )
            .map_err(|error| format!("cannot sync the base into {integration}: {error}"))?
        {
            MergeAttempt::Merged { commit } => {
                if commit.is_some() {
                    accepted
                        .repo
                        .push_branch(integration)
                        .map_err(|error| error.to_string())?;
                }
                Ok(())
            }
            MergeAttempt::Conflict(conflict) => {
                let resolved = self
                    .resolve_conflict(offer, accepted, &conflict)
                    .await
                    .map_err(|reason| conflict.failure(Some(&reason)).to_string())
                    .and_then(|resolution| {
                        let description = commit_description(
                            resolution.summary.as_deref(),
                            "merge",
                            &accepted.task,
                            &accepted.task_label,
                            &conflict_commit_description(&conflict),
                        );
                        let commit = accepted
                            .repo
                            .finish_conflict(&conflict, accepted.task_id.as_deref(), &description)
                            .map_err(|error| error.to_string())?;
                        if commit.is_some() {
                            accepted
                                .repo
                                .push_branch(integration)
                                .map_err(|error| error.to_string())?;
                        }
                        Ok(())
                    });
                match resolved {
                    Ok(()) => Ok(()),
                    Err(error) => {
                        accepted.repo.abort_conflict(&conflict);
                        Err(format!("cannot sync the base into {integration}: {error}"))
                    }
                }
            }
        }
    }

    async fn resolve_conflict(
        &self,
        offer: &JobOffer,
        accepted: &AcceptedOffer,
        conflict: &MergeConflict,
    ) -> Result<AgentResult, String> {
        let resolution_id = self.merge_resolution_job_id(&offer.job_id);
        let evidence_dir = accepted
            .repo
            .root
            .join(crate::git::INTENTRA_DIR)
            .join("evidence")
            .join(&resolution_id);
        let token = self.mcp.registry.register(
            &resolution_id,
            JobTools {
                job_id: resolution_id.clone(),
                worktree: conflict.path.clone(),
                repo_root: accepted.repo.root.clone(),
                evidence_dir: evidence_dir.clone(),
                role: None,
                skills: accepted.skills.clone(),
            },
        );
        let spec = JobSpec {
            id: resolution_id.clone(),
            intent_id: offer.intent_id.clone(),
            stage: "merge".to_string(),
            prompt: merge_conflict_prompt(conflict),
            context: Value::Null,
            cwd: conflict.path.clone(),
            limits: JobLimits {
                timeout_seconds: MERGE_RESOLUTION_TIMEOUT_SECONDS,
            },
            tools: McpEndpoint {
                socket: self.mcp.endpoint(),
                token,
            },
            model: offer
                .payload
                .get("model")
                .and_then(Value::as_str)
                .map(str::to_string),
            permission: Permission::WorkspaceWrite,
            env: BTreeMap::new(),
            interactive: false,
        };
        let timeout = std::time::Duration::from_secs(MERGE_RESOLUTION_TIMEOUT_SECONDS);
        let outcome = tokio::time::timeout(timeout, accepted.adapter.run(spec)).await;
        let terminal = match outcome {
            Ok(Ok(result)) if result.status == JobResultStatus::Succeeded => Ok(result),
            Ok(Ok(result)) => Err(result
                .summary
                .unwrap_or_else(|| "the merge resolver failed".to_string())),
            Ok(Err(error)) => Err(error.to_string()),
            Err(_) => {
                accepted.adapter.cancel(&resolution_id).await;
                Err(format!(
                    "the merge resolver timed out after {MERGE_RESOLUTION_TIMEOUT_SECONDS}s"
                ))
            }
        };
        self.mcp.registry.unregister(&resolution_id);
        let _ = std::fs::remove_dir_all(&evidence_dir);
        terminal
    }

    fn merge_resolution_job_id(&self, job_id: &str) -> String {
        let mut attempt = 1;
        loop {
            let suffix = if attempt == 1 {
                "-merge".to_string()
            } else {
                format!("-merge{attempt}")
            };
            let base_len = job_id.len().min(64 - suffix.len());
            let candidate = format!("{}{}", &job_id[..base_len], suffix);
            if self.mcp.registry.tools(&candidate).is_none() {
                return candidate;
            }
            attempt += 1;
        }
    }
}

fn base_sync_job_id(job_id: &str) -> String {
    let suffix = "-base";
    let base_len = job_id.len().min(64 - suffix.len());
    format!("{}{}", &job_id[..base_len], suffix)
}

fn commit_description(
    summary: Option<&str>,
    stage: &str,
    task: &str,
    task_label: &str,
    fallback: &str,
) -> String {
    let Some(summary) = summary.map(str::trim).filter(|text| !text.is_empty()) else {
        return fallback.to_string();
    };
    let Some(subject) = crate::git::commit_subject_from(summary) else {
        return fallback.to_string();
    };
    let subject = subject.trim_end_matches(':').trim().to_ascii_lowercase();
    let blocked = [
        stage.trim().to_ascii_lowercase(),
        task.trim().to_ascii_lowercase(),
        task_label.trim().to_ascii_lowercase(),
    ];
    if blocked.contains(&subject) {
        return fallback.to_string();
    }
    summary.to_string()
}

fn conflict_commit_description(conflict: &MergeConflict) -> String {
    match conflict.files.as_slice() {
        [] => "Resolve the merge conflicts".to_string(),
        [file] => format!("Resolve the merge conflict in {file}"),
        files => format!("Resolve the merge conflicts in {}", files.join(", ")),
    }
}

fn merge_conflict_prompt(conflict: &MergeConflict) -> String {
    let files = conflict
        .files
        .iter()
        .map(|file| format!("- {file}"))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "# Resolve a merge conflict\n\nThe runner is merging `{source}` into the integration branch `{integration}` in the current worktree. The merge stopped with conflicts in:\n\n{files}\n\nResolve every conflict in place. The current branch (HEAD) is the integration branch with the work already present there; the incoming side (MERGE_HEAD) is `{source}`. Keep the intent and the behaviour of both sides. Do not take one whole side blindly and do not drop tests or exported behaviour that the other side added. Change only the conflicted files, plus the minimum edits needed in related files to keep the merged code consistent (for example an import or a type update). For a generated file such as a lockfile, resolve it the way the repository generates it when that is possible, and otherwise keep both sides' entries. Remove every conflict marker (`<<<<<<<`, `=======`, `>>>>>>>`).\n\nEdit files in this worktree only. Do not run `git commit`, `git merge`, `git merge --abort`, `git reset` or `git cherry-pick`: the runner stages the resolved files and commits the merge after you finish. Do not ask questions. If a conflict cannot be resolved safely, leave the conflicted files untouched and say why in the summary. When the runtime allows it, run only the narrow tests that cover the merged files, not the full suite.\n\nFinish with a short summary of what you resolved. If this runtime requires final JSON, end with `{{\"summary\":\"...\",\"status\":\"succeeded\"}}`.\n\nMerge: {label}\n",
        source = conflict.task_branch,
        integration = conflict.integration,
        label = conflict.label,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapter::{AdapterCapabilities, AdapterError, AdapterFuture, DetectResult, Usage};
    use crate::adapters::mock::MockAdapter;
    use crate::daemon::{McpServer, Registry};
    use crate::protocol::AdapterInfo;
    use crate::protocol::JobOffer;

    async fn manager_with_adapters(
        max_concurrent_jobs: u32,
        adapters: Vec<Arc<dyn AgentAdapter>>,
    ) -> (tempfile::TempDir, Arc<JobManager>) {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        let registry = Registry::new();
        let host = RunnerHost::new(Arc::clone(&registry));
        let mcp = Arc::new(McpServer::bind(registry).await.unwrap());
        let config = ExecutorConfig {
            roots: vec![root.clone()],
            workspaces: BTreeMap::from([("p".to_string(), root)]),
            max_concurrent_jobs,
        };
        (
            dir,
            JobManager::new(config, AdapterRegistry::new(adapters), mcp, host),
        )
    }

    async fn manager_with(
        adapter: Arc<dyn AgentAdapter>,
        max_concurrent_jobs: u32,
    ) -> (tempfile::TempDir, Arc<JobManager>) {
        manager_with_adapters(max_concurrent_jobs, vec![adapter]).await
    }

    async fn manager(max_concurrent_jobs: u32) -> (tempfile::TempDir, Arc<JobManager>) {
        manager_with(Arc::new(MockAdapter::default()), max_concurrent_jobs).await
    }

    struct ConflictingAdapter {
        resolve: bool,
        specs: Mutex<Vec<(String, bool)>>,
    }

    impl ConflictingAdapter {
        fn new(resolve: bool) -> Self {
            ConflictingAdapter {
                resolve,
                specs: Mutex::new(Vec::new()),
            }
        }
    }

    impl AgentAdapter for ConflictingAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "resolver".to_string(),
                label: "Conflicting test adapter".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async move {
                self.specs
                    .lock()
                    .unwrap()
                    .push((spec.stage.clone(), spec.interactive));
                if spec.stage == "merge" && self.resolve {
                    std::fs::write(spec.cwd.join("README.md"), "task\nsibling\n")
                        .map_err(|error| AdapterError::new("resolver", error.to_string()))?;
                }
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("resolved".to_string()),
                    findings: None,
                    verdict: None,
                    usage: Usage::default(),
                    links: Vec::new(),
                    study: None,
                })
            })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async {})
        }
    }

    struct StallingAdapter {
        cancelled: Arc<std::sync::atomic::AtomicBool>,
    }

    impl AgentAdapter for StallingAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "stalling".to_string(),
                label: "Stalling test adapter".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            _spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async { std::future::pending::<Result<AgentResult, AdapterError>>().await })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async move {
                self.cancelled
                    .store(true, std::sync::atomic::Ordering::SeqCst);
            })
        }
    }

    struct WritingAdapter {
        files: Vec<(String, String)>,
        summary: Option<String>,
    }

    impl WritingAdapter {
        fn new(files: &[(&str, &str)]) -> Self {
            WritingAdapter {
                files: files
                    .iter()
                    .map(|(path, contents)| (path.to_string(), contents.to_string()))
                    .collect(),
                summary: None,
            }
        }

        fn with_summary(mut self, summary: &str) -> Self {
            self.summary = Some(summary.to_string());
            self
        }
    }

    impl AgentAdapter for WritingAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "writer".to_string(),
                label: "Writing test adapter".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async move {
                for (path, contents) in &self.files {
                    let target = spec.cwd.join(path);
                    if let Some(parent) = target.parent() {
                        std::fs::create_dir_all(parent)
                            .map_err(|error| AdapterError::new("writer", error.to_string()))?;
                    }
                    std::fs::write(&target, contents)
                        .map_err(|error| AdapterError::new("writer", error.to_string()))?;
                }
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some(
                        self.summary
                            .clone()
                            .unwrap_or_else(|| "wrote test files".to_string()),
                    ),
                    findings: None,
                    verdict: None,
                    usage: Usage::default(),
                    links: Vec::new(),
                    study: None,
                })
            })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async {})
        }
    }

    struct ProbeAdapter {
        file: String,
        seen: Mutex<Option<bool>>,
    }

    impl ProbeAdapter {
        fn new(file: &str) -> Self {
            ProbeAdapter {
                file: file.to_string(),
                seen: Mutex::new(None),
            }
        }

        fn seen(&self) -> Option<bool> {
            *self.seen.lock().unwrap()
        }
    }

    impl AgentAdapter for ProbeAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "probe".to_string(),
                label: "Probing test adapter".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async move {
                let seen = spec.cwd.join(&self.file).is_file();
                *self.seen.lock().unwrap() = Some(seen);
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some(format!("probe file seen: {seen}")),
                    findings: None,
                    verdict: None,
                    usage: Usage::default(),
                    links: Vec::new(),
                    study: None,
                })
            })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async {})
        }
    }

    fn offer(job_id: &str, runtime: &str, payload: Value, lease: &str) -> JobOffer {
        JobOffer {
            job_id: job_id.to_string(),
            intent_id: "intent-1".to_string(),
            stage: "build".to_string(),
            runtime: runtime.to_string(),
            payload,
            lease_until: lease.to_string(),
        }
    }

    fn lease() -> String {
        "2099-01-01T00:00:00.000Z".to_string()
    }

    #[tokio::test]
    async fn a_clean_workspace_is_accepted() {
        let (_dir, jobs) = manager(2).await;
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p", "task": "Add Runner!", "intentShort": "Intent One"}),
                &lease(),
            ))
            .unwrap();
        assert_eq!(accepted.task, "add-runner");
        assert_eq!(accepted.intent_short, "intent-one");
    }

    #[tokio::test]
    async fn a_dirty_tree_does_not_block_a_job() {
        let (dir, jobs) = manager(2).await;
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join("README.md"), "local change\n").unwrap();
        let offer = offer("job-1", "mock", json!({"projectKey": "p"}), &lease());
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            std::fs::read_to_string(root.join("README.md")).unwrap(),
            "local change\n",
            "the main checkout's change must stay untouched"
        );
        assert_eq!(
            git_output(&root, &["show", "intentra/intent-1-task:README.md"]),
            "hello\n",
            "the job branch must be cut from HEAD, not from the main checkout"
        );
    }

    #[tokio::test]
    async fn a_workspace_with_untracked_files_is_accepted() {
        let (dir, jobs) = manager(2).await;
        std::fs::write(dir.path().join("scratch.txt"), "notes\n").unwrap();
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap();
        // Canonicalize both sides: `Repo::open` stores the path with the Windows verbatim
        // prefix stripped, while `Path::canonicalize` adds it back on Windows.
        assert_eq!(
            accepted.repo.root.canonicalize().unwrap(),
            dir.path().canonicalize().unwrap()
        );
    }

    #[tokio::test]
    async fn a_workspace_outside_the_allowlist_is_declined() {
        let (_dir, jobs) = manager(2).await;
        let outside = tempfile::tempdir().unwrap();
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"workspace": outside.path().display().to_string()}),
                &lease(),
            ))
            .unwrap_err();
        assert!(error.contains("allowlist"), "{error}");
    }

    #[tokio::test]
    async fn a_missing_adapter_is_declined() {
        let (_dir, jobs) = manager(2).await;
        let error = jobs
            .accept(&offer("job-1", "dsh", json!({"projectKey": "p"}), &lease()))
            .unwrap_err();
        assert!(error.contains("no adapter"), "{error}");
    }

    #[tokio::test]
    async fn an_expired_lease_is_declined() {
        let (_dir, jobs) = manager(2).await;
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                "2000-01-01T00:00:00.000Z",
            ))
            .unwrap_err();
        assert!(error.contains("lease"), "{error}");
    }

    #[tokio::test]
    async fn unsafe_job_ids_are_declined() {
        let (_dir, jobs) = manager(2).await;
        let error = jobs
            .accept(&offer(
                "../escape",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap_err();
        assert!(error.contains("invalid job id"), "{error}");
    }

    #[tokio::test]
    async fn capacity_is_enforced() {
        let (_dir, jobs) = manager(1).await;
        let (cancel, _cancel_rx) = watch::channel(false);
        jobs.state
            .lock()
            .expect("job lock")
            .running
            .insert("job-0".to_string(), cancel);
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap_err();
        assert!(error.contains("busy"), "{error}");
    }

    #[tokio::test]
    async fn update_gate_is_closed_while_a_job_runs() {
        let (_dir, jobs) = manager(2).await;
        let (cancel, _cancel_rx) = watch::channel(false);
        jobs.state
            .lock()
            .expect("job lock")
            .running
            .insert("job-0".to_string(), cancel);
        assert!(!jobs.begin_update());
        jobs.state.lock().expect("job lock").running.clear();
        assert!(jobs.begin_update());
        jobs.end_update();
    }

    #[tokio::test]
    async fn update_gate_waits_for_an_accepted_offer() {
        let (_dir, jobs) = manager(2).await;
        let offer = offer("job-1", "mock", json!({"projectKey": "p"}), &lease());
        let _accepted = jobs.accept(&offer).unwrap();
        assert!(!jobs.begin_update());
        jobs.release("job-1");
        assert!(jobs.begin_update());
        jobs.end_update();
    }

    #[tokio::test]
    async fn offers_are_declined_while_updating() {
        let (_dir, jobs) = manager(2).await;
        assert!(jobs.begin_update());
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap_err();
        assert_eq!(error, "runner is updating");
    }

    #[tokio::test]
    async fn a_failed_commit_fails_the_job_and_keeps_its_worktree() {
        let (_dir, jobs) = manager(2).await;
        let offer = offer(
            "job-1",
            "mock",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        crate::git::tests_support::run(&accepted.repo.root, &["config", "user.name", ""]);
        let (sender, mut receiver) = tokio::sync::mpsc::channel(64);
        jobs.mcp.registry.set_outbox(sender);
        let (_cancel_tx, cancel_rx) = watch::channel(false);
        jobs.run_job(offer, accepted.clone(), cancel_rx).await;

        let mut messages = Vec::new();
        while let Ok(message) = receiver.try_recv() {
            messages.push(serde_json::to_value(message).unwrap());
        }
        let statuses: Vec<&str> = messages
            .iter()
            .filter(|message| message["type"] == "job.status")
            .filter_map(|message| message["status"].as_str())
            .collect();
        assert!(!statuses.contains(&"succeeded"), "{statuses:?}");
        let result = messages
            .iter()
            .find(|message| message["type"] == "job.result")
            .unwrap();
        assert_eq!(result["status"], "failed");
        assert!(result["result"].is_null());
        assert!(
            result["error"]
                .as_str()
                .unwrap_or_default()
                .contains("git commit -q")
        );
        let worktree = accepted
            .repo
            .root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-1");
        assert!(
            worktree.join("agent-output.txt").is_file(),
            "the agent's work was deleted"
        );
    }

    fn git_output(root: &std::path::Path, args: &[&str]) -> String {
        let output = std::process::Command::new("git")
            .args(args)
            .current_dir(root)
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "git {args:?} failed: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        String::from_utf8_lossy(&output.stdout).to_string()
    }

    fn messages_of(receiver: &mut tokio::sync::mpsc::Receiver<RunnerMessage>) -> Vec<Value> {
        let mut messages = Vec::new();
        while let Ok(message) = receiver.try_recv() {
            messages.push(serde_json::to_value(message).unwrap());
        }
        messages
    }

    async fn run_accepted(
        jobs: &Arc<JobManager>,
        offer: JobOffer,
        accepted: AcceptedOffer,
    ) -> Vec<Value> {
        let (sender, mut receiver) = tokio::sync::mpsc::channel(64);
        jobs.mcp.registry.set_outbox(sender);
        let (_cancel_tx, cancel_rx) = watch::channel(false);
        jobs.run_job(offer, accepted, cancel_rx).await;
        messages_of(&mut receiver)
    }

    /// Store the report the adapter would submit through the MCP `submit_report` tool.
    fn submit_report(jobs: &Arc<JobManager>, job_id: &str, report: Value) {
        jobs.mcp
            .registry
            .update_report(job_id, |entry| entry.report = Some(report));
    }

    fn job_result(messages: &[Value]) -> &Value {
        messages
            .iter()
            .find(|message| message["type"] == "job.result")
            .expect("the job emitted no result")
    }

    fn tree_files(root: &std::path::Path, branch: &str) -> String {
        git_output(root, &["ls-tree", "--name-only", branch])
    }

    fn head_of(root: &std::path::Path, reference: &str) -> String {
        git_output(root, &["rev-parse", reference])
            .trim()
            .to_string()
    }

    /// Put a task commit on its branch, then advance the integration branch with a sibling task
    /// that edits the same file, so merging the task branch conflicts.
    fn conflicting_task(root: &std::path::Path) -> (Repo, String, String, String) {
        let roots = vec![root.to_path_buf()];
        let repo = Repo::open(root, &roots).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        let task_branch = "intentra/intent-1-task--api".to_string();
        repo.ensure_branch(&integration).unwrap();
        let build = repo
            .worktree_add("job-build", &task_branch, &integration, WorktreeMode::Fresh)
            .unwrap();
        std::fs::write(build.path.join("README.md"), "task\n").unwrap();
        build
            .commit_all(None, "Add the API build")
            .unwrap()
            .unwrap();
        repo.worktree_remove(&build).unwrap();
        let sibling = repo
            .worktree_add(
                "job-sibling",
                "intentra/intent-1-task--web",
                &integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(sibling.path.join("README.md"), "sibling\n").unwrap();
        sibling
            .commit_all(None, "Add the sibling change")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-sibling",
            &integration,
            &sibling.branch,
            "sibling",
            None,
            "Add the sibling change",
        )
        .unwrap();
        repo.worktree_remove(&sibling).unwrap();
        let sibling_head = head_of(root, &integration);
        (repo, integration, task_branch, sibling_head)
    }

    fn conflict_verify_offer() -> JobOffer {
        let mut offer = offer(
            "job-1",
            "resolver",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "taskId": "task-12",
                "kind": "verify",
                "worktreeMode": "resume",
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        offer
    }

    /// Put a task commit on the integration branch that edits README, then advance the primary
    /// checkout's base with a conflicting README, so syncing the base into the integration branch
    /// conflicts.
    fn base_sync_conflict(root: &std::path::Path) -> (Repo, String) {
        let repo = Repo::open(root, &[root.to_path_buf()]).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        let task = repo
            .worktree_add(
                "job-task",
                "intentra/intent-1-task--api",
                &integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(task.path.join("README.md"), "task\n").unwrap();
        task.commit_all(None, "Add the task build")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-task",
            &integration,
            &task.branch,
            "task-build",
            None,
            "Add the task build",
        )
        .unwrap();
        repo.worktree_remove(&task).unwrap();
        std::fs::write(root.join("README.md"), "base\n").unwrap();
        crate::git::tests_support::run(root, &["add", "README.md"]);
        crate::git::tests_support::run(root, &["commit", "-q", "-m", "base advance"]);
        (repo, integration)
    }

    fn task_verify_offer(job_id: &str, runtime: &str) -> JobOffer {
        let mut offer = offer(
            job_id,
            runtime,
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "taskId": "api",
                "kind": "verify",
                "worktreeMode": "resume",
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        offer
    }

    /// Create the integration branch and an unmerged build commit on the task branch, as the build
    /// stage leaves it before a resumed task verify.
    fn task_build_branch(root: &std::path::Path) -> (String, String) {
        let repo = Repo::open(root, &[root.to_path_buf()]).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        let build = repo
            .worktree_add(
                "job-build",
                "intentra/intent-1-task--api",
                &integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(build.path.join("README.md"), "build\n").unwrap();
        let build_commit = build
            .commit_all(None, "Add the API build")
            .unwrap()
            .unwrap();
        repo.worktree_remove(&build).unwrap();
        (integration, build_commit)
    }

    async fn ready_task_verify(
        adapter: Arc<dyn AgentAdapter>,
        max_concurrent_jobs: u32,
    ) -> (
        tempfile::TempDir,
        Arc<JobManager>,
        std::path::PathBuf,
        String,
        String,
    ) {
        let (dir, jobs) = manager_with(adapter, max_concurrent_jobs).await;
        let root = dir.path().canonicalize().unwrap();
        let (integration, build_commit) = task_build_branch(&root);
        (dir, jobs, root, integration, build_commit)
    }

    #[tokio::test]
    async fn an_isolated_job_merges_its_branch_into_the_intent_branch() {
        let (_dir, jobs) = manager(2).await;
        let offer = offer(
            "job-1",
            "mock",
            json!({"projectKey": "p", "isolation": "task", "taskLabel": "api"}),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.isolation, Isolation::Task);
        assert_eq!(accepted.worktree_mode, WorktreeMode::Fresh);
        assert!(accepted.merge_on_success);
        assert_eq!(accepted.work_branch, "intentra/intent-1-task--api");
        assert_eq!(
            accepted.integration_branch.as_deref(),
            Some("intentra/intent-1-task")
        );
        let (sender, mut receiver) = tokio::sync::mpsc::channel(64);
        jobs.mcp.registry.set_outbox(sender);
        let (_cancel_tx, cancel_rx) = watch::channel(false);
        jobs.run_job(offer, accepted.clone(), cancel_rx).await;

        let messages = messages_of(&mut receiver);
        let result = messages
            .iter()
            .find(|message| message["type"] == "job.result")
            .unwrap();
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task");
        assert!(result["result"]["commit"].as_str().is_some(), "{result}");

        let merged = git_output(
            &accepted.repo.root,
            &["show", "intentra/intent-1-task:agent-output.txt"],
        );
        assert!(merged.contains("intent-1"), "{merged}");
        let listed = git_output(&accepted.repo.root, &["worktree", "list"]);
        assert!(!listed.contains("job-1"), "the job worktree was kept");
    }

    #[tokio::test]
    async fn merge_on_success_false_keeps_the_task_branch_and_leaves_the_integration_branch_alone()
    {
        let (_dir, jobs) = manager(2).await;
        let offer = offer(
            "job-1",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "mergeOnSuccess": false,
            }),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        assert!(!accepted.merge_on_success);
        let root = accepted.repo.root.clone();
        let integration = accepted.integration_branch.clone().unwrap();
        let main_head = head_of(&root, "HEAD");
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task--api");
        let commit = result["result"]["commit"]
            .as_str()
            .expect("the result names no task commit");
        assert_eq!(commit, head_of(&root, "intentra/intent-1-task--api"));
        assert!(result["result"]["link"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            main_head,
            "the integration branch moved"
        );
        assert!(
            !tree_files(&root, &integration).contains("agent-output.txt"),
            "the task work reached the integration branch"
        );
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("job-1"), "the job worktree was kept");
    }

    #[tokio::test]
    async fn verify_reports_with_failures_are_not_merged() {
        let cases = [
            (
                "failing gate",
                json!({
                    "gates": [{"criterion": "tests", "status": "fail"}],
                    "claims": [],
                    "dodRows": [],
                }),
            ),
            (
                "contradicted claim",
                json!({
                    "gates": [{"criterion": "tests", "status": "pass"}],
                    "claims": [{"statement": "the parser rejects it", "status": "contradicted"}],
                    "dodRows": [],
                }),
            ),
            (
                "failing DoD row",
                json!({
                    "gates": [],
                    "claims": [],
                    "dodRows": [{"dodRowId": "d1", "status": "fail"}],
                }),
            ),
        ];
        for (name, report) in cases {
            let (_dir, jobs) = manager(2).await;
            let mut offer = offer(
                "job-1",
                "mock",
                json!({
                    "projectKey": "p",
                    "isolation": "task",
                    "taskLabel": "api",
                    "kind": "verify",
                }),
                &lease(),
            );
            offer.stage = "verify".to_string();
            let accepted = jobs.accept(&offer).unwrap();
            let root = accepted.repo.root.clone();
            let main_head = head_of(&root, "HEAD");
            submit_report(&jobs, "job-1", report.clone());
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "succeeded", "{name}: {result}");
            assert_eq!(
                result["result"]["branch"], "intentra/intent-1-task--api",
                "{name}: {result}"
            );
            assert_eq!(
                head_of(&root, "intentra/intent-1-task"),
                main_head,
                "{name}: the failing report was merged"
            );
            assert!(
                !tree_files(&root, "intentra/intent-1-task").contains("agent-output.txt"),
                "{name}: the failing report was merged"
            );
            assert_eq!(result["result"]["report"], report, "{name}: {result}");
        }
    }

    #[tokio::test]
    async fn a_passing_verify_report_is_merged_into_the_integration_branch() {
        let (_dir, jobs) = manager(2).await;
        let mut offer = offer(
            "job-1",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        let root = accepted.repo.root.clone();
        submit_report(
            &jobs,
            "job-1",
            json!({
                "gates": [{"criterion": "tests", "status": "pass"}],
                "claims": [{"statement": "the suite passes", "status": "fresh"}],
                "dodRows": [{"dodRowId": "d1", "status": "pass"}],
            }),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task");
        assert_eq!(
            result["result"]["commit"].as_str().unwrap(),
            head_of(&root, "intentra/intent-1-task"),
            "the result must name the merge commit"
        );
        let merged = git_output(&root, &["show", "intentra/intent-1-task:agent-output.txt"]);
        assert!(merged.contains("intent-1"), "{merged}");
    }

    #[tokio::test]
    async fn a_verify_job_without_a_report_is_not_merged() {
        let (_dir, jobs) = manager(2).await;
        let mut offer = offer(
            "job-1",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        let root = accepted.repo.root.clone();
        let main_head = head_of(&root, "HEAD");
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task--api");
        assert!(result["result"]["report"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, "intentra/intent-1-task"),
            main_head,
            "the integration branch moved without a report"
        );
        assert!(!tree_files(&root, "intentra/intent-1-task").contains("agent-output.txt"));
    }

    #[test]
    fn the_merge_conflict_prompt_names_the_incoming_side_and_keeps_both_sides() {
        let conflict = MergeConflict {
            path: PathBuf::from("/tmp/merge-job-1-base"),
            integration: "intentra/intent-1-task".to_string(),
            task_branch: "intentra/intent-1-task--api".to_string(),
            label: "api".to_string(),
            before: "before".to_string(),
            files: vec!["README.md".to_string()],
            message: String::new(),
        };
        let prompt = merge_conflict_prompt(&conflict);
        assert!(prompt.contains("`intentra/intent-1-task--api`"), "{prompt}");
        assert!(prompt.contains("`intentra/intent-1-task`"), "{prompt}");
        assert!(!prompt.contains("task branch"), "{prompt}");
        assert!(
            prompt.contains("Keep the intent and the behaviour of both sides"),
            "{prompt}"
        );
        let base_sync = MergeConflict {
            task_branch: "0123456789abcdef".to_string(),
            label: "base".to_string(),
            ..conflict
        };
        let prompt = merge_conflict_prompt(&base_sync);
        assert!(prompt.contains("`0123456789abcdef`"), "{prompt}");
        assert!(!prompt.contains("task branch"), "{prompt}");
    }

    #[tokio::test]
    async fn a_sync_base_job_starts_from_the_newer_base_commit() {
        let adapter = Arc::new(ProbeAdapter::new("base.txt"));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let remote = tempfile::tempdir().unwrap();
        crate::git::tests_support::run(remote.path(), &["init", "--bare", "-q"]);
        let remote_path = remote.path().display().to_string();
        crate::git::tests_support::run(&root, &["remote", "add", "origin", &remote_path]);
        let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        std::fs::write(root.join("base.txt"), "base\n").unwrap();
        crate::git::tests_support::run(&root, &["add", "base.txt"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "base advance"]);
        let base_head = head_of(&root, "HEAD");

        let mut offer = offer(
            "job-1",
            "probe",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
                "mergeOnSuccess": false,
                "syncBase": true,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        assert!(accepted.sync_base);
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            adapter.seen(),
            Some(true),
            "the job worktree was cut before the base sync"
        );
        assert!(tree_files(&root, &integration).contains("base.txt"));
        git_output(
            &root,
            &["merge-base", "--is-ancestor", &base_head, &integration],
        );
        let integration_head = head_of(&root, &integration);
        assert_eq!(
            git_output(
                remote.path(),
                &["rev-parse", &format!("refs/heads/{integration}")]
            )
            .trim(),
            integration_head,
            "the base sync must push the integration branch"
        );
    }

    #[tokio::test]
    async fn a_job_commit_uses_the_task_id_and_agent_summary() {
        let (_dir, jobs) = manager(2).await;
        let offer = offer(
            "job-1",
            "mock",
            json!({"projectKey": "p", "task": "api", "taskId": "task-42"}),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.task_id.as_deref(), Some("task-42"));
        let root = accepted.repo.root.clone();
        let branch = accepted.work_branch.clone();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = git_output(&root, &["log", "-1", "--format=%B", &branch]);
        assert_eq!(
            message.lines().next(),
            Some("task-42: mock agent completed"),
            "{message}"
        );
        assert_eq!(
            message.trim_end().lines().last(),
            Some(crate::git::COMMIT_TRAILER)
        );
    }

    #[tokio::test]
    async fn a_job_commit_without_a_task_id_omits_the_prefix() {
        for task_id in [None, Some(""), Some("   ")] {
            let (_dir, jobs) = manager(2).await;
            let mut payload = json!({"projectKey": "p", "task": "api"});
            if let Some(task_id) = task_id {
                payload["taskId"] = json!(task_id);
            }
            let offer = offer("job-1", "mock", payload, &lease());
            let accepted = jobs.accept(&offer).unwrap();
            assert_eq!(accepted.task_id, None);
            let root = accepted.repo.root.clone();
            let branch = accepted.work_branch.clone();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "succeeded", "{result}");
            let message = git_output(&root, &["log", "-1", "--format=%B", &branch]);
            assert_eq!(
                message.lines().next(),
                Some("mock agent completed"),
                "{message}"
            );
            assert_eq!(
                message.trim_end().lines().last(),
                Some(crate::git::COMMIT_TRAILER)
            );
        }
    }

    #[tokio::test]
    async fn a_legacy_stage_summary_falls_back_to_the_changed_file_description() {
        for summary in [
            format!("{} verify", concat!("intent", "ra:")),
            "verify".to_string(),
            "api".to_string(),
        ] {
            let adapter: Arc<dyn AgentAdapter> =
                Arc::new(WritingAdapter::new(&[("api.txt", "api\n")]).with_summary(&summary));
            let (_dir, jobs) = manager_with(adapter, 2).await;
            let offer = offer(
                "job-1",
                "writer",
                json!({"projectKey": "p", "task": "api", "taskId": "task-11"}),
                &lease(),
            );
            let accepted = jobs.accept(&offer).unwrap();
            let root = accepted.repo.root.clone();
            let branch = accepted.work_branch.clone();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "succeeded", "{result}");
            let message = git_output(&root, &["log", "-1", "--format=%B", &branch]);
            assert_eq!(
                message.lines().next(),
                Some("task-11: Add api.txt"),
                "{message}"
            );
            assert_eq!(
                message.trim_end().lines().last(),
                Some(crate::git::COMMIT_TRAILER)
            );
            assert!(!message.contains(concat!("intent", "ra:")), "{message}");
        }
    }

    #[tokio::test]
    async fn a_clean_task_merge_uses_the_task_id_and_change_summary() {
        let adapter: Arc<dyn AgentAdapter> = Arc::new(
            WritingAdapter::new(&[("api.txt", "api\n")]).with_summary("Add the API route"),
        );
        let (_dir, jobs) = manager_with(adapter, 2).await;
        let offer = offer(
            "job-1",
            "writer",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "taskId": "task-8",
            }),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        let root = accepted.repo.root.clone();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = git_output(
            &root,
            &["log", "-1", "--format=%B", "intentra/intent-1-task"],
        );
        assert_eq!(
            message.lines().next(),
            Some("task-8: Add the API route"),
            "{message}"
        );
        assert_eq!(
            message.trim_end().lines().last(),
            Some(crate::git::COMMIT_TRAILER)
        );
        assert!(!message.contains("merge api"), "{message}");
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
    }

    #[tokio::test]
    async fn a_base_sync_commit_uses_the_task_id_and_base_change_summary() {
        let cases: [(Option<&str>, &str, &str); 6] = [
            (
                Some("task-9"),
                "Add the base schema",
                "task-9: Add the base schema",
            ),
            (None, "Add the base schema", "Add the base schema"),
            (Some(""), "Add the base schema", "Add the base schema"),
            (Some("   "), "Add the base schema", "Add the base schema"),
            (Some("task-9"), "api", "task-9: Add base.txt"),
            (None, "api", "Add base.txt"),
        ];
        for (task_id, base_message, expected) in cases {
            let (dir, jobs) = manager(2).await;
            let root = dir.path().canonicalize().unwrap();
            let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
            let integration = "intentra/intent-1-task";
            repo.ensure_branch(integration).unwrap();
            std::fs::write(root.join("base.txt"), "base\n").unwrap();
            crate::git::tests_support::run(&root, &["add", "base.txt"]);
            crate::git::tests_support::run(&root, &["commit", "-q", "-m", base_message]);
            let mut payload = json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "build",
                "mergeOnSuccess": false,
                "syncBase": true,
            });
            if let Some(task_id) = task_id {
                payload["taskId"] = json!(task_id);
            }
            let mut offer = offer("job-1", "mock", payload, &lease());
            offer.stage = "verify".to_string();
            let accepted = jobs.accept(&offer).unwrap();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "succeeded", "{result}");
            let message = git_output(&root, &["log", "-1", "--format=%B", integration]);
            assert_eq!(
                message.lines().next(),
                Some(expected),
                "{base_message}: {message}"
            );
            assert_eq!(
                message.trim_end().lines().last(),
                Some(crate::git::COMMIT_TRAILER)
            );
            assert!(!message.contains("merge base"), "{message}");
            assert!(!message.contains(concat!("intent", "ra:")), "{message}");
        }
    }

    #[tokio::test]
    async fn a_job_without_sync_base_does_not_merge_the_newer_base() {
        let adapter = Arc::new(ProbeAdapter::new("base.txt"));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        std::fs::write(root.join("base.txt"), "base\n").unwrap();
        crate::git::tests_support::run(&root, &["add", "base.txt"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "base advance"]);
        let mut offer = offer(
            "job-1",
            "probe",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
                "mergeOnSuccess": false,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        assert!(!accepted.sync_base);
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            adapter.seen(),
            Some(false),
            "the job saw a base it never synced"
        );
        assert!(!tree_files(&root, &integration).contains("base.txt"));
    }

    #[tokio::test]
    async fn a_base_sync_conflict_is_resolved_before_the_job_runs() {
        let concrete = Arc::new(ConflictingAdapter::new(true));
        let adapter: Arc<dyn AgentAdapter> = concrete.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let (_repo, integration) = base_sync_conflict(&root);
        let base_head = head_of(&root, "HEAD");
        let mut offer = offer(
            "job-1",
            "resolver",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "taskId": "task-13",
                "kind": "verify",
                "worktreeMode": "resume",
                "syncBase": true,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        assert!(accepted.sync_base);
        submit_report(
            &jobs,
            "job-1",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            git_output(&root, &["show", &format!("{integration}:README.md")]),
            "task\nsibling\n"
        );
        let message = git_output(&root, &["log", "-1", "--format=%B", &integration]);
        assert_eq!(
            message.lines().next(),
            Some("task-13: resolved"),
            "{message}"
        );
        assert_eq!(
            message.trim_end().lines().last(),
            Some(crate::git::COMMIT_TRAILER)
        );
        assert!(!message.contains("# Conflicts:"), "{message}");
        assert!(!message.contains("<<<<<<<"), "{message}");
        git_output(
            &root,
            &["merge-base", "--is-ancestor", &base_head, &integration],
        );
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("merge-job-1-base"), "{listed}");
        let calls = concrete.specs.lock().unwrap().clone();
        assert_eq!(
            calls,
            vec![("merge".to_string(), false), ("verify".to_string(), true)]
        );
    }

    #[tokio::test]
    async fn an_unresolved_base_sync_conflict_fails_without_creating_a_worktree() {
        let concrete = Arc::new(ConflictingAdapter::new(false));
        let adapter: Arc<dyn AgentAdapter> = concrete.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let (_repo, integration) = base_sync_conflict(&root);
        let base_head = head_of(&root, "HEAD");
        let integration_head = head_of(&root, &integration);
        let task_head = head_of(&root, "intentra/intent-1-task--api");
        let mut offer = offer(
            "job-1",
            "resolver",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
                "worktreeMode": "resume",
                "syncBase": true,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        let error = result["error"].as_str().unwrap_or_default();
        assert!(error.contains("cannot sync the base into"), "{error}");
        assert!(
            error.contains("conflict markers remain in README.md"),
            "{error}"
        );
        assert_eq!(head_of(&root, &integration), integration_head);
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), task_head);
        assert_eq!(head_of(&root, "HEAD"), base_head);
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("merge-job-1-base"), "{listed}");
        assert!(!listed.contains("job-1"), "{listed}");
        let calls = concrete.specs.lock().unwrap().clone();
        assert_eq!(calls, vec![("merge".to_string(), false)]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_stalled_base_sync_resolver_times_out_after_1800_seconds() {
        let cancelled = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let adapter: Arc<dyn AgentAdapter> = Arc::new(StallingAdapter {
            cancelled: Arc::clone(&cancelled),
        });
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let (_repo, integration) = base_sync_conflict(&root);
        let integration_head = head_of(&root, &integration);
        let task_head = head_of(&root, "intentra/intent-1-task--api");
        let base_head = head_of(&root, "HEAD");
        let mut offer = offer(
            "job-1",
            "stalling",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
                "worktreeMode": "resume",
                "syncBase": true,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        let error = result["error"].as_str().unwrap_or_default();
        assert!(
            error.contains("the merge resolver timed out after 1800s"),
            "{error}"
        );
        assert!(error.contains("conflicted files: README.md"), "{error}");
        assert!(
            cancelled.load(std::sync::atomic::Ordering::SeqCst),
            "the runner must cancel the resolver session on timeout"
        );
        assert_eq!(head_of(&root, &integration), integration_head);
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), task_head);
        assert_eq!(head_of(&root, "HEAD"), base_head);
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("merge-job-1-base"), "{listed}");
        assert!(!listed.contains("job-1"), "{listed}");
    }

    #[tokio::test]
    async fn a_base_sync_is_a_no_op_when_integration_already_contains_the_base() {
        let (dir, jobs) = manager(2).await;
        let root = dir.path().canonicalize().unwrap();
        let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        let task = repo
            .worktree_add(
                "job-task",
                "intentra/intent-1-task--api",
                &integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(task.path.join("task.txt"), "task\n").unwrap();
        task.commit_all(None, "Add the task build")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-task",
            &integration,
            &task.branch,
            "task-build",
            None,
            "Add the task build",
        )
        .unwrap();
        repo.worktree_remove(&task).unwrap();
        let integration_head = head_of(&root, &integration);
        let base_head = head_of(&root, "HEAD");
        let offer = offer(
            "job-1",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "mergeOnSuccess": false,
                "syncBase": true,
            }),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        assert!(accepted.sync_base);
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "the no-op base sync moved the integration branch"
        );
        assert_eq!(head_of(&root, "HEAD"), base_head);
    }

    #[tokio::test]
    async fn a_task_verify_that_modifies_a_tracked_file_fails_and_keeps_the_build_tip() {
        let adapter: Arc<dyn AgentAdapter> =
            Arc::new(WritingAdapter::new(&[("README.md", "verify\n")]));
        let (_dir, jobs, root, integration, build_commit) = ready_task_verify(adapter, 2).await;
        let integration_head = head_of(&root, &integration);
        let offer = task_verify_offer("job-verify", "writer");
        let accepted = jobs.accept(&offer).unwrap();
        let report = json!({
            "gates": [{"criterion": "tests", "status": "pass"}],
            "claims": [],
            "dodRows": [],
        });
        submit_report(&jobs, "job-verify", report.clone());
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(result["error"], TASK_VERIFY_MODIFIED_WORKTREE);
        assert_eq!(result["result"]["summary"], TASK_VERIFY_MODIFIED_WORKTREE);
        assert_eq!(
            result["result"]["report"], report,
            "the centre must still receive the report"
        );
        assert_eq!(
            head_of(&root, "intentra/intent-1-task--api"),
            build_commit,
            "the task verify moved the branch"
        );
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "the task verify merged its branch"
        );
    }

    #[tokio::test]
    async fn a_task_verify_that_adds_an_untracked_file_fails_and_keeps_the_build_tip() {
        let adapter: Arc<dyn AgentAdapter> =
            Arc::new(WritingAdapter::new(&[("scratch.txt", "notes\n")]));
        let (_dir, jobs, root, integration, build_commit) = ready_task_verify(adapter, 2).await;
        let integration_head = head_of(&root, &integration);
        let offer = task_verify_offer("job-verify", "writer");
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-verify",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(result["error"], TASK_VERIFY_MODIFIED_WORKTREE);
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), build_commit);
        assert_eq!(head_of(&root, &integration), integration_head);
    }

    #[tokio::test]
    async fn a_clean_task_verify_succeeds_and_merges_the_build_branch() {
        let adapter: Arc<dyn AgentAdapter> = Arc::new(WritingAdapter::new(&[]));
        let (_dir, jobs, root, integration, build_commit) = ready_task_verify(adapter, 2).await;
        let offer = task_verify_offer("job-verify", "writer");
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-verify",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], integration.as_str());
        assert_eq!(
            git_output(&root, &["show", &format!("{integration}:README.md")]),
            "build\n"
        );
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), build_commit);
    }

    #[tokio::test]
    async fn an_ignored_file_does_not_make_a_task_verify_fail() {
        let adapter: Arc<dyn AgentAdapter> =
            Arc::new(WritingAdapter::new(&[("ignored.log", "noise\n")]));
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join(".gitignore"), "ignored.log\n").unwrap();
        crate::git::tests_support::run(&root, &["add", ".gitignore"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "ignore logs"]);
        let (integration, build_commit) = task_build_branch(&root);
        let offer = task_verify_offer("job-verify", "writer");
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-verify",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], integration.as_str());
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), build_commit);
        assert_eq!(
            git_output(&root, &["show", &format!("{integration}:README.md")]),
            "build\n"
        );
        assert!(!tree_files(&root, &integration).contains("ignored.log"));
    }

    #[tokio::test]
    async fn an_intent_verify_may_commit_its_fix_when_the_report_passes() {
        let adapter: Arc<dyn AgentAdapter> =
            Arc::new(WritingAdapter::new(&[("README.md", "fixed\n")]));
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let mut offer = offer(
            "job-intent-verify",
            "writer",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "verify",
                "kind": "verify",
                "syncBase": true,
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        let accepted = jobs.accept(&offer).unwrap();
        assert!(accepted.sync_base);
        submit_report(
            &jobs,
            "job-intent-verify",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task");
        assert_eq!(
            git_output(&root, &["show", "intentra/intent-1-task:README.md"]),
            "fixed\n"
        );
        assert_eq!(
            result["result"]["commit"].as_str().unwrap(),
            head_of(&root, "intentra/intent-1-task"),
            "the intent verify commit must be the merge tip"
        );
    }

    #[tokio::test]
    async fn accept_declines_an_unknown_worktree_mode() {
        let (_dir, jobs) = manager(2).await;
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p", "worktreeMode": "reuse"}),
                &lease(),
            ))
            .unwrap_err();
        assert!(error.contains("unknown job worktree mode"), "{error}");
    }

    #[tokio::test]
    async fn a_resumed_verify_job_keeps_the_build_commit_and_merges_after_a_sibling() {
        let (_dir, jobs) = manager(4).await;
        let build_offer = offer(
            "job-build",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "build",
            }),
            &lease(),
        );
        let build_accepted = jobs.accept(&build_offer).unwrap();
        let root = build_accepted.repo.root.clone();
        let integration = build_accepted.integration_branch.clone().unwrap();
        let build_messages = run_accepted(&jobs, build_offer, build_accepted.clone()).await;
        let build_result = job_result(&build_messages);
        assert_eq!(build_result["status"], "succeeded", "{build_result}");
        let build_commit = head_of(&root, "intentra/intent-1-task--api");

        // A sibling task merges between the build and the verify stage of this task.
        let sibling = build_accepted
            .repo
            .worktree_add(
                "job-sibling",
                "intentra/intent-1-task--web",
                &integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(sibling.path.join("web.txt"), "web\n").unwrap();
        sibling
            .commit_all(None, "Add the web task")
            .unwrap()
            .unwrap();
        build_accepted
            .repo
            .integrate(
                "job-sibling",
                &integration,
                &sibling.branch,
                "web-task",
                None,
                "Add the web task",
            )
            .unwrap();
        build_accepted.repo.worktree_remove(&sibling).unwrap();
        let sibling_head = head_of(&root, &integration);

        let mut verify_offer = offer(
            "job-verify",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "kind": "verify",
                "worktreeMode": "resume",
            }),
            &lease(),
        );
        verify_offer.stage = "verify".to_string();
        let verify_accepted = jobs.accept(&verify_offer).unwrap();
        assert_eq!(verify_accepted.worktree_mode, WorktreeMode::Resume);
        submit_report(
            &jobs,
            "job-verify",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, verify_offer, verify_accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], "intentra/intent-1-task");
        assert_ne!(head_of(&root, &integration), sibling_head);
        assert_eq!(
            head_of(&root, "intentra/intent-1-task--api^"),
            build_commit,
            "resume reset the branch instead of keeping the build commit"
        );
        assert!(
            tree_files(&root, &integration).contains("web.txt"),
            "the verify merge reverted the sibling task"
        );
        let logged = git_output(&root, &["show", &format!("{integration}:agent-output.txt")]);
        assert!(logged.contains("stage: verify"), "{logged}");
    }

    #[tokio::test]
    async fn a_merge_conflict_is_resolved_automatically_before_the_job_merges() {
        let concrete = Arc::new(ConflictingAdapter::new(true));
        let adapter: Arc<dyn AgentAdapter> = concrete.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let (_repo, integration, _task_branch, _sibling_head) = conflicting_task(&root);
        let offer = conflict_verify_offer();
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-1",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], integration);
        assert_eq!(
            result["result"]["commit"].as_str().unwrap(),
            head_of(&root, &integration)
        );
        assert_eq!(
            git_output(&root, &["show", &format!("{integration}:README.md")]),
            "task\nsibling\n"
        );
        assert_eq!(
            result["result"]["mergeResolution"]["resolved"], true,
            "{result}"
        );
        assert_eq!(
            result["result"]["mergeResolution"]["conflictFiles"],
            json!(["README.md"])
        );
        let message = git_output(&root, &["log", "-1", "--format=%B", &integration]);
        assert_eq!(
            message.lines().next(),
            Some("task-12: resolved"),
            "{message}"
        );
        assert_eq!(
            message.trim_end().lines().last(),
            Some(crate::git::COMMIT_TRAILER)
        );
        assert!(!message.contains("# Conflicts:"), "{message}");
        assert!(!message.contains("<<<<<<<"), "{message}");
        assert!(!message.contains("======="), "{message}");
        assert!(!message.contains(">>>>>>>"), "{message}");
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("merge-job-1"));
        let calls = concrete.specs.lock().unwrap().clone();
        assert_eq!(
            calls,
            vec![("verify".to_string(), true), ("merge".to_string(), false),]
        );
    }

    #[tokio::test]
    async fn an_unresolved_merge_conflict_fails_the_job_and_leaves_both_branches_untouched() {
        let concrete = Arc::new(ConflictingAdapter::new(false));
        let adapter: Arc<dyn AgentAdapter> = concrete.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let (_repo, integration, task_branch, sibling_head) = conflicting_task(&root);
        let task_head = head_of(&root, &task_branch);
        let offer = conflict_verify_offer();
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-1",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null());
        let error = result["error"].as_str().unwrap_or_default();
        assert!(
            error.contains("conflict markers remain in README.md"),
            "{error}"
        );
        assert_eq!(head_of(&root, &integration), sibling_head);
        assert_eq!(head_of(&root, &task_branch), task_head);
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("merge-job-1"));
    }

    #[tokio::test]
    async fn a_shared_job_keeps_the_legacy_branch() {
        let (_dir, jobs) = manager(2).await;
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap();
        assert_eq!(accepted.isolation, Isolation::Shared);
        assert_eq!(accepted.work_branch, "intentra/intent-1-task");
        assert!(accepted.integration_branch.is_none());
    }

    #[tokio::test]
    async fn isolated_jobs_of_different_intents_run_together_and_merge() {
        let (_dir, jobs) = manager(2).await;
        let offer_for = |job_id: &str, intent_id: &str, task: &str| JobOffer {
            job_id: job_id.to_string(),
            intent_id: intent_id.to_string(),
            stage: "build".to_string(),
            runtime: "mock".to_string(),
            payload: json!({"projectKey": "p", "isolation": "task", "taskLabel": task}),
            lease_until: lease(),
        };
        let first = offer_for("job-a", "intent-a", "api");
        let second = offer_for("job-b", "intent-b", "web");
        let first_accepted = jobs.accept(&first).unwrap();
        let second_accepted = jobs.accept(&second).unwrap();
        jobs.spawn(first, first_accepted.clone());
        jobs.spawn(second, second_accepted.clone());

        for _ in 0..300 {
            if jobs.active_jobs() == 0 {
                break;
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        assert_eq!(jobs.active_jobs(), 0, "the jobs did not finish");

        for (repo, branch, marker) in [
            (
                &first_accepted.repo.root,
                "intentra/intent-a-task",
                "intent-a",
            ),
            (
                &second_accepted.repo.root,
                "intentra/intent-b-task",
                "intent-b",
            ),
        ] {
            let merged = git_output(repo, &["show", &format!("{branch}:agent-output.txt")]);
            assert!(merged.contains(marker), "{branch}: {merged}");
        }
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

    fn skill(slug: &str, title: &str, description: &str, body: &str) -> Value {
        json!({"slug": slug, "title": title, "description": description, "body": body})
    }

    fn skills_json() -> Value {
        json!([
            skill(
                "rust-edition-2024",
                "Rust edition 2024",
                "Rust 2024 edition rules",
                "BODY-SENTINEL"
            ),
            skill(
                "testing",
                "Testing",
                "Unit and integration tests",
                "TEST-SENTINEL"
            ),
        ])
    }

    fn payload_with_skills(skills: Value) -> Value {
        json!({"projectKey": "p", "task": "demo", "skills": skills})
    }

    #[tokio::test]
    async fn accept_carries_the_skill_catalogue() {
        let (_dir, jobs) = manager(2).await;
        let mut skills = skills_json();
        skills[0]["futureField"] = json!(true);
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                payload_with_skills(skills),
                &lease(),
            ))
            .unwrap();
        assert_eq!(accepted.skills, catalogue());
        jobs.release("job-1");
    }

    #[tokio::test]
    async fn accept_accepts_a_payload_without_skills() {
        let (_dir, jobs) = manager(2).await;
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap();
        assert!(accepted.skills.is_empty());
        jobs.release("job-1");
    }

    #[tokio::test]
    async fn accepted_offer_debug_hides_the_skill_bodies() {
        let (_dir, jobs) = manager(2).await;
        let accepted = jobs
            .accept(&offer(
                "job-1",
                "mock",
                payload_with_skills(skills_json()),
                &lease(),
            ))
            .unwrap();
        let debug = format!("{accepted:?}");
        assert!(debug.contains("skills: 2"), "{debug}");
        assert!(!debug.contains("BODY-SENTINEL"), "{debug}");
        assert!(!debug.contains("TEST-SENTINEL"), "{debug}");
        jobs.release("job-1");
    }

    #[tokio::test]
    async fn accept_declines_an_oversized_catalogue() {
        let (_dir, jobs) = manager(2).await;
        let many: Vec<Value> = (0..21)
            .map(|index| {
                let body = if index == 20 { "BODY-SENTINEL" } else { "" };
                skill(&format!("skill-{index}"), "Title", "", body)
            })
            .collect();
        let bodies: Vec<Value> = (0..7)
            .map(|index| skill(&format!("skill-{index}"), "Title", "", &"x".repeat(8192)))
            .collect();
        let cases = vec![
            (json!(many), vec!["20", "21"]),
            (
                json!([skill("rust-edition-2024", &"x".repeat(201), "", "")]),
                vec!["title", "200"],
            ),
            (
                json!([skill("rust-edition-2024", "Title", &"x".repeat(201), "")]),
                vec!["description", "200"],
            ),
            (
                json!([skill("rust-edition-2024", "Title", "", &"x".repeat(8193))]),
                vec!["body", "8192"],
            ),
            (json!(bodies), vec!["49152"]),
        ];
        for (skills, needles) in cases {
            let error = jobs
                .accept(&offer(
                    "job-1",
                    "mock",
                    payload_with_skills(skills),
                    &lease(),
                ))
                .unwrap_err();
            assert!(error.starts_with("skill catalogue: "), "{error}");
            for needle in needles {
                assert!(error.contains(needle), "expected {needle} in {error}");
            }
            assert!(!error.contains("BODY-SENTINEL"), "{error}");
        }
        let boundaries = vec![
            json!([skill("rust-edition-2024", &"я".repeat(200), "", "")]),
            json!([skill("rust-edition-2024", "Title", &"я".repeat(200), "")]),
            json!([skill("rust-edition-2024", "Title", "", &"я".repeat(8192))]),
            json!(
                (0..6)
                    .map(|index| skill(&format!("skill-{index}"), "Title", "", &"я".repeat(8192)))
                    .collect::<Vec<_>>()
            ),
        ];
        for skills in boundaries {
            jobs.accept(&offer(
                "job-1",
                "mock",
                payload_with_skills(skills),
                &lease(),
            ))
            .unwrap();
            jobs.release("job-1");
        }
    }

    #[tokio::test]
    async fn accept_declines_a_malformed_catalogue() {
        let (_dir, jobs) = manager(2).await;
        let duplicate = json!([
            skill(
                "rust-edition-2024",
                "Rust edition 2024",
                "Rust 2024 edition rules",
                "BODY-SENTINEL"
            ),
            skill(
                "rust-edition-2024",
                "Rust edition 2024",
                "Rust 2024 edition rules",
                "BODY-SENTINEL"
            ),
        ]);
        let cases = vec![
            (
                json!([{"slug": "rust-edition-2024", "title": "Title", "description": ""}]),
                vec!["body"],
            ),
            (
                json!([skill("rust-edition-2024", "", "", "")]),
                vec!["title", "1"],
            ),
            (duplicate, vec!["duplicate"]),
            (json!([skill("Rust", "Title", "", "")]), vec!["slug"]),
            (
                json!([skill(&"a".repeat(65), "Title", "", "")]),
                vec!["slug"],
            ),
            (json!("nope"), vec!["skill catalogue"]),
            (Value::Null, vec!["skill catalogue"]),
            (json!([42]), vec!["skill catalogue"]),
            (json!(["BODY-SENTINEL"]), vec!["skill catalogue"]),
            (
                json!([[
                    "rust-edition-2024",
                    "Rust edition 2024",
                    "Rust 2024 edition rules",
                    "BODY-SENTINEL"
                ]]),
                vec!["skill catalogue"],
            ),
            (
                json!([{
                    "slug": "rust-edition-2024",
                    "title": "Title",
                    "description": "",
                    "body": ["BODY-SENTINEL"]
                }]),
                vec!["body"],
            ),
        ];
        for (skills, needles) in cases {
            let error = jobs
                .accept(&offer(
                    "job-1",
                    "mock",
                    payload_with_skills(skills),
                    &lease(),
                ))
                .unwrap_err();
            assert!(error.starts_with("skill catalogue: "), "{error}");
            for needle in needles {
                assert!(error.contains(needle), "expected {needle} in {error}");
            }
            assert!(!error.contains("BODY-SENTINEL"), "{error}");
            assert!(
                error.chars().count() <= 4000,
                "decline reason is {} chars: {error}",
                error.chars().count()
            );
        }
    }

    fn study_result() -> Value {
        json!({
            "summary": "Read the README.",
            "claims": [{
                "key": "readme-exists",
                "statement": "The repository has a README.",
                "probe": {"type": "file-exists", "spec": "README.md"},
                "expected": "README.md exists",
                "codeRef": {"path": "README.md", "blobSha": "0123456789abcdef"}
            }],
            "missingPaths": []
        })
    }

    #[tokio::test]
    async fn a_job_result_carries_the_study_the_report_stored() {
        let (_dir, jobs) = manager(2).await;
        let offer = offer(
            "job-1",
            "mock",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        let study = study_result();
        jobs.mcp
            .registry
            .update_report("job-1", |report| report.study = Some(study.clone()));
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["study"], study);
    }

    struct StudyAdapter;

    impl AgentAdapter for StudyAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "study".to_string(),
                label: "Study".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async move {
                tokio::fs::write(spec.cwd.join("study-output.txt"), "claims\n")
                    .await
                    .map_err(|error| AdapterError::new("study", error.to_string()))?;
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("study agent completed".to_string()),
                    findings: None,
                    verdict: None,
                    study: Some(study_result()),
                    usage: Usage::default(),
                    links: Vec::new(),
                })
            })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async {})
        }
    }

    #[tokio::test]
    async fn the_adapter_study_wins_over_the_report_study() {
        let (_dir, jobs) = manager_with_adapters(2, vec![Arc::new(StudyAdapter)]).await;
        let offer = offer(
            "job-1",
            "study",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        jobs.mcp.registry.update_report("job-1", |report| {
            report.study = Some(json!({"summary": "report study"}));
        });
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["study"], study_result());
    }

    struct CatalogueAdapter {
        registry: Arc<Registry>,
        spec: Mutex<Option<JobSpec>>,
        skills: Mutex<Option<Vec<SkillMaterial>>>,
    }

    impl AgentAdapter for CatalogueAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "catalogue".to_string(),
                label: "Catalogue".to_string(),
            }
        }

        fn capabilities(&self) -> AdapterCapabilities {
            AdapterCapabilities::default()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            Box::pin(async { DetectResult::available("test") })
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            Box::pin(async move {
                let captured = self.registry.tools(&spec.id).map(|tools| tools.skills);
                *self.skills.lock().unwrap() = captured;
                *self.spec.lock().unwrap() = Some(spec);
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("catalogue captured".to_string()),
                    findings: None,
                    verdict: None,
                    study: None,
                    usage: Usage::default(),
                    links: Vec::new(),
                })
            })
        }

        fn cancel<'a>(&'a self, _job_id: &'a str) -> AdapterFuture<'a, ()> {
            Box::pin(async {})
        }
    }

    #[tokio::test]
    async fn run_job_registers_the_skill_catalogue() {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        let registry = Registry::new();
        let host = RunnerHost::new(Arc::clone(&registry));
        let mcp = Arc::new(McpServer::bind(Arc::clone(&registry)).await.unwrap());
        let adapter = Arc::new(CatalogueAdapter {
            registry: Arc::clone(&registry),
            spec: Mutex::new(None),
            skills: Mutex::new(None),
        });
        let adapter_for_jobs: Arc<dyn AgentAdapter> = adapter.clone();
        let config = ExecutorConfig {
            roots: vec![root.clone()],
            workspaces: BTreeMap::from([("p".to_string(), root)]),
            max_concurrent_jobs: 2,
        };
        let jobs = JobManager::new(
            config,
            AdapterRegistry::new(vec![adapter_for_jobs]),
            mcp,
            host,
        );
        let offer = offer(
            "job-1",
            "catalogue",
            payload_with_skills(skills_json()),
            &lease(),
        );
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.skills, catalogue());
        let (sender, _receiver) = tokio::sync::mpsc::channel(64);
        jobs.mcp.registry.set_outbox(sender);
        let (_cancel_tx, cancel_rx) = watch::channel(false);
        jobs.run_job(offer, accepted, cancel_rx).await;
        assert_eq!(adapter.skills.lock().unwrap().clone(), Some(catalogue()));
        let spec = adapter.spec.lock().unwrap().clone().expect("adapter ran");
        assert!(!spec.prompt.contains("BODY-SENTINEL"));
        let encoded = serde_json::to_value(&spec).unwrap().to_string();
        assert!(!encoded.contains("BODY-SENTINEL"), "{encoded}");
        assert!(!encoded.contains("TEST-SENTINEL"), "{encoded}");
    }
}
