use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use intentra_runner_core::adapter::{
    AdapterCapabilities, AdapterError, AdapterFuture, AdapterRegistry, AgentAdapter, AgentResult,
    DetectResult, JobSpec, Usage,
};
use intentra_runner_core::adapters::host::RunnerHost;
use intentra_runner_core::daemon::{McpServer, Registry};
use intentra_runner_core::git::{MergeAttempt, Repo, WorktreeMode, commit_message};
use intentra_runner_core::job::{AcceptedOffer, ExecutorConfig, JobManager};
use intentra_runner_core::protocol::{AdapterInfo, JobOffer, JobResultStatus};
use serde_json::{Value, json};
use tempfile::TempDir;

const TRAILER: &str = "Made-by: Intentra";
const LEGACY_PREFIX: &str = concat!("intent", "ra:");

const STAGE_ONLY_SUBJECTS: &[&str] = &[
    "intentra",
    "intake",
    "spec",
    "spec-critic",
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
    "test",
    "docs",
    "merge",
    "base",
    "tasklabel",
    "task label",
    "web-source-set",
];

fn legacy_message(rest: &str) -> String {
    format!("{LEGACY_PREFIX} {rest}")
}

fn contract_stage_kinds() -> Vec<String> {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/contracts/src/job.ts");
    let source = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("cannot read {}: {error}", path.display()));
    let marker = "export const StageKindSchema = z.enum([";
    let start = source
        .find(marker)
        .unwrap_or_else(|| panic!("missing StageKindSchema in {}", path.display()))
        + marker.len();
    let end = source[start..]
        .find(']')
        .map(|offset| start + offset)
        .unwrap_or_else(|| panic!("unterminated StageKindSchema in {}", path.display()));
    let kinds: Vec<String> = source[start..end]
        .split(',')
        .map(|item| item.trim().trim_matches('\'').trim_matches('"').to_string())
        .filter(|item| !item.is_empty())
        .collect();
    assert!(
        !kinds.is_empty(),
        "parsed zero stage kinds from {}",
        path.display()
    );
    for kind in &kinds {
        assert!(
            kind.chars()
                .all(|character| character.is_ascii_lowercase() || character == '_'),
            "unexpected stage kind {kind:?} from {}",
            path.display()
        );
    }
    kinds
}

fn git(cwd: &Path, args: &[&str]) -> String {
    let output = Command::new("git")
        .args(args)
        .current_dir(cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "git {args:?} failed: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    String::from_utf8_lossy(&output.stdout).into_owned()
}

fn init_repo() -> (TempDir, Repo, PathBuf) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path();
    git(path, &["init", "-q", "-b", "main"]);
    git(path, &["config", "user.email", "runner@example.test"]);
    git(path, &["config", "user.name", "Intentra Runner"]);
    std::fs::write(path.join("README.md"), "hello\n").unwrap();
    git(path, &["add", "."]);
    git(path, &["commit", "-q", "-m", "initial commit"]);
    let root = path.canonicalize().unwrap();
    let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
    (dir, repo, root)
}

fn read_commit_message(root: &Path, revision: &str) -> String {
    git(root, &["log", "-1", "--format=%B", revision])
}

