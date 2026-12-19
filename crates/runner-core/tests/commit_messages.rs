use std::collections::BTreeMap;
use std::path::Path;
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use intentra_runner_core::adapter::{
    AdapterCapabilities, AdapterError, AdapterFuture, AdapterRegistry, AgentAdapter, AgentResult,
    DetectResult, JobSpec, Usage,
};
use intentra_runner_core::adapters::host::RunnerHost;
use intentra_runner_core::daemon::{McpServer, Registry};
use intentra_runner_core::git::{COMMIT_TRAILER, MergeAttempt, Repo, WorktreeMode, commit_message};
use intentra_runner_core::job::{AcceptedOffer, ExecutorConfig, JobManager};
use intentra_runner_core::protocol::{AdapterInfo, JobOffer, JobResultStatus};
use serde_json::{Value, json};
use tempfile::TempDir;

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

fn init_repo() -> (TempDir, Repo, std::path::PathBuf) {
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
    let messages = run_job(jobs, offer, accepted).await;
    assert_eq!(messages["status"], "succeeded", "{messages}");
    let message = git(
        &root,
        &["log", "-1", "--format=%B", "intentra/intent-1-task--api"],
    );
    assert_eq!(
        message.lines().next(),
        Some("task-42: Add the API route"),
        "{message}"
    );
    assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
    assert!(!message.contains(concat!("intent", "ra:")), "{message}");
}

#[tokio::test]
async fn commit_without_task_id_omits_prefix() {
    for task_id in [None, Some(""), Some("   ")] {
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
        let messages = run_job(jobs, offer, accepted).await;
        assert_eq!(messages["status"], "succeeded", "{messages}");
        let message = git(
            &root,
            &["log", "-1", "--format=%B", "intentra/intent-1-task--api"],
        );
        assert_eq!(
            message.lines().next(),
            Some("Add the API route"),
            "{message}"
        );
        assert_eq!(
            message.trim(),
            format!("Add the API route\n\n{COMMIT_TRAILER}")
        );
        assert!(!message.starts_with(':'), "{message}");
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
    }
}

#[tokio::test]
async fn all_runner_commits_end_with_made_by_trailer() {
    let mut messages = Vec::new();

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
        messages.push(git(&root, &["log", "-1", "--format=%B", &commit]));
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
        messages.push(git(&root, &["log", "-1", "--format=%B", &merge]));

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
                Some("task-2"),
                "Add the base schema",
            )
            .unwrap();
        let MergeAttempt::Merged {
            commit: Some(commit),
        } = attempt
        else {
            panic!("the base sync must create a merge commit");
        };
        messages.push(git(&root, &["log", "-1", "--format=%B", &commit]));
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
        api.commit_all(Some("task-3"), "Update README.md for the API")
            .unwrap()
            .unwrap();
        web.commit_all(Some("task-3"), "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-api",
            integration,
            &api.branch,
            "api",
            Some("task-3"),
            "Update README.md for the API",
        )
        .unwrap();
        let attempt = repo
            .integrate_begin(
                "job-web",
                integration,
                &web.branch,
                "web",
                Some("task-3"),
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
                Some("task-3"),
                "Resolve the README conflict by keeping both sides",
            )
            .unwrap()
            .unwrap();
        messages.push(git(&root, &["log", "-1", "--format=%B", &commit]));
    }

    assert_eq!(messages.len(), 4);
    for message in messages {
        assert_eq!(
            message.trim_end().lines().last(),
            Some(COMMIT_TRAILER),
            "{message}"
        );
        assert!(
            message
                .trim_end()
                .ends_with(&format!("\n\n{COMMIT_TRAILER}"))
        );
    }
}

