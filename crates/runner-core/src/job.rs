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
use crate::git::{GitError, Repo, Worktree};
use crate::protocol::{
    JobDiffEntry, JobDiffSummary, JobLink, JobOffer, JobResult, JobResultStatus, JobStatus,
    JobStatusMessage, RunnerMessage,
};
use crate::util::{self, slug, validate_job_id};
use crate::verify;

pub const DEFAULT_JOB_TIMEOUT_SECONDS: u64 = 3600;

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

pub struct JobManager {
    config: ExecutorConfig,
    adapters: AdapterRegistry,
    mcp: Arc<McpServer>,
    host: Arc<RunnerHost>,
    state: Mutex<JobState>,
}

#[derive(Clone)]
pub struct AcceptedOffer {
    pub repo: Repo,
    pub workspace: PathBuf,
    pub task: String,
    pub intent_short: String,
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
        })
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
        repo.ensure_clean().map_err(|error| error.to_string())?;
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
        let worktree =
            match accepted
                .repo
                .worktree_add(&offer.job_id, &accepted.intent_short, &accepted.task)
            {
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
        let commit = worktree.commit_all(&accepted.task)?;
        let diff = worktree.diff_summary(Some(&worktree.base))?;
        let tree_hash = worktree.tree_hash()?;
        let link = if agent.status == JobResultStatus::Succeeded {
            worktree.push()?
        } else {
            None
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
                branch: Some(worktree.branch.clone()),
                commit: commit.clone(),
                pr_url: Some(url.clone()),
            }));
        }
        let report = self.mcp.registry.take_report(&offer.job_id);
        let mut result = json!({
            "summary": agent.summary,
            "branch": worktree.branch,
            "commit": commit,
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
        Ok(Some(result))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::adapter::{AdapterCapabilities, AdapterError, AdapterFuture, DetectResult, Usage};
    use crate::adapters::mock::MockAdapter;
    use crate::daemon::{McpServer, Registry};
    use crate::protocol::AdapterInfo;
    use crate::protocol::JobOffer;

    async fn manager(max_concurrent_jobs: u32) -> (tempfile::TempDir, Arc<JobManager>) {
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
            JobManager::new(
                config,
                AdapterRegistry::new(vec![Arc::new(MockAdapter::default())]),
                mcp,
                host,
            ),
        )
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
    async fn a_dirty_tree_is_declined() {
        let (dir, jobs) = manager(2).await;
        std::fs::write(dir.path().join("README.md"), "changed\n").unwrap();
        let error = jobs
            .accept(&offer(
                "job-1",
                "mock",
                json!({"projectKey": "p"}),
                &lease(),
            ))
            .unwrap_err();
        assert!(error.contains("dirty"), "{error}");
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