fn assert_contract<'a>(
    message: &'a str,
    expected_subject: &str,
    task_id: Option<&str>,
    forbidden_descriptions: &[&str],
) -> &'a str {
    let subject = message.lines().next().unwrap_or_default();
    assert_eq!(subject, expected_subject, "{message}");
    let description = match task_id {
        Some(task_id) => {
            let prefix = format!("{task_id}: ");
            assert!(
                subject.starts_with(&prefix),
                "missing task prefix {prefix:?} in {message}"
            );
            &subject[prefix.len()..]
        }
        None => {
            assert!(!subject.starts_with(':'), "leading colon in {message}");
            assert!(
                !subject.starts_with(LEGACY_PREFIX),
                "legacy subject in {message}"
            );
            subject
        }
    };
    assert!(!description.trim().is_empty(), "{message}");
    let lower = description.trim().to_ascii_lowercase();
    assert!(
        !lower.starts_with(LEGACY_PREFIX),
        "legacy description in {message}"
    );
    assert!(!lower.contains("merge base"), "merge base in {message}");
    assert!(
        !lower.starts_with("merge "),
        "merge label subject in {message}"
    );
    for stage in STAGE_ONLY_SUBJECTS {
        assert_ne!(lower, *stage, "stage-only subject in {message}");
    }
    for forbidden in forbidden_descriptions {
        assert_ne!(
            lower,
            forbidden.to_ascii_lowercase(),
            "forbidden description in {message}"
        );
    }
    let lower_message = message.to_ascii_lowercase();
    assert!(
        !lower_message.contains(LEGACY_PREFIX),
        "legacy prefix in {message}"
    );
    assert!(
        !lower_message.contains("merge base"),
        "merge base in {message}"
    );
    assert!(
        !message.contains("# Conflicts:"),
        "# Conflicts: in {message}"
    );
    for line in message.lines() {
        for marker in ["<<<<<<<", "|||||||", "=======", ">>>>>>>"] {
            assert!(!line.starts_with(marker), "conflict marker in {message}");
        }
    }
    let trimmed = message.trim_end();
    assert_eq!(
        trimmed.lines().last(),
        Some(TRAILER),
        "wrong final trailer line in {message}"
    );
    assert!(
        trimmed.ends_with(&format!("\n\n{TRAILER}")),
        "trailer must be the final paragraph in {message}"
    );
    assert_eq!(
        trimmed,
        format!("{expected_subject}\n\n{TRAILER}"),
        "unexpected commit message body in {message}"
    );
    subject
}

fn assert_merge_commit(root: &Path, revision: &str) {
    let parents = git(root, &["rev-list", "--parents", "-n", "1", revision]);
    assert_eq!(
        parents.split_whitespace().count(),
        3,
        "{revision} is not a merge commit: {parents}"
    );
}

struct TestAdapter {
    files: Vec<(String, String)>,
    summary: Option<String>,
    resolver_file: Option<(String, String)>,
    resolver_summary: Option<String>,
}

impl TestAdapter {
    fn new(files: &[(&str, &str)], summary: Option<&str>) -> Self {
        TestAdapter {
            files: files
                .iter()
                .map(|(path, contents)| (path.to_string(), contents.to_string()))
                .collect(),
            summary: summary.map(str::to_string),
            resolver_file: None,
            resolver_summary: None,
        }
    }

    fn with_resolver(mut self, file: (&str, &str), summary: &str) -> Self {
        self.resolver_file = Some((file.0.to_string(), file.1.to_string()));
        self.resolver_summary = Some(summary.to_string());
        self
    }
}

impl AgentAdapter for TestAdapter {
    fn info(&self) -> AdapterInfo {
        AdapterInfo {
            id: "writer".to_string(),
            label: "Commit contract test adapter".to_string(),
        }
    }

    fn capabilities(&self) -> AdapterCapabilities {
        AdapterCapabilities::default()
    }

    fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult> {
        Box::pin(async { DetectResult::available("test") })
    }