#[tokio::test]
async fn clean_task_merge_describes_merged_change() {
    for (summary, expected) in [
        ("Add the API route", "task-4: Add the API route"),
        ("api", "task-4: Add api.txt"),
    ] {
        let (_dir, _repo, root) = init_repo();
        let adapter = Arc::new(TestAdapter::new(&[("api.txt", "api\n")], Some(summary)));
        let jobs = manager(adapter, &root).await;
        let offer = offer(json!({
            "projectKey": "p",
            "isolation": "task",
            "taskLabel": "api",
            "taskId": "task-4",
        }));
        let accepted = jobs.accept(&offer).unwrap();
        let messages = run_job(jobs, offer, accepted).await;
        assert_eq!(messages["status"], "succeeded", "{messages}");
        let message = git(
            &root,
            &["log", "-1", "--format=%B", "intentra/intent-1-task"],
        );
        assert_eq!(message.lines().next(), Some(expected), "{message}");
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        assert!(!message.contains("merge api"), "{message}");
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
    }
}

#[tokio::test]
async fn base_sync_describes_base_change() {
    let legacy = concat!("intent", "ra:");
    let legacy_base = format!("{legacy} merge base");
    let cases = [
        (
            "Add the base schema",
            Some("task-9"),
            "task-9: Add the base schema",
        ),
        ("Add the base schema", None, "Add the base schema"),
        ("Add the base schema", Some("   "), "Add the base schema"),
        (legacy_base.as_str(), Some("task-9"), "task-9: Add base.txt"),
    ];
    for (base_message, task_id, expected) in cases {
        let (_dir, _repo, root) = init_repo();
        let repo = Repo::open(&root, std::slice::from_ref(&root)).unwrap();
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
        let messages = run_job(jobs, offer, accepted).await;
        assert_eq!(messages["status"], "succeeded", "{messages}");
        let message = git(&root, &["log", "-1", "--format=%B", integration]);
        assert_eq!(message.lines().next(), Some(expected), "{message}");
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        assert!(!message.contains("merge base"), "{message}");
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
    }
}

#[tokio::test]
async fn conflict_commit_describes_resolution() {
    let (_dir, repo, root) = init_repo();
    let integration = "intentra/intent-1-task";
    let task_branch = "intentra/intent-1-task--api";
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
    task.commit_all(Some("task-12"), "Update README.md for the task")
        .unwrap()
        .unwrap();
    repo.worktree_remove(&task).unwrap();
    let sibling = repo
        .worktree_add(
            "job-seed-sibling",
            "intentra/intent-1-task--web",
            integration,
            WorktreeMode::Fresh,
        )
        .unwrap();
    std::fs::write(sibling.path.join("README.md"), "sibling\n").unwrap();
    sibling
        .commit_all(None, "Update README.md for the sibling")
        .unwrap()
        .unwrap();
    repo.integrate(
        "job-seed-sibling",
        integration,
        &sibling.branch,
        "web",
        None,
        "Update README.md for the sibling",
    )
    .unwrap();
    repo.worktree_remove(&sibling).unwrap();

    let adapter: Arc<dyn AgentAdapter> = Arc::new(
        TestAdapter::new(&[], Some("Worked on the API task")).with_resolver(
            ("README.md", "task\nsibling\n"),
            "Resolved the README conflict by keeping both sides",
        ),
    );
    let jobs = manager(adapter, &root).await;
    let offer = offer(json!({
        "projectKey": "p",
        "isolation": "task",
        "taskLabel": "api",
        "taskId": "task-12",
        "worktreeMode": "resume",
        "kind": "build",
    }));
    let accepted = jobs.accept(&offer).unwrap();
    let messages = run_job(jobs, offer, accepted).await;
    assert_eq!(messages["status"], "succeeded", "{messages}");
    let message = git(&root, &["log", "-1", "--format=%B", integration]);
    assert_eq!(
        message.lines().next(),
        Some("task-12: Resolved the README conflict by keeping both sides"),
        "{message}"
    );
    assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
    assert!(!message.contains("merge api"), "{message}");
}

