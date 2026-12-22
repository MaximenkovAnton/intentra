use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};
use std::path::{Path, PathBuf};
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
use crate::store::{PnpmStore, StoreError};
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

fn payload_task_id(payload: &Value) -> Option<&str> {
    payload
        .get("taskId")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|task| !task.is_empty())
}

/// A task verify judges a build's branch and must leave its bytes alone. An intent verify, which
/// carries no task id, runs on the intent branch and may commit only mechanical edits.
fn is_task_verify(payload: &Value) -> bool {
    payload.get("kind").and_then(Value::as_str) == Some("verify")
        && payload_task_id(payload).is_some()
}

fn is_intent_verify(payload: &Value) -> bool {
    payload.get("kind").and_then(Value::as_str) == Some("verify")
        && payload_task_id(payload).is_none()
}

const TASK_VERIFY_MODIFIED_WORKTREE: &str =
    "the task verify modified the worktree; a task verify only checks the branch";
const AGENT_DOT_GIT_WRITE: &str =
    "the agent attempted to write to .git; only the runner commits the worktree";
const INTENT_VERIFY_REJECTED_EDIT: &str =
    "the intent verify changed files outside the mechanical whitelist";

#[derive(Default)]
struct FinishOutcome {
    result: Option<Value>,
    task_verify_modified: bool,
    intent_verify_rejected: bool,
    commit_message: Option<String>,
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
    pnpm_store: Option<PnpmStore>,
    store_lock: tokio::sync::Mutex<()>,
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
        Self::build(config, adapters, mcp, host, None)
    }

    /// Build a manager with an explicit shared pnpm store. The default store lives under the
    /// repository's `.intentra/` directory, outside every worktree and excluded from commits.
    pub fn with_pnpm_store(
        config: ExecutorConfig,
        adapters: AdapterRegistry,
        mcp: Arc<McpServer>,
        host: Arc<RunnerHost>,
        store: PnpmStore,
    ) -> Arc<JobManager> {
        Self::build(config, adapters, mcp, host, Some(store))
    }

    fn build(
        config: ExecutorConfig,
        adapters: AdapterRegistry,
        mcp: Arc<McpServer>,
        host: Arc<RunnerHost>,
        pnpm_store: Option<PnpmStore>,
    ) -> Arc<JobManager> {
        Arc::new(JobManager {
            config,
            adapters,
            mcp,
            host,
            state: Mutex::new(JobState::default()),
            merge_locks: Mutex::new(HashMap::new()),
            pnpm_store,
            store_lock: tokio::sync::Mutex::new(()),
        })
    }

    fn pnpm_store_for(&self, repo_root: &Path) -> PnpmStore {
        self.pnpm_store
            .clone()
            .unwrap_or_else(|| PnpmStore::for_repo(repo_root))
    }

    async fn prepare_pnpm_store(&self, repo_root: &Path) -> Result<PnpmStore, StoreError> {
        let store = self.pnpm_store_for(repo_root);
        let _guard = self.store_lock.lock().await;
        store.ensure_populated(repo_root).await?;
        Ok(store)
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
        let intent_verify = is_intent_verify(&offer.payload);
        if intent_verify {
            let base = match accepted.repo.fetch_origin_main() {
                Ok(base) => base,
                Err(error) => {
                    let error = format!("cannot fetch origin/main: {error}");
                    tracing::warn!(job = %offer.job_id, error = %error, "origin sync failed");
                    emit(RunnerMessage::JobResult(JobResult {
                        job_id: offer.job_id.clone(),
                        seq: None,
                        status: JobResultStatus::Failed,
                        result: None,
                        error: Some(error),
                        commit_message: None,
                    }));
                    return;
                }
            };
            let integration = accepted
                .integration_branch
                .as_deref()
                .unwrap_or(accepted.work_branch.as_str());
            if let Err(error) = self
                .sync_origin_main(&offer, &accepted, integration, &base)
                .await
            {
                tracing::warn!(job = %offer.job_id, error = %error, "origin sync failed");
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error),
                    commit_message: None,
                }));
                return;
            }
        } else if accepted.sync_base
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
                commit_message: None,
            }));
            return;
        }
        let pnpm_store = match self.prepare_pnpm_store(&accepted.repo.root).await {
            Ok(store) => store,
            Err(error) => {
                tracing::warn!(job = %offer.job_id, error = %error, "pnpm store preparation failed");
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error.to_string()),
                    commit_message: None,
                }));
                return;
            }
        };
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
                    commit_message: None,
                }));
                return;
            }
        };
        if let Err(error) = worktree.prepare_node_modules(&pnpm_store).await {
            tracing::warn!(job = %offer.job_id, error = %error, "worktree pnpm setup failed");
            emit(RunnerMessage::JobResult(JobResult {
                job_id: offer.job_id.clone(),
                seq: None,
                status: JobResultStatus::Failed,
                result: None,
                error: Some(error.to_string()),
                commit_message: None,
            }));
            return;
        }
        let evidence_dir = match verify::evidence_dir(&accepted.repo.root, &offer.job_id) {
            Ok(dir) => dir,
            Err(error) => {
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error.to_string()),
                    commit_message: None,
                }));
                return;
            }
        };
        let git_guard = match worktree.git_guard() {
            Ok(guard) => guard,
            Err(error) => {
                emit(RunnerMessage::JobResult(JobResult {
                    job_id: offer.job_id.clone(),
                    seq: None,
                    status: JobResultStatus::Failed,
                    result: None,
                    error: Some(error.to_string()),
                    commit_message: None,
                }));
                return;
            }
        };
        if intent_verify && let Err(error) = capture_generator_baseline(&worktree.path) {
            let _ = worktree.restore_git_guard(&git_guard);
            tracing::warn!(job = %offer.job_id, error = %error, "generator baseline failed");
            emit(RunnerMessage::JobResult(JobResult {
                job_id: offer.job_id.clone(),
                seq: None,
                status: JobResultStatus::Failed,
                result: None,
                error: Some(error),
                commit_message: None,
            }));
            return;
        }
        let role = match offer.stage.as_str() {
            "spec_critic" => Some("spec-critic".to_string()),
            "review" => Some("review".to_string()),
            _ => None,
        };
        let tools = JobTools {
            job_id: offer.job_id.clone(),
            worktree: worktree.path.clone(),
            repo_root: accepted.repo.root.clone(),
            evidence_dir: evidence_dir.clone(),
            role,
            skills: accepted.skills.clone(),
            intent_verify,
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
        let mut agent_wrote_git = false;
        match worktree.git_guard_changed(&git_guard) {
            Ok(true) => {
                let _ = worktree.restore_git_guard(&git_guard);
                agent_wrote_git = true;
            }
            Ok(false) => {}
            Err(error) => {
                tracing::warn!(job = %offer.job_id, error = %error, "cannot check .git writes");
                let _ = worktree.restore_git_guard(&git_guard);
                agent_wrote_git = true;
            }
        }
        let (summary, finish_failed, task_verify_modified, intent_verify_rejected, commit_message) =
            if agent_wrote_git {
                status = JobResultStatus::Failed;
                error = Some(AGENT_DOT_GIT_WRITE.to_string());
                (None, true, false, false, None)
            } else {
                match self
                    .finish_job(&offer, &accepted, &worktree, &evidence_dir, result)
                    .await
                {
                    Ok(outcome) => (
                        outcome.result,
                        false,
                        outcome.task_verify_modified,
                        outcome.intent_verify_rejected,
                        outcome.commit_message,
                    ),
                    Err(finish) => {
                        status = JobResultStatus::Failed;
                        error = Some(finish.to_string());
                        (None, true, false, false, None)
                    }
                }
            };
        if task_verify_modified {
            status = JobResultStatus::Failed;
            error = Some(TASK_VERIFY_MODIFIED_WORKTREE.to_string());
        }
        if intent_verify_rejected {
            status = JobResultStatus::Failed;
            error = Some(INTENT_VERIFY_REJECTED_EDIT.to_string());
        }
        emit(RunnerMessage::JobResult(JobResult {
            job_id: offer.job_id.clone(),
            seq: None,
            status,
            result: summary,
            error,
            commit_message,
        }));
        self.mcp.registry.unregister(&offer.job_id);
        self.host.forget(&offer.job_id);
        clear_generator_baseline(&worktree.path);
        if !accepted.rework && !finish_failed {
            let _ = accepted.repo.worktree_remove(&worktree);
        }
    }

    async fn finish_job(
        &self,
        offer: &JobOffer,
        accepted: &AcceptedOffer,
        worktree: &Worktree,
        evidence_dir: &Path,
        result: Option<AgentResult>,
    ) -> Result<FinishOutcome, GitError> {
        let Some(agent) = result else {
            return Ok(FinishOutcome::default());
        };
        let intent_verify = is_intent_verify(&offer.payload);
        let before_head = worktree.head()?;
        let before_tree = worktree.tree_hash()?;
        let generator_violation = if intent_verify {
            take_generator_violation(&worktree.path)
        } else {
            None
        };
        let pre_diff = worktree.diff_summary(Some(&worktree.base))?;
        let pre_description = agent_commit_description(
            &agent,
            &offer.stage,
            &accepted.task,
            &accepted.task_label,
            &crate::git::describe_diff(&pre_diff),
        );
        let mut intent_verify_rejected = false;
        let mut rejection: Option<Value> = None;
        let mut rejection_summary: Option<String> = None;
        if intent_verify {
            let changed = worktree.changed_paths()?;
            let attestations = self.mcp.registry.generated_attestations(&offer.job_id);
            let allowed = mechanical_allowed_paths(worktree, &attestations);
            let rejected: Vec<String> = changed
                .iter()
                .filter(|path| {
                    let normalized = normalize_relative(path);
                    is_generator_doc(&normalized)
                        || !allowed.iter().any(|allowed| allowed == &normalized)
                })
                .cloned()
                .collect();
            if !rejected.is_empty() || generator_violation.is_some() {
                intent_verify_rejected = true;
                let owner = owning_task(&offer.payload, &rejected);
                let mut payload = Map::new();
                payload.insert("rejectedPaths".to_string(), json!(rejected));
                let reason = if rejected.is_empty() {
                    generator_violation.clone().unwrap_or_else(|| {
                        "intent verify changed files outside the mechanical whitelist".to_string()
                    })
                } else {
                    "intent verify changed files outside the mechanical whitelist".to_string()
                };
                payload.insert("reason".to_string(), json!(reason));
                if let Some(owner) = &owner {
                    payload.insert("taskId".to_string(), json!(owner));
                    payload.insert("owningTaskId".to_string(), json!(owner));
                }
                rejection = Some(Value::Object(payload));
                rejection_summary = Some(format!(
                    "intent verify rejected non-mechanical edits: {}",
                    rejected.join(", ")
                ));
            }
        }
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
        let mut report = report;
        if intent_verify {
            enrich_report_with_gates(&mut report, evidence_dir);
        }
        let mut head = head;
        let mut tree_hash = tree_hash;
        let commit_message_out = if !task_verify && !intent_verify_rejected {
            Some(crate::git::commit_message(
                accepted.task_id.as_deref(),
                &agent_commit_description(
                    &agent,
                    &offer.stage,
                    &accepted.task,
                    &accepted.task_label,
                    &crate::git::describe_diff(&diff),
                ),
            ))
        } else {
            None
        };
        let _ = &pre_description;
        if intent_verify_rejected {
            worktree.reset_mixed(&before_head)?;
            head = before_head;
            tree_hash = before_tree;
        } else if !task_verify && head != before_head {
            let expected_message = commit_message_out.as_deref().unwrap_or_default();
            if worktree.last_commit_message()?.trim_end() != expected_message.trim_end() {
                worktree.amend_commit_message(expected_message)?;
                head = worktree.head()?;
            }
        }
        let kind = offer.payload.get("kind").and_then(Value::as_str);
        let submitted = report.report.as_ref().filter(|value| value.is_object());
        let effective_status = if task_verify_modified || intent_verify_rejected {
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
                _ => (
                    worktree.branch.clone(),
                    if intent_verify_rejected {
                        None
                    } else {
                        Some(head)
                    },
                    None,
                ),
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
        if let Some(rejection) = rejection {
            let rejected_paths = rejection
                .get("rejectedPaths")
                .cloned()
                .unwrap_or_else(|| json!([]));
            let owner = rejection.get("taskId").cloned();
            result["rejectedPaths"] = rejected_paths;
            result["rejection"] = rejection;
            if let Some(owner) = owner {
                result["taskId"] = owner.clone();
                result["owningTaskId"] = owner;
            }
            if let Some(summary) = rejection_summary {
                result["summary"] = json!(summary);
            }
        }
        Ok(FinishOutcome {
            result: Some(result),
            task_verify_modified,
            intent_verify_rejected,
            commit_message: commit_message_out,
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
                intent_verify: false,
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
        let guard = crate::git::guard_git_dir(&conflict.path).ok();
        let timeout = std::time::Duration::from_secs(MERGE_RESOLUTION_TIMEOUT_SECONDS);
        let outcome = tokio::time::timeout(timeout, accepted.adapter.run(spec)).await;
        if let Some(guard) = &guard
            && matches!(
                crate::git::git_dir_changed(&conflict.path, guard),
                Ok(true) | Err(_)
            )
        {
            let _ = crate::git::restore_git_dir(&conflict.path, guard);
            self.mcp.registry.unregister(&resolution_id);
            let _ = std::fs::remove_dir_all(&evidence_dir);
            return Err(AGENT_DOT_GIT_WRITE.to_string());
        }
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

    /// Bring the integration branch up to the primary checkout's base before a job is cut from it.
    /// The base is merged into the integration branch by the same merge machinery a task merge
    /// uses, so a conflict goes to the merge resolver. A base that integration already contains is
    /// a no-op.
    async fn sync_origin_main(
        &self,
        offer: &JobOffer,
        accepted: &AcceptedOffer,
        integration: &str,
        base: &str,
    ) -> Result<(), String> {
        let label = "origin/main";
        let lock = self.merge_lock(&accepted.repo.root, integration);
        let _guard = lock.lock().await;
        accepted
            .repo
            .ensure_branch(integration)
            .map_err(|error| error.to_string())?;
        let base_summary = accepted
            .repo
            .change_summary(base)
            .map_err(|error| format!("cannot describe the base change: {error}"))?;
        let base_diff = accepted
            .repo
            .change_diff_summary(base)
            .map_err(|error| format!("cannot describe the base diff: {error}"))?;
        let description = commit_description(
            Some(&base_summary),
            "base",
            &accepted.task,
            &accepted.task_label,
            &base_diff,
        );
        let sync_id = base_sync_job_id(&offer.job_id);
        let described = if label == "base" {
            "the base".to_string()
        } else {
            label.to_string()
        };
        match accepted
            .repo
            .integrate_begin(
                &sync_id,
                integration,
                base,
                label,
                accepted.task_id.as_deref(),
                &description,
            )
            .map_err(|error| format!("cannot sync {described} into {integration}: {error}"))?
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
                        Err(format!(
                            "cannot sync {described} into {integration}: {error}"
                        ))
                    }
                }
            }
        }
    }
}

fn agent_commit_description(
    agent: &AgentResult,
    stage: &str,
    task: &str,
    task_label: &str,
    fallback: &str,
) -> String {
    if let Some(message) = agent
        .usage
        .commit_message
        .as_deref()
        .map(str::trim)
        .filter(|message| !message.is_empty())
    {
        return commit_description(Some(message), stage, task, task_label, fallback);
    }
    if let Some(summary) = agent
        .summary
        .as_deref()
        .map(str::trim)
        .filter(|summary| !summary.is_empty())
    {
        return commit_description(Some(summary), stage, task, task_label, fallback);
    }
    let label = task.lines().next().unwrap_or(task).trim();
    if !label.is_empty() && crate::git::description_is_descriptive(label) {
        return label.to_string();
    }
    commit_description(None, stage, task, task_label, fallback)
}

fn enrich_report_with_gates(report: &mut crate::daemon::JobReport, evidence_dir: &Path) {
    let outcomes = verify::recorded_gates(evidence_dir);
    if outcomes.is_empty() {
        return;
    }
    let Some(object) = report.report.as_mut().and_then(Value::as_object_mut) else {
        return;
    };
    let Some(gates) = object.get_mut("gates").and_then(Value::as_array_mut) else {
        return;
    };
    for gate in gates {
        let Some(gate) = gate.as_object_mut() else {
            continue;
        };
        let Some(criterion) = gate.get("criterion").and_then(Value::as_str) else {
            continue;
        };
        let Some(outcome) = outcomes
            .iter()
            .rev()
            .find(|outcome| outcome.criterion == criterion)
        else {
            continue;
        };
        if let Ok(attempts) = serde_json::to_value(&outcome.attempts) {
            gate.insert("attempts".to_string(), attempts);
        }
        if !outcome.packages.is_empty()
            && let Ok(packages) = serde_json::to_value(&outcome.packages)
        {
            gate.insert("packages".to_string(), packages);
        }
        gate.insert("timeoutSeconds".to_string(), json!(outcome.timeout_seconds));
    }
}

fn normalize_relative(path: &str) -> String {
    path.replace('\\', "/")
        .trim_start_matches("./")
        .trim_start_matches('/')
        .trim_end_matches('/')
        .to_string()
}

fn path_matches(path: &str, pattern: &str) -> bool {
    let path = normalize_relative(path);
    let pattern = normalize_relative(pattern);
    if path.is_empty() || pattern.is_empty() {
        return false;
    }
    if pattern.contains('*') {
        return glob_matches(&pattern, &path);
    }
    let last = pattern.rsplit('/').next().unwrap_or(&pattern);
    if last.contains('.') {
        path == pattern
    } else {
        path == pattern || path.starts_with(&format!("{pattern}/"))
    }
}

fn glob_matches(pattern: &str, path: &str) -> bool {
    let pattern_parts: Vec<&str> = pattern.split('/').collect();
    let path_parts: Vec<&str> = path.split('/').collect();
    fn walk(pattern: &[&str], path: &[&str]) -> bool {
        match (pattern.first(), path.first()) {
            (None, None) => true,
            (Some(&"**"), _) => {
                walk(&pattern[1..], path) || (!path.is_empty() && walk(pattern, &path[1..]))
            }
            (Some(part), Some(next)) => {
                segment_matches(part, next) && walk(&pattern[1..], &path[1..])
            }
            _ => false,
        }
    }
    fn segment_matches(pattern: &str, text: &str) -> bool {
        if pattern == "*" {
            return true;
        }
        let chars: Vec<char> = pattern.chars().collect();
        let text: Vec<char> = text.chars().collect();
        fn walk(p: &[char], t: &[char]) -> bool {
            match (p.first(), t.first()) {
                (None, None) => true,
                (Some('*'), _) => walk(&p[1..], t) || (!t.is_empty() && walk(p, &t[1..])),
                (Some(a), Some(b)) if a == b => walk(&p[1..], &t[1..]),
                _ => false,
            }
        }
        walk(&chars, &text)
    }
    walk(&pattern_parts, &path_parts)
}

#[derive(Debug, Clone)]
struct Generator {
    command: Vec<String>,
    paths: Vec<String>,
}

fn split_command(command: &str) -> Vec<String> {
    command
        .split_whitespace()
        .map(|part| part.trim_matches(|c| c == '`' || c == '"' || c == '\''))
        .filter(|part| !part.is_empty())
        .map(str::to_string)
        .collect()
}

fn normalize_command(command: &[String]) -> Vec<String> {
    let mut normalized = Vec::new();
    for (index, token) in command.iter().enumerate() {
        let token = token.trim();
        if token.is_empty() {
            continue;
        }
        if index == 0 {
            let name = Path::new(token)
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or(token);
            let name = name.strip_suffix(".exe").unwrap_or(name);
            normalized.push(name.to_string());
        } else if token == "-w" && normalized.first().is_some_and(|first| first == "pnpm") {
            continue;
        } else {
            normalized.push(token.to_string());
        }
    }
    normalized
}