    fn run<'a>(&'a self, spec: JobSpec) -> AdapterFuture<'a, Result<AgentResult, AdapterError>> {
        let files = self.files.clone();
        let summary = self.summary.clone();
        let resolver_file = self.resolver_file.clone();
        let resolver_summary = self.resolver_summary.clone();
        Box::pin(async move {
            if spec.stage == "merge" {
                if let Some((path, contents)) = resolver_file {
                    let target = spec.cwd.join(path);
                    std::fs::write(&target, contents)
                        .map_err(|error| AdapterError::new("writer", error.to_string()))?;
                }
            } else {
                for (path, contents) in files {
                    let target = spec.cwd.join(path);
                    if let Some(parent) = target.parent() {
                        std::fs::create_dir_all(parent)
                            .map_err(|error| AdapterError::new("writer", error.to_string()))?;
                    }
                    std::fs::write(&target, contents)
                        .map_err(|error| AdapterError::new("writer", error.to_string()))?;
                }
            }
            let summary = if spec.stage == "merge" {
                resolver_summary.or_else(|| Some("Resolved the merge conflict".to_string()))
            } else {
                summary
            };
            Ok(AgentResult {
                status: JobResultStatus::Succeeded,
                summary,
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

async fn manager(adapter: Arc<dyn AgentAdapter>, root: &Path) -> Arc<JobManager> {
    let registry = Registry::new();
    let host = RunnerHost::new(Arc::clone(&registry));
    let mcp = Arc::new(McpServer::bind(registry).await.unwrap());
    let config = ExecutorConfig {
        roots: vec![root.to_path_buf()],
        workspaces: BTreeMap::from([("p".to_string(), root.to_path_buf())]),
        max_concurrent_jobs: 1,
    };
    JobManager::new(config, AdapterRegistry::new(vec![adapter]), mcp, host)
}

fn offer(payload: Value) -> JobOffer {
    JobOffer {
        job_id: "job-1".to_string(),
        intent_id: "intent-1".to_string(),
        stage: "build".to_string(),
        runtime: "writer".to_string(),
        payload,
        lease_until: "2099-01-01T00:00:00.000Z".to_string(),
    }
}

async fn run_job(jobs: Arc<JobManager>, offer: JobOffer, accepted: AcceptedOffer) -> Value {
    let (sender, mut receiver) = tokio::sync::mpsc::channel(64);
    jobs.registry().set_outbox(sender);
    jobs.spawn(offer, accepted);
    loop {
        let message = tokio::time::timeout(Duration::from_secs(15), receiver.recv())
            .await
            .expect("the job timed out")
            .expect("the job closed the outbox");
        let value = serde_json::to_value(message).unwrap();
        if value["type"] == "job.result" {
            return value;
        }
    }
}

fn seed_conflicting_task(
    repo: &Repo,
    integration: &str,
    task_branch: &str,
    task_id: Option<&str>,
    task_summary: &str,
    sibling_branch: &str,
    sibling_summary: &str,
) {
    repo.ensure_branch(integration).unwrap();
    let task = repo
        .worktree_add(
            "job-seed-task",
            task_branch,
            integration,
            WorktreeMode::Fresh,
        )
        .unwrap();
    std::fs::write(task.path.join("README.md"), "task\n").unwrap();
    task.commit_all(task_id, task_summary).unwrap().unwrap();
    repo.worktree_remove(&task).unwrap();
    let sibling = repo
        .worktree_add(
            "job-seed-sibling",
            sibling_branch,
            integration,
            WorktreeMode::Fresh,
        )
        .unwrap();
    std::fs::write(sibling.path.join("README.md"), "sibling\n").unwrap();
    sibling.commit_all(None, sibling_summary).unwrap().unwrap();
    repo.integrate(
        "job-seed-sibling",
        integration,
        &sibling.branch,
        "web",
        None,
        sibling_summary,
    )
    .unwrap();
    repo.worktree_remove(&sibling).unwrap();
}

#[tokio::test]
async fn task_commit_uses_agent_summary_and_task_id() {
    let (_dir, _repo, root) = init_repo();
    let adapter = Arc::new(TestAdapter::new(
        &[("api.txt", "api\n")],
        Some("Add the API route"),
    ));
    let jobs = manager(adapter, &root).await;
    let offer = offer(json!({
        "projectKey": "p",
        "isolation": "task",
        "taskLabel": "api",
        "taskId": "task-42",
        "mergeOnSuccess": false,
    }));
    let accepted = jobs.accept(&offer).unwrap();
    assert_eq!(accepted.task_id.as_deref(), Some("task-42"));
    let result = run_job(jobs, offer, accepted).await;
    assert_eq!(result["status"], "succeeded", "{result}");
    let message = read_commit_message(&root, "intentra/intent-1-task--api");
    assert_contract(
        &message,
        "task-42: Add the API route",
        Some("task-42"),
        &["api", "build", "merge api", "merge base", "intentra"],
    );
}

#[tokio::test]
async fn commit_without_task_id_omits_prefix() {
    for task_id in [None, Some(""), Some("   "), Some("\t\n")] {
        let (_dir, _repo, root) = init_repo();
        let adapter = Arc::new(TestAdapter::new(
            &[("api.txt", "api\n")],
            Some("Add the API route"),
        ));
        let jobs = manager(adapter, &root).await;
        let mut payload = json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "mergeOnSuccess": false,
        });
        if let Some(task_id) = task_id {
            payload["taskId"] = json!(task_id);
        }
        let offer = offer(payload);
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.task_id, None);
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = read_commit_message(&root, "intentra/intent-1-task--api");
        assert_contract(
            &message,
            "Add the API route",
            None,
            &["api", "build", "merge api", "intentra"],
        );
        assert!(!message.starts_with(':'), "{message}");
    }
}

#[tokio::test]
async fn all_runner_commits_end_with_made_by_trailer() {
    let mut commits: Vec<(&str, String, &str, Option<&str>)> = Vec::new();

    {
        let (_dir, repo, root) = init_repo();
        let worktree = repo
            .worktree_add(
                "job-agent",
                "intentra/intent-one-task--api",
                "HEAD",
                WorktreeMode::Keep,
            )
            .unwrap();
        std::fs::write(worktree.path.join("api.txt"), "api\n").unwrap();
        let commit = worktree
            .commit_all(Some("task-1"), "Add the API setup file")
            .unwrap()
            .unwrap();
        commits.push((
            "agent changes",
            read_commit_message(&root, &commit),
            "task-1: Add the API setup file",
            Some("task-1"),
        ));
    }

    {
        let (_dir, repo, root) = init_repo();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let task = repo
            .worktree_add(
                "job-task",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(task.path.join("api.txt"), "api\n").unwrap();
        task.commit_all(Some("task-2"), "Add the API implementation")
            .unwrap()
            .unwrap();
        let merge = repo
            .integrate(
                "job-task",
                integration,
                &task.branch,
                "api",
                Some("task-2"),
                "Add the API implementation",
            )
            .unwrap()
            .unwrap();
        assert_merge_commit(&root, &merge);
        commits.push((
            "task merge",
            read_commit_message(&root, &merge),
            "task-2: Add the API implementation",
            Some("task-2"),
        ));

        std::fs::write(root.join("base.txt"), "base\n").unwrap();
        git(&root, &["add", "base.txt"]);
        git(&root, &["commit", "-q", "-m", "Add the base schema"]);
        let base = repo.head().unwrap();
        let attempt = repo
            .integrate_begin(
                "job-sync",
                integration,
                &base,
                "base",
                Some("task-3"),
                "Add the base schema",
            )
            .unwrap();
        let MergeAttempt::Merged {
            commit: Some(commit),
        } = attempt
        else {
            panic!("the base sync must create a merge commit");
        };
        assert_merge_commit(&root, &commit);
        commits.push((
            "base sync",
            read_commit_message(&root, &commit),
            "task-3: Add the base schema",
            Some("task-3"),
        ));
    }

    {
        let (_dir, repo, root) = init_repo();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-api",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-web",
                "intentra/intent-one-task--web",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(api.path.join("README.md"), "api\n").unwrap();
        std::fs::write(web.path.join("README.md"), "web\n").unwrap();
        api.commit_all(Some("task-4"), "Update README.md for the API")
            .unwrap()
            .unwrap();
        web.commit_all(Some("task-4"), "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-api",
            integration,
            &api.branch,
            "api",
            Some("task-4"),
            "Update README.md for the API",
        )
        .unwrap();
        let attempt = repo
            .integrate_begin(
                "job-web",
                integration,
                &web.branch,
                "web",
                Some("task-4"),
                "Update README.md for the web",
            )
            .unwrap();
        let MergeAttempt::Conflict(conflict) = attempt else {
            panic!("the second merge must conflict");
        };
        std::fs::write(conflict.path.join("README.md"), "api\nweb\n").unwrap();
        let commit = repo
            .finish_conflict(
                &conflict,
                Some("task-4"),
                "Resolve the README conflict by keeping both sides",
            )
            .unwrap()
            .unwrap();
        assert_merge_commit(&root, &commit);
        commits.push((
            "conflict resolution",
            read_commit_message(&root, &commit),
            "task-4: Resolve the README conflict by keeping both sides",
            Some("task-4"),
        ));
    }

    assert_eq!(commits.len(), 4);
    for (path, message, expected_subject, task_id) in commits {
        let subject = assert_contract(
            &message,
            expected_subject,
            task_id,
            &["api", "build", "base", "merge api", "merge base"],
        );
        assert_eq!(subject, expected_subject, "{path}: {message}");
        assert_eq!(
            message.trim_end().lines().last(),
            Some(TRAILER),
            "{path}: {message}"
        );
    }
}

#[tokio::test]
async fn clean_task_merge_describes_merged_change() {
    let cases: [(Option<&str>, &str, Option<&str>, &str); 6] = [
        (
            Some("task-4"),
            "Add the API route",
            Some("task-4"),
            "task-4: Add the API route",
        ),
        (None, "Add the API route", None, "Add the API route"),
        (Some(""), "Add the API route", None, "Add the API route"),
        (Some("   "), "Add the API route", None, "Add the API route"),
        (Some("task-4"), "api", Some("task-4"), "task-4: Add api.txt"),
        (
            Some("task-4"),
            "build",
            Some("task-4"),
            "task-4: Add api.txt",
        ),
    ];
    for (task_id, summary, effective_task_id, expected_subject) in cases {
        let (_dir, _repo, root) = init_repo();
        let adapter = Arc::new(TestAdapter::new(&[("api.txt", "api\n")], Some(summary)));
        let jobs = manager(adapter, &root).await;
        let mut payload = json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
        });
        if let Some(task_id) = task_id {
            payload["taskId"] = json!(task_id);
        }
        let offer = offer(payload);
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.task_id.as_deref(), effective_task_id);
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = read_commit_message(&root, "intentra/intent-1-task");
        let subject = assert_contract(
            &message,
            expected_subject,
            effective_task_id,
            &[
                "api",
                "build",
                "merge api",
                "merge build",
                "merge base",
                "intentra",
            ],
        );
        assert!(
            !subject.to_ascii_lowercase().starts_with("merge "),
            "{message}"
        );
        assert_merge_commit(&root, "intentra/intent-1-task");
    }
}