#[tokio::test]
async fn conflict_commit_has_no_conflict_markers() {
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
    api.commit_all(None, "Update README.md for the API")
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
        None,
        "Update README.md for the API",
    )
    .unwrap();
    let attempt = repo
        .integrate_begin(
            "job-web",
            integration,
            &web.branch,
            "web",
            Some("task-7"),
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
            Some("task-7"),
            "Resolve the README conflict by keeping both sides",
        )
        .unwrap()
        .unwrap();
    let message = git(&root, &["log", "-1", "--format=%B", &commit]);
    assert_eq!(
        message.lines().next(),
        Some("task-7: Resolve the README conflict by keeping both sides"),
        "{message}"
    );
    for forbidden in [
        "# Conflicts:",
        "Conflicts:",
        "<<<<<<<",
        "|||||||",
        "=======",
        ">>>>>>>",
    ] {
        assert!(!message.contains(forbidden), "{forbidden} in {message}");
    }
    assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
}

#[tokio::test]
async fn runner_rejects_legacy_stage_subjects() {
    let legacy = concat!("intent", "ra:");
    assert_eq!(
        commit_message(Some("task-1"), &format!("{legacy} Add the API route")),
        format!("task-1: Add the API route\n\n{COMMIT_TRAILER}")
    );
    for description in [
        format!("{legacy} merge base\n\n# Conflicts:\n#\tREADME.md"),
        format!("{legacy} verify"),
        format!("{legacy} web-source-set"),
        format!("{legacy} taskLabel"),
        "verify".to_string(),
        "base".to_string(),
        "merge".to_string(),
        "merge api".to_string(),
        "merge base".to_string(),
        "web-source-set".to_string(),
        "intentra".to_string(),
    ] {
        for task_id in [Some("task-1"), None] {
            let message = commit_message(task_id, &description);
            let subject = message.lines().next().unwrap_or_default();
            assert!(
                !subject
                    .to_ascii_lowercase()
                    .starts_with(&format!("{legacy} ")),
                "{message}"
            );
            assert!(!message.contains(&format!("{legacy} ")), "{message}");
            assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
            if let Some(task_id) = task_id {
                assert_eq!(subject, format!("{task_id}: Update repository files"));
            } else {
                assert_eq!(subject, "Update repository files");
            }
        }
    }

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
    task.commit_all(Some("task-8"), &format!("{legacy} verify"))
        .unwrap()
        .unwrap();
    let branch_message = git(
        &root,
        &["log", "-1", "--format=%B", "intentra/intent-one-task--api"],
    );
    assert_eq!(
        branch_message.lines().next(),
        Some("task-8: Add api.txt"),
        "{branch_message}"
    );
    let merge = repo
        .integrate(
            "job-task",
            integration,
            &task.branch,
            "api",
            Some("task-8"),
            "merge api",
        )
        .unwrap()
        .unwrap();
    let message = git(&root, &["log", "-1", "--format=%B", &merge]);
    assert_eq!(
        message.lines().next(),
        Some("task-8: Add api.txt"),
        "{message}"
    );
    assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
    assert!(!message.contains(concat!("intent", "ra:")), "{message}");
}

#[test]
fn runner_core_has_no_legacy_commit_subject_templates() {
    fn collect(dir: &Path, files: &mut Vec<std::path::PathBuf>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                collect(&path, files);
            } else if path.extension().and_then(|value| value.to_str()) == Some("rs") {
                files.push(path);
            }
        }
    }

    let source = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files = Vec::new();
    collect(&source, &mut files);
    assert!(!files.is_empty());
    let legacy = concat!("intent", "ra:");
    let offenders: Vec<String> = files
        .into_iter()
        .filter_map(|path| {
            let text = std::fs::read_to_string(&path).unwrap();
            text.contains(legacy).then(|| path.display().to_string())
        })
        .collect();
    assert!(
        offenders.is_empty(),
        "legacy commit subject templates remain in {offenders:?}"
    );
}