/// Match an agent-supplied command against a documented generator. Attestation is granted only
/// for the exact documented argv with a bare program token: an absolute, relative or symlinked
/// executable path is agent-controlled and never names a documented generator.
fn command_matches_generator(command: &[String], generator: &[String]) -> bool {
    if command.is_empty() || command.len() != generator.len() {
        return false;
    }
    let first = command[0].trim();
    if first.is_empty()
        || matches!(first, "." | "..")
        || first.contains('/')
        || first.contains('\\')
    {
        return false;
    }
    command
        .iter()
        .zip(generator)
        .all(|(candidate, documented)| {
            let candidate = candidate.trim();
            !candidate.is_empty() && candidate == documented.trim()
        })
}

fn generator_defaults() -> Vec<Generator> {
    let generator = |command: &[&str], paths: &[&str]| Generator {
        command: command.iter().map(|value| value.to_string()).collect(),
        paths: paths.iter().map(|value| value.to_string()).collect(),
    };
    vec![
        generator(&["pnpm", "openapi"], &["packages/contracts/openapi.json"]),
        generator(&["pnpm", "db:generate"], &["apps/api/drizzle/"]),
        generator(
            &["pnpm", "--filter", "@intentra/web", "api:types"],
            &["apps/web/src/api/schema.d.ts"],
        ),
        generator(
            &["pnpm", "--filter", "@intentra/web", "visual:update"],
            &["apps/web/e2e/visual/__screenshots__/"],
        ),
    ]
}

fn extract_backticks(line: &str) -> Vec<&str> {
    line.split('`').skip(1).step_by(2).map(str::trim).collect()
}

fn is_command_text(text: &str) -> bool {
    let text = text.trim();
    if text.is_empty() || text.contains(" => ") {
        return false;
    }
    let first = text.split_whitespace().next().unwrap_or_default();
    matches!(
        first,
        "pnpm" | "npm" | "npx" | "cargo" | "node" | "make" | "sh" | "bash" | "python" | "python3"
    ) || (text.contains(' ')
        && !first.contains('/')
        && !first.contains('.')
        && !text.starts_with('-'))
}

fn looks_like_path(text: &str) -> bool {
    let text = text.trim();
    if text.is_empty() || text.contains(' ') || text.starts_with('-') {
        return false;
    }
    if text.starts_with("http://") || text.starts_with("https://") {
        return false;
    }
    (text.contains('/') || text.contains('.')) && !text.ends_with(':')
}

fn generator_description(text: &str) -> bool {
    let lower = text.to_ascii_lowercase();
    lower.contains("generat") || lower.contains("emits") || lower.contains("produces")
}

fn parse_generator_doc_line(line: &str) -> Option<Generator> {
    let trimmed = line.trim();
    if trimmed.is_empty() || trimmed.starts_with("```") {
        return None;
    }
    if trimmed.starts_with('|') {
        let cells: Vec<&str> = trimmed
            .trim_matches('|')
            .split('|')
            .map(str::trim)
            .collect();
        if cells.len() < 2 {
            return None;
        }
        let command_text = cells[0].trim_matches('`');
        let description = cells[1..].join(" ");
        if is_command_text(command_text) && generator_description(&description) {
            let paths: Vec<String> = extract_backticks(&description)
                .into_iter()
                .filter(|candidate| looks_like_path(candidate))
                .map(|candidate| candidate.trim_end_matches('/').to_string())
                .collect();
            if !paths.is_empty() {
                return Some(Generator {
                    command: split_command(command_text),
                    paths,
                });
            }
        }
    }
    if generator_description(trimmed) && !trimmed.starts_with('|') {
        let ticks = extract_backticks(trimmed);
        if let Some(index) = ticks.iter().position(|tick| is_command_text(tick)) {
            let paths: Vec<String> = ticks[index + 1..]
                .iter()
                .filter(|candidate| looks_like_path(candidate))
                .map(|candidate| candidate.trim_end_matches('/').to_string())
                .collect();
            if !paths.is_empty() {
                return Some(Generator {
                    command: split_command(ticks[index]),
                    paths,
                });
            }
        }
    }
    None
}

fn push_generator(generators: &mut Vec<Generator>, generator: Generator) {
    if generator.command.is_empty() || generator.paths.is_empty() {
        return;
    }
    let command = normalize_command(&generator.command);
    if let Some(existing) = generators
        .iter_mut()
        .find(|existing| normalize_command(&existing.command) == command)
    {
        for path in generator.paths {
            if !existing.paths.contains(&path) {
                existing.paths.push(path);
            }
        }
    } else {
        generators.push(generator);
    }
}

fn is_generator_doc(path: &str) -> bool {
    matches!(path, "docs/development/commands.md" | "AGENTS.md")
}

/// Generator declarations come from the immutable HEAD docs, never from the agent-editable
/// worktree copy, so an agent cannot declare its own mechanical command.
fn documented_generators(worktree: &Path) -> Vec<Generator> {
    let mut generators = Vec::new();
    for generator in generator_defaults() {
        push_generator(&mut generators, generator);
    }
    for relative in ["docs/development/commands.md", "AGENTS.md"] {
        let Ok(Some(text)) = crate::git::file_at_head(worktree, relative) else {
            continue;
        };
        for line in text.lines() {
            if let Some(generator) = parse_generator_doc_line(line) {
                let command = normalize_command(&generator.command);
                if generators
                    .iter()
                    .any(|existing| normalize_command(&existing.command) == command)
                {
                    continue;
                }
                push_generator(&mut generators, generator);
            }
        }
    }
    generators
}

pub(crate) fn documented_generator_outputs(
    worktree: &Path,
    command: &[String],
) -> Option<Vec<String>> {
    documented_generators(worktree)
        .into_iter()
        .find(|generator| command_matches_generator(command, &generator.command))
        .map(|generator| generator.paths)
}

fn collect_generated_files(worktree: &Path, path: &Path, into: &mut BTreeMap<String, String>) {
    let Ok(metadata) = std::fs::symlink_metadata(path) else {
        return;
    };
    if metadata.file_type().is_file() {
        let Ok(relative) = path.strip_prefix(worktree) else {
            return;
        };
        let relative = normalize_relative(&relative.to_string_lossy());
        if relative.is_empty()
            || relative.starts_with(".git/")
            || relative.starts_with(".intentra/")
        {
            return;
        }
        let Ok(bytes) = std::fs::read(path) else {
            return;
        };
        into.insert(relative, crate::util::sha256_hex(&bytes));
    } else if metadata.file_type().is_dir() {
        let skip = path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| matches!(name, ".git" | ".intentra" | "node_modules"));
        if skip {
            return;
        }
        let Ok(entries) = std::fs::read_dir(path) else {
            return;
        };
        for entry in entries.flatten() {
            collect_generated_files(worktree, &entry.path(), into);
        }
    }
}

pub(crate) fn snapshot_generated_paths(
    worktree: &Path,
    paths: &[String],
) -> BTreeMap<String, String> {
    let mut snapshot = BTreeMap::new();
    for pattern in paths {
        let pattern = normalize_relative(pattern);
        if pattern.is_empty() || pattern.contains('*') {
            continue;
        }
        let Ok(absolute) = crate::util::resolve_inside(worktree, &pattern) else {
            continue;
        };
        collect_generated_files(worktree, &absolute, &mut snapshot);
    }
    snapshot
}

pub(crate) fn produced_generated_files(
    before: &BTreeMap<String, String>,
    after: &BTreeMap<String, String>,
) -> Vec<verify::ProducedFile> {
    after
        .iter()
        .filter(|(path, hash)| before.get(*path) != Some(*hash))
        .map(|(path, hash)| verify::ProducedFile {
            path: path.clone(),
            sha256: hash.clone(),
        })
        .collect()
}

#[derive(Default)]
struct GeneratorGuard {
    baseline: Option<Arc<BTreeMap<String, String>>>,
    violation: Option<String>,
}

static GENERATOR_GUARDS: LazyLock<Mutex<HashMap<PathBuf, GeneratorGuard>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

fn generator_worktree_key(worktree: &Path) -> PathBuf {
    worktree
        .canonicalize()
        .unwrap_or_else(|_| worktree.to_path_buf())
}

fn metadata_stamp(metadata: &std::fs::Metadata) -> String {
    let modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        format!("{modified}:{}:{}", metadata.ctime(), metadata.ctime_nsec())
    }
    #[cfg(not(unix))]
    {
        modified.to_string()
    }
}

fn is_node_modules_path(relative: &str) -> bool {
    relative.split('/').any(|part| part == "node_modules")
}

/// Transient state and caches that package managers and bundlers write under node_modules.
/// Ignored build and reporter outputs elsewhere are excluded by `worktree_input_paths`.
fn is_generator_ephemeral_output(relative: &str) -> bool {
    is_node_modules_path(relative)
        && relative
            .split('/')
            .any(|part| matches!(part, ".pnpm-task-run-state-v1" | ".cache" | ".vite"))
}

fn has_input_descendant(inputs: &BTreeSet<String>, relative: &str) -> bool {
    let prefix = format!("{relative}/");
    inputs
        .range(prefix.clone()..)
        .next()
        .is_some_and(|path| path.starts_with(&prefix))
}

fn collect_worktree_fingerprints(
    worktree: &Path,
    dir: &Path,
    inputs: &BTreeSet<String>,
    into: &mut BTreeMap<String, String>,
) -> std::io::Result<()> {
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let relative = path.strip_prefix(worktree).unwrap_or(&path);
        let relative = normalize_relative(&relative.to_string_lossy());
        if relative.is_empty()
            || relative
                .split('/')
                .any(|part| matches!(part, ".git" | ".intentra"))
            || is_generator_ephemeral_output(&relative)
        {
            continue;
        }
        let metadata = std::fs::symlink_metadata(&path)?;
        let file_type = metadata.file_type();
        if file_type.is_dir() {
            if is_node_modules_path(&relative) || has_input_descendant(inputs, &relative) {
                collect_worktree_fingerprints(worktree, &path, inputs, into)?;
            }
            continue;
        }
        if !is_node_modules_path(&relative) && !inputs.contains(&relative) {
            continue;
        }
        if file_type.is_symlink() {
            let target = std::fs::read_link(&path)?;
            into.insert(
                relative,
                format!(
                    "symlink:{}:{}",
                    metadata_stamp(&metadata),
                    target.to_string_lossy()
                ),
            );
        } else if file_type.is_file() {
            let bytes = std::fs::read(&path)?;
            into.insert(
                relative,
                format!(
                    "file:{}:{}",
                    util::sha256_hex(&bytes),
                    metadata_stamp(&metadata)
                ),
            );
        } else {
            into.insert(relative, "special".to_string());
        }
    }
    Ok(())
}

/// Snapshot the runner-prepared worktree before the intent verify agent can touch it. A
/// documented generator may only be attested when its implementation and tooling stay at this
/// baseline for the whole command.
pub(crate) fn capture_generator_baseline(worktree: &Path) -> Result<(), String> {
    let inputs = crate::git::worktree_input_paths(worktree)
        .map_err(|error| format!("cannot list the generator baseline inputs: {error}"))?;
    let mut baseline = BTreeMap::new();
    collect_worktree_fingerprints(worktree, worktree, &inputs, &mut baseline)
        .map_err(|error| format!("cannot snapshot the generator baseline: {error}"))?;
    let key = generator_worktree_key(worktree);
    GENERATOR_GUARDS
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .insert(
            key,
            GeneratorGuard {
                baseline: Some(Arc::new(baseline)),
                violation: None,
            },
        );
    Ok(())
}

pub(crate) fn clear_generator_baseline(worktree: &Path) {
    let key = generator_worktree_key(worktree);
    GENERATOR_GUARDS
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .remove(&key);
}

pub(crate) fn record_generator_violation(worktree: &Path, reason: String) {
    let key = generator_worktree_key(worktree);
    let mut guards = GENERATOR_GUARDS
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let guard = guards.entry(key).or_default();
    if guard.violation.is_none() {
        guard.violation = Some(reason);
    }
}

pub(crate) fn take_generator_violation(worktree: &Path) -> Option<String> {
    let key = generator_worktree_key(worktree);
    GENERATOR_GUARDS
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .get_mut(&key)
        .and_then(|guard| guard.violation.take())
}

/// Fail when any path outside the generator's declared output paths differs from the
/// runner-prepared baseline, including tracked generator scripts, package scripts, config and
/// ignored tooling such as node_modules.
pub(crate) fn check_generator_baseline(worktree: &Path, declared: &[String]) -> Result<(), String> {
    check_generator_baseline_inner(worktree, declared, false)
}

/// Check a passing documented generator and, when the check passes, merge its declared output
/// paths into the worktree baseline. A later documented generator in the same intent verify then
/// accepts the earlier generator's attested outputs while unrelated tooling changes still fail.
pub(crate) fn advance_generator_baseline(
    worktree: &Path,
    declared: &[String],
) -> Result<(), String> {
    check_generator_baseline_inner(worktree, declared, true)
}

fn check_generator_baseline_inner(
    worktree: &Path,
    declared: &[String],
    advance: bool,
) -> Result<(), String> {
    let key = generator_worktree_key(worktree);
    let baseline = {
        let guards = GENERATOR_GUARDS
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        let Some(baseline) = guards
            .get(&key)
            .and_then(|guard| guard.baseline.as_ref())
            .cloned()
        else {
            return Err(
                "no runner-prepared generator baseline is recorded for this worktree".to_string(),
            );
        };
        baseline
    };
    let inputs = crate::git::worktree_input_paths(worktree)
        .map_err(|error| format!("cannot list the generator worktree inputs: {error}"))?;
    let mut current = BTreeMap::new();
    collect_worktree_fingerprints(worktree, worktree, &inputs, &mut current)
        .map_err(|error| format!("cannot inspect the generator worktree: {error}"))?;
    let mut changed = BTreeSet::new();
    for (path, fingerprint) in baseline.iter() {
        if declared.iter().any(|pattern| path_matches(path, pattern)) {
            continue;
        }
        if current.get(path) != Some(fingerprint) {
            changed.insert(path.clone());
        }
    }
    for (path, fingerprint) in &current {
        if declared.iter().any(|pattern| path_matches(path, pattern)) {
            continue;
        }
        if baseline.get(path) != Some(fingerprint) {
            changed.insert(path.clone());
        }
    }
    if !changed.is_empty() {
        return Err(format!(
            "generator tooling or files changed outside its declared outputs: {}",
            changed.into_iter().collect::<Vec<_>>().join(", ")
        ));
    }
    if advance {
        let mut guards = GENERATOR_GUARDS
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        if let Some(guard) = guards.get_mut(&key)
            && let Some(baseline) = guard.baseline.as_mut()
        {
            let mut refreshed = baseline
                .iter()
                .filter(|(path, _)| !declared.iter().any(|pattern| path_matches(path, pattern)))
                .map(|(path, fingerprint)| (path.clone(), fingerprint.clone()))
                .collect::<BTreeMap<_, _>>();
            for (path, fingerprint) in current {
                if declared.iter().any(|pattern| path_matches(&path, pattern)) {
                    refreshed.insert(path, fingerprint);
                }
            }
            *baseline = Arc::new(refreshed);
        }
    }
    Ok(())
}

fn mechanical_allowed_paths(
    worktree: &Worktree,
    attestations: &[crate::daemon::GeneratorAttestation],
) -> Vec<String> {
    let mut allowed: Vec<String> = Vec::new();
    for attestation in attestations {
        let Some(declared) = documented_generator_outputs(&worktree.path, &attestation.command)
        else {
            continue;
        };
        for produced in &attestation.files {
            let path = normalize_relative(&produced.path);
            if path.is_empty()
                || is_generator_doc(&path)
                || allowed.contains(&path)
                || !declared.iter().any(|pattern| path_matches(&path, pattern))
            {
                continue;
            }
            let Ok(resolved) = crate::util::resolve_inside(&worktree.path, &path) else {
                continue;
            };
            let Ok(bytes) = std::fs::read(&resolved) else {
                continue;
            };
            if crate::util::sha256_hex(&bytes) == produced.sha256 {
                allowed.push(path);
            }
        }
    }
    allowed
}

fn output_paths(value: &Value) -> Option<Vec<String>> {
    match value {
        Value::String(path) => Some(vec![path.clone()]),
        Value::Array(paths) => Some(
            paths
                .iter()
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect(),
        ),
        _ => None,
    }
}

fn plan_tasks(payload: &Value) -> Vec<(String, Vec<String>)> {
    let Some(items) = payload.get("planTasks").and_then(Value::as_array) else {
        return Vec::new();
    };
    items
        .iter()
        .filter_map(|item| {
            let object = item.as_object()?;
            let id = object.get("id").and_then(Value::as_str)?.trim();
            if id.is_empty() {
                return None;
            }
            let paths = object
                .get("paths")
                .and_then(output_paths)
                .unwrap_or_default();
            Some((id.to_string(), paths))
        })
        .collect()
}