#[tokio::test]
async fn base_sync_describes_base_change() {
    let legacy_base = legacy_message("merge base");
    let cases: [(&str, Option<&str>, Option<&str>, &str); 7] = [
        (
            "Add the base schema",
            Some("task-9"),
            Some("task-9"),
            "task-9: Add the base schema",
        ),
        ("Add the base schema", None, None, "Add the base schema"),
        ("Add the base schema", Some(""), None, "Add the base schema"),
        (
            "Add the base schema",
            Some("   "),
            None,
            "Add the base schema",
        ),
        (
            legacy_base.as_str(),
            Some("task-9"),
            Some("task-9"),
            "task-9: Add base.txt",
        ),
        (
            "api",
            Some("task-9"),
            Some("task-9"),
            "task-9: Add base.txt",
        ),
        ("api", None, None, "Add base.txt"),
    ];
    for (base_message, task_id, effective_task_id, expected_subject) in cases {
        let (_dir, repo, root) = init_repo();
        let integration = "intentra/intent-1-task";
        repo.ensure_branch(integration).unwrap();
        std::fs::write(root.join("base.txt"), "base\n").unwrap();
        git(&root, &["add", "base.txt"]);
        git(&root, &["commit", "-q", "-m", base_message]);
        let adapter = Arc::new(TestAdapter::new(&[], Some("Worked on the API task")));
        let jobs = manager(adapter, &root).await;
        let mut payload = json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "mergeOnSuccess": false,
            "syncBase": true,
        });
        if let Some(task_id) = task_id {
            payload["taskId"] = json!(task_id);
        }
        let offer = offer(payload);
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.task_id.as_deref(), effective_task_id);
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = read_commit_message(&root, integration);
        assert_contract(
            &message,
            expected_subject,
            effective_task_id,
            &["api", "base", "build", "merge base", "merge api"],
        );
        assert_merge_commit(&root, integration);
    }
}

