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
pub const MERGE_RESOLUTION_TIMEOUT_SECONDS: u64 = 600;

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
    pub intent_short: String,
    pub isolation: Isolation,
    pub worktree_mode: WorktreeMode,
    pub merge_on_success: bool,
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
            .field("intent_short", &self.intent_short)
            .field("isolation", &self.isolation)
            .field("worktree_mode", &self.worktree_mode)
            .field("merge_on_success", &self.merge_on_success)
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
                (label, branch, Some(integration))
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
            intent_short,
            isolation,
            worktree_mode,
            merge_on_success,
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
        let (summary, finish_failed) =
            match self.finish_job(&offer, &accepted, &worktree, result).await {
                Ok(summary) => (summary, false),
                Err(finish) => {
                    status = JobResultStatus::Failed;
                    error = Some(finish.to_string());
                    (None, true)
                }
            };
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
    ) -> Result<Option<Value>, GitError> {
        let Some(agent) = result else {
            return Ok(None);
        };
        // The agent may commit its own work, so the branch tip, not the result of this call, is
        // what the job produced.
        worktree.commit_all(&accepted.task)?;
        let head = worktree.head()?;
        let diff = worktree.diff_summary(Some(&worktree.base))?;
        let tree_hash = worktree.tree_hash()?;
        let report = self.mcp.registry.take_report(&offer.job_id);
        let kind = offer.payload.get("kind").and_then(Value::as_str);
        let submitted = report.report.as_ref().filter(|value| value.is_object());
        // An isolated job republishes the intent branch with its work merged in; the merge commit
        // is what the centre records as the job's commit. A shared job keeps pushing its own
        // branch, which is the only branch it ever wrote to. An isolated job that must keep its
        // branch, or whose report fails the merge gate, reports its own tip instead, so the
        // centre can rework this task alone.
        let mut merge_resolution: Option<Value> = None;
        let (branch, published, link) = match (agent.status, accepted.integration_branch.as_deref())
        {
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
                                    let commit = accepted.repo.finish_conflict(&conflict)?;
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
        Ok(Some(result))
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

fn merge_conflict_prompt(conflict: &MergeConflict) -> String {
    let files = conflict
        .files
        .iter()
        .map(|file| format!("- {file}"))
        .collect::<Vec<_>>()
        .join("\n");
    format!(
        "# Resolve a merge conflict\n\nThe runner is merging the task branch `{task}` into the integration branch `{integration}` in the current worktree. The merge stopped with conflicts in:\n\n{files}\n\nResolve every conflict in place. The current branch (HEAD) is the integration branch with the work of other tasks already merged; the incoming branch (MERGE_HEAD) is the task branch with the work of this task. Keep the intent and the behaviour of both sides. Do not take one whole side blindly and do not drop tests or exported behaviour that the other side added. Change only the conflicted files, plus the minimum edits needed in related files to keep the merged code consistent (for example an import or a type update). For a generated file such as a lockfile, resolve it the way the repository generates it when that is possible, and otherwise keep both sides' entries. Remove every conflict marker (`<<<<<<<`, `=======`, `>>>>>>>`).\n\nEdit files in this worktree only. Do not run `git commit`, `git merge`, `git merge --abort`, `git reset` or `git cherry-pick`: the runner stages the resolved files and commits the merge after you finish. Do not ask questions. If a conflict cannot be resolved safely, leave the conflicted files untouched and say why in the summary. When the runtime allows it, run only the narrow tests that cover the merged files, not the full suite.\n\nFinish with a short summary of what you resolved. If this runtime requires final JSON, end with `{{\"summary\":\"...\",\"status\":\"succeeded\"}}`.\n\nTask: {label}\n",
        task = conflict.task_branch,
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

    async fn manager_with(
        adapter: Arc<dyn AgentAdapter>,
        max_concurrent_jobs: u32,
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
            JobManager::new(config, AdapterRegistry::new(vec![adapter]), mcp, host),
        )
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
        build.commit_all("api build").unwrap().unwrap();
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
        sibling.commit_all("sibling").unwrap().unwrap();
        repo.integrate("job-sibling", &integration, &sibling.branch, "sibling")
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
                "kind": "verify",
                "worktreeMode": "resume",
            }),
            &lease(),
        );
        offer.stage = "verify".to_string();
        offer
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
        sibling.commit_all("web task").unwrap().unwrap();
        build_accepted
            .repo
            .integrate("job-sibling", &integration, &sibling.branch, "web task")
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