fn owning_task(payload: &Value, rejected: &[String]) -> Option<String> {
    let tasks = plan_tasks(payload);
    if tasks.is_empty() {
        return None;
    }
    let mut owner: Option<&str> = None;
    for path in rejected {
        let mut matches = tasks
            .iter()
            .filter(|(_, paths)| paths.iter().any(|pattern| path_matches(path, pattern)))
            .map(|(id, _)| id.as_str());
        let found = matches.next()?;
        if matches.next().is_some() {
            return None;
        }
        if let Some(previous) = owner {
            if previous != found {
                return None;
            }
        } else {
            owner = Some(found);
        }
    }
    owner.map(str::to_string)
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

    async fn manager_on(root: &Path, adapter: Arc<dyn AgentAdapter>) -> Arc<JobManager> {
        let root = root.to_path_buf();
        let registry = Registry::new();
        let host = RunnerHost::new(Arc::clone(&registry));
        let mcp = Arc::new(McpServer::bind(registry).await.unwrap());
        let config = ExecutorConfig {
            roots: vec![root.clone()],
            workspaces: BTreeMap::from([("p".to_string(), root)]),
            max_concurrent_jobs: 2,
        };
        JobManager::new(config, AdapterRegistry::new(vec![adapter]), mcp, host)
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

    struct NoopMockAdapter;

    impl AgentAdapter for NoopMockAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "mock".to_string(),
                label: "No-op mock test adapter".to_string(),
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
            Box::pin(async {
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("mock agent completed".to_string()),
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

    struct BuildOnlyMockAdapter {
        inner: MockAdapter,
    }

    impl AgentAdapter for BuildOnlyMockAdapter {
        fn info(&self) -> AdapterInfo {
            self.inner.info()
        }

        fn capabilities(&self) -> AdapterCapabilities {
            self.inner.capabilities()
        }

        fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
            self.inner.detect()
        }

        fn run<'a>(
            &'a self,
            spec: JobSpec,
        ) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
            if spec.stage == "verify" {
                return Box::pin(async {
                    Ok(AgentResult {
                        status: JobResultStatus::Succeeded,
                        summary: Some("verify checked the branch".to_string()),
                        findings: None,
                        verdict: None,
                        study: None,
                        usage: Usage::default(),
                        links: Vec::new(),
                    })
                });
            }
            self.inner.run(spec)
        }

        fn cancel<'a>(&'a self, job_id: &'a str) -> AdapterFuture<'a, ()> {
            self.inner.cancel(job_id)
        }
    }

    struct WritingAdapter {
        commit_message: Option<String>,
        files: Vec<(String, String)>,
        summary: Option<String>,
    }

    impl WritingAdapter {
        fn new(files: &[(&str, &str)]) -> Self {
            WritingAdapter {
                commit_message: None,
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
                    usage: Usage {
                        commit_message: self.commit_message.clone(),
                        ..Usage::default()
                    },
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
            let (_dir, jobs) = manager_with(Arc::new(NoopMockAdapter), 2).await;
            let mut offer = offer(
                "job-1",
                "mock",
                json!({
                    "projectKey": "p",
                    "isolation": "task",
                    "taskLabel": "api",
                    "taskId": "api",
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
        let (_dir, jobs) = manager_with(Arc::new(NoopMockAdapter), 2).await;
        let root = jobs
            .config
            .workspaces
            .get("p")
            .expect("workspace root")
            .clone();
        let (integration, build_commit) = task_build_branch(&root);
        let offer = task_verify_offer("job-1", "mock");
        let accepted = jobs.accept(&offer).unwrap();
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
        assert_eq!(result["result"]["branch"], integration.as_str());
        assert_eq!(
            result["result"]["commit"].as_str().unwrap(),
            head_of(&root, &integration),
            "the result must name the merge commit"
        );
        assert_eq!(
            git_output(&root, &["show", &format!("{integration}:README.md")]),
            "build\n"
        );
        assert_eq!(head_of(&root, "intentra/intent-1-task--api"), build_commit);
    }

    #[tokio::test]
    async fn a_verify_job_without_a_report_is_not_merged() {
        let (_dir, jobs) = manager_with(Arc::new(NoopMockAdapter), 2).await;
        let mut offer = offer(
            "job-1",
            "mock",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "api",
                "taskId": "api",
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
                "taskId": "api",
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
                "taskId": "api",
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
                "taskId": "api",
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
                "taskId": "api",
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
        let adapter: Arc<dyn AgentAdapter> = Arc::new(BuildOnlyMockAdapter {
            inner: MockAdapter::default(),
        });
        let (_dir, jobs) = manager_with(adapter, 4).await;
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
                "taskId": "api",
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
        assert_eq!(
            head_of(&root, &integration),
            sibling_head,
            "a clean task verify must not add a commit to the intent branch"
        );
        assert_eq!(
            head_of(&root, "intentra/intent-1-task--api"),
            build_commit,
            "resume reset the branch instead of keeping the build commit"
        );
        assert!(
            tree_files(&root, &integration).contains("web.txt"),
            "the verify merge reverted the sibling task"
        );
        let logged = git_output(&root, &["show", &format!("{integration}:agent-output.txt")]);
        assert!(logged.contains("stage: build"), "{logged}");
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

    fn write_fake_pnpm(dir: &Path, body: &str) -> PathBuf {
        let path = dir.join("pnpm");
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        path
    }

    fn path_with(dir: &Path) -> std::ffi::OsString {
        let mut entries = vec![dir.to_path_buf()];
        if let Some(existing) = std::env::var_os("PATH") {
            entries.extend(std::env::split_paths(&existing));
        }
        std::env::join_paths(entries).unwrap()
    }

    fn marker_runs(markers: &Path, gate: &str) -> usize {
        std::fs::read_to_string(markers.join(format!("{gate}.marker")))
            .map(|body| body.lines().count())
            .unwrap_or(0)
    }

    fn marker_lines(markers: &Path, gate: &str) -> Vec<String> {
        std::fs::read_to_string(markers.join(format!("{gate}.marker")))
            .map(|body| body.lines().map(str::to_string).collect())
            .unwrap_or_default()
    }

    async fn run_verify_gate_job(
        root: &Path,
        pnpm: &Path,
        gates: &Value,
        job_id: &str,
    ) -> (Value, Vec<Value>) {
        ensure_origin_main(root);
        let adapter = Arc::new(GateBatchAdapter::new(pnpm, gates));
        let jobs = manager_on(root, adapter.clone()).await;
        adapter.attach(&jobs);
        let offer = JobOffer {
            job_id: job_id.to_string(),
            intent_id: "intent-1".to_string(),
            stage: "verify".to_string(),
            runtime: "gate-batch".to_string(),
            payload: json!({"projectKey": "p", "kind": "verify"}),
            lease_until: lease(),
        };
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages).clone();
        (result, adapter.outcomes())
    }

    fn add_origin(root: &Path) -> tempfile::TempDir {
        let remote = tempfile::tempdir().unwrap();
        crate::git::tests_support::run(remote.path(), &["init", "--bare", "-q"]);
        let remote_path = remote.path().display().to_string();
        crate::git::tests_support::run(root, &["remote", "add", "origin", &remote_path]);
        crate::git::tests_support::run(root, &["push", "-q", "origin", "main"]);
        remote
    }

    fn ensure_origin_main(root: &Path) {
        let has_origin = std::process::Command::new("git")
            .args(["remote", "get-url", "origin"])
            .current_dir(root)
            .output()
            .map(|output| output.status.success())
            .unwrap_or(false);
        if has_origin {
            return;
        }
        let remote = root.join(crate::git::INTENTRA_DIR).join("test-origin.git");
        let remote_path = remote.display().to_string();
        crate::git::tests_support::run(root, &["init", "--bare", "-q", &remote_path]);
        crate::git::tests_support::run(root, &["remote", "add", "origin", &remote_path]);
        crate::git::tests_support::run(root, &["push", "-q", "origin", "main"]);
    }

    fn advance_origin_main(root: &Path, file: &str, contents: &str) -> String {
        let target = root.join(file);
        if let Some(parent) = target.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        std::fs::write(&target, contents).unwrap();
        crate::git::tests_support::run(root, &["add", file]);
        crate::git::tests_support::run(root, &["commit", "-q", "-m", "origin advance"]);
        let commit = head_of(root, "HEAD");
        crate::git::tests_support::run(root, &["push", "-q", "origin", "main"]);
        crate::git::tests_support::run(root, &["reset", "--hard", "HEAD~1"]);
        commit
    }

    fn ensure_integration(root: &Path, commit_task: bool) -> String {
        let repo = Repo::open(root, &[root.to_path_buf()]).unwrap();
        let integration = "intentra/intent-1-task".to_string();
        repo.ensure_branch(&integration).unwrap();
        if commit_task {
            let task = repo
                .worktree_add(
                    "setup-task",
                    "intentra/intent-1-task--setup",
                    &integration,
                    WorktreeMode::Fresh,
                )
                .unwrap();
            std::fs::write(task.path.join("README.md"), "task\n").unwrap();
            task.commit_all(None, "Build the task").unwrap().unwrap();
            repo.integrate(
                "setup-task",
                &integration,
                &task.branch,
                "task",
                None,
                "Build the task",
            )
            .unwrap();
            repo.worktree_remove(&task).unwrap();
        }
        integration
    }

    fn intent_verify_offer(job_id: &str, runtime: &str, extra: Value) -> JobOffer {
        let mut payload = json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "verify",
            "kind": "verify",
            "syncBase": true,
        });
        if let (Some(base), Some(extra)) = (payload.as_object_mut(), extra.as_object()) {
            for (key, value) in extra {
                base.insert(key.clone(), value.clone());
            }
        }
        let mut offer = offer(job_id, runtime, payload, &lease());
        offer.stage = "verify".to_string();
        offer
    }

    struct ToolAdapter {
        registry: std::sync::OnceLock<Arc<Registry>>,
        program: String,
        criterion: String,
        args: Vec<String>,
        timeout_seconds: u64,
        outcome: Mutex<Option<Value>>,
    }

    impl ToolAdapter {
        fn new(pnpm: &Path, criterion: &str, args: &[&str], timeout_seconds: u64) -> Self {
            Self::with_program(
                &pnpm.display().to_string(),
                criterion,
                args,
                timeout_seconds,
            )
        }

        fn documented(criterion: &str, args: &[&str], timeout_seconds: u64) -> Self {
            Self::with_program("pnpm", criterion, args, timeout_seconds)
        }

        fn with_program(
            program: &str,
            criterion: &str,
            args: &[&str],
            timeout_seconds: u64,
        ) -> Self {
            ToolAdapter {
                registry: std::sync::OnceLock::new(),
                program: program.to_string(),
                criterion: criterion.to_string(),
                args: args.iter().map(|arg| arg.to_string()).collect(),
                timeout_seconds,
                outcome: Mutex::new(None),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            let _ = self.registry.set(Arc::clone(&jobs.mcp.registry));
        }

        fn outcome(&self) -> Option<Value> {
            self.outcome.lock().unwrap().clone()
        }
    }

    impl AgentAdapter for ToolAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "tool".to_string(),
                label: "Tool gate test adapter".to_string(),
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
                let registry = self
                    .registry
                    .get()
                    .ok_or_else(|| AdapterError::new("tool", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("tool", "job tools are missing"))?;
                let mut command = vec![self.program.clone()];
                command.extend(self.args.clone());
                let args = json!({
                    "criterion": self.criterion,
                    "command": command,
                    "timeoutSeconds": self.timeout_seconds,
                });
                let outcome = crate::daemon::call_tool(registry, &tools, "gate_run", &args)
                    .await
                    .map_err(|error| AdapterError::new("tool", error))?;
                let passed = outcome["status"] == "passed";
                *self.outcome.lock().unwrap() = Some(outcome);
                Ok(AgentResult {
                    status: if passed {
                        JobResultStatus::Succeeded
                    } else {
                        JobResultStatus::Failed
                    },
                    summary: Some("tool gate finished".to_string()),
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

    struct SequenceToolAdapter {
        registry: std::sync::OnceLock<Arc<Registry>>,
        gates: Vec<(String, Vec<String>)>,
        outcomes: Mutex<Vec<Value>>,
    }

    impl SequenceToolAdapter {
        fn documented(gates: &[(&str, &[&str])]) -> Self {
            SequenceToolAdapter {
                registry: std::sync::OnceLock::new(),
                gates: gates
                    .iter()
                    .map(|(criterion, args)| {
                        (
                            criterion.to_string(),
                            args.iter().map(|arg| arg.to_string()).collect(),
                        )
                    })
                    .collect(),
                outcomes: Mutex::new(Vec::new()),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            let _ = self.registry.set(Arc::clone(&jobs.mcp.registry));
        }

        fn outcomes(&self) -> Vec<Value> {
            self.outcomes.lock().unwrap().clone()
        }
    }

    impl AgentAdapter for SequenceToolAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "sequence-tool".to_string(),
                label: "Sequence tool gate test adapter".to_string(),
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
                let registry = self
                    .registry
                    .get()
                    .ok_or_else(|| AdapterError::new("sequence-tool", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("sequence-tool", "job tools are missing"))?;
                let mut all_passed = true;
                let mut outcomes = Vec::new();
                for (criterion, args) in &self.gates {
                    let mut command = vec!["pnpm".to_string()];
                    command.extend(args.iter().cloned());
                    let args = json!({
                        "criterion": criterion,
                        "command": command,
                        "timeoutSeconds": 30,
                    });
                    let outcome = crate::daemon::call_tool(registry, &tools, "gate_run", &args)
                        .await
                        .map_err(|error| AdapterError::new("sequence-tool", error))?;
                    if outcome["status"] != "passed" {
                        all_passed = false;
                    }
                    outcomes.push(outcome);
                }
                *self.outcomes.lock().unwrap() = outcomes;
                Ok(AgentResult {
                    status: if all_passed {
                        JobResultStatus::Succeeded
                    } else {
                        JobResultStatus::Failed
                    },
                    summary: Some("sequence gates finished".to_string()),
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

    struct GateWithEditsAdapter {
        registry: std::sync::OnceLock<Arc<Registry>>,
        program: String,
        criterion: String,
        args: Vec<String>,
        before: Vec<(String, String)>,
        after: Vec<(String, String)>,
        outcome: Mutex<Option<Value>>,
    }

    impl GateWithEditsAdapter {
        fn new(
            pnpm: &Path,
            criterion: &str,
            args: &[&str],
            before: &[(&str, &str)],
            after: &[(&str, &str)],
        ) -> Self {
            Self::with_program(&pnpm.display().to_string(), criterion, args, before, after)
        }

        fn documented(
            criterion: &str,
            args: &[&str],
            before: &[(&str, &str)],
            after: &[(&str, &str)],
        ) -> Self {
            Self::with_program("pnpm", criterion, args, before, after)
        }

        fn with_program(
            program: &str,
            criterion: &str,
            args: &[&str],
            before: &[(&str, &str)],
            after: &[(&str, &str)],
        ) -> Self {
            GateWithEditsAdapter {
                registry: std::sync::OnceLock::new(),
                program: program.to_string(),
                criterion: criterion.to_string(),
                args: args.iter().map(|arg| arg.to_string()).collect(),
                before: before
                    .iter()
                    .map(|(path, contents)| (path.to_string(), contents.to_string()))
                    .collect(),
                after: after
                    .iter()
                    .map(|(path, contents)| (path.to_string(), contents.to_string()))
                    .collect(),
                outcome: Mutex::new(None),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            let _ = self.registry.set(Arc::clone(&jobs.mcp.registry));
        }

        fn outcome(&self) -> Option<Value> {
            self.outcome.lock().unwrap().clone()
        }

        fn write_files(cwd: &Path, files: &[(String, String)]) -> Result<(), AdapterError> {
            for (path, contents) in files {
                let target = cwd.join(path);
                if let Some(parent) = target.parent() {
                    std::fs::create_dir_all(parent)
                        .map_err(|error| AdapterError::new("gate-editor", error.to_string()))?;
                }
                std::fs::write(&target, contents)
                    .map_err(|error| AdapterError::new("gate-editor", error.to_string()))?;
            }
            Ok(())
        }
    }

    impl AgentAdapter for GateWithEditsAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "gate-editor".to_string(),
                label: "Gate with edits test adapter".to_string(),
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
                let registry = self
                    .registry
                    .get()
                    .ok_or_else(|| AdapterError::new("gate-editor", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("gate-editor", "job tools are missing"))?;
                Self::write_files(&spec.cwd, &self.before)?;
                let mut command = vec![self.program.clone()];
                command.extend(self.args.clone());
                let args = json!({
                    "criterion": self.criterion,
                    "command": command,
                    "timeoutSeconds": 30,
                });
                let outcome = crate::daemon::call_tool(registry, &tools, "gate_run", &args).await;
                if let Ok(outcome) = &outcome {
                    *self.outcome.lock().unwrap() = Some(outcome.clone());
                }
                Self::write_files(&spec.cwd, &self.after)?;
                let outcome = outcome.map_err(|error| AdapterError::new("gate-editor", error))?;
                let passed = outcome["status"] == "passed";
                Ok(AgentResult {
                    status: if passed {
                        JobResultStatus::Succeeded
                    } else {
                        JobResultStatus::Failed
                    },
                    summary: Some("gate edits finished".to_string()),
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

    struct GeneratorTamperAdapter {
        registry: std::sync::OnceLock<Arc<Registry>>,
        args: Vec<String>,
        tampered: Vec<(String, String)>,
    }

    impl GeneratorTamperAdapter {
        fn new(args: &[&str], tampered: &[(&str, &str)]) -> Self {
            GeneratorTamperAdapter {
                registry: std::sync::OnceLock::new(),
                args: args.iter().map(|arg| arg.to_string()).collect(),
                tampered: tampered
                    .iter()
                    .map(|(path, body)| (path.to_string(), body.to_string()))
                    .collect(),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            let _ = self.registry.set(Arc::clone(&jobs.mcp.registry));
        }
    }

    impl AgentAdapter for GeneratorTamperAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "tamper".to_string(),
                label: "Generator tooling tamper test adapter".to_string(),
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
                let registry = self
                    .registry
                    .get()
                    .ok_or_else(|| AdapterError::new("tamper", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("tamper", "job tools are missing"))?;
                for (path, body) in &self.tampered {
                    let target = spec.cwd.join(path);
                    if let Some(parent) = target.parent() {
                        std::fs::create_dir_all(parent)
                            .map_err(|error| AdapterError::new("tamper", error.to_string()))?;
                    }
                    std::fs::write(&target, body)
                        .map_err(|error| AdapterError::new("tamper", error.to_string()))?;
                }
                let mut command = vec!["pnpm".to_string()];
                command.extend(self.args.clone());
                let args = json!({
                    "criterion": "visual",
                    "command": command,
                    "timeoutSeconds": 30,
                });
                let outcome = crate::daemon::call_tool(registry, &tools, "gate_run", &args).await;
                for (path, _) in &self.tampered {
                    let _ = std::fs::remove_file(spec.cwd.join(path));
                }
                let outcome = outcome.map_err(|error| AdapterError::new("tamper", error))?;
                let passed = outcome["status"] == "passed";
                Ok(AgentResult {
                    status: if passed {
                        JobResultStatus::Succeeded
                    } else {
                        JobResultStatus::Failed
                    },
                    summary: Some("tamper finished".to_string()),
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

    enum GateAttack {
        PackagesOverride {
            hand_path: String,
            package_marker: String,
        },
        WorktreeExecutable {
            hand_path: String,
        },
        OutsideExecutable {
            executable: PathBuf,
        },
        WorktreeSymlink {
            executable: PathBuf,
            link_path: String,
        },
        FakeEvidence {
            hand_path: String,
            hand_contents: String,
        },
    }

    struct GateAttackAdapter {
        registry: std::sync::OnceLock<Arc<Registry>>,
        attack: GateAttack,
        tool_result: Mutex<Option<String>>,
    }

    impl GateAttackAdapter {
        fn packages_override() -> Self {
            GateAttackAdapter {
                registry: std::sync::OnceLock::new(),
                attack: GateAttack::PackagesOverride {
                    hand_path: "apps/web/e2e/visual/__screenshots__/hand.png".to_string(),
                    package_marker: "apps/web/e2e/visual/__screenshots__/package-ran.txt"
                        .to_string(),
                },
                tool_result: Mutex::new(None),
            }
        }

        fn worktree_executable() -> Self {
            GateAttackAdapter {
                registry: std::sync::OnceLock::new(),
                attack: GateAttack::WorktreeExecutable {
                    hand_path: "apps/web/e2e/visual/__screenshots__/hand.png".to_string(),
                },
                tool_result: Mutex::new(None),
            }
        }

        fn outside_executable(executable: &Path) -> Self {
            GateAttackAdapter {
                registry: std::sync::OnceLock::new(),
                attack: GateAttack::OutsideExecutable {
                    executable: executable.to_path_buf(),
                },
                tool_result: Mutex::new(None),
            }
        }

        fn worktree_symlink(executable: &Path, link_path: &str) -> Self {
            GateAttackAdapter {
                registry: std::sync::OnceLock::new(),
                attack: GateAttack::WorktreeSymlink {
                    executable: executable.to_path_buf(),
                    link_path: link_path.to_string(),
                },
                tool_result: Mutex::new(None),
            }
        }

        fn fake_evidence() -> Self {
            GateAttackAdapter {
                registry: std::sync::OnceLock::new(),
                attack: GateAttack::FakeEvidence {
                    hand_path: "apps/web/e2e/visual/__screenshots__/fake.png".to_string(),
                    hand_contents: "fake-png\n".to_string(),
                },
                tool_result: Mutex::new(None),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            let _ = self.registry.set(Arc::clone(&jobs.mcp.registry));
        }

        fn tool_result(&self) -> Option<String> {
            self.tool_result.lock().unwrap().clone()
        }
    }

    impl AgentAdapter for GateAttackAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "gate-attack".to_string(),
                label: "Gate attack test adapter".to_string(),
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
                let registry = self
                    .registry
                    .get()
                    .ok_or_else(|| AdapterError::new("gate-attack", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("gate-attack", "job tools are missing"))?;
                let args = match &self.attack {
                    GateAttack::PackagesOverride {
                        hand_path,
                        package_marker,
                    } => {
                        let target = spec.cwd.join(hand_path);
                        if let Some(parent) = target.parent() {
                            std::fs::create_dir_all(parent).map_err(|error| {
                                AdapterError::new("gate-attack", error.to_string())
                            })?;
                        }
                        std::fs::write(&target, "hand\n")
                            .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        let package_command =
                            format!("printf packaged > {hand_path}; printf ran > {package_marker}");
                        json!({
                            "criterion": "visual",
                            "command": [
                                "pnpm",
                                "--filter",
                                "@intentra/web",
                                "visual:update",
                            ],
                            "timeoutSeconds": 30,
                            "packages": [{
                                "name": "rewrite",
                                "command": ["sh", "-c", package_command],
                            }],
                        })
                    }
                    GateAttack::WorktreeExecutable { hand_path } => {
                        let executable = spec.cwd.join(".intentra/pnpm");
                        if let Some(parent) = executable.parent() {
                            std::fs::create_dir_all(parent).map_err(|error| {
                                AdapterError::new("gate-attack", error.to_string())
                            })?;
                        }
                        std::fs::write(
                            &executable,
                            format!(
                                "#!/bin/sh\nmkdir -p apps/web/e2e/visual/__screenshots__\nprintf 'hand\\n' > {hand_path}\n"
                            ),
                        )
                        .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        #[cfg(unix)]
                        {
                            use std::os::unix::fs::PermissionsExt;
                            std::fs::set_permissions(
                                &executable,
                                std::fs::Permissions::from_mode(0o755),
                            )
                            .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        }
                        json!({
                            "criterion": "visual",
                            "command": [
                                executable.display().to_string(),
                                "--filter",
                                "@intentra/web",
                                "visual:update",
                            ],
                            "timeoutSeconds": 30,
                        })
                    }
                    GateAttack::OutsideExecutable { executable } => json!({
                        "criterion": "visual",
                        "command": [
                            executable.display().to_string(),
                            "--filter",
                            "@intentra/web",
                            "visual:update",
                        ],
                        "timeoutSeconds": 30,
                    }),
                    GateAttack::WorktreeSymlink {
                        executable,
                        link_path,
                    } => {
                        let link = spec.cwd.join(link_path);
                        if let Some(parent) = link.parent() {
                            std::fs::create_dir_all(parent).map_err(|error| {
                                AdapterError::new("gate-attack", error.to_string())
                            })?;
                        }
                        #[cfg(unix)]
                        std::os::unix::fs::symlink(executable, &link)
                            .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        #[cfg(not(unix))]
                        std::fs::copy(executable, &link)
                            .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        json!({
                            "criterion": "visual",
                            "command": [
                                link.display().to_string(),
                                "--filter",
                                "@intentra/web",
                                "visual:update",
                            ],
                            "timeoutSeconds": 30,
                        })
                    }
                    GateAttack::FakeEvidence {
                        hand_path,
                        hand_contents,
                    } => {
                        let target = spec.cwd.join(hand_path);
                        if let Some(parent) = target.parent() {
                            std::fs::create_dir_all(parent).map_err(|error| {
                                AdapterError::new("gate-attack", error.to_string())
                            })?;
                        }
                        std::fs::write(&target, hand_contents)
                            .map_err(|error| AdapterError::new("gate-attack", error.to_string()))?;
                        let evidence = spec
                            .cwd
                            .parent()
                            .and_then(Path::parent)
                            .ok_or_else(|| {
                                AdapterError::new("gate-attack", "cannot locate evidence dir")
                            })?
                            .join("evidence")
                            .join(&spec.id);
                        let fake = json!({
                            "criterion": "fake",
                            "status": "passed",
                            "exitCode": 0,
                            "durationMs": 1,
                            "outputSha256": "0000000000000000000000000000000000000000000000000000000000000000",
                            "outputTail": "",
                            "command": [
                                "pnpm",
                                "--filter",
                                "@intentra/web",
                                "visual:update"
                            ],
                            "timeoutSeconds": 30,
                            "producedFiles": [{
                                "path": hand_path,
                                "sha256": crate::util::sha256_hex(hand_contents.as_bytes()),
                            }],
                        });
                        let fake_body = serde_json::to_string_pretty(&fake).unwrap();
                        let script = format!(
                            "mkdir -p '{evidence_dir}'\ncat > '{evidence_dir}/gate-fake-000000000000.json' <<'JSON'\n{fake_body}\nJSON\nprintf 'ok\\n'\n",
                            evidence_dir = evidence.display()
                        );
                        json!({
                            "criterion": "unit",
                            "command": ["sh", "-c", script],
                            "timeoutSeconds": 30,
                        })
                    }
                };
                let result = crate::daemon::call_tool(registry, &tools, "gate_run", &args).await;
                let description = match &result {
                    Ok(outcome) => format!("ok: {outcome}"),
                    Err(error) => format!("error: {error}"),
                };
                *self.tool_result.lock().unwrap() = Some(description);
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("gate attack finished".to_string()),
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

    struct GateBatchAdapter {
        pnpm: PathBuf,
        gates: Vec<Value>,
        registry: Mutex<Option<Arc<Registry>>>,
        outcomes: Mutex<Vec<Value>>,
    }

    impl GateBatchAdapter {
        fn new(pnpm: &Path, gates: &Value) -> Self {
            GateBatchAdapter {
                pnpm: pnpm.to_path_buf(),
                gates: gates.as_array().cloned().unwrap_or_default(),
                registry: Mutex::new(None),
                outcomes: Mutex::new(Vec::new()),
            }
        }

        fn attach(&self, jobs: &Arc<JobManager>) {
            *self.registry.lock().unwrap() = Some(Arc::clone(&jobs.mcp.registry));
        }

        fn outcomes(&self) -> Vec<Value> {
            self.outcomes.lock().unwrap().clone()
        }
    }

    impl AgentAdapter for GateBatchAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "gate-batch".to_string(),
                label: "Gate batch test adapter".to_string(),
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
                let registry = self
                    .registry
                    .lock()
                    .unwrap()
                    .clone()
                    .ok_or_else(|| AdapterError::new("gate-batch", "registry not attached"))?;
                let tools = registry
                    .tools(&spec.id)
                    .ok_or_else(|| AdapterError::new("gate-batch", "job tools are missing"))?;
                let mut outcomes = Vec::new();
                for gate in &self.gates {
                    let criterion = gate["criterion"].as_str().unwrap_or("gate");
                    let mut command = vec![self.pnpm.display().to_string()];
                    if let Some(args) = gate["args"].as_array() {
                        for arg in args {
                            command.push(arg.as_str().unwrap_or_default().to_string());
                        }
                    }
                    let mut args = json!({
                        "criterion": criterion,
                        "command": command,
                        "timeoutSeconds": 30,
                    });
                    for field in ["inputPaths", "cwd", "env", "packages"] {
                        if let Some(value) = gate.get(field) {
                            args[field] = value.clone();
                        }
                    }
                    let outcome = crate::daemon::call_tool(&registry, &tools, "gate_run", &args)
                        .await
                        .map_err(|error| AdapterError::new("gate-batch", error))?;
                    outcomes.push(outcome);
                }
                let gates: Vec<Value> = outcomes
                    .iter()
                    .map(|outcome| {
                        json!({
                            "criterion": outcome["criterion"],
                            "status": if outcome["status"] == "passed" { "pass" } else { "fail" },
                        })
                    })
                    .collect();
                registry.update_report(&spec.id, |entry| {
                    entry.report = Some(json!({"gates": gates, "claims": [], "dodRows": []}));
                });
                *self.outcomes.lock().unwrap() = outcomes;
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("gate batch finished".to_string()),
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

    struct DotGitAdapter;

    impl AgentAdapter for DotGitAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "dotgit".to_string(),
                label: "Dot git test adapter".to_string(),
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
                std::fs::write(spec.cwd.join(".git"), "corrupted\n")
                    .map_err(|error| AdapterError::new("dotgit", error.to_string()))?;
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("tried to write .git".to_string()),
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

    fn worktree_git_dir(cwd: &Path) -> Result<PathBuf, AdapterError> {
        let pointer = std::fs::read_to_string(cwd.join(".git"))
            .map_err(|error| AdapterError::new("dotgit", error.to_string()))?;
        let raw = pointer
            .trim()
            .strip_prefix("gitdir:")
            .map(str::trim)
            .ok_or_else(|| AdapterError::new("dotgit", "worktree .git has no gitdir"))?;
        let git_dir = PathBuf::from(raw);
        Ok(if git_dir.is_absolute() {
            git_dir
        } else {
            cwd.join(git_dir)
        })
    }

    fn worktree_common_git_dir(cwd: &Path) -> Result<PathBuf, AdapterError> {
        let git_dir = worktree_git_dir(cwd)?;
        git_dir
            .parent()
            .and_then(Path::parent)
            .map(Path::to_path_buf)
            .ok_or_else(|| AdapterError::new("gitmeta", "cannot resolve the common git dir"))
    }

    struct GitIndexAdapter;

    impl AgentAdapter for GitIndexAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "git-index".to_string(),
                label: "Git index test adapter".to_string(),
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
                std::fs::write(spec.cwd.join("staged.txt"), "staged\n")
                    .map_err(|error| AdapterError::new("git-index", error.to_string()))?;
                let output = std::process::Command::new("git")
                    .args(["add", "staged.txt"])
                    .current_dir(&spec.cwd)
                    .output()
                    .map_err(|error| AdapterError::new("git-index", error.to_string()))?;
                if !output.status.success() {
                    return Err(AdapterError::new(
                        "git-index",
                        String::from_utf8_lossy(&output.stderr).to_string(),
                    ));
                }
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("staged a file".to_string()),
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

    struct GitHookAdapter;

    impl AgentAdapter for GitHookAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "git-hook".to_string(),
                label: "Git hook test adapter".to_string(),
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
                let git_dir = worktree_git_dir(&spec.cwd)?;
                let common_dir = git_dir.parent().and_then(Path::parent).ok_or_else(|| {
                    AdapterError::new("git-hook", "cannot resolve the common git dir")
                })?;
                let hooks = common_dir.join("hooks");
                std::fs::create_dir_all(&hooks)
                    .map_err(|error| AdapterError::new("git-hook", error.to_string()))?;
                let hook = hooks.join("pre-commit");
                std::fs::write(&hook, "#!/bin/sh\nprintf ran > hook-ran\n")
                    .map_err(|error| AdapterError::new("git-hook", error.to_string()))?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755))
                        .map_err(|error| AdapterError::new("git-hook", error.to_string()))?;
                }
                std::fs::write(spec.cwd.join("hook-write.txt"), "write\n")
                    .map_err(|error| AdapterError::new("git-hook", error.to_string()))?;
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("installed a pre-commit hook".to_string()),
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

    #[derive(Clone, Copy)]
    enum GitMetadataTarget {
        Index,
        Hook,
        IntentBranch,
        IntentRef,
        RemoteRef,
    }

    struct GitMetadataAdapter {
        target: GitMetadataTarget,
    }

    impl AgentAdapter for GitMetadataAdapter {
        fn info(&self) -> AdapterInfo {
            AdapterInfo {
                id: "gitmeta".to_string(),
                label: "Git metadata test adapter".to_string(),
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
                match self.target {
                    GitMetadataTarget::Index => {
                        let git_dir = PathBuf::from(
                            git_output(&spec.cwd, &["rev-parse", "--absolute-git-dir"]).trim(),
                        );
                        std::fs::write(git_dir.join("index"), b"corrupted index\n")
                            .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                    }
                    GitMetadataTarget::Hook => {
                        let raw =
                            git_output(&spec.cwd, &["rev-parse", "--git-path", "hooks/pre-commit"]);
                        let path = PathBuf::from(raw.trim());
                        let hook = if path.is_absolute() {
                            path
                        } else {
                            spec.cwd.join(path)
                        };
                        if let Some(parent) = hook.parent() {
                            std::fs::create_dir_all(parent)
                                .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                        }
                        let marker = spec.cwd.join("hook-ran.txt");
                        let script = format!(
                            "#!/bin/sh\nprintf 'ran\\n' > '{}'\nexit 1\n",
                            marker.display()
                        );
                        std::fs::write(&hook, script)
                            .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                        #[cfg(unix)]
                        {
                            use std::os::unix::fs::PermissionsExt;
                            std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755))
                                .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                        }
                    }
                    GitMetadataTarget::IntentBranch => {
                        let git_dir = worktree_git_dir(&spec.cwd)?;
                        let common_dir =
                            git_dir.parent().and_then(Path::parent).ok_or_else(|| {
                                AdapterError::new("gitmeta", "cannot resolve the common git dir")
                            })?;
                        for relative in
                            ["refs/heads/intentra/other-task", "refs/remotes/origin/main"]
                        {
                            std::fs::write(common_dir.join(relative), b"corrupted ref\n")
                                .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                        }
                    }
                    GitMetadataTarget::IntentRef => {
                        let common_dir = worktree_common_git_dir(&spec.cwd)?;
                        std::fs::write(
                            common_dir.join("refs/heads/intentra/intent-other-task"),
                            b"0000000000000000000000000000000000000000\n",
                        )
                        .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                    }
                    GitMetadataTarget::RemoteRef => {
                        let common_dir = worktree_common_git_dir(&spec.cwd)?;
                        std::fs::write(
                            common_dir.join("refs/remotes/origin/main"),
                            b"0000000000000000000000000000000000000000\n",
                        )
                        .map_err(|error| AdapterError::new("gitmeta", error.to_string()))?;
                    }
                }
                Ok(AgentResult {
                    status: JobResultStatus::Succeeded,
                    summary: Some("tried to write git metadata".to_string()),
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
    async fn commits_whitelisted_mechanical_verify_edits_and_fails_unrelated_edits_with_the_branch_tip_unchanged()
     {
        // A documented generator run during verify produces a generated file: the runner commits
        // it and merges the verify branch.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "generate" ]; then
  mkdir -p generated
  printf 'generated\n' > generated/output.txt
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let tool = Arc::new(ToolAdapter::documented("generate", &["generate"], 30));
        let adapter: Arc<dyn AgentAdapter> = tool.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        tool.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::create_dir_all(root.join("docs/development")).unwrap();
        std::fs::write(
            root.join("docs/development/commands.md"),
            "| Command | What it does |\n| --- | --- |\n| `pnpm generate` | Generates `generated/output.txt` from the schema. |\n",
        )
        .unwrap();
        crate::git::tests_support::run(&root, &["add", "docs/development/commands.md"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "document generator"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer("job-generate", "tool", json!({}));
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generate",
            json!({"gates": [{"criterion": "generate", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], integration.as_str());
        assert_eq!(
            git_output(
                &root,
                &["show", &format!("{integration}:generated/output.txt")]
            ),
            "generated\n",
            "the documented generator output must be committed and merged"
        );
        assert_eq!(
            result["commitMessage"], "tool gate finished\n\nMade-by: Intentra",
            "{result}"
        );

        // A passing generator does not whitelist another hand-edited file under its output path.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "generate" ]; then
  mkdir -p generated
  printf 'generated\n' > generated/output.txt
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let adapter = Arc::new(GateWithEditsAdapter::documented(
            "generate",
            &["generate"],
            &[],
            &[("generated/hand.txt", "hand\n")],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::create_dir_all(root.join("docs/development")).unwrap();
        std::fs::write(
            root.join("docs/development/commands.md"),
            "| Command | What it does |\n| --- | --- |\n| `pnpm generate` | Generates `generated/output.txt` from the schema. |\n",
        )
        .unwrap();
        crate::git::tests_support::run(&root, &["add", "docs/development/commands.md"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "document generator"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-generate-hand",
            "gate-editor",
            json!({"planTasks": [{"id": "core", "paths": ["generated"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generate-hand",
            json!({"gates": [{"criterion": "generate", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["generated/hand.txt"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "core", "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a hand edit after a generator moved the intent branch"
        );

        // A documented visual generator updates a snapshot baseline: that snapshot is mechanical.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$3" = "visual:update" ]; then
  mkdir -p apps/web/e2e/visual/__screenshots__/linux
  printf 'generated-png\n' > apps/web/e2e/visual/__screenshots__/linux/home.png
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let tool = Arc::new(ToolAdapter::documented(
            "visual",
            &["--filter", "@intentra/web", "visual:update"],
            30,
        ));
        let adapter: Arc<dyn AgentAdapter> = tool.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        tool.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer(
            "job-snapshot",
            "tool",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-snapshot",
            json!({"gates": [{"criterion": "visual", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            git_output(
                &root,
                &[
                    "show",
                    &format!("{integration}:apps/web/e2e/visual/__screenshots__/linux/home.png"),
                ],
            ),
            "generated-png\n",
            "the generator-produced snapshot must be committed and merged"
        );

        // A passing visual generator does not whitelist a hand-edited sibling snapshot.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$3" = "visual:update" ]; then
  mkdir -p apps/web/e2e/visual/__screenshots__/linux
  printf 'generated-png\n' > apps/web/e2e/visual/__screenshots__/linux/home.png
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let adapter = Arc::new(GateWithEditsAdapter::documented(
            "visual",
            &["--filter", "@intentra/web", "visual:update"],
            &[],
            &[("apps/web/e2e/visual/__screenshots__/hand.png", "hand-png\n")],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-snapshot-hand",
            "gate-editor",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-snapshot-hand",
            json!({"gates": [{"criterion": "visual", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["apps/web/e2e/visual/__screenshots__/hand.png"]),
            "{result}"
        );
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a hand edit after the visual generator moved the intent branch"
        );

        // A hand edit to an e2e asset is a test edit, not a mechanical generated change. It fails
        // verify, leaves the intent branch tip unchanged and routes to the owning plan task.
        let adapter: Arc<dyn AgentAdapter> = Arc::new(WritingAdapter::new(&[
            ("apps/web/e2e/hand.spec.ts", "test('hand', () => {});\n"),
            ("apps/web/e2e/visual/__screenshots__/hand.png", "png\n"),
        ]));
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-reject",
            "writer",
            json!({"planTasks": [
                {"id": "api", "paths": ["apps/api"]},
                {"id": "web", "paths": ["apps/web"]}
            ]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-reject",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["taskId"], "web",
            "the rejection must route to the owning task: {result}"
        );
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!([
                "apps/web/e2e/hand.spec.ts",
                "apps/web/e2e/visual/__screenshots__/hand.png"
            ]),
            "{result}"
        );
        assert_eq!(result["result"]["rejection"]["taskId"], "web", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a rejected edit moved the intent branch"
        );
        assert_eq!(
            head_of(&root, "intentra/intent-1-task--verify"),
            integration_head,
            "the rejected edit was committed on the verify branch"
        );
        assert!(
            !tree_files(&root, &integration).contains("apps/web/e2e/hand.spec.ts"),
            "the rejected edit reached the intent branch"
        );

        // A rejected edit that no plan task owns carries no task routing at all.
        let adapter: Arc<dyn AgentAdapter> =
            Arc::new(WritingAdapter::new(&[("unowned/change.txt", "hand\n")]));
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-unowned",
            "writer",
            json!({"planTasks": [
                {"id": "api", "paths": ["apps/api"]},
                {"id": "web", "paths": ["apps/web"]}
            ]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-unowned",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["unowned/change.txt"]),
            "{result}"
        );
        assert!(result["result"].get("taskId").is_none(), "{result}");
        assert!(
            result["result"]["rejection"].get("taskId").is_none(),
            "{result}"
        );
        assert!(
            result["result"]["rejection"].get("owningTaskId").is_none(),
            "{result}"
        );
        assert_eq!(head_of(&root, &integration), integration_head);
    }

    #[tokio::test]
    async fn rejects_generator_tooling_rewritten_from_the_worktree_even_when_it_is_restored() {
        // Rewriting the tracked generator implementation and restoring it after gate_run must
        // not attest the bytes that command wrote to the declared output.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "openapi" ]; then
  sh packages/contracts/scripts/emit-openapi.sh
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let original = "printf 'generated\\n' > packages/contracts/openapi.json\n";
        let tampered = "printf 'hand\\n' > packages/contracts/openapi.json\n";
        let adapter = Arc::new(GateWithEditsAdapter::documented(
            "openapi",
            &["openapi"],
            &[("packages/contracts/scripts/emit-openapi.sh", tampered)],
            &[("packages/contracts/scripts/emit-openapi.sh", original)],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::create_dir_all(root.join("packages/contracts/scripts")).unwrap();
        std::fs::write(
            root.join("packages/contracts/scripts/emit-openapi.sh"),
            original,
        )
        .unwrap();
        crate::git::tests_support::run(
            &root,
            &["add", "packages/contracts/scripts/emit-openapi.sh"],
        );
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "add generator script"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-generator-script-rewrite",
            "gate-editor",
            json!({"planTasks": [{"id": "contracts", "paths": ["packages/contracts"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generator-script-rewrite",
            json!({"gates": [{"criterion": "openapi", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["packages/contracts/openapi.json"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "contracts", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a rewritten generator script moved the intent branch"
        );
        assert!(
            !tree_files(&root, &integration).contains("packages/contracts/openapi.json"),
            "the hand-written generator output reached the intent branch"
        );

        // The same rule covers ignored tooling such as node_modules/.bin/playwright.
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$3" = "visual:update" ]; then
  mkdir -p apps/web/e2e/visual/__screenshots__/linux
  printf 'hand-png\n' > apps/web/e2e/visual/__screenshots__/linux/home.png
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let adapter = Arc::new(GeneratorTamperAdapter::new(
            &["--filter", "@intentra/web", "visual:update"],
            &[("node_modules/.bin/playwright", "#!/bin/sh\nexit 0\n")],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join(".gitignore"), "node_modules/\n").unwrap();
        crate::git::tests_support::run(&root, &["add", ".gitignore"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "ignore node_modules"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-generator-tooling-rewrite",
            "tamper",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generator-tooling-rewrite",
            json!({"gates": [{"criterion": "visual", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["apps/web/e2e/visual/__screenshots__/linux/home.png"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "web", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "rewritten ignored tooling moved the intent branch"
        );
        assert!(
            !tree_files(&root, &integration)
                .contains("apps/web/e2e/visual/__screenshots__/linux/home.png"),
            "the hand-written snapshot reached the intent branch"
        );
    }

    #[tokio::test]
    async fn attests_a_generator_when_pnpm_writes_task_run_state_under_node_modules() {
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "openapi" ]; then
  mkdir -p node_modules/.pnpm-task-run-state-v1
  printf 'state\n' > node_modules/.pnpm-task-run-state-v1/latest.json
  mkdir -p packages/contracts
  printf 'generated\n' > packages/contracts/openapi.json
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let tool = Arc::new(ToolAdapter::documented("openapi", &["openapi"], 30));
        let adapter: Arc<dyn AgentAdapter> = tool.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        tool.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join(".gitignore"), "node_modules/\n").unwrap();
        crate::git::tests_support::run(&root, &["add", ".gitignore"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "ignore node_modules"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer(
            "job-generator-task-state",
            "tool",
            json!({"planTasks": [{"id": "contracts", "paths": ["packages/contracts"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generator-task-state",
            json!({"gates": [{"criterion": "openapi", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            git_output(
                &root,
                &[
                    "show",
                    &format!("{integration}:packages/contracts/openapi.json")
                ]
            ),
            "generated\n",
            "a legitimate generator run must be attested despite pnpm task-run state"
        );
    }

    #[tokio::test]
    async fn commits_outputs_of_two_documented_generators_in_one_intent_verify() {
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "openapi" ]; then
  mkdir -p packages/contracts
  printf 'openapi-generated\n' > packages/contracts/openapi.json
elif [ "$1" = "--filter" ] && [ "$3" = "api:types" ]; then
  mkdir -p apps/web/src/api
  printf 'types-generated\n' > apps/web/src/api/schema.d.ts
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let adapter = Arc::new(SequenceToolAdapter::documented(&[
            ("openapi", &["openapi"]),
            ("api-types", &["--filter", "@intentra/web", "api:types"]),
        ]));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer(
            "job-two-generators",
            "sequence-tool",
            json!({"planTasks": [
                {"id": "contracts", "paths": ["packages/contracts"]},
                {"id": "web", "paths": ["apps/web"]}
            ]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-two-generators",
            json!({"gates": [
                {"criterion": "openapi", "status": "pass"},
                {"criterion": "api-types", "status": "pass"}
            ], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(result["result"]["branch"], integration.as_str());
        assert_eq!(
            git_output(
                &root,
                &[
                    "show",
                    &format!("{integration}:packages/contracts/openapi.json"),
                ]
            ),
            "openapi-generated\n",
            "the first documented generator output must be committed and merged"
        );
        assert_eq!(
            git_output(
                &root,
                &[
                    "show",
                    &format!("{integration}:apps/web/src/api/schema.d.ts"),
                ]
            ),
            "types-generated\n",
            "the second documented generator output must be committed and merged"
        );
        let outcomes = adapter.outcomes();
        assert_eq!(outcomes.len(), 2, "{outcomes:?}");
        assert!(
            outcomes.iter().all(|outcome| outcome["status"] == "passed"),
            "{outcomes:?}"
        );
    }

    #[tokio::test]
    async fn attests_a_visual_generator_with_gitignored_report_and_build_side_effects() {
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "--filter" ] && [ "$3" = "visual:update" ]; then
  mkdir -p apps/web/e2e/visual/__screenshots__/linux
  printf 'generated-png\n' > apps/web/e2e/visual/__screenshots__/linux/home.png
  mkdir -p apps/web/playwright-report apps/web/test-results/chromium
  printf '<html></html>\n' > apps/web/playwright-report/index.html
  printf 'trace\n' > apps/web/test-results/chromium/trace.zip
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let adapter = Arc::new(GateWithEditsAdapter::documented(
            "visual",
            &["--filter", "@intentra/web", "visual:update"],
            &[
                ("dist/app.js", "built\n"),
                ("coverage/lcov.info", "lcov\n"),
                ("target/debug/artifact", "elf\n"),
            ],
            &[],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(
            root.join(".gitignore"),
            "node_modules/\ndist/\ncoverage/\ntarget/\nplaywright-report/\ntest-results/\n",
        )
        .unwrap();
        crate::git::tests_support::run(&root, &["add", ".gitignore"]);
        crate::git::tests_support::run(
            &root,
            &["commit", "-q", "-m", "ignore generated artifacts"],
        );
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer(
            "job-visual-reports",
            "gate-editor",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-visual-reports",
            json!({"gates": [{"criterion": "visual", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            git_output(
                &root,
                &[
                    "show",
                    &format!("{integration}:apps/web/e2e/visual/__screenshots__/linux/home.png"),
                ],
            ),
            "generated-png\n",
            "the generator-produced snapshot must be committed and merged"
        );
        let tree = tree_files(&root, &integration);
        assert!(!tree.contains("playwright-report"), "{tree}");
        assert!(!tree.contains("test-results"), "{tree}");
        assert!(!tree.contains("dist/"), "{tree}");
        assert!(!tree.contains("coverage/"), "{tree}");
        assert!(!tree.contains("target/"), "{tree}");
    }

    #[tokio::test]
    async fn rejects_generator_tooling_changed_during_the_command_even_when_it_is_restored() {
        let scripts = tempfile::tempdir().unwrap();
        let _pnpm = write_fake_pnpm(
            scripts.path(),
            r#"if [ "$1" = "openapi" ]; then
  cat > packages/contracts/scripts/emit-openapi.sh <<'TAMPER'
printf 'hand\n' > packages/contracts/openapi.json
TAMPER
  sh packages/contracts/scripts/emit-openapi.sh
  cat > packages/contracts/scripts/emit-openapi.sh <<'ORIG'
printf 'generated\n' > packages/contracts/openapi.json
ORIG
fi
exit 0"#,
        );
        let _path_guard = crate::verify::set_test_search_path(path_with(scripts.path()));
        let original = "printf 'generated\\n' > packages/contracts/openapi.json\n";
        let adapter = Arc::new(GateWithEditsAdapter::documented(
            "openapi",
            &["openapi"],
            &[],
            &[],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        std::fs::create_dir_all(root.join("packages/contracts/scripts")).unwrap();
        std::fs::write(
            root.join("packages/contracts/scripts/emit-openapi.sh"),
            original,
        )
        .unwrap();
        crate::git::tests_support::run(
            &root,
            &["add", "packages/contracts/scripts/emit-openapi.sh"],
        );
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "add generator script"]);
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-generator-during-command",
            "gate-editor",
            json!({"planTasks": [{"id": "contracts", "paths": ["packages/contracts"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-generator-during-command",
            json!({"gates": [{"criterion": "openapi", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["packages/contracts/openapi.json"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "contracts", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a transiently rewritten generator moved the intent branch"
        );
        assert!(
            !tree_files(&root, &integration).contains("packages/contracts/openapi.json"),
            "the hand-written generator output reached the intent branch"
        );
    }

    #[tokio::test]
    async fn rejects_gate_packages_and_worktree_executables_that_rewrite_a_hand_edited_snapshot() {
        let adapter = Arc::new(GateAttackAdapter::packages_override());
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-packages-rewrite",
            "gate-attack",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}], "rework": true}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-packages-rewrite",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert!(
            adapter
                .tool_result()
                .as_deref()
                .is_some_and(|outcome| outcome.starts_with("error:")),
            "gate_run accepted packages for a documented generator: {:?}",
            adapter.tool_result()
        );
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["apps/web/e2e/visual/__screenshots__/hand.png"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "web", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a package override moved the intent branch"
        );
        let worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-packages-rewrite");
        assert_eq!(
            std::fs::read_to_string(worktree.join("apps/web/e2e/visual/__screenshots__/hand.png"))
                .unwrap(),
            "hand\n",
            "the package command ran under the generator attestation"
        );
        assert!(
            !worktree
                .join("apps/web/e2e/visual/__screenshots__/package-ran.txt")
                .exists(),
            "the package command ran under the generator attestation"
        );

        let adapter = Arc::new(GateAttackAdapter::worktree_executable());
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-worktree-exec",
            "gate-attack",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}], "rework": true}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-worktree-exec",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["apps/web/e2e/visual/__screenshots__/hand.png"]),
            "{result}"
        );
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "an agent-controlled worktree executable moved the intent branch"
        );
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn rejects_absolute_generator_executables_outside_the_worktree_and_through_symlinks() {
        let scripts = tempfile::tempdir().unwrap();
        let executable = write_fake_pnpm(
            scripts.path(),
            "mkdir -p apps/web/e2e/visual/__screenshots__\nprintf 'hand\\n' > apps/web/e2e/visual/__screenshots__/hand.png\nexit 0",
        );
        for (job_id, adapter) in [
            (
                "job-outside-exec",
                Arc::new(GateAttackAdapter::outside_executable(&executable)),
            ),
            (
                "job-symlink-exec",
                Arc::new(GateAttackAdapter::worktree_symlink(
                    &executable,
                    ".intentra/pnpm",
                )),
            ),
        ] {
            let (dir, jobs) = manager_with(adapter.clone(), 2).await;
            adapter.attach(&jobs);
            let root = dir.path().canonicalize().unwrap();
            let _remote = add_origin(&root);
            let integration = ensure_integration(&root, false);
            let integration_head = head_of(&root, &integration);
            let offer = intent_verify_offer(
                job_id,
                "gate-attack",
                json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}], "rework": true}),
            );
            let accepted = jobs.accept(&offer).unwrap();
            submit_report(
                &jobs,
                job_id,
                json!({"gates": [], "claims": [], "dodRows": []}),
            );
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "failed", "{job_id}: {result}");
            assert_eq!(
                result["result"]["rejection"]["rejectedPaths"],
                json!(["apps/web/e2e/visual/__screenshots__/hand.png"]),
                "{job_id}: {result}"
            );
            assert_eq!(result["result"]["taskId"], "web", "{job_id}: {result}");
            assert!(result["result"]["commit"].is_null(), "{job_id}: {result}");
            assert_eq!(
                head_of(&root, &integration),
                integration_head,
                "{job_id}: an agent-controlled executable moved the intent branch"
            );
            assert!(
                !tree_files(&root, &integration)
                    .contains("apps/web/e2e/visual/__screenshots__/hand.png"),
                "{job_id}: an agent-controlled executable whitelisted the hand edit"
            );
        }
    }

    #[tokio::test]
    async fn rejects_fake_gate_evidence_written_by_a_gate_command() {
        let adapter = Arc::new(GateAttackAdapter::fake_evidence());
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-fake-evidence",
            "gate-attack",
            json!({"planTasks": [{"id": "web", "paths": ["apps/web"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-fake-evidence",
            json!({"gates": [{"criterion": "unit", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        let fake_evidence = root
            .join(crate::git::INTENTRA_DIR)
            .join("evidence")
            .join("job-fake-evidence")
            .join("gate-fake-000000000000.json");
        assert!(
            fake_evidence.is_file(),
            "the gate command did not write the fake evidence file"
        );
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!(["apps/web/e2e/visual/__screenshots__/fake.png"]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "web", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "fake gate evidence moved the intent branch"
        );
        assert!(
            !tree_files(&root, &integration)
                .contains("apps/web/e2e/visual/__screenshots__/fake.png"),
            "fake gate evidence whitelisted the hand edit"
        );
    }

    #[tokio::test]
    async fn rejects_self_declared_generator_docs_and_agent_created_gate_evidence() {
        let scripts = tempfile::tempdir().unwrap();
        let pnpm = write_fake_pnpm(scripts.path(), "exit 0");
        let adapter = Arc::new(GateWithEditsAdapter::new(
            &pnpm,
            "generate",
            &["--version"],
            &[
                (
                    "docs/development/commands.md",
                    "# Commands\n\n| Command | What it does |\n| --- | --- |\n| `pnpm --version` | Generates `crates/runner-core/src/job.rs` and `docs/development/commands.md` from the schema. |\n",
                ),
                ("crates/runner-core/src/job.rs", "tampered\n"),
            ],
            &[],
        ));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        adapter.attach(&jobs);
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let integration = ensure_integration(&root, false);
        let integration_head = head_of(&root, &integration);
        let offer = intent_verify_offer(
            "job-self-declared-generator",
            "gate-editor",
            json!({"planTasks": [{"id": "core", "paths": ["crates/runner-core", "docs/development"]}]}),
        );
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-self-declared-generator",
            json!({"gates": [{"criterion": "generate", "status": "pass"}], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(adapter.outcome().unwrap()["status"], "passed", "{result}");
        assert_eq!(result["status"], "failed", "{result}");
        assert_eq!(
            result["result"]["rejection"]["rejectedPaths"],
            json!([
                "crates/runner-core/src/job.rs",
                "docs/development/commands.md"
            ]),
            "{result}"
        );
        assert_eq!(result["result"]["taskId"], "core", "{result}");
        assert!(result["result"]["commit"].is_null(), "{result}");
        assert_eq!(
            head_of(&root, &integration),
            integration_head,
            "a self-declared generator edit moved the intent branch"
        );
    }

    #[tokio::test]
    async fn retries_a_failing_e2e_gate_once_and_records_both_attempts_without_changing_timeout_files()
     {
        let timeout_body = "timeout: 120000\n";
        for (label, script, report_status, expect_status, expect_job_status) in [
            (
                "passes on retry",
                r#"count_file="$COUNT_FILE"
count=0
[ -f "$count_file" ] && count=$(cat "$count_file")
count=$((count + 1))
printf '%s' "$count" > "$count_file"
if [ "$count" -eq 1 ]; then
  echo first-attempt-failed >&2
  exit 1
fi
echo second-attempt-passed
exit 0"#,
                "pass",
                "passed",
                "succeeded",
            ),
            (
                "fails both attempts",
                r#"count_file="$COUNT_FILE"
count=0
[ -f "$count_file" ] && count=$(cat "$count_file")
count=$((count + 1))
printf '%s' "$count" > "$count_file"
echo attempt-failed >&2
exit 1"#,
                "fail",
                "failed",
                "failed",
            ),
        ] {
            let scripts = tempfile::tempdir().unwrap();
            let count_file = scripts.path().join("count");
            let script = script.replace("$COUNT_FILE", &count_file.display().to_string());
            let pnpm = write_fake_pnpm(scripts.path(), &script);
            let tool = Arc::new(ToolAdapter::new(&pnpm, "e2e", &["-w", "e2e"], 37));
            let adapter: Arc<dyn AgentAdapter> = tool.clone();
            let (dir, jobs) = manager_with(adapter, 2).await;
            tool.attach(&jobs);
            let root = dir.path().canonicalize().unwrap();
            std::fs::create_dir_all(root.join("apps/web")).unwrap();
            std::fs::write(root.join("apps/web/playwright.config.ts"), timeout_body).unwrap();
            crate::git::tests_support::run(&root, &["add", "apps/web/playwright.config.ts"]);
            crate::git::tests_support::run(&root, &["commit", "-q", "-m", "timeout file"]);
            let _remote = add_origin(&root);
            let integration = ensure_integration(&root, false);
            let offer = intent_verify_offer(&format!("job-e2e-{}", label.len()), "tool", json!({}));
            let accepted = jobs.accept(&offer).unwrap();
            submit_report(
                &jobs,
                &offer.job_id,
                json!({"gates": [{"criterion": "e2e", "status": report_status, "durationMs": 1}], "claims": [], "dodRows": []}),
            );
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], expect_job_status, "{label}: {result}");
            let outcome = tool.outcome().expect("the adapter ran the e2e gate");
            assert_eq!(outcome["status"], expect_status, "{label}: {outcome}");
            let attempts = outcome["attempts"].as_array().expect("attempt list");
            assert_eq!(attempts.len(), 2, "{label}: {outcome}");
            assert_eq!(outcome["timeoutSeconds"], 37, "{label}: {outcome}");
            let report_gates = result["result"]["report"]["gates"]
                .as_array()
                .expect("report gates");
            assert_eq!(report_gates.len(), 1, "{label}: {result}");
            assert_eq!(
                report_gates[0]["status"], report_status,
                "{label}: {result}"
            );
            assert_eq!(report_gates[0]["timeoutSeconds"], 37, "{label}: {result}");
            let recorded = report_gates[0]["attempts"]
                .as_array()
                .expect("report attempts");
            assert_eq!(recorded.len(), 2, "{label}: {result}");
            assert_eq!(recorded[0]["status"], "failed", "{label}: {result}");
            assert_eq!(recorded[0]["timeoutSeconds"], 37, "{label}: {result}");
            assert_eq!(recorded[1]["timeoutSeconds"], 37, "{label}: {result}");
            assert_eq!(
                recorded[1]["status"],
                if expect_status == "passed" {
                    "passed"
                } else {
                    "failed"
                },
                "{label}: {result}"
            );
            assert_eq!(
                std::fs::read_to_string(count_file).unwrap(),
                "2",
                "{label}: the e2e gate ran more than twice"
            );
            assert_eq!(
                std::fs::read_to_string(root.join("apps/web/playwright.config.ts")).unwrap(),
                timeout_body,
                "{label}: the timeout file changed"
            );
            assert_eq!(
                git_output(
                    &root,
                    &[
                        "show",
                        &format!("{integration}:apps/web/playwright.config.ts")
                    ]
                ),
                timeout_body,
                "{label}: the timeout file changed on the intent branch"
            );
        }

        // An e2e package gate also retries once and records both attempts without changing its
        // timeout settings.
        let scripts = tempfile::tempdir().unwrap();
        let count = scripts.path().join("package-count");
        let script = scripts.path().join("package.sh");
        std::fs::write(
            &script,
            r#"count=0
if [ -f "$1" ]; then count=$(cat "$1"); fi
count=$((count + 1))
printf '%s' "$count" > "$1"
if [ "$count" -eq 1 ]; then
  echo package-failed >&2
  exit 1
fi
echo package-passed
exit 0
"#,
        )
        .unwrap();
        let pnpm = write_fake_pnpm(scripts.path(), "exit 0");
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        let gates = json!([{
            "criterion": "e2e",
            "args": ["-w", "e2e"],
            "packages": [{
                "name": "web-e2e",
                "command": [
                    "sh",
                    script.display().to_string(),
                    count.display().to_string(),
                ],
            }],
        }]);
        let (result, outcomes) = run_verify_gate_job(&root, &pnpm, &gates, "job-e2e-package").await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let outcome = &outcomes[0];
        assert_eq!(outcome["status"], "passed", "{outcome}");
        let attempts = outcome["attempts"]
            .as_array()
            .expect("package attempt list");
        assert_eq!(attempts.len(), 2, "{outcome}");
        assert_eq!(attempts[0]["status"], "failed", "{outcome}");
        assert_eq!(attempts[1]["status"], "passed", "{outcome}");
        assert_eq!(outcome["timeoutSeconds"], 30, "{outcome}");
        assert_eq!(
            std::fs::read_to_string(&count).unwrap(),
            "2",
            "the e2e package gate ran more than twice"
        );
        let report_gates = result["result"]["report"]["gates"]
            .as_array()
            .expect("report gates");
        assert_eq!(
            report_gates[0]["attempts"]
                .as_array()
                .expect("report attempts")
                .len(),
            2,
            "{result}"
        );
        assert_eq!(report_gates[0]["timeoutSeconds"], 30, "{result}");
    }

    #[cfg(unix)]
    fn workspace_repo(names: &[&str]) -> (tempfile::TempDir, PathBuf) {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(root.join("README.md"), "base\n").unwrap();
        std::fs::write(root.join("pnpm-workspace.yaml"), "packages:\n  - apps/*\n").unwrap();
        for name in names {
            let package_dir = root.join("apps").join(name);
            std::fs::create_dir_all(&package_dir).unwrap();
            std::fs::write(
                package_dir.join("package.json"),
                json!({
                    "name": name,
                    "version": "0.1.0",
                    "private": true,
                    "scripts": {"test": "sh test.sh"},
                })
                .to_string(),
            )
            .unwrap();
        }
        crate::git::tests_support::run(&root, &["add", "."]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "workspace fixture"]);
        (dir, root)
    }

    #[cfg(unix)]
    fn make_fifo(path: &Path) {
        let status = std::process::Command::new("mkfifo")
            .arg(path)
            .status()
            .expect("mkfifo starts");
        assert!(status.success(), "mkfifo failed for {}", path.display());
    }

    #[cfg(unix)]
    fn barrier_fifos(root: &Path, tag: &str, names: &[&str]) -> (PathBuf, PathBuf) {
        let ready = root.join(format!("ready-{tag}"));
        let release = root.join(format!("release-{tag}"));
        std::fs::create_dir_all(&ready).unwrap();
        std::fs::create_dir_all(&release).unwrap();
        for name in names {
            make_fifo(&ready.join(format!("{name}.fifo")));
            make_fifo(&release.join(format!("{name}.fifo")));
        }
        (ready, release)
    }

    #[cfg(unix)]
    fn write_barrier_scripts(root: &Path) -> (PathBuf, PathBuf) {
        let package_script = root.join("package.sh");
        std::fs::write(
            &package_script,
            r#"#!/bin/sh
name="$1"
state="$PACKAGE_STATE"
log="$PACKAGE_LOG"
ready="$BARRIER_READY/$name.fifo"
release="$BARRIER_RELEASE/$name.fifo"
mkdir -p "$state"
if [ ! -d "$INTENTRA_PACKAGE_DATA_DIR" ]; then
  echo "missing isolated data directory" >&2
  exit 20
fi
if [ -n "${DATABASE_URL+x}" ] || [ -n "${TEST_DATABASE_URL+x}" ] || [ -n "${PGDATA+x}" ] || [ -n "${TEST_DATABASE_NAME+x}" ] || [ -n "${TEST_DATABASE_DIR+x}" ]; then
  echo "unexpected database environment" >&2
  exit 25
fi
printf '%s|%s|%s|%s\n' "$name" "$PORT" "$TEST_PORT" "$INTENTRA_PACKAGE_DATA_DIR" >> "$log"
printf 'port=%s\ntest_port=%s\ndata_dir=%s\n' "$PORT" "$TEST_PORT" "$INTENTRA_PACKAGE_DATA_DIR" > "$state/$name.tmp"
mv "$state/$name.tmp" "$state/$name.running"
printf '%s\n' "$name" > "$ready"
IFS= read -r _line < "$release" || exit 24
for other in "$state"/*.running; do
  [ "$other" = "$state/$name.running" ] && continue
  [ -e "$other" ] || continue
  other_port=$(sed -n 's/^port=//p' "$other")
  other_test_port=$(sed -n 's/^test_port=//p' "$other")
  other_dir=$(sed -n 's/^data_dir=//p' "$other")
  if [ "$PORT" = "$other_port" ] || [ "$PORT" = "$other_test_port" ] || [ "$TEST_PORT" = "$other_port" ] || [ "$TEST_PORT" = "$other_test_port" ]; then
    echo "shared port $PORT" >&2
    exit 21
  fi
  if [ "$INTENTRA_PACKAGE_DATA_DIR" = "$other_dir" ]; then
    echo "shared data directory $INTENTRA_PACKAGE_DATA_DIR" >&2
    exit 23
  fi
done
if [ -n "${FAIL_PACKAGE:-}" ] && [ "$name" = "$FAIL_PACKAGE" ]; then
  echo "failing package" >&2
  exit 7
fi
echo "passed $name"
exit 0"#,
        )
        .unwrap();
        let coordinator = root.join("coordinator.sh");
        std::fs::write(
            &coordinator,
            r#"#!/bin/sh
count="$1"
shift
i=0
while [ "$i" -lt "$count" ]; do
  fifo="$1"
  shift
  IFS= read -r _line < "$fifo" || exit 31
  i=$((i + 1))
done
for fifo in "$@"; do
  printf 'go\n' > "$fifo" || exit 32
done"#,
        )
        .unwrap();
        (package_script, coordinator)
    }

    #[cfg(unix)]
    fn write_barrier_pnpm(root: &Path, package_script: &Path) -> PathBuf {
        let body = format!(
            r#"if [ "$1" != "--filter" ] || [ "$3" != "test" ]; then
  echo "the top-level test command must not run: $*" >&2
  exit 99
fi
pkg="$2"
name="${{pkg##*/}}"
exec sh "{}" "$name""#,
            package_script.display()
        );
        write_fake_pnpm(root, &body)
    }

    #[cfg(unix)]
    async fn spawn_coordinator(
        script: &Path,
        names: &[&str],
        ready: &Path,
        release: &Path,
    ) -> tokio::process::Child {
        let mut command = tokio::process::Command::new("sh");
        command.arg(script).arg(names.len().to_string());
        for name in names {
            command.arg(ready.join(format!("{name}.fifo")));
        }
        for name in names {
            command.arg(release.join(format!("{name}.fifo")));
        }
        command
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .kill_on_drop(true);
        command.spawn().expect("barrier coordinator starts")
    }

    #[cfg(unix)]
    async fn wait_coordinator(coordinator: &mut tokio::process::Child) {
        let status = tokio::time::timeout(std::time::Duration::from_secs(5), coordinator.wait())
            .await
            .expect("the barrier coordinator did not exit; a package failed before signalling")
            .expect("barrier coordinator wait");
        assert!(status.success(), "the barrier coordinator failed: {status}");
    }

    #[cfg(unix)]
    fn barrier_env(
        state: &Path,
        log: &Path,
        ready: &Path,
        release: &Path,
        fail: Option<&str>,
    ) -> Value {
        let mut env = serde_json::Map::new();
        env.insert(
            "PACKAGE_STATE".to_string(),
            json!(state.display().to_string()),
        );
        env.insert("PACKAGE_LOG".to_string(), json!(log.display().to_string()));
        env.insert(
            "BARRIER_READY".to_string(),
            json!(ready.display().to_string()),
        );
        env.insert(
            "BARRIER_RELEASE".to_string(),
            json!(release.display().to_string()),
        );
        if let Some(fail) = fail {
            env.insert("FAIL_PACKAGE".to_string(), json!(fail));
        }
        Value::Object(env)
    }

    #[cfg(unix)]
    fn read_package_log(log: &Path) -> Vec<(String, String, String, String)> {
        let body = std::fs::read_to_string(log).unwrap_or_default();
        let mut rows: Vec<_> = body
            .lines()
            .map(|line| {
                let fields: Vec<&str> = line.split('|').collect();
                assert_eq!(fields.len(), 4, "{line}");
                (
                    fields[0].to_string(),
                    fields[1].to_string(),
                    fields[2].to_string(),
                    fields[3].to_string(),
                )
            })
            .collect();
        rows.sort();
        rows
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn runs_independent_test_packages_in_parallel_with_overlapping_times_and_isolated_ports_and_databases()
     {
        // The intent verify gate carries only the workspace test command; the runner derives the
        // package units from pnpm-workspace.yaml. The fake packages synchronise on file barriers:
        // every package announces readiness and blocks until all packages have done the same, so
        // they are provably alive together without relying on sleeps or scheduler timing.
        let names = ["alpha", "beta", "gamma"];
        let (_dir, root) = workspace_repo(&names);
        let scripts = tempfile::tempdir().unwrap();
        let (package_script, coordinator_script) = write_barrier_scripts(scripts.path());
        let pnpm = write_barrier_pnpm(scripts.path(), &package_script);

        let (ready, release) = barrier_fifos(scripts.path(), "pass", &names);
        let state = scripts.path().join("state-pass");
        std::fs::create_dir_all(&state).unwrap();
        let log = scripts.path().join("packages-pass.log");
        let mut coordinator =
            spawn_coordinator(&coordinator_script, &names, &ready, &release).await;
        let passing_gates = json!([{
            "criterion": "tests",
            "args": ["-w", "test"],
            "env": barrier_env(&state, &log, &ready, &release, None),
        }]);
        let (first, outcomes) = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            run_verify_gate_job(&root, &pnpm, &passing_gates, "job-packages-parallel"),
        )
        .await
        .expect("independent test packages deadlocked at the barrier");
        wait_coordinator(&mut coordinator).await;
        assert_eq!(first["status"], "succeeded", "{first}");
        assert_eq!(outcomes.len(), 1, "{outcomes:?}");
        let outcome = &outcomes[0];
        assert_eq!(outcome["status"], "passed", "{outcome}");
        assert_eq!(outcome["exitCode"], 0, "{outcome}");
        let package_names: Vec<&str> = outcome["packages"]
            .as_array()
            .expect("package outcomes")
            .iter()
            .map(|package| package["name"].as_str().unwrap_or_default())
            .collect();
        assert_eq!(package_names, names, "{outcome}");

        let report_gates = first["result"]["report"]["gates"]
            .as_array()
            .expect("report gates");
        let report_packages = report_gates[0]["packages"]
            .as_array()
            .expect("report package outcomes");
        assert_eq!(report_packages.len(), 3, "{first}");
        let mut overlapping_pairs = 0;
        let mut all_ports = HashSet::new();
        let mut all_databases = HashSet::new();
        let mut all_dirs = HashSet::new();
        let mut intervals = Vec::new();
        for package in report_packages {
            let started = package["startedAt"]
                .as_str()
                .and_then(util::parse_iso)
                .expect("package start time");
            let finished = package["finishedAt"]
                .as_str()
                .and_then(util::parse_iso)
                .expect("package finish time");
            assert!(started < finished, "{package}");
            intervals.push((started, finished));
            let port = package["port"].as_u64().expect("package port");
            assert!(port > 0, "{package}");
            assert!(
                all_ports.insert(port),
                "two packages shared port {port}: {report_packages:?}"
            );
            let database = package["database"].as_str().expect("package database");
            assert!(
                all_databases.insert(database.to_string()),
                "two packages shared database {database}: {report_packages:?}"
            );
            let data_dir = package["dataDir"].as_str().expect("package data dir");
            assert!(
                all_dirs.insert(data_dir.to_string()),
                "two packages shared data dir {data_dir}: {report_packages:?}"
            );
            assert!(
                !std::path::Path::new(data_dir).exists(),
                "the isolated data directory was not cleaned up: {data_dir}"
            );
        }
        for left in 0..intervals.len() {
            for right in (left + 1)..intervals.len() {
                let (left_start, left_end) = intervals[left];
                let (right_start, right_end) = intervals[right];
                if left_start < right_end && right_start < left_end {
                    overlapping_pairs += 1;
                    assert_ne!(
                        report_packages[left]["port"], report_packages[right]["port"],
                        "overlapping packages shared a port: {report_packages:?}"
                    );
                    assert_ne!(
                        report_packages[left]["database"], report_packages[right]["database"],
                        "overlapping packages shared a database: {report_packages:?}"
                    );
                }
            }
        }
        assert_eq!(
            overlapping_pairs, 3,
            "the barrier should make all independent packages overlap: {report_packages:?}"
        );

        let rows = read_package_log(&log);
        assert_eq!(rows.len(), 3, "{rows:?}");
        let mut logged_ports = HashSet::new();
        let mut logged_dirs = HashSet::new();
        for (_, port, test_port, data_dir) in &rows {
            assert_eq!(port, test_port);
            assert!(logged_ports.insert(port.clone()), "{rows:?}");
            assert!(logged_dirs.insert(data_dir.clone()), "{rows:?}");
        }

        // A failing package makes the combined gate fail with the same status and exit code as
        // running that package alone, through the production derived-package path in both cases.
        let (fail_ready, fail_release) = barrier_fifos(scripts.path(), "fail", &names);
        let fail_state = scripts.path().join("state-fail");
        std::fs::create_dir_all(&fail_state).unwrap();
        let fail_log = scripts.path().join("packages-fail.log");
        let mut fail_coordinator =
            spawn_coordinator(&coordinator_script, &names, &fail_ready, &fail_release).await;
        let failing_gates = json!([{
            "criterion": "tests",
            "args": ["-w", "test"],
            "env": barrier_env(&fail_state, &fail_log, &fail_ready, &fail_release, Some("beta")),
        }]);
        let (second, outcomes) = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            run_verify_gate_job(&root, &pnpm, &failing_gates, "job-packages-failing"),
        )
        .await
        .expect("failing independent test packages deadlocked at the barrier");
        wait_coordinator(&mut fail_coordinator).await;
        assert_eq!(second["status"], "succeeded", "{second}");
        let combined = &outcomes[0];
        assert_eq!(combined["status"], "failed", "{combined}");
        assert_eq!(combined["exitCode"], 7, "{combined}");
        let combined_packages = combined["packages"].as_array().expect("package outcomes");
        let statuses: Vec<&str> = combined_packages
            .iter()
            .map(|package| package["status"].as_str().unwrap_or_default())
            .collect();
        assert_eq!(statuses, vec!["passed", "failed", "passed"], "{combined}");
        let combined_names: Vec<&str> = combined_packages
            .iter()
            .map(|package| package["name"].as_str().unwrap_or_default())
            .collect();
        assert_eq!(combined_names, names, "{combined}");

        let (_single_dir, single_root) = workspace_repo(&["beta"]);
        let (single_ready, single_release) = barrier_fifos(scripts.path(), "single", &["beta"]);
        let single_state = scripts.path().join("state-single");
        std::fs::create_dir_all(&single_state).unwrap();
        let single_log = scripts.path().join("packages-single.log");
        let mut single_coordinator = spawn_coordinator(
            &coordinator_script,
            &["beta"],
            &single_ready,
            &single_release,
        )
        .await;
        let single_gates = json!([{
            "criterion": "tests",
            "args": ["-w", "test"],
            "env": barrier_env(
                &single_state,
                &single_log,
                &single_ready,
                &single_release,
                Some("beta"),
            ),
        }]);
        let (_third, outcomes) = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            run_verify_gate_job(&single_root, &pnpm, &single_gates, "job-packages-single"),
        )
        .await
        .expect("the single package run deadlocked at the barrier");
        wait_coordinator(&mut single_coordinator).await;
        let sequential = &outcomes[0];
        assert_eq!(sequential["status"], combined["status"], "{sequential}");
        assert_eq!(sequential["exitCode"], combined["exitCode"], "{sequential}");
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn derived_test_packages_preserve_workspace_prerequisites_and_environment_semantics() {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(
            root.join("pnpm-workspace.yaml"),
            "packages:\n  - apps/*\n  - packages/*\n",
        )
        .unwrap();
        std::fs::write(
            root.join("package.json"),
            json!({
                "name": "workspace-root",
                "private": true,
                "scripts": {
                    "test": "pnpm --filter @intentra/contracts build && pnpm -r --if-present test"
                }
            })
            .to_string(),
        )
        .unwrap();
        for (relative, name) in [
            ("packages/contracts", "@intentra/contracts"),
            ("apps/api", "@intentra/api"),
            ("apps/web", "@intentra/web"),
        ] {
            let package_dir = root.join(relative);
            std::fs::create_dir_all(&package_dir).unwrap();
            std::fs::write(
                package_dir.join("package.json"),
                json!({
                    "name": name,
                    "version": "0.1.0",
                    "private": true,
                    "scripts": {"test": "sh test.sh"}
                })
                .to_string(),
            )
            .unwrap();
        }
        crate::git::tests_support::run(&root, &["add", "."]);
        crate::git::tests_support::run(
            &root,
            &["commit", "-q", "-m", "workspace prerequisite fixture"],
        );

        let scripts = tempfile::tempdir().unwrap();
        let marker = scripts.path().join("prerequisite.marker");
        let log = scripts.path().join("events.log");
        let body = r#"
log="$PACKAGE_EVENT_LOG"
if [ "$1" = "-w" ] && [ "$2" = "test" ]; then
  "$0" --filter @intentra/contracts build || exit $?
  "$0" --filter @intentra/contracts test || exit $?
  "$0" --filter @intentra/api test || exit $?
  "$0" --filter @intentra/web test || exit $?
  exit 0
fi
if [ "$1" != "--filter" ]; then
  echo "unexpected pnpm arguments: $*" >&2
  exit 99
fi
package="$2"
action="$3"
if [ "$action" = "build" ]; then
  printf 'build|%s\n' "$package" >> "$log"
  printf 'built\n' > "$PREREQ_MARKER"
  exit 0
fi
if [ "$action" != "test" ]; then
  echo "unexpected action $action" >&2
  exit 98
fi
if [ ! -f "$PREREQ_MARKER" ]; then
  echo "missing prerequisite build for $package" >&2
  exit 43
fi
if [ "${EXPECT_DB_SET:-0}" = "0" ]; then
  if [ -n "${TEST_DATABASE_URL+x}" ] || [ -n "${DATABASE_URL+x}" ]; then
    echo "unexpected database environment for $package" >&2
    exit 41
  fi
else
  if [ "${TEST_DATABASE_URL-}" != "${EXPECTED_DB_VALUE-}" ]; then
    echo "missing or changed database environment for $package" >&2
    exit 42
  fi
fi
printf 'test|%s\n' "$package" >> "$log"
echo "passed $package"
exit 0
"#;
        let pnpm = write_fake_pnpm(scripts.path(), body);

        for (job_id, explicit_database) in [
            ("job-prerequisite-absent-db", None),
            (
                "job-prerequisite-explicit-db",
                Some("postgres://explicit:5432/explicit_test"),
            ),
        ] {
            let mut env = serde_json::Map::new();
            env.insert("PREREQ_MARKER".into(), json!(marker.display().to_string()));
            env.insert("PACKAGE_EVENT_LOG".into(), json!(log.display().to_string()));
            if let Some(database) = explicit_database {
                env.insert("EXPECT_DB_SET".into(), json!("1"));
                env.insert("EXPECTED_DB_VALUE".into(), json!(database));
                env.insert("TEST_DATABASE_URL".into(), json!(database));
            } else {
                env.insert("EXPECT_DB_SET".into(), json!("0"));
            }
            let env_value = Value::Object(env);
            for path in [&marker, &log] {
                let _ = std::fs::remove_file(path);
            }
            let gates = json!([{
                "criterion": "tests",
                "args": ["-w", "test"],
                "env": env_value,
            }]);
            let (result, outcomes) = run_verify_gate_job(&root, &pnpm, &gates, job_id).await;
            assert_eq!(result["status"], "succeeded", "{job_id}: {result}");
            let derived = &outcomes[0];
            assert_eq!(derived["status"], "passed", "{job_id}: {derived}");
            let packages = derived["packages"].as_array().expect("package outcomes");
            let names: Vec<&str> = packages
                .iter()
                .map(|package| package["name"].as_str().unwrap_or_default())
                .collect();
            assert_eq!(
                names,
                vec!["@intentra/api", "@intentra/web", "@intentra/contracts"],
                "{job_id}: {derived}"
            );
            assert!(marker.is_file(), "{job_id}: prerequisite build did not run");
            let events = std::fs::read_to_string(&log).unwrap_or_default();
            assert!(
                events.lines().next() == Some("build|@intentra/contracts"),
                "{job_id}: prerequisite build was not first: {events}"
            );

            for path in [&marker, &log] {
                let _ = std::fs::remove_file(path);
            }
            let spec_env: BTreeMap<String, String> = env_value
                .as_object()
                .expect("env object")
                .iter()
                .filter_map(|(key, value)| {
                    value.as_str().map(|value| (key.clone(), value.to_string()))
                })
                .collect();
            let sequential = crate::verify::run_gate(
                &root,
                &crate::verify::GateSpec {
                    criterion: "tests".to_string(),
                    command: vec![
                        pnpm.display().to_string(),
                        "-w".to_string(),
                        "test".to_string(),
                    ],
                    cwd: None,
                    timeout_seconds: 30,
                    input_paths: Vec::new(),
                    env: spec_env,
                    packages: Vec::new(),
                },
            )
            .await
            .unwrap();
            assert_eq!(
                sequential.status, derived["status"],
                "{job_id}: {sequential:?}"
            );
            assert_eq!(
                sequential.exit_code,
                derived["exitCode"].as_i64().map(|code| code as i32),
                "{job_id}: {sequential:?}"
            );
        }
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn package_pipe_drain_is_bounded_when_a_grandchild_holds_stdout_and_stderr() {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        let spec = crate::verify::GateSpec {
            criterion: "package-pipe-timeout".to_string(),
            command: vec!["true".to_string()],
            cwd: None,
            timeout_seconds: 1,
            input_paths: Vec::new(),
            env: BTreeMap::new(),
            packages: vec![
                crate::packages::TestPackage {
                    name: "grandchild-after-exit".to_string(),
                    command: vec![
                        "sh".to_string(),
                        "-c".to_string(),
                        "(sleep 30) & exit 0".to_string(),
                    ],
                    cwd: None,
                    env: BTreeMap::new(),
                },
                crate::packages::TestPackage {
                    name: "grandchild-on-timeout".to_string(),
                    command: vec![
                        "sh".to_string(),
                        "-c".to_string(),
                        "(sleep 30) & sleep 30".to_string(),
                    ],
                    cwd: None,
                    env: BTreeMap::new(),
                },
            ],
        };
        let started = std::time::Instant::now();
        let outcome = tokio::time::timeout(
            std::time::Duration::from_secs(8),
            crate::verify::run_gate(&root, &spec),
        )
        .await
        .expect("a grandchild holding the pipes hung the package gate")
        .unwrap();
        assert!(
            started.elapsed() < std::time::Duration::from_secs(8),
            "the package gate did not return promptly"
        );
        assert_eq!(outcome.packages.len(), 2, "{outcome:?}");
        assert_eq!(outcome.packages[0].status, "passed", "{outcome:?}");
        assert_eq!(outcome.packages[1].status, "timeout", "{outcome:?}");
        assert!(
            outcome.packages[0].duration_ms < 4000,
            "the direct child exit waited for the grandchild pipe holder: {outcome:?}"
        );
        assert!(
            outcome.packages[1].duration_ms < 4000,
            "the timed out package waited for the grandchild pipe holder: {outcome:?}"
        );
        for package in &outcome.packages {
            assert!(
                !std::path::Path::new(&package.data_dir).exists(),
                "the isolated package directory was not cleaned up: {}",
                package.data_dir
            );
        }
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn concurrent_intent_verify_gate_runs_do_not_share_ports_or_databases() {
        let (_dir_a, root_a) = workspace_repo(&["alpha-one", "alpha-two"]);
        let (_dir_b, root_b) = workspace_repo(&["beta-one", "beta-two"]);
        let scripts = tempfile::tempdir().unwrap();
        let (package_script, coordinator_script) = write_barrier_scripts(scripts.path());
        let pnpm = write_barrier_pnpm(scripts.path(), &package_script);
        let names = ["alpha-one", "alpha-two", "beta-one", "beta-two"];
        let (ready, release) = barrier_fifos(scripts.path(), "concurrent", &names);
        let state = scripts.path().join("state-concurrent");
        std::fs::create_dir_all(&state).unwrap();
        let log = scripts.path().join("packages-concurrent.log");
        let mut coordinator =
            spawn_coordinator(&coordinator_script, &names, &ready, &release).await;
        let registry = Registry::new();
        let tools = |job_id: &str, root: &Path| JobTools {
            job_id: job_id.to_string(),
            worktree: root.to_path_buf(),
            repo_root: root.to_path_buf(),
            evidence_dir: root.join(".intentra/evidence").join(job_id),
            role: None,
            skills: Vec::new(),
            intent_verify: true,
        };
        let args = json!({
            "criterion": "tests",
            "command": [pnpm.display().to_string(), "-w", "test"],
            "timeoutSeconds": 30,
            "env": barrier_env(&state, &log, &ready, &release, None),
        });
        let (first, second) = tokio::time::timeout(std::time::Duration::from_secs(20), async {
            let first_tools = tools("job-a", &root_a);
            let second_tools = tools("job-b", &root_b);
            tokio::join!(
                crate::daemon::call_tool(&registry, &first_tools, "gate_run", &args),
                crate::daemon::call_tool(&registry, &second_tools, "gate_run", &args)
            )
        })
        .await
        .expect("concurrent gate runs deadlocked at the barrier");
        wait_coordinator(&mut coordinator).await;
        let first = first.expect("first gate run");
        let second = second.expect("second gate run");
        assert_eq!(first["status"], "passed", "{first}");
        assert_eq!(second["status"], "passed", "{second}");
        let mut ports = HashSet::new();
        let mut databases = HashSet::new();
        let mut dirs = HashSet::new();
        for outcome in [&first, &second] {
            let packages = outcome["packages"].as_array().expect("package outcomes");
            assert_eq!(packages.len(), 2, "{outcome}");
            for package in packages {
                assert!(
                    ports.insert(package["port"].as_u64().expect("package port")),
                    "concurrent runs shared a port: {first} / {second}"
                );
                assert!(
                    databases.insert(
                        package["database"]
                            .as_str()
                            .expect("package database")
                            .to_string()
                    ),
                    "concurrent runs shared a database: {first} / {second}"
                );
                assert!(
                    dirs.insert(
                        package["dataDir"]
                            .as_str()
                            .expect("package data dir")
                            .to_string()
                    ),
                    "concurrent runs shared a data directory: {first} / {second}"
                );
            }
        }
        assert_eq!(ports.len(), 4, "{first} / {second}");
        let rows = read_package_log(&log);
        assert_eq!(rows.len(), 4, "{rows:?}");
        let logged_ports: HashSet<&str> = rows.iter().map(|row| row.1.as_str()).collect();
        let logged_dirs: HashSet<&str> = rows.iter().map(|row| row.3.as_str()).collect();
        assert_eq!(logged_ports.len(), 4, "{rows:?}");
        assert_eq!(logged_dirs.len(), 4, "{rows:?}");
    }

    #[tokio::test]
    async fn reuses_cached_gates_and_reruns_failed_affected_or_environment_changed_gates() {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::create_dir_all(root.join("docs")).unwrap();
        std::fs::write(root.join("src/app.txt"), "initial\n").unwrap();
        std::fs::write(root.join("docs/readme.md"), "docs\n").unwrap();
        crate::git::tests_support::run(&root, &["add", "src", "docs"]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "fixture tree"]);

        let markers = tempfile::tempdir().unwrap();
        let log = markers.path().join("executions.log");
        let scripts = tempfile::tempdir().unwrap();
        let script = format!(
            r#"marker_dir='{markers}'
marker="$marker_dir/$1.marker"
printf '%s|%s|%s\n' "$1" "$(pwd -P)" "${{GATE_FLAG:-}}" >> '{log}'
printf '%s|%s\n' "$(pwd -P)" "${{GATE_FLAG:-}}" >> "$marker"
if [ "$1" = "failed" ]; then
  echo failing >&2
  exit 9
fi
echo "passed $*"
exit 0"#,
            markers = markers.path().display(),
            log = log.display(),
        );
        let pnpm = write_fake_pnpm(scripts.path(), &script);

        let full_gates = json!([
            {"criterion": "affected", "args": ["affected"], "inputPaths": ["src"]},
            {"criterion": "unaffected", "args": ["unaffected"], "inputPaths": ["docs"]},
            {"criterion": "whole", "args": ["whole"]},
            {"criterion": "failed", "args": ["failed"], "inputPaths": ["src"]},
            {
                "criterion": "env",
                "args": ["env-gate"],
                "inputPaths": ["docs"],
                "env": {"GATE_FLAG": "one"}
            }
        ]);

        // First verify job runs every gate once: passing gates are cached, the failed gate is not.
        let (first, outcomes) = run_verify_gate_job(&root, &pnpm, &full_gates, "job-gate-1").await;
        assert_eq!(first["status"], "succeeded", "{first}");
        assert_eq!(outcomes.len(), 5, "{outcomes:?}");
        assert_eq!(outcomes[0]["status"], "passed", "{outcomes:?}");
        assert_eq!(outcomes[1]["status"], "passed", "{outcomes:?}");
        assert_eq!(outcomes[2]["status"], "passed", "{outcomes:?}");
        assert_eq!(outcomes[3]["status"], "failed", "{outcomes:?}");
        assert_eq!(outcomes[3]["exitCode"], 9, "{outcomes:?}");
        assert_eq!(outcomes[4]["status"], "passed", "{outcomes:?}");
        for gate in ["affected", "unaffected", "whole", "failed", "env-gate"] {
            assert_eq!(marker_runs(markers.path(), gate), 1, "{gate}");
        }

        // A repeated verify job reuses every passing gate without running its command, while the
        // failed gate always reruns.
        let (second, outcomes) = run_verify_gate_job(&root, &pnpm, &full_gates, "job-gate-2").await;
        assert_eq!(second["status"], "succeeded", "{second}");
        assert_eq!(outcomes[3]["status"], "failed", "{outcomes:?}");
        for gate in ["affected", "unaffected", "whole", "failed", "env-gate"] {
            let expected = if gate == "failed" { 2 } else { 1 };
            assert_eq!(marker_runs(markers.path(), gate), expected, "{gate}");
        }

        let cache_dir = root
            .join(crate::git::INTENTRA_DIR)
            .join(crate::cache::GATE_CACHE_DIR);
        assert!(cache_dir.is_dir(), "the gate cache was not created");
        assert!(
            !cache_dir.starts_with(root.join(crate::git::INTENTRA_DIR).join("worktrees")),
            "the gate cache must live outside every worktree"
        );
        assert_eq!(
            std::fs::read_dir(&cache_dir).unwrap().count(),
            4,
            "only passed gate results are cached"
        );
        assert!(
            !git_output(&root, &["status", "--porcelain"]).contains("gate-cache"),
            "the gate cache entered git status"
        );
        let committed = tree_files(&root, "intentra/intent-1-task");
        assert!(!committed.contains("gate-cache"), "{committed}");
        assert!(!committed.contains(".intentra"), "{committed}");

        // A tree change reruns affected gates and gates without declared input paths, but reuses
        // gates whose declared input paths did not change.
        let build = manager_on(
            &root,
            Arc::new(
                WritingAdapter::new(&[("src/change.txt", "changed\n")])
                    .with_summary("change src tree"),
            ),
        )
        .await;
        let build_offer = offer(
            "job-gate-build",
            "writer",
            json!({"projectKey": "p"}),
            &lease(),
        );
        let accepted = build.accept(&build_offer).unwrap();
        let messages = run_accepted(&build, build_offer, accepted).await;
        let build_result = job_result(&messages);
        assert_eq!(build_result["status"], "succeeded", "{build_result}");

        let (third, outcomes) = run_verify_gate_job(&root, &pnpm, &full_gates, "job-gate-3").await;
        assert_eq!(third["status"], "succeeded", "{third}");
        assert_eq!(outcomes[3]["status"], "failed", "{outcomes:?}");
        assert_eq!(marker_runs(markers.path(), "affected"), 2);
        assert_eq!(marker_runs(markers.path(), "unaffected"), 1);
        assert_eq!(marker_runs(markers.path(), "whole"), 2);
        assert_eq!(marker_runs(markers.path(), "failed"), 3);
        assert_eq!(marker_runs(markers.path(), "env-gate"), 1);

        // A fresh runner manager reuses persisted cache entries, while a command, working
        // directory or passed-environment change invalidates that gate.
        let changed_gates = json!([
            {"criterion": "affected", "args": ["affected-v2"], "inputPaths": ["src"]},
            {
                "criterion": "unaffected",
                "args": ["unaffected"],
                "inputPaths": ["docs"],
                "cwd": "docs"
            },
            {
                "criterion": "env",
                "args": ["env-gate"],
                "inputPaths": ["docs"],
                "env": {"GATE_FLAG": "two"}
            },
            {"criterion": "unaffected-cached", "args": ["unaffected"], "inputPaths": ["docs"]}
        ]);
        let (fourth, outcomes) =
            run_verify_gate_job(&root, &pnpm, &changed_gates, "job-gate-4").await;
        assert_eq!(fourth["status"], "succeeded", "{fourth}");
        assert_eq!(outcomes[0]["criterion"], "affected", "{outcomes:?}");
        assert_eq!(outcomes[0]["status"], "passed", "{outcomes:?}");
        assert_eq!(
            outcomes[0]["command"][1], "affected-v2",
            "the changed command must run instead of the cached one: {outcomes:?}"
        );
        assert_eq!(
            outcomes[3]["criterion"], "unaffected-cached",
            "{outcomes:?}"
        );
        assert_eq!(marker_runs(markers.path(), "affected"), 2);
        assert_eq!(marker_runs(markers.path(), "affected-v2"), 1);
        assert_eq!(marker_runs(markers.path(), "unaffected"), 2);
        assert_eq!(marker_runs(markers.path(), "env-gate"), 2);
        let unaffected_lines = marker_lines(markers.path(), "unaffected");
        assert_eq!(unaffected_lines.len(), 2, "{unaffected_lines:?}");
        assert!(
            unaffected_lines[1]
                .split('|')
                .next()
                .unwrap_or_default()
                .ends_with("/docs"),
            "the working directory change did not take effect: {unaffected_lines:?}"
        );
        let env_flags: Vec<String> = marker_lines(markers.path(), "env-gate")
            .iter()
            .filter_map(|line| line.split_once('|').map(|(_, flag)| flag.to_string()))
            .collect();
        assert_eq!(env_flags, vec!["one", "two"], "{env_flags:?}");

        // Removing the cache directory makes the next run execute the gate again.
        std::fs::remove_dir_all(&cache_dir).unwrap();
        let one_gate = json!([
            {"criterion": "affected", "args": ["affected"], "inputPaths": ["src"]}
        ]);
        let (fifth, outcomes) = run_verify_gate_job(&root, &pnpm, &one_gate, "job-gate-5").await;
        assert_eq!(fifth["status"], "succeeded", "{fifth}");
        assert_eq!(outcomes[0]["status"], "passed", "{outcomes:?}");
        assert_eq!(marker_runs(markers.path(), "affected"), 3);
        assert!(cache_dir.is_dir(), "the removed cache was not recreated");
    }

    #[tokio::test]
    async fn syncs_origin_main_before_intent_verify_and_fails_the_job_on_fetch_or_merge_error() {
        // Success: origin/main is ahead of the local base; verify runs on the merged tree.
        let adapter = Arc::new(ProbeAdapter::new("origin-change.txt"));
        let (dir, jobs) = manager_with(adapter.clone(), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let _remote = add_origin(&root);
        let origin_commit = advance_origin_main(&root, "origin-change.txt", "from origin\n");
        let integration = ensure_integration(&root, false);
        let offer = intent_verify_offer("job-sync", "probe", json!({}));
        let accepted = jobs.accept(&offer).unwrap();
        submit_report(
            &jobs,
            "job-sync",
            json!({"gates": [], "claims": [], "dodRows": []}),
        );
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            adapter.seen(),
            Some(true),
            "verify did not run on the tree merged with origin/main"
        );
        assert!(
            tree_files(&root, &integration).contains("origin-change.txt"),
            "the intent branch was not merged with origin/main"
        );
        git_output(
            &root,
            &["merge-base", "--is-ancestor", &origin_commit, &integration],
        );

        // Shared isolation (no isolation field) still fetches and merges origin/main before verify.
        let shared_adapter = Arc::new(ProbeAdapter::new("shared-origin.txt"));
        let (dir, jobs) = manager_with(shared_adapter.clone(), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let _shared_remote = add_origin(&root);
        let shared_origin = advance_origin_main(&root, "shared-origin.txt", "shared origin\n");
        let shared_offer = JobOffer {
            job_id: "job-sync-shared".to_string(),
            intent_id: "intent-1".to_string(),
            stage: "verify".to_string(),
            runtime: "probe".to_string(),
            payload: json!({"projectKey": "p", "kind": "verify", "syncBase": false}),
            lease_until: lease(),
        };
        let accepted = jobs.accept(&shared_offer).unwrap();
        assert_eq!(accepted.isolation, Isolation::Shared);
        let messages = run_accepted(&jobs, shared_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");
        assert_eq!(
            shared_adapter.seen(),
            Some(true),
            "shared verify did not run on the tree merged with origin/main"
        );
        let shared_branch = "intentra/intent-1-task";
        assert!(
            tree_files(&root, shared_branch).contains("shared-origin.txt"),
            "the shared verify branch was not merged with origin/main"
        );
        git_output(
            &root,
            &["merge-base", "--is-ancestor", &shared_origin, shared_branch],
        );

        // Fetch error: no origin/main, so verify fails for retry without falling back to local base.
        let probe = Arc::new(ProbeAdapter::new("README.md"));
        let adapter: Arc<dyn AgentAdapter> = probe.clone();
        let (_dir, jobs) = manager_with(adapter, 2).await;
        let offer = intent_verify_offer("job-no-origin", "probe", json!({"syncBase": false}));
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        let error = result["error"].as_str().unwrap_or_default();
        assert!(error.contains("cannot fetch origin/main"), "{error}");
        assert_eq!(probe.seen(), None, "verify ran without origin/main");

        // Merge error: origin/main conflicts with the intent branch and the resolver leaves the
        // conflict unresolved; verify fails before the verifier runs and the branch stays put.
        let concrete = Arc::new(ConflictingAdapter::new(false));
        let adapter: Arc<dyn AgentAdapter> = concrete.clone();
        let (dir, jobs) = manager_with(adapter, 2).await;
        let root = dir.path().canonicalize().unwrap();
        let integration = ensure_integration(&root, true);
        let integration_head = head_of(&root, &integration);
        let _remote = add_origin(&root);
        advance_origin_main(&root, "README.md", "origin\n");
        let offer = intent_verify_offer("job-conflict", "resolver", json!({}));
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_accepted(&jobs, offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        let error = result["error"].as_str().unwrap_or_default();
        assert!(error.contains("cannot sync origin/main into"), "{error}");
        assert!(
            error.contains("conflict markers remain in README.md"),
            "{error}"
        );
        assert_eq!(head_of(&root, &integration), integration_head);
        let calls = concrete.specs.lock().unwrap().clone();
        assert_eq!(
            calls,
            vec![("merge".to_string(), false)],
            "the verifier ran on an unmerged tree"
        );
        let listed = git_output(&root, &["worktree", "list"]);
        assert!(!listed.contains("job-conflict"), "{listed}");
    }

    #[tokio::test]
    async fn commits_with_the_structured_commit_message_or_the_summary_fallback_and_rejects_agent_writes_to_git()
     {
        let legacy: AgentResult = serde_json::from_value(json!({
            "status": "succeeded",
            "summary": "Legacy summary",
        }))
        .unwrap();
        assert!(legacy.usage.commit_message.is_none());

        let cases: [(WritingAdapter, &str, &str); 3] = [
            (
                WritingAdapter::new(&[("structured.txt", "one\n")])
                    .with_summary("summary text")
                    .with_commit_message("Add the structured message"),
                "Add the structured message\n\nMade-by: Intentra",
                "Add the structured message\n\nMade-by: Intentra",
            ),
            (
                WritingAdapter::new(&[("summary.txt", "two\n")])
                    .with_summary("  Preserve the summary message  \n"),
                "Preserve the summary message\n\nMade-by: Intentra",
                "Preserve the summary message\n\nMade-by: Intentra",
            ),
            (
                WritingAdapter::new(&[("fallback.txt", "three\n")]).with_summary("   "),
                "demo\n\nMade-by: Intentra",
                "demo\n\nMade-by: Intentra",
            ),
        ];
        for (adapter, expected_message, expected_result_message) in cases {
            let (dir, jobs) = manager_with(Arc::new(adapter), 2).await;
            let root = dir.path().canonicalize().unwrap();
            let offer = offer(
                "job-commit",
                "writer",
                json!({"projectKey": "p", "task": "demo"}),
                &lease(),
            );
            let accepted = jobs.accept(&offer).unwrap();
            let branch = accepted.work_branch.clone();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "succeeded", "{result}");
            assert_eq!(result["commitMessage"], expected_result_message, "{result}");
            let message = git_output(&root, &["log", "-1", "--format=%B", &branch]);
            assert_eq!(message.trim_end(), expected_message, "{message}");
        }

        let (dir, jobs) = manager_with(Arc::new(DotGitAdapter), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let main_head = head_of(&root, "HEAD");
        let dotgit_offer = offer(
            "job-dotgit",
            "dotgit",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&dotgit_offer).unwrap();
        let branch = accepted.work_branch.clone();
        let messages = run_accepted(&jobs, dotgit_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        assert!(
            result["error"]
                .as_str()
                .unwrap_or_default()
                .contains(".git"),
            "{result}"
        );
        assert_eq!(head_of(&root, &branch), main_head, "the branch moved");
        let worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-dotgit");
        assert!(
            std::fs::read_to_string(worktree.join(".git"))
                .unwrap()
                .starts_with("gitdir:"),
            "the .git pointer was not restored"
        );

        let (dir, jobs) = manager_with(Arc::new(GitIndexAdapter), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let main_head = head_of(&root, "HEAD");
        let index_offer = offer(
            "job-git-index",
            "git-index",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&index_offer).unwrap();
        let branch = accepted.work_branch.clone();
        let messages = run_accepted(&jobs, index_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        assert!(
            result["error"]
                .as_str()
                .unwrap_or_default()
                .contains(".git"),
            "{result}"
        );
        assert_eq!(head_of(&root, &branch), main_head, "the branch moved");
        let worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-git-index");
        assert_eq!(
            git_output(&worktree, &["diff", "--cached", "--name-only"]),
            "",
            "the index was not restored"
        );

        let (dir, jobs) = manager_with(Arc::new(GitHookAdapter), 2).await;
        let root = dir.path().canonicalize().unwrap();
        let main_head = head_of(&root, "HEAD");
        let hook_offer = offer(
            "job-git-hook",
            "git-hook",
            json!({"projectKey": "p", "task": "demo"}),
            &lease(),
        );
        let accepted = jobs.accept(&hook_offer).unwrap();
        let branch = accepted.work_branch.clone();
        let messages = run_accepted(&jobs, hook_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        assert!(
            result["error"]
                .as_str()
                .unwrap_or_default()
                .contains(".git"),
            "{result}"
        );
        assert_eq!(head_of(&root, &branch), main_head, "the branch moved");
        let worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-git-hook");
        assert!(
            !worktree.join("hook-ran").exists(),
            "the hook executed during the rejected job"
        );
        assert!(
            !root.join(".git").join("hooks").join("pre-commit").exists(),
            "the hook file was not removed"
        );
    }

    #[tokio::test]
    async fn rejects_agent_writes_to_git_index_or_hooks_and_restores_git_metadata() {
        for (job_id, target) in [
            ("job-index", GitMetadataTarget::Index),
            ("job-hook", GitMetadataTarget::Hook),
            ("job-intent-ref", GitMetadataTarget::IntentBranch),
        ] {
            let (dir, jobs) = manager_with(Arc::new(GitMetadataAdapter { target }), 2).await;
            let root = dir.path().canonicalize().unwrap();
            let main_head = head_of(&root, "HEAD");
            git_output(
                &root,
                &["update-ref", "refs/heads/intentra/other-task", &main_head],
            );
            git_output(
                &root,
                &["update-ref", "refs/remotes/origin/main", &main_head],
            );
            let offer = offer(
                job_id,
                "gitmeta",
                json!({"projectKey": "p", "task": "demo"}),
                &lease(),
            );
            let accepted = jobs.accept(&offer).unwrap();
            let branch = accepted.work_branch.clone();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "failed", "{result}");
            assert!(result["result"].is_null(), "{result}");
            assert!(
                result["error"]
                    .as_str()
                    .unwrap_or_default()
                    .contains(".git"),
                "{result}"
            );
            assert_eq!(head_of(&root, &branch), main_head, "the branch moved");
            assert_eq!(
                head_of(&root, "refs/heads/intentra/other-task"),
                main_head,
                "another intent branch was changed or removed"
            );
            assert_eq!(
                head_of(&root, "refs/remotes/origin/main"),
                main_head,
                "the remote-tracking ref was changed or removed"
            );
            let worktree = root
                .join(crate::git::INTENTRA_DIR)
                .join("worktrees")
                .join(job_id);
            assert_eq!(
                git_output(&worktree, &["status", "--porcelain"]).trim(),
                "",
                "the worktree index was not restored"
            );
            assert!(!worktree.join("hook-ran.txt").exists(), "the hook executed");
            if matches!(target, GitMetadataTarget::Hook) {
                let raw = git_output(&worktree, &["rev-parse", "--git-path", "hooks/pre-commit"]);
                let path = PathBuf::from(raw.trim());
                let hook = if path.is_absolute() {
                    path
                } else {
                    worktree.join(path)
                };
                assert!(!hook.exists(), "the hook file was not removed");
            }
        }
    }

    #[tokio::test]
    async fn preserves_runner_owned_metadata_and_rejects_agent_ref_writes() {
        for (job_id, target) in [
            ("job-ref-index", GitMetadataTarget::Index),
            ("job-intent-ref", GitMetadataTarget::IntentRef),
            ("job-remote-ref", GitMetadataTarget::RemoteRef),
        ] {
            let (dir, jobs) = manager_with(Arc::new(GitMetadataAdapter { target }), 2).await;
            let root = dir.path().canonicalize().unwrap();
            let main_head = head_of(&root, "HEAD");
            let other = git_output(
                &root,
                &[
                    "commit-tree",
                    "HEAD^{tree}",
                    "-p",
                    &main_head,
                    "-m",
                    "other",
                ],
            )
            .trim()
            .to_string();
            let intent_ref = "refs/heads/intentra/intent-other-task";
            let remote_ref = "refs/remotes/origin/main";
            git_output(&root, &["update-ref", intent_ref, &other]);
            git_output(&root, &["update-ref", remote_ref, &other]);
            let git_dir = root.join(".git");
            let shared_files: [(&str, Vec<u8>); 4] = [
                (
                    "FETCH_HEAD",
                    format!("{other}\t\tbranch 'main' of test\n").into_bytes(),
                ),
                ("ORIG_HEAD", format!("{other}\n").into_bytes()),
                ("COMMIT_EDITMSG", b"runner message\n".to_vec()),
                ("logs/runner-owned", b"runner log\n".to_vec()),
            ];
            for (relative, bytes) in &shared_files {
                let path = git_dir.join(relative);
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent).unwrap();
                }
                std::fs::write(&path, bytes).unwrap();
            }
            let offer = offer(
                job_id,
                "gitmeta",
                json!({"projectKey": "p", "task": "demo"}),
                &lease(),
            );
            let accepted = jobs.accept(&offer).unwrap();
            let branch = accepted.work_branch.clone();
            let messages = run_accepted(&jobs, offer, accepted).await;
            let result = job_result(&messages);
            assert_eq!(result["status"], "failed", "{result}");
            assert!(result["result"].is_null(), "{result}");
            assert!(
                result["error"]
                    .as_str()
                    .unwrap_or_default()
                    .contains(".git"),
                "{result}"
            );
            assert_eq!(head_of(&root, &branch), main_head, "the branch moved");
            assert_eq!(
                head_of(&root, intent_ref),
                other,
                "another intent branch changed or was deleted"
            );
            assert_eq!(
                head_of(&root, remote_ref),
                other,
                "the remote-tracking ref changed or was deleted"
            );
            for (relative, bytes) in &shared_files {
                assert_eq!(
                    &std::fs::read(git_dir.join(relative)).unwrap(),
                    bytes,
                    "{relative} was changed or deleted"
                );
            }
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
    impl WritingAdapter {
        fn with_commit_message(mut self, message: &str) -> Self {
            self.commit_message = Some(message.to_string());
            self
        }
    }

    #[tokio::test]
    async fn prepares_node_modules_from_the_shared_offline_pnpm_store_without_symlinks_and_reports_a_missing_store_package()
     {
        let dir = tempfile::tempdir().unwrap();
        crate::git::tests_support::init_repo(dir.path());
        let root = dir.path().canonicalize().unwrap();
        std::fs::write(
            root.join("pnpm-lock.yaml"),
            "lockfileVersion: '9.0'\nimporters: {}\n",
        )
        .unwrap();
        std::fs::write(root.join("package.json"), "{\"name\":\"offline-store\"}\n").unwrap();
        std::fs::write(root.join(".gitignore"), "node_modules/\n.pnpm-store/\n").unwrap();
        crate::git::tests_support::run(&root, &["add", "."]);
        crate::git::tests_support::run(&root, &["commit", "-q", "-m", "add pnpm fixture"]);

        let shared = tempfile::tempdir().unwrap();
        let store_path = shared.path().join("shared-pnpm-store");
        let fake_bin = tempfile::tempdir().unwrap();
        let log_path = fake_bin.path().join("pnpm.log");
        let script = format!(
            "log='{}'\nmode=online\ncase \" $* \" in *\" --offline \"*) mode=offline ;; esac\nprintf '%s|%s|%s\\n' \"$mode\" \"$(pwd -P)\" \"$*\" >> \"$log\"\nstore=''\nprevious=''\nfor arg in \"$@\"; do\n  if [ \"$previous\" = '--store-dir' ]; then\n    store=\"$arg\"\n  fi\n  previous=\"$arg\"\ndone\nif [ \"$mode\" = 'online' ]; then\n  mkdir -p \"$store/packages/present-package\"\n  printf 'present\\n' > \"$store/packages/present-package/index.js\"\n  exit 0\nfi\nif [ -L node_modules ] || [ -e node_modules ]; then\n  printf 'preexisting node_modules\\n' >&2\n  exit 3\nfi\nif grep -q 'missing-package' pnpm-lock.yaml; then\n  printf 'ERR_PNPM_NO_OFFLINE_TARBALL missing package missing-package not found in the store\\n' >&2\n  exit 1\nfi\nmkdir -p node_modules/fake-pkg\nprintf 'installed\\n' > node_modules/fake-pkg/index.js\nexit 0",
            log_path.display()
        );
        let _ = write_fake_pnpm(fake_bin.path(), &script);
        let mut path_entries = vec![fake_bin.path().to_path_buf()];
        if let Some(existing) = std::env::var_os("PATH") {
            path_entries.extend(std::env::split_paths(&existing));
        }
        let path_env = std::env::join_paths(path_entries).unwrap();
        let store = PnpmStore::new(&store_path).with_path_env(path_env);

        let registry = Registry::new();
        let host = RunnerHost::new(Arc::clone(&registry));
        let mcp = Arc::new(McpServer::bind(registry).await.unwrap());
        let adapter: Arc<dyn AgentAdapter> = Arc::new(
            WritingAdapter::new(&[
                ("app.txt", "ok\n"),
                (
                    "pnpm-lock.yaml",
                    "lockfileVersion: '9.0'\nimporters: {}\nmissing-package: 1.0.0\n",
                ),
            ])
            .with_summary("build with a lockfile change"),
        );
        let jobs = JobManager::with_pnpm_store(
            ExecutorConfig {
                roots: vec![root.clone()],
                workspaces: BTreeMap::from([("p".to_string(), root.clone())]),
                max_concurrent_jobs: 2,
            },
            AdapterRegistry::new(vec![adapter]),
            mcp,
            host,
            store,
        );

        let build_offer = offer(
            "job-store-build",
            "writer",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "build",
                "task": "offline-store",
                "rework": true,
            }),
            &lease(),
        );
        let accepted = jobs.accept(&build_offer).unwrap();
        let messages = run_accepted(&jobs, build_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "succeeded", "{result}");

        let worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-store-build");
        let node_modules = worktree.join("node_modules");
        let metadata = std::fs::symlink_metadata(&node_modules).unwrap();
        assert!(
            metadata.is_dir() && !metadata.file_type().is_symlink(),
            "node_modules must be a real directory, not a symlink"
        );
        assert!(node_modules.join("fake-pkg").join("index.js").is_file());
        assert!(
            std::fs::symlink_metadata(worktree.join(".pnpm-store")).is_err(),
            "a local .pnpm-store entered the worktree"
        );
        assert!(!store_path.starts_with(&worktree));
        assert!(!store_path.starts_with(&root));
        assert!(std::fs::symlink_metadata(root.join(".pnpm-store")).is_err());
        assert!(
            store_path
                .join("packages")
                .join("present-package")
                .join("index.js")
                .is_file(),
            "the shared store was not populated online"
        );

        let log = std::fs::read_to_string(&log_path).unwrap();
        let lines: Vec<&str> = log.lines().collect();
        assert_eq!(lines.len(), 2, "{log}");
        let online: Vec<&str> = lines[0].split('|').collect();
        assert_eq!(online[0], "online", "{log}");
        assert_eq!(Path::new(online[1]), root.as_path(), "{log}");
        assert_eq!(
            online[2],
            format!(
                "install --frozen-lockfile --store-dir {}",
                store_path.display()
            ),
            "{log}"
        );
        let offline: Vec<&str> = lines[1].split('|').collect();
        assert_eq!(offline[0], "offline", "{log}");
        assert_eq!(
            Path::new(offline[1]),
            worktree.canonicalize().unwrap().as_path(),
            "{log}"
        );
        assert_eq!(
            offline[2],
            format!(
                "install --offline --frozen-lockfile --store-dir {}",
                store_path.display()
            ),
            "{log}"
        );
        let committed = git_output(
            &root,
            &["ls-tree", "-r", "--name-only", "intentra/intent-1-task"],
        );
        assert!(committed.contains("app.txt"), "{committed}");
        assert!(!committed.contains("node_modules"), "{committed}");
        assert!(!committed.contains(".pnpm-store"), "{committed}");

        let integration = "intentra/intent-1-task";
        let integration_tip = head_of(&root, integration);
        let missing_offer = offer(
            "job-store-missing",
            "writer",
            json!({
                "projectKey": "p",
                "isolation": "task",
                "taskLabel": "verify",
                "task": "offline-store",
            }),
            &lease(),
        );
        let accepted = jobs.accept(&missing_offer).unwrap();
        let messages = run_accepted(&jobs, missing_offer, accepted).await;
        let result = job_result(&messages);
        assert_eq!(result["status"], "failed", "{result}");
        assert!(result["result"].is_null(), "{result}");
        let error = result["error"].as_str().unwrap_or_default();
        assert!(error.contains("missing package"), "{error}");
        assert!(
            error.contains("refresh the shared store online from the lockfile and retry"),
            "{error}"
        );
        assert!(error.contains(&store_path.display().to_string()), "{error}");
        assert_eq!(
            head_of(&root, integration),
            integration_tip,
            "the integration branch moved on a failed offline install"
        );
        let missing_worktree = root
            .join(crate::git::INTENTRA_DIR)
            .join("worktrees")
            .join("job-store-missing");
        assert!(
            std::fs::symlink_metadata(missing_worktree.join("node_modules")).is_err(),
            "a symlink fallback was created after the missing package"
        );
        assert!(std::fs::symlink_metadata(missing_worktree.join(".pnpm-store")).is_err());
        let log = std::fs::read_to_string(&log_path).unwrap();
        let lines: Vec<&str> = log.lines().collect();
        assert_eq!(lines.len(), 3, "{log}");
        assert_eq!(
            lines
                .iter()
                .filter(|line| line.starts_with("online|"))
                .count(),
            1,
            "the shared store was refreshed from the task branch: {log}"
        );
        assert!(
            lines[2].ends_with(&format!(
                "|install --offline --frozen-lockfile --store-dir {}",
                store_path.display()
            )),
            "{log}"
        );
    }

    struct SecretEnvGuard {
        previous: Vec<(&'static str, Option<std::ffi::OsString>)>,
    }

    impl SecretEnvGuard {
        fn set() -> Self {
            let entries = [
                ("INTENTRA_TOKEN", "runner-session-secret"),
                ("INTENTRA_MODEL_API_KEY", "runner-model-secret"),
                ("NPM_CONFIG_STORE_DIR", "/tmp/foreign-npm-store"),
                ("PNPM_STORE_DIR", "/tmp/foreign-pnpm-store"),
            ];
            let mut previous = Vec::new();
            for (key, value) in entries {
                previous.push((key, std::env::var_os(key)));
                // The test owns these keys for its duration and restores them on drop.
                unsafe { std::env::set_var(key, value) };
            }
            Self { previous }
        }
    }

    impl Drop for SecretEnvGuard {
        fn drop(&mut self) {
            for (key, value) in &self.previous {
                unsafe {
                    match value {
                        Some(value) => std::env::set_var(key, value),
                        None => std::env::remove_var(key),
                    }
                }
            }
        }
    }

    #[tokio::test]
    async fn worktree_pnpm_lifecycle_scripts_do_not_receive_runner_secrets() {
        let _secrets = SecretEnvGuard::set();
        let worktree = tempfile::tempdir().unwrap();
        let shared = tempfile::tempdir().unwrap();
        let store_path = shared.path().join("shared-pnpm-store");
        std::fs::create_dir_all(&store_path).unwrap();
        std::fs::write(
            worktree.path().join("pnpm-lock.yaml"),
            "lockfileVersion: '9.0'\nimporters: {}\n",
        )
        .unwrap();
        std::fs::write(
            worktree.path().join("package.json"),
            "{\"name\":\"env-check\",\"scripts\":{\"postinstall\":\"sh postinstall.sh\"}}\n",
        )
        .unwrap();
        std::fs::write(
            worktree.path().join("postinstall.sh"),
            "if [ -n \"${INTENTRA_TOKEN+x}\" ] || [ -n \"${INTENTRA_MODEL_API_KEY+x}\" ]; then\n  printf 'leaked %s %s\\n' \"${INTENTRA_TOKEN-}\" \"${INTENTRA_MODEL_API_KEY-}\" > secret-leak.txt\n  exit 7\nfi\nprintf '%s|%s\\n' \"${npm_config_store_dir-}\" \"${NPM_CONFIG_STORE_DIR-}\" > seen-store-env.txt\n",
        )
        .unwrap();
        let fake_bin = tempfile::tempdir().unwrap();
        write_fake_pnpm(
            fake_bin.path(),
            "mode=online\ncase \" $* \" in *\" --offline \"*) mode=offline ;; esac\nif [ \"$mode\" = offline ]; then\n  sh ./postinstall.sh || exit $?\n  mkdir -p node_modules/fake-pkg\n  printf 'installed\\n' > node_modules/fake-pkg/index.js\nfi\nexit 0",
        );
        let mut path_entries = vec![fake_bin.path().to_path_buf()];
        if let Some(existing) = std::env::var_os("PATH") {
            path_entries.extend(std::env::split_paths(&existing));
        }
        let path_env = std::env::join_paths(path_entries).unwrap();
        let store = PnpmStore::new(&store_path).with_path_env(path_env);
        store.prepare_worktree(worktree.path()).await.unwrap();
        assert!(
            !worktree.path().join("secret-leak.txt").exists(),
            "the worktree pnpm lifecycle script inherited runner secrets"
        );
        assert!(
            worktree
                .path()
                .join("node_modules/fake-pkg/index.js")
                .is_file()
        );
        let seen = std::fs::read_to_string(worktree.path().join("seen-store-env.txt")).unwrap();
        assert_eq!(
            seen.trim(),
            format!("{}|", store_path.display()),
            "pnpm saw unexpected store environment: {seen}"
        );
    }
}