#[tokio::test]
async fn conflict_commit_describes_resolution() {
    let integration = "intentra/intent-1-task";
    let task_branch = "intentra/intent-1-task--api";
    let sibling_branch = "intentra/intent-1-task--web";
    for task_id in [Some("task-12"), None, Some(""), Some("   ")] {
        let effective_task_id = task_id.map(str::trim).filter(|value| !value.is_empty());
        let (_dir, repo, root) = init_repo();
        seed_conflicting_task(
            &repo,
            integration,
            task_branch,
            effective_task_id,
            "Update README.md for the task",
            sibling_branch,
            "Update README.md for the sibling",
        );

        let adapter: Arc<dyn AgentAdapter> = Arc::new(
            TestAdapter::new(&[], Some("Worked on the API task")).with_resolver(
                ("README.md", "task\nsibling\n"),
                "Resolved the README conflict by keeping both sides",
            ),
        );
        let jobs = manager(adapter, &root).await;
        let mut payload = json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "worktreeMode": "resume",
            "kind": "build",
        });
        if let Some(task_id) = task_id {
            payload["taskId"] = json!(task_id);
        }
        let offer = offer(payload);
        let accepted = jobs.accept(&offer).unwrap();
        assert_eq!(accepted.task_id.as_deref(), effective_task_id);
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = read_commit_message(&root, integration);
        let expected_subject = match effective_task_id {
            Some(task_id) => {
                format!("{task_id}: Resolved the README conflict by keeping both sides")
            }
            None => "Resolved the README conflict by keeping both sides".to_string(),
        };
        assert_contract(
            &message,
            &expected_subject,
            effective_task_id,
            &["api", "build", "merge", "merge api", "merge base", "web"],
        );
        assert_merge_commit(&root, integration);
    }
}

#[tokio::test]
async fn conflict_commit_has_no_conflict_markers() {
    let integration = "intentra/intent-one-task";
    for task_id in [Some("task-7"), None, Some(""), Some("   ")] {
        let effective_task_id = task_id.map(str::trim).filter(|value| !value.is_empty());
        let (_dir, repo, root) = init_repo();
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-api",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-web",
                "intentra/intent-one-task--web",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(api.path.join("README.md"), "api\n").unwrap();
        std::fs::write(web.path.join("README.md"), "web\n").unwrap();
        api.commit_all(Some("task-7"), "Update README.md for the API")
            .unwrap()
            .unwrap();
        web.commit_all(None, "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-api",
            integration,
            &api.branch,
            "api",
            Some("task-7"),
            "Update README.md for the API",
        )
        .unwrap();
        let attempt = repo
            .integrate_begin(
                "job-web",
                integration,
                &web.branch,
                "web",
                effective_task_id,
                "Update README.md for the web",
            )
            .unwrap();
        let MergeAttempt::Conflict(conflict) = attempt else {
            panic!("the second merge must conflict");
        };
        std::fs::write(conflict.path.join("README.md"), "api\nweb\n").unwrap();
        let commit = repo
            .finish_conflict(
                &conflict,
                effective_task_id,
                "Resolve the README conflict by keeping both sides",
            )
            .unwrap()
            .unwrap();
        let message = read_commit_message(&root, &commit);
        let expected_subject = match effective_task_id {
            Some(task_id) => {
                format!("{task_id}: Resolve the README conflict by keeping both sides")
            }
            None => "Resolve the README conflict by keeping both sides".to_string(),
        };
        assert_contract(
            &message,
            &expected_subject,
            effective_task_id,
            &[
                "api",
                "web",
                "merge",
                "merge api",
                "merge web",
                "merge base",
            ],
        );
        assert!(!message.contains("# Conflicts:"), "{message}");
        for marker in ["<<<<<<<", "|||||||", "=======", ">>>>>>>"] {
            assert!(
                !message.lines().any(|line| line.starts_with(marker)),
                "{marker} in {message}"
            );
        }
        assert_merge_commit(&root, &commit);
    }
}

#[tokio::test]
async fn runner_rejects_legacy_stage_subjects() {
    assert_eq!(
        commit_message(Some("task-1"), &legacy_message("Add the API route")),
        format!("task-1: Add the API route\n\n{TRAILER}")
    );
    for stage in contract_stage_kinds() {
        assert!(
            STAGE_ONLY_SUBJECTS.contains(&stage.as_str()),
            "STAGE_ONLY_SUBJECTS misses contract stage {stage:?}"
        );
    }
    let mut descriptions = vec![
        format!("{LEGACY_PREFIX} merge base\n\n# Conflicts:\n#\tREADME.md"),
        legacy_message("verify"),
        legacy_message("accept"),
        legacy_message("discuss"),
        legacy_message("tests"),
        legacy_message("web-source-set"),
        legacy_message("taskLabel"),
        legacy_message("merge api"),
        "merge api".to_string(),
        "merge base".to_string(),
    ];
    descriptions.extend(STAGE_ONLY_SUBJECTS.iter().map(|value| (*value).to_string()));
    for description in descriptions.drain(..) {
        for task_id in [Some("task-1"), None, Some(""), Some("   ")] {
            let effective_task_id = task_id.map(str::trim).filter(|value| !value.is_empty());
            let expected_subject = match effective_task_id {
                Some(task_id) => format!("{task_id}: Update repository files"),
                None => "Update repository files".to_string(),
            };
            let message = commit_message(task_id, &description);
            assert_contract(
                &message,
                &expected_subject,
                effective_task_id,
                &[
                    "intentra",
                    "tasklabel",
                    "task label",
                    "verify",
                    "base",
                    "merge",
                    "merge api",
                    "merge base",
                    "web-source-set",
                ],
            );
        }
    }

    for summary in [
        legacy_message("verify"),
        "verify".to_string(),
        "build".to_string(),
        "api".to_string(),
        "merge api".to_string(),
    ] {
        let (_dir, _repo, root) = init_repo();
        let adapter = Arc::new(TestAdapter::new(
            &[("api.txt", "api\n")],
            Some(summary.as_str()),
        ));
        let jobs = manager(adapter, &root).await;
        let offer = offer(json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "taskId": "task-8",
        }));
        let accepted = jobs.accept(&offer).unwrap();
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let branch_message = read_commit_message(&root, "intentra/intent-1-task--api");
        let merge_message = read_commit_message(&root, "intentra/intent-1-task");
        for message in [&branch_message, &merge_message] {
            assert_contract(
                message,
                "task-8: Add api.txt",
                Some("task-8"),
                &[
                    "api",
                    "build",
                    "verify",
                    "merge",
                    "merge api",
                    "merge base",
                    "intentra",
                ],
            );
        }
        assert_merge_commit(&root, "intentra/intent-1-task");
    }

    for base_message in [legacy_message("merge base"), "base".to_string()] {
        let (_dir, repo, root) = init_repo();
        let integration = "intentra/intent-1-task";
        repo.ensure_branch(integration).unwrap();
        std::fs::write(root.join("base.txt"), "base\n").unwrap();
        git(&root, &["add", "base.txt"]);
        git(&root, &["commit", "-q", "-m", &base_message]);
        let adapter = Arc::new(TestAdapter::new(&[], Some("Worked on the API task")));
        let jobs = manager(adapter, &root).await;
        let offer = offer(json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "taskId": "task-8",
            "mergeOnSuccess": false,
            "syncBase": true,
        }));
        let accepted = jobs.accept(&offer).unwrap();
        let result = run_job(jobs, offer, accepted).await;
        assert_eq!(result["status"], "succeeded", "{result}");
        let message = read_commit_message(&root, integration);
        assert_contract(
            &message,
            "task-8: Add base.txt",
            Some("task-8"),
            &[
                "api",
                "base",
                "build",
                "merge",
                "merge base",
                "merge api",
                "intentra",
            ],
        );
        assert_merge_commit(&root, integration);
    }

    {
        let (_dir, repo, root) = init_repo();
        let integration = "intentra/intent-1-task";
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-api",
                "intentra/intent-1-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-web",
                "intentra/intent-1-task--web",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(api.path.join("README.md"), "api\n").unwrap();
        std::fs::write(web.path.join("README.md"), "web\n").unwrap();
        api.commit_all(Some("task-8"), "Update README.md for the API")
            .unwrap()
            .unwrap();
        web.commit_all(Some("task-8"), "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-api",
            integration,
            &api.branch,
            "api",
            Some("task-8"),
            "Update README.md for the API",
        )
        .unwrap();
        let attempt = repo
            .integrate_begin(
                "job-web",
                integration,
                &web.branch,
                "web",
                Some("task-8"),
                "Update README.md for the web",
            )
            .unwrap();
        let MergeAttempt::Conflict(conflict) = attempt else {
            panic!("the second merge must conflict");
        };
        std::fs::write(conflict.path.join("README.md"), "api\nweb\n").unwrap();
        let commit = repo
            .finish_conflict(&conflict, Some("task-8"), &legacy_message("merge web"))
            .unwrap()
            .unwrap();
        let message = read_commit_message(&root, &commit);
        assert_contract(
            &message,
            "task-8: Resolve conflicts in README.md",
            Some("task-8"),
            &[
                "api",
                "web",
                "merge",
                "merge api",
                "merge web",
                "merge base",
                "verify",
                "build",
                "intentra",
            ],
        );
        assert_merge_commit(&root, &commit);
    }
}

fn collect_source_files(dir: &Path, files: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            collect_source_files(&path, files);
        } else if path.extension().and_then(|value| value.to_str()) == Some("rs") {
            files.push(path);
        }
    }
}

fn production_source(path: &Path) -> String {
    let source = std::fs::read_to_string(path).unwrap();
    match source.split_once("#[cfg(test)]") {
        Some((production, _)) => production.to_string(),
        None => source,
    }
}

fn function_body<'a>(source: &'a str, name: &str) -> &'a str {
    let marker = format!("fn {name}(");
    let start = source
        .find(&marker)
        .unwrap_or_else(|| panic!("missing function {name}"));
    let line_start = source[..start].rfind('\n').map_or(0, |index| index + 1);
    let indent = source[line_start..start]
        .chars()
        .take_while(|character| *character == ' ')
        .count();
    let closing = format!("\n{}}}", " ".repeat(indent));
    let end = source[start..]
        .find(&closing)
        .unwrap_or_else(|| panic!("unterminated function {name}"));
    &source[start..start + end + closing.len()]
}

#[test]
fn runner_core_commit_construction_uses_single_formatter() {
    let source_dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let git_path = source_dir.join("git.rs");
    let job_path = source_dir.join("job.rs");
    let mut files = Vec::new();
    collect_source_files(&source_dir, &mut files);
    files.sort();
    for pinned in [&git_path, &job_path] {
        assert!(
            files.contains(pinned),
            "source scan missed pinned file {}: {files:?}",
            pinned.display()
        );
    }
    assert!(files.len() >= 2);

    let production: Vec<(PathBuf, String)> = files
        .into_iter()
        .map(|path| {
            let text = production_source(&path);
            assert!(
                !text.trim().is_empty(),
                "empty production source {}",
                path.display()
            );
            (path, text)
        })
        .collect();

    let legacy_template = concat!("intentra", ": ");
    let offenders: Vec<String> = production
        .iter()
        .filter(|(_, text)| text.contains(legacy_template))
        .map(|(path, _)| path.display().to_string())
        .collect();
    assert!(
        offenders.is_empty(),
        "legacy commit subject templates remain in {offenders:?}"
    );

    let git_source = production
        .iter()
        .find(|(path, _)| *path == git_path)
        .map(|(_, text)| text.as_str())
        .unwrap();
    let job_source = production
        .iter()
        .find(|(path, _)| *path == job_path)
        .map(|(_, text)| text.as_str())
        .unwrap();

    assert_eq!(
        git_source.matches("pub fn commit_message(").count(),
        1,
        "git.rs must define one commit formatter"
    );
    assert!(
        git_source.contains("pub const COMMIT_TRAILER: &str = \"Made-by: Intentra\";"),
        "git.rs must define the exact Made-by: Intentra trailer"
    );
    let formatter = function_body(git_source, "commit_message");
    assert!(
        formatter.contains("COMMIT_TRAILER"),
        "the formatter must append the trailer"
    );

    for name in ["commit_all", "integrate_begin", "finish_conflict_locked"] {
        let body = function_body(git_source, name);
        assert_eq!(
            body.matches("commit_message(").count(),
            1,
            "{name} must build its message with commit_message"
        );
    }
    let finish_conflict = function_body(git_source, "finish_conflict");
    assert!(
        finish_conflict.contains("finish_conflict_locked("),
        "finish_conflict must commit through finish_conflict_locked"
    );

    let message_args: Vec<&str> = git_source
        .lines()
        .filter(|line| line.contains("\"-m\""))
        .collect();
    assert_eq!(
        message_args.len(),
        3,
        "unexpected git commit/merge message sites: {message_args:?}"
    );
    for line in message_args {
        assert!(
            line.contains("&message"),
            "git commit or merge must use the formatter message: {line}"
        );
    }

    let finish_job = function_body(job_source, "finish_job");
    assert!(
        finish_job.contains(".commit_all("),
        "agent changes must commit through git.rs::commit_all"
    );
    assert!(
        finish_job.contains(".integrate_begin("),
        "task merges must go through git.rs::integrate_begin"
    );
    assert!(
        finish_job.contains(".finish_conflict("),
        "conflict resolution must finish through git.rs::finish_conflict"
    );
    let sync_base = function_body(job_source, "sync_base");
    assert!(
        sync_base.contains(".integrate_begin("),
        "base sync merges must go through git.rs::integrate_begin"
    );
    assert!(
        sync_base.contains(".finish_conflict("),
        "base sync conflicts must finish through git.rs::finish_conflict"
    );
    assert!(
        !job_source.contains("\"-m\""),
        "job.rs must not construct git commit messages"
    );
    assert!(
        !job_source.contains("Made-by:"),
        "job.rs must not format the Made-by trailer"
    );
}
