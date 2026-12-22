use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::{Arc, Mutex, MutexGuard, OnceLock, Weak};

use crate::protocol::{DiffSummary, JobDiffEntry};
use crate::util::{inside_roots, sha256_hex, strip_verbatim, tail, validate_job_id};

pub const INTENTRA_DIR: &str = ".intentra";

// Every job mutates the same repository: it adds a worktree, merges its branch and pushes. Two
// runners in one process would otherwise run those git commands over the same index and refs, so
// the mutations take this lock. The calls are blocking, like the git invocations themselves, and
// the lock is never held across an await point.
static GIT_LOCK: Mutex<()> = Mutex::new(());

fn git_lock() -> MutexGuard<'static, ()> {
    GIT_LOCK.lock().unwrap_or_else(|error| error.into_inner())
}

#[derive(Debug, thiserror::Error)]
pub enum GitError {
    #[error("git {args} failed in {cwd}: {message}")]
    Command {
        cwd: PathBuf,
        args: String,
        message: String,
    },
    #[error("cannot run git: {0}")]
    Spawn(#[source] std::io::Error),
    #[error("{0} is not inside a git repository")]
    NotARepository(PathBuf),
    #[error("{0} is outside the allowlist roots")]
    OutsideAllowlist(PathBuf),
    #[error("branch {0} already exists")]
    BranchExists(String),
    #[error("invalid job id for a worktree path: {0}")]
    InvalidJobId(String),
    #[error("{0} is not a commit in this repository")]
    InvalidBase(String),
    #[error("filesystem error at {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

/// A merge left in progress in the temporary worktree. `task_branch` names the incoming side, which
/// is either a task branch or the base commit of a base sync. The caller resolves the conflicted
/// files there and then calls `finish_conflict`, or calls `abort_conflict` when resolution fails.
#[derive(Debug, Clone)]
pub struct MergeConflict {
    pub path: PathBuf,
    pub integration: String,
    pub task_branch: String,
    pub label: String,
    pub before: String,
    pub files: Vec<String>,
    pub message: String,
}

impl MergeConflict {
    pub fn failure(&self, reason: Option<&str>) -> GitError {
        let mut message = String::new();
        if let Some(reason) = reason {
            let reason = reason.trim();
            if !reason.is_empty() {
                message.push_str(reason);
                message.push_str("; ");
            }
        }
        message.push_str("conflicted files: ");
        message.push_str(&self.files.join(", "));
        let output = self.message.trim();
        if !output.is_empty() {
            // Keep the reason and the file list intact. Only the git output is cut to fit the
            // limit, from the front, so the last CONFLICT line still shows what git reported.
            // Reserve two bytes for the separator and three for the leading ellipsis.
            let budget = MERGE_FAILURE_OUTPUT_BUDGET.saturating_sub(message.len() + 5);
            if budget > 0 {
                message.push_str("; ");
                message.push_str(&tail(output, budget));
            }
        }
        GitError::Command {
            cwd: self.path.clone(),
            args: format!("merge --no-ff {}", self.task_branch),
            message,
        }
    }
}

const MERGE_FAILURE_OUTPUT_BUDGET: usize = 1024;

/// The result of starting an integration: either the merge landed already, or the worktree holds
/// an in-progress conflicted merge for the caller to resolve.
#[derive(Debug, Clone)]
pub enum MergeAttempt {
    Merged { commit: Option<String> },
    Conflict(MergeConflict),
}

#[derive(Debug, Clone)]
struct Output {
    code: Option<i32>,
    stdout: String,
    stderr: String,
}

fn git(cwd: &Path, args: &[&str]) -> Result<Output, GitError> {
    let output = Command::new("git")
        .args(args)
        .current_dir(cwd)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .output()
        .map_err(GitError::Spawn)?;
    Ok(Output {
        code: output.status.code(),
        stdout: String::from_utf8_lossy(&output.stdout).to_string(),
        stderr: String::from_utf8_lossy(&output.stderr).to_string(),
    })
}

fn git_ok(cwd: &Path, args: &[&str]) -> Result<String, GitError> {
    let output = git(cwd, args)?;
    if output.code != Some(0) {
        return Err(GitError::Command {
            cwd: cwd.to_path_buf(),
            args: args.join(" "),
            message: tail(output.stderr.trim(), 512),
        });
    }
    Ok(output.stdout)
}

fn git_succeeds(cwd: &Path, args: &[&str]) -> Result<bool, GitError> {
    Ok(git(cwd, args)?.code == Some(0))
}

pub const COMMIT_TRAILER: &str = "Made-by: Intentra";

const DEFAULT_COMMIT_DESCRIPTION: &str = "Update repository files";

const STAGE_SUBJECTS: &[&str] = &[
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
];

fn legacy_prefix_rest(line: &str) -> Option<&str> {
    let (prefix, rest) = line.split_once(':')?;
    prefix
        .trim()
        .eq_ignore_ascii_case(concat!("intent", "ra"))
        .then(|| rest.trim_start())
}

fn strip_legacy_commit_prefix(line: &str) -> &str {
    legacy_prefix_rest(line).unwrap_or(line)
}

fn is_conflict_marker(line: &str) -> bool {
    line.starts_with("<<<<<<<")
        || line.starts_with("|||||||")
        || line.starts_with("=======")
        || line.starts_with(">>>>>>>")
}

fn clean_commit_lines(description: &str) -> Vec<String> {
    let normalized = description.replace("\r\n", "\n").replace('\r', "\n");
    let mut lines = Vec::new();
    let mut skipping_conflict_comments = false;
    for raw in normalized.lines() {
        let line = strip_legacy_commit_prefix(raw.trim()).trim();
        if line.contains("# Conflicts:") {
            skipping_conflict_comments = true;
            continue;
        }
        if skipping_conflict_comments {
            if line.is_empty() {
                skipping_conflict_comments = false;
                continue;
            }
            if line.starts_with('#') {
                continue;
            }
            skipping_conflict_comments = false;
        }
        if is_conflict_marker(line) || line.is_empty() {
            continue;
        }
        lines.push(line.to_string());
    }
    lines
}

fn is_merge_label_subject(line: &str) -> bool {
    let lower = line.trim().to_ascii_lowercase();
    if let Some(rest) = lower.strip_prefix("merge ") {
        let mut parts = rest.split_whitespace();
        return parts.next().is_some() && parts.next().is_none();
    }
    false
}

fn is_usable_subject(line: &str) -> bool {
    let line = line.trim();
    let lower = line.trim_end_matches(':').trim().to_ascii_lowercase();
    let stage_slug = !lower.contains(char::is_whitespace)
        && lower.contains('-')
        && lower.chars().all(|character| {
            character.is_ascii_alphanumeric() || character == '-' || character == '_'
        });
    !(lower.is_empty()
        || lower == concat!("intent", "ra")
        || STAGE_SUBJECTS.contains(&lower.as_str())
        || stage_slug
        || is_merge_label_subject(line))
}

fn matches_label(description: &str, label: &str) -> bool {
    let label = label.trim().to_ascii_lowercase();
    if label.is_empty() {
        return false;
    }
    clean_commit_lines(description)
        .iter()
        .any(|line| line.trim_end_matches(':').trim().to_ascii_lowercase() == label)
}

pub(crate) fn commit_subject_from(description: &str) -> Option<String> {
    clean_commit_lines(description)
        .into_iter()
        .find(|line| is_usable_subject(line))
}

pub(crate) fn description_is_descriptive(description: &str) -> bool {
    commit_subject_from(description).is_some()
}

/// Build the runner commit message from a task identifier and an English change description.
/// The identifier prefix is omitted when it is missing or empty after trimming. Every message
/// ends with the `Made-by: Intentra` trailer, strips the legacy runner prefix, and drops leftover
/// conflict markers and `# Conflicts:` lines.
pub fn commit_message(task_id: Option<&str>, description: &str) -> String {
    let lines = clean_commit_lines(description);
    let subject_index = lines.iter().position(|line| is_usable_subject(line));
    let (subject, body): (&str, &[String]) = match subject_index {
        Some(index) => (lines[index].as_str(), &lines[index + 1..]),
        None => (DEFAULT_COMMIT_DESCRIPTION, &[]),
    };
    let task_id = task_id
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.lines().next().unwrap_or(value).trim())
        .filter(|value| !value.is_empty());
    let mut message = match task_id {
        Some(task_id) => format!("{task_id}: {subject}"),
        None => subject.to_string(),
    };
    if !body.is_empty() {
        message.push_str("\n\n");
        message.push_str(&body.join("\n"));
    }
    message.push_str("\n\n");
    message.push_str(COMMIT_TRAILER);
    message
}

fn describe_entries(entries: &[(String, String)]) -> String {
    match entries {
        [] => DEFAULT_COMMIT_DESCRIPTION.to_string(),
        [(status, path)] => {
            let verb = match status.as_str() {
                "added" => "Add",
                "deleted" => "Remove",
                "renamed" => "Rename",
                _ => "Update",
            };
            format!("{verb} {path}")
        }
        [(_, first), rest @ ..] => {
            let more = rest.len();
            if more == 1 {
                format!("Update {first} and 1 more file")
            } else {
                format!("Update {first} and {more} more files")
            }
        }
    }
}

pub fn describe_diff(summary: &DiffSummary) -> String {
    let entries: Vec<(String, String)> = summary
        .entries
        .iter()
        .map(|entry| (entry.status.clone(), entry.path.clone()))
        .collect();
    describe_entries(&entries)
}

fn name_status_entries(output: &str) -> Vec<(String, String)> {
    let mut entries = Vec::new();
    for line in output.lines() {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 2 {
            continue;
        }
        let status = status_name(parts[0]).to_string();
        let path = if parts.len() >= 3 { parts[2] } else { parts[1] }.to_string();
        if is_intentra_path(&path) {
            continue;
        }
        entries.push((status, path));
    }
    entries
}

fn describe_revision_diff(dir: &Path, from: &str, to: &str) -> Result<String, GitError> {
    let output = git_ok(dir, &["diff", "--name-status", from, to, "--"])?;
    Ok(describe_entries(&name_status_entries(&output)))
}

#[derive(Debug, Clone)]
pub struct Repo {
    pub root: PathBuf,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Worktree {
    pub path: PathBuf,
    pub branch: String,
    pub base: String,
}

/// How `Repo::worktree_add` treats an existing branch.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum WorktreeMode {
    /// Keep the branch as it is and record `base` as the diff base. A shared job uses this mode:
    /// its branch accumulates every stage of one intent.
    Keep,
    /// Reset the branch to `base`, discarding its previous tip. A fresh isolated job starts on
    /// the integration tip.
    Fresh,
    /// Keep the branch, which holds the committed work of the task's previous stage, and record
    /// the merge-base with `base` as the diff base.
    Resume,
}

impl Repo {
    pub fn open(path: &Path, roots: &[PathBuf]) -> Result<Repo, GitError> {
        let canonical = strip_verbatim(path.canonicalize().map_err(|source| GitError::Io {
            path: path.to_path_buf(),
            source,
        })?);
        if !inside_roots(&canonical, roots) {
            return Err(GitError::OutsideAllowlist(canonical));
        }
        let output = git(&canonical, &["rev-parse", "--show-toplevel"])?;
        if output.code != Some(0) {
            return Err(GitError::NotARepository(canonical));
        }
        let root = PathBuf::from(output.stdout.trim());
        let root = strip_verbatim(root.canonicalize().map_err(|source| GitError::Io {
            path: root.clone(),
            source,
        })?);
        if !inside_roots(&root, roots) {
            return Err(GitError::OutsideAllowlist(root));
        }
        exclude_intentra(&root)?;
        Ok(Repo { root })
    }

    /// The commit of the primary checkout, which is the workspace base a job starts from.
    pub fn head(&self) -> Result<String, GitError> {
        Ok(git_ok(&self.root, &["rev-parse", "HEAD"])?
            .trim()
            .to_string())
    }

    /// A descriptive English summary of a commit: its subject when it is usable, otherwise a
    /// description derived from the files the commit changes.
    pub fn change_summary(&self, reference: &str) -> Result<String, GitError> {
        let subject = git_ok(&self.root, &["log", "-1", "--format=%s", reference])?
            .trim()
            .to_string();
        if description_is_descriptive(&subject) {
            return Ok(subject);
        }
        self.change_diff_summary(reference)
    }

    /// A descriptive English summary of the changes in a commit against its parent, falling back
    /// to the root commit diff when the commit has no parent.
    pub fn change_diff_summary(&self, reference: &str) -> Result<String, GitError> {
        let parent = git(
            &self.root,
            &["rev-parse", "--verify", "--quiet", &format!("{reference}^")],
        )?;
        if parent.code == Some(0) {
            return describe_revision_diff(&self.root, parent.stdout.trim(), reference);
        }
        let files = git(
            &self.root,
            &[
                "diff-tree",
                "--root",
                "--no-commit-id",
                "--name-status",
                "-r",
                reference,
            ],
        )?;
        if files.code == Some(0) {
            let entries = name_status_entries(&files.stdout);
            if !entries.is_empty() {
                return Ok(describe_entries(&entries));
            }
        }
        Ok("Import the base branch files".to_string())
    }

    pub fn branch_exists(&self, branch: &str) -> Result<bool, GitError> {
        git_succeeds(
            &self.root,
            &[
                "show-ref",
                "--verify",
                "--quiet",
                &format!("refs/heads/{branch}"),
            ],
        )
    }

    /// Create a worktree at the job's own path, on `branch`, with its diff base recorded in
    /// `Worktree::base`. A `Fresh` mode resets an existing branch to `base`, which is what an
    /// isolated job wants: the previous attempt of the same task was already merged into the
    /// intent branch. A `Resume` mode keeps the branch, which holds the task's previous stage,
    /// and uses its merge-base with `base` as the diff base, so the diff never shows the
    /// reversal of a sibling task's merge.
    pub fn worktree_add(
        &self,
        job_id: &str,
        branch: &str,
        base: &str,
        mode: WorktreeMode,
    ) -> Result<Worktree, GitError> {
        let _guard = git_guard();
        if !validate_job_id(job_id) {
            return Err(GitError::InvalidJobId(job_id.to_string()));
        }
        let base_commit = resolve_base(&self.root, base)?;
        let branch_exists = self.branch_exists(branch)?;
        let worktrees = self.root.join(INTENTRA_DIR).join("worktrees");
        std::fs::create_dir_all(&worktrees).map_err(|source| GitError::Io {
            path: worktrees.clone(),
            source,
        })?;
        let path = worktrees.join(job_id);
        remove_worktree_path(&self.root, &path)?;
        // A worktree kept from a failed attempt of the same task still holds the branch; remove it
        // so the reset or the reattach below can move the branch. Only an isolated job resets or
        // resumes its branch, and its branch belongs to one task, so no other job can be using it.
        if mode != WorktreeMode::Keep {
            for stale in worktrees_on_branch(&self.root, branch)? {
                remove_worktree_path(&self.root, &stale)?;
            }
        }
        let path_text = path.to_string_lossy().to_string();
        let mut worktree_base = base_commit.clone();
        let result = if branch_exists {
            match mode {
                WorktreeMode::Fresh => {
                    git_ok(&self.root, &["branch", "-f", branch, &base_commit])?;
                }
                WorktreeMode::Resume => {
                    worktree_base = git_ok(&self.root, &["merge-base", branch, &base_commit])?
                        .trim()
                        .to_string();
                }
                WorktreeMode::Keep => {}
            }
            git_ok(
                &self.root,
                &["worktree", "add", "--force", &path_text, branch],
            )
        } else {
            git_ok(
                &self.root,
                &["worktree", "add", "-b", branch, &path_text, &base_commit],
            )
        };
        if let Err(error) = result {
            let _ = git(&self.root, &["worktree", "prune"]);
            return Err(error);
        }
        Ok(Worktree {
            path,
            branch: branch.to_string(),
            base: worktree_base,
        })
    }

    /// Create the intent branch from HEAD when the first job of an intent asks for it.
    pub fn ensure_branch(&self, branch: &str) -> Result<(), GitError> {
        let _guard = git_guard();
        if self.branch_exists(branch)? {
            return Ok(());
        }
        let head = self.head()?;
        git_ok(&self.root, &["branch", branch, &head])?;
        Ok(())
    }

    /// Start merging a finished job's branch into the intent branch in a temporary worktree of the
    /// intent branch. A clean merge lands immediately and removes the worktree. A conflict leaves
    /// the worktree in the merge state so the caller can resolve it and call `finish_conflict`;
    /// neither branch moves until that commit exists.
    pub fn integrate_begin(
        &self,
        job_id: &str,
        integration: &str,
        task_branch: &str,
        label: &str,
        task_id: Option<&str>,
        description: &str,
    ) -> Result<MergeAttempt, GitError> {
        let _guard = git_guard();
        if !validate_job_id(job_id) {
            return Err(GitError::InvalidJobId(job_id.to_string()));
        }
        let worktrees = self.root.join(INTENTRA_DIR).join("worktrees");
        std::fs::create_dir_all(&worktrees).map_err(|source| GitError::Io {
            path: worktrees.clone(),
            source,
        })?;
        let path = worktrees.join(format!("merge-{job_id}"));
        remove_worktree_path(&self.root, &path)?;
        // A runner that stopped while resolving a conflict can leave a stale merge worktree on the
        // integration branch. It blocks the next checkout of that branch, so remove it first.
        for stale in worktrees_on_branch(&self.root, integration)? {
            if stale != path && is_merge_worktree(&worktrees, &stale) {
                remove_worktree_path(&self.root, &stale)?;
            }
        }
        let path_text = path.to_string_lossy().to_string();
        git_ok(&self.root, &["worktree", "add", &path_text, integration])?;
        let before = git_ok(&path, &["rev-parse", "HEAD"])?.trim().to_string();
        let description =
            if description_is_descriptive(description) && !matches_label(description, label) {
                description.to_string()
            } else {
                describe_revision_diff(&path, &before, task_branch)?
            };
        let message = commit_message(task_id, &description);
        let merged = git(&path, &["merge", "--no-ff", "-m", &message, task_branch])?;
        if merged.code != Some(0) {
            let files = unmerged_files(&path)?;
            if files.is_empty() {
                let detail = combined_output(&merged);
                let _ = git(&path, &["merge", "--abort"]);
                let _ = remove_worktree_path(&self.root, &path);
                return Err(GitError::Command {
                    cwd: path,
                    args: format!("merge --no-ff {task_branch}"),
                    message: tail(detail.trim(), 512),
                });
            }
            return Ok(MergeAttempt::Conflict(MergeConflict {
                path,
                integration: integration.to_string(),
                task_branch: task_branch.to_string(),
                label: label.to_string(),
                before,
                files,
                message: combined_output(&merged),
            }));
        }
        let after = git_ok(&path, &["rev-parse", "HEAD"])?.trim().to_string();
        remove_worktree_path(&self.root, &path)?;
        Ok(MergeAttempt::Merged {
            commit: (after != before).then_some(after),
        })
    }

    /// Finish a conflicted merge after the resolver edited the conflicted files. The runner stages
    /// the resolved files and commits the merge; on any error the worktree is aborted and removed
    /// and neither branch moves.
    pub fn finish_conflict(
        &self,
        conflict: &MergeConflict,
        task_id: Option<&str>,
        description: &str,
    ) -> Result<Option<String>, GitError> {
        let _guard = git_guard();
        let result = self.finish_conflict_locked(conflict, task_id, description);
        if result.is_err() {
            let _ = git(&conflict.path, &["merge", "--abort"]);
            let _ = remove_worktree_path(&self.root, &conflict.path);
        }
        result
    }

    fn finish_conflict_locked(
        &self,
        conflict: &MergeConflict,
        task_id: Option<&str>,
        description: &str,
    ) -> Result<Option<String>, GitError> {
        let path = &conflict.path;
        let unmerged = unmerged_files(path)?;
        let mut changed: BTreeSet<String> = conflict.files.iter().cloned().collect();
        changed.extend(unmerged.iter().cloned());
        for file in &changed {
            let full = path.join(file);
            let bytes = match std::fs::read(&full) {
                Ok(bytes) => bytes,
                Err(source) if source.kind() == std::io::ErrorKind::NotFound => continue,
                Err(source) => {
                    return Err(conflict.failure(Some(&format!("cannot read {file}: {source}"))));
                }
            };
            if bytes.contains(&0) {
                return Err(conflict.failure(Some(&format!("binary conflict in {file}"))));
            }
            let text = String::from_utf8_lossy(&bytes);
            // The separator "=======" alone can be a legitimate Markdown heading underline, so only
            // the opening, base and closing markers count as an unresolved conflict.
            if text.lines().any(|line| {
                line.starts_with("<<<<<<<")
                    || line.starts_with(">>>>>>>")
                    || line.starts_with("|||||||")
            }) {
                return Err(conflict.failure(Some(&format!("conflict markers remain in {file}"))));
            }
        }
        let merge_head = git_succeeds(path, &["rev-parse", "-q", "--verify", "MERGE_HEAD"])?;
        if merge_head {
            stage_resolved(path, &conflict.files)?;
            let remaining = unmerged_files(path)?;
            if !remaining.is_empty() {
                return Err(conflict.failure(Some(&format!(
                    "unmerged paths remain: {}",
                    remaining.join(", ")
                ))));
            }
            let fallback = if conflict.files.is_empty() {
                DEFAULT_COMMIT_DESCRIPTION.to_string()
            } else {
                format!("Resolve conflicts in {}", conflict.files.join(", "))
            };
            let description = if description_is_descriptive(description)
                && !matches_label(description, &conflict.label)
            {
                description.to_string()
            } else {
                fallback
            };
            let message = commit_message(task_id, &description);
            let committed = git(path, &["commit", "-q", "-m", &message])?;
            if committed.code != Some(0) {
                return Err(conflict.failure(Some(&format!(
                    "git commit failed: {}",
                    combined_output(&committed).trim()
                ))));
            }
        } else {
            let head = git_ok(path, &["rev-parse", "HEAD"])?.trim().to_string();
            if head == conflict.before {
                return Err(conflict.failure(Some(
                    "the merge was not finished and the resolver left no merge commit",
                )));
            }
            let before_is_ancestor = git_succeeds(
                path,
                &["merge-base", "--is-ancestor", &conflict.before, "HEAD"],
            )?;
            let task_is_ancestor = git_succeeds(
                path,
                &["merge-base", "--is-ancestor", &conflict.task_branch, "HEAD"],
            )?;
            if !before_is_ancestor || !task_is_ancestor {
                return Err(
                    conflict.failure(Some("the resolver's commit does not contain both branches"))
                );
            }
        }
        let after = git_ok(path, &["rev-parse", "HEAD"])?.trim().to_string();
        if after == conflict.before {
            return Err(conflict.failure(Some("the conflict produced no merge commit")));
        }
        let _ = remove_worktree_path(&self.root, path);
        Ok(Some(after))
    }

    /// Abort an in-progress conflict and remove its temporary worktree without moving either branch.
    pub fn abort_conflict(&self, conflict: &MergeConflict) {
        let _guard = git_guard();
        let _ = git(&conflict.path, &["merge", "--abort"]);
        let _ = remove_worktree_path(&self.root, &conflict.path);
    }

    /// Merge a finished job's branch into the intent branch and return the merge commit, or `None`
    /// when the job left nothing to merge (a review, for example). This synchronous form aborts a
    /// conflict; the job manager uses `integrate_begin` to hand the conflicted worktree to a
    /// resolver.
    pub fn integrate(
        &self,
        job_id: &str,
        integration: &str,
        task_branch: &str,
        label: &str,
        task_id: Option<&str>,
        description: &str,
    ) -> Result<Option<String>, GitError> {
        match self.integrate_begin(
            job_id,
            integration,
            task_branch,
            label,
            task_id,
            description,
        )? {
            MergeAttempt::Merged { commit } => Ok(commit),
            MergeAttempt::Conflict(conflict) => {
                let error = conflict.failure(None);
                self.abort_conflict(&conflict);
                Err(error)
            }
        }
    }

    pub fn push_branch(&self, branch: &str) -> Result<Option<String>, GitError> {
        let _guard = git_guard();
        if !self.has_origin()? {
            return Ok(None);
        }
        git_ok(
            &self.root,
            &[
                "push",
                "-q",
                "origin",
                &format!("refs/heads/{branch}:refs/heads/{branch}"),
            ],
        )?;
        let remote = git_ok(&self.root, &["remote", "get-url", "origin"])?
            .trim()
            .to_string();
        Ok(pr_link(&remote, branch))
    }

    /// Fetch `origin/main` into this repository and return its commit. A missing remote, missing
    /// ref or fetch error is an error, never a silent fallback to the local base.
    pub fn fetch_origin_main(&self) -> Result<String, GitError> {
        let _guard = git_guard();
        let args = ["fetch", "--no-tags", "origin", "main"];
        let output = git(&self.root, &args)?;
        if output.code != Some(0) {
            return Err(GitError::Command {
                cwd: self.root.clone(),
                args: args.join(" "),
                message: tail(output.stderr.trim(), 512),
            });
        }
        let commit_args = ["rev-parse", "--verify", "FETCH_HEAD^{commit}"];
        let commit = git(&self.root, &commit_args)?;
        if commit.code != Some(0) {
            return Err(GitError::Command {
                cwd: self.root.clone(),
                args: commit_args.join(" "),
                message: tail(commit.stderr.trim(), 512),
            });
        }
        Ok(commit.stdout.trim().to_string())
    }

    fn has_origin(&self) -> Result<bool, GitError> {
        git_succeeds(&self.root, &["remote", "get-url", "origin"])
    }

    pub fn worktree_remove(&self, worktree: &Worktree) -> Result<(), GitError> {
        let _guard = git_guard();
        remove_worktree_path(&self.root, &worktree.path)
    }
}

fn combined_output(output: &Output) -> String {
    let mut text = String::new();
    if !output.stdout.trim().is_empty() {
        text.push_str(output.stdout.trim());
    }
    if !output.stderr.trim().is_empty() {
        if !text.is_empty() {
            text.push('\n');
        }
        text.push_str(output.stderr.trim());
    }
    text
}

fn unmerged_files(path: &Path) -> Result<Vec<String>, GitError> {
    Ok(git_ok(path, &["diff", "--name-only", "--diff-filter=U"])?
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect())
}

fn stage_resolved(path: &Path, files: &[String]) -> Result<(), GitError> {
    git_ok(path, &["add", "-u"])?;
    if !files.is_empty() {
        let mut args = vec!["add".to_string(), "-A".to_string(), "--".to_string()];
        args.extend(files.iter().cloned());
        let refs: Vec<&str> = args.iter().map(String::as_str).collect();
        git_ok(path, &refs)?;
    }
    Ok(())
}

fn is_merge_worktree(worktrees: &Path, path: &Path) -> bool {
    path.parent() == Some(worktrees)
        && path
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.starts_with("merge-"))
}

fn worktrees_on_branch(root: &Path, branch: &str) -> Result<Vec<PathBuf>, GitError> {
    let listed = git_ok(root, &["worktree", "list", "--porcelain"])?;
    let wanted = format!("branch refs/heads/{branch}");
    let mut paths = Vec::new();
    let mut path: Option<PathBuf> = None;
    for line in listed.lines().chain(std::iter::once("")) {
        if let Some(rest) = line.strip_prefix("worktree ") {
            path = Some(PathBuf::from(rest));
        } else if line == wanted
            && let Some(current) = path.clone()
            && current != root
        {
            paths.push(current);
        }
    }
    Ok(paths)
}

fn remove_worktree_path(root: &Path, path: &Path) -> Result<(), GitError> {
    if path.exists() {
        let path_text = path.to_string_lossy().to_string();
        let _ = git(root, &["worktree", "remove", "--force", &path_text]);
        if path.exists() {
            std::fs::remove_dir_all(path).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })?;
        }
    }
    let _ = git(root, &["worktree", "prune"]);
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum GitMetaEntry {
    File { bytes: Vec<u8>, mode: u32 },
    Symlink(PathBuf),
}

#[cfg(unix)]
fn file_mode(metadata: &std::fs::Metadata) -> u32 {
    use std::os::unix::fs::PermissionsExt;
    metadata.permissions().mode()
}

#[cfg(not(unix))]
fn file_mode(_metadata: &std::fs::Metadata) -> u32 {
    0
}

#[cfg(unix)]
fn set_file_mode(path: &Path, mode: u32) -> Result<(), GitError> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(path, std::fs::Permissions::from_mode(mode)).map_err(|source| {
        GitError::Io {
            path: path.to_path_buf(),
            source,
        }
    })
}

#[cfg(not(unix))]
fn set_file_mode(_path: &Path, _mode: u32) -> Result<(), GitError> {
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct GitScope {
    root: PathBuf,
    skip_top: Vec<String>,
    filter_runner_owned: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
struct GitMetadata {
    head: String,
    branch_ref: Option<String>,
    branch_tip: Option<String>,
    dot_git: Option<GitMetaEntry>,
    scopes: Vec<GitScope>,
    entries: BTreeMap<PathBuf, GitMetaEntry>,
}

#[derive(Debug)]
struct GitGuardState {
    dir: PathBuf,
    metadata: GitMetadata,
    active: bool,
}

#[derive(Debug, Clone)]
pub struct GitGuard {
    state: Arc<Mutex<GitGuardState>>,
}

type GuardRegistry = Mutex<Vec<Weak<Mutex<GitGuardState>>>>;

fn active_guards_registry() -> &'static GuardRegistry {
    static REGISTRY: OnceLock<GuardRegistry> = OnceLock::new();
    REGISTRY.get_or_init(|| Mutex::new(Vec::new()))
}

fn read_git_entry(path: &Path) -> Result<Option<GitMetaEntry>, GitError> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_symlink() => {
            let target = std::fs::read_link(path).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })?;
            Ok(Some(GitMetaEntry::Symlink(target)))
        }
        Ok(metadata) if metadata.file_type().is_file() => {
            let bytes = std::fs::read(path).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })?;
            Ok(Some(GitMetaEntry::File {
                bytes,
                mode: file_mode(&metadata),
            }))
        }
        Ok(_) => Ok(None),
        Err(source) if source.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(source) => Err(GitError::Io {
            path: path.to_path_buf(),
            source,
        }),
    }
}

fn collect_git_entry(
    path: &Path,
    into: &mut BTreeMap<PathBuf, GitMetaEntry>,
) -> Result<(), GitError> {
    if let Some(entry) = read_git_entry(path)? {
        into.insert(path.to_path_buf(), entry);
    }
    Ok(())
}

fn collect_git_dir(
    dir: &Path,
    top: bool,
    skip_top: &[String],
    into: &mut BTreeMap<PathBuf, GitMetaEntry>,
) -> Result<(), GitError> {
    let entries = std::fs::read_dir(dir).map_err(|source| GitError::Io {
        path: dir.to_path_buf(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| GitError::Io {
            path: dir.to_path_buf(),
            source,
        })?;
        let path = entry.path();
        if top
            && skip_top
                .iter()
                .any(|skip| path.file_name() == Some(skip.as_ref()))
        {
            continue;
        }
        let metadata = std::fs::symlink_metadata(&path).map_err(|source| GitError::Io {
            path: path.clone(),
            source,
        })?;
        if metadata.file_type().is_dir() {
            collect_git_dir(&path, false, skip_top, into)?;
        } else {
            collect_git_entry(&path, into)?;
        }
    }
    Ok(())
}

fn collect_git_metadata(
    root: &Path,
    skip_top: &[String],
    into: &mut BTreeMap<PathBuf, GitMetaEntry>,
) -> Result<(), GitError> {
    let metadata = match std::fs::symlink_metadata(root) {
        Ok(metadata) => metadata,
        Err(source) if source.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(source) => {
            return Err(GitError::Io {
                path: root.to_path_buf(),
                source,
            });
        }
    };
    if metadata.file_type().is_dir() {
        collect_git_dir(root, true, skip_top, into)
    } else {
        collect_git_entry(root, into)
    }
}

fn resolve_git_dir(dir: &Path, flag: &str) -> Result<PathBuf, GitError> {
    let raw = git_ok(dir, &["rev-parse", flag])?.trim().to_string();
    let path = Path::new(&raw);
    let joined = if path.is_absolute() {
        path.to_path_buf()
    } else {
        dir.join(path)
    };
    Ok(std::fs::canonicalize(&joined).unwrap_or(joined))
}

fn is_runner_owned_git_entry(relative: &str) -> bool {
    relative == "FETCH_HEAD"
        || relative == "ORIG_HEAD"
        || relative == "COMMIT_EDITMSG"
        || relative.starts_with("logs/")
}

fn collect_scope_git_metadata(
    scope: &GitScope,
) -> Result<BTreeMap<PathBuf, GitMetaEntry>, GitError> {
    let mut entries = BTreeMap::new();
    collect_git_metadata(&scope.root, &scope.skip_top, &mut entries)?;
    if scope.filter_runner_owned {
        entries.retain(|path, _| {
            let Ok(relative) = path.strip_prefix(&scope.root) else {
                return true;
            };
            let relative = relative.to_string_lossy().replace('\\', "/");
            !is_runner_owned_git_entry(&relative)
        });
    }
    Ok(entries)
}

fn collect_scoped_git_metadata(
    scopes: &[GitScope],
) -> Result<BTreeMap<PathBuf, GitMetaEntry>, GitError> {
    let mut entries = BTreeMap::new();
    for scope in scopes {
        entries.extend(collect_scope_git_metadata(scope)?);
    }
    Ok(entries)
}

fn capture_git_metadata(dir: &Path) -> Result<GitMetadata, GitError> {
    let head = git_ok(dir, &["rev-parse", "HEAD"])?.trim().to_string();
    let symbolic = git(dir, &["symbolic-ref", "-q", "--short", "HEAD"])?;
    let branch_ref = (symbolic.code == Some(0))
        .then(|| symbolic.stdout.trim().to_string())
        .filter(|branch| !branch.is_empty());
    let branch_tip = match &branch_ref {
        Some(branch) => {
            let output = git(
                dir,
                &["rev-parse", "--verify", &format!("refs/heads/{branch}")],
            );
            match output {
                Ok(output) if output.code == Some(0) => Some(output.stdout.trim().to_string()),
                _ => None,
            }
        }
        None => None,
    };
    let dot_git = read_git_entry(&dir.join(".git"))?;
    let git_dir = resolve_git_dir(dir, "--git-dir")?;
    let common_dir = resolve_git_dir(dir, "--git-common-dir")?;
    let common_skips = vec![
        "objects".to_string(),
        "worktrees".to_string(),
        "modules".to_string(),
        "lfs".to_string(),
    ];
    let shared_git_dir = git_dir == common_dir;
    let scopes = if shared_git_dir {
        vec![GitScope {
            root: common_dir,
            skip_top: common_skips,
            filter_runner_owned: false,
        }]
    } else {
        vec![
            GitScope {
                root: git_dir,
                skip_top: Vec::new(),
                filter_runner_owned: false,
            },
            GitScope {
                root: common_dir,
                skip_top: common_skips,
                filter_runner_owned: true,
            },
        ]
    };
    // Other runner jobs write FETCH_HEAD, ORIG_HEAD, COMMIT_EDITMSG and reflogs while this job
    // runs; those shared common-dir entries stay out of the snapshot and are filtered on both
    // capture and restore. Intent branches, remote-tracking refs, hooks, config and packed-refs
    // stay snapshotted and protected, while runner mutations update active guards through
    // `git_guard`.
    let entries = collect_scoped_git_metadata(&scopes)?;
    Ok(GitMetadata {
        head,
        branch_ref,
        branch_tip,
        dot_git,
        scopes,
        entries,
    })
}

fn remove_git_path(path: &Path) -> Result<(), GitError> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) if metadata.file_type().is_dir() => {
            std::fs::remove_dir_all(path).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })
        }
        Ok(_) => std::fs::remove_file(path).map_err(|source| GitError::Io {
            path: path.to_path_buf(),
            source,
        }),
        Err(source) if source.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(source) => Err(GitError::Io {
            path: path.to_path_buf(),
            source,
        }),
    }
}

fn write_git_entry(path: &Path, entry: &GitMetaEntry) -> Result<(), GitError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|source| GitError::Io {
            path: parent.to_path_buf(),
            source,
        })?;
    }
    match entry {
        GitMetaEntry::File { bytes, mode } => {
            std::fs::write(path, bytes).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })?;
            set_file_mode(path, *mode)?;
            Ok(())
        }
        GitMetaEntry::Symlink(target) => {
            write_git_symlink(target, path).map_err(|source| GitError::Io {
                path: path.to_path_buf(),
                source,
            })
        }
    }
}

#[cfg(unix)]
fn write_git_symlink(target: &Path, path: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(target, path)
}

#[cfg(not(unix))]
fn write_git_symlink(target: &Path, path: &Path) -> std::io::Result<()> {
    std::fs::write(path, target.to_string_lossy().as_bytes())
}

fn merge_trusted_git_changes(target: &mut GitMetadata, before: &GitMetadata, after: &GitMetadata) {
    if before.head != after.head {
        target.head = after.head.clone();
    }
    if before.branch_ref != after.branch_ref {
        target.branch_ref = after.branch_ref.clone();
    }
    if before.branch_tip != after.branch_tip {
        target.branch_tip = after.branch_tip.clone();
    }
    if before.dot_git != after.dot_git {
        target.dot_git = after.dot_git.clone();
    }
    let mut keys: BTreeSet<&PathBuf> = before.entries.keys().collect();
    keys.extend(after.entries.keys());
    for key in keys {
        if before.entries.get(key) == after.entries.get(key) {
            continue;
        }
        match after.entries.get(key) {
            Some(entry) => {
                target.entries.insert(key.clone(), entry.clone());
            }
            None => {
                target.entries.remove(key);
            }
        }
    }
}

struct GitMutationLock {
    _lock: MutexGuard<'static, ()>,
    tracked: Vec<(Arc<Mutex<GitGuardState>>, PathBuf, GitMetadata)>,
}

impl Drop for GitMutationLock {
    fn drop(&mut self) {
        for (state, dir, before) in &self.tracked {
            let Ok(after) = capture_git_metadata(dir) else {
                continue;
            };
            let mut state = state.lock().unwrap_or_else(|error| error.into_inner());
            if !state.active {
                continue;
            }
            merge_trusted_git_changes(&mut state.metadata, before, &after);
        }
    }
}

fn git_guard() -> GitMutationLock {
    let lock = git_lock();
    let guards: Vec<Arc<Mutex<GitGuardState>>> = {
        let mut registry = active_guards_registry()
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        registry.retain(|weak| weak.strong_count() > 0);
        registry.iter().filter_map(Weak::upgrade).collect()
    };
    let mut tracked = Vec::new();
    for state in guards {
        let (dir, active) = {
            let state = state.lock().unwrap_or_else(|error| error.into_inner());
            (state.dir.clone(), state.active)
        };
        if active && let Ok(metadata) = capture_git_metadata(&dir) {
            tracked.push((state, dir, metadata));
        }
    }
    GitMutationLock {
        _lock: lock,
        tracked,
    }
}

fn git_guard_capture(dir: &Path) -> Result<GitGuard, GitError> {
    let _lock = git_lock();
    let metadata = capture_git_metadata(dir)?;
    let state = Arc::new(Mutex::new(GitGuardState {
        dir: dir.to_path_buf(),
        metadata,
        active: true,
    }));
    {
        let mut registry = active_guards_registry()
            .lock()
            .unwrap_or_else(|error| error.into_inner());
        registry.retain(|weak| weak.strong_count() > 0);
        registry.push(Arc::downgrade(&state));
    }
    Ok(GitGuard { state })
}

fn git_guard_changed(dir: &Path, guard: &GitGuard) -> Result<bool, GitError> {
    let _lock = git_lock();
    let current = capture_git_metadata(dir)?;
    let mut state = guard
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    let changed = current != state.metadata;
    if !changed {
        state.active = false;
    }
    Ok(changed)
}

fn git_guard_restore(dir: &Path, guard: &GitGuard) -> Result<(), GitError> {
    let _lock = git_lock();
    let mut state = guard
        .state
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    if let Some(entry) = &state.metadata.dot_git {
        let path = dir.join(".git");
        if read_git_entry(&path)? != Some(entry.clone()) {
            remove_git_path(&path)?;
            write_git_entry(&path, entry)?;
        }
    }
    let current_entries = collect_scoped_git_metadata(&state.metadata.scopes)?;
    for path in current_entries.keys() {
        if !state.metadata.entries.contains_key(path) {
            remove_git_path(path)?;
        }
    }
    for (path, entry) in &state.metadata.entries {
        if current_entries.get(path) != Some(entry) {
            remove_git_path(path)?;
            write_git_entry(path, entry)?;
        }
    }
    let current = git(dir, &["rev-parse", "HEAD"])?;
    if current.code != Some(0) || current.stdout.trim() != state.metadata.head {
        git_ok(dir, &["reset", "--mixed", &state.metadata.head])?;
    }
    if let Some(branch) = &state.metadata.branch_ref {
        let current_tip = git(
            dir,
            &["rev-parse", "--verify", &format!("refs/heads/{branch}")],
        )?;
        if current_tip.code != Some(0) || current_tip.stdout.trim() != state.metadata.head {
            git_ok(
                dir,
                &[
                    "update-ref",
                    &format!("refs/heads/{branch}"),
                    &state.metadata.head,
                ],
            )?;
        }
    }
    state.active = false;
    Ok(())
}

impl Worktree {
    /// Install the worktree's node_modules from the shared pnpm store with an offline locked
    /// install. The store stays outside the worktree and outside committed paths.
    pub async fn prepare_node_modules(
        &self,
        store: &crate::store::PnpmStore,
    ) -> Result<(), crate::store::StoreError> {
        store.prepare_worktree(&self.path).await
    }

    pub fn head(&self) -> Result<String, GitError> {
        Ok(git_ok(&self.path, &["rev-parse", "HEAD"])?
            .trim()
            .to_string())
    }

    /// True when the worktree has uncommitted changes, tracked or untracked. `git status` honours
    /// `.gitignore`, and the runner's own `.intentra/` directory is filtered out.
    pub fn has_uncommitted_changes(&self) -> Result<bool, GitError> {
        Ok(!status_entries(&self.path)?.is_empty())
    }

    pub fn commit_all(
        &self,
        task_id: Option<&str>,
        description: &str,
    ) -> Result<Option<String>, GitError> {
        if status_entries(&self.path)?.is_empty() {
            return Ok(None);
        }
        git_ok(&self.path, &["add", "-A"])?;
        let description_owned;
        let description = if description_is_descriptive(description) {
            description
        } else {
            let diff = diff_summary_at(&self.path, Some(&self.base))?;
            description_owned = describe_diff(&diff);
            &description_owned
        };
        let message = commit_message(task_id, description);
        git_ok(&self.path, &["commit", "-q", "-m", &message])?;
        Ok(Some(
            git_ok(&self.path, &["rev-parse", "HEAD"])?
                .trim()
                .to_string(),
        ))
    }

    pub fn reset_mixed(&self, reference: &str) -> Result<(), GitError> {
        let _guard = git_guard();
        git_ok(&self.path, &["reset", "--mixed", reference])?;
        Ok(())
    }

    pub fn last_commit_message(&self) -> Result<String, GitError> {
        let _guard = git_guard();
        git_ok(&self.path, &["log", "-1", "--format=%B"])
    }

    pub fn amend_commit_message(&self, message: &str) -> Result<(), GitError> {
        let _guard = git_guard();
        git_ok(
            &self.path,
            &["commit", "--amend", "-q", "--message", message],
        )?;
        Ok(())
    }

    pub fn git_guard(&self) -> Result<GitGuard, GitError> {
        git_guard_capture(&self.path)
    }

    pub fn git_guard_changed(&self, guard: &GitGuard) -> Result<bool, GitError> {
        git_guard_changed(&self.path, guard)
    }

    pub fn restore_git_guard(&self, guard: &GitGuard) -> Result<(), GitError> {
        git_guard_restore(&self.path, guard)
    }

    /// Tracked and untracked paths changed in this worktree, excluding the runner's own metadata.
    pub fn changed_paths(&self) -> Result<Vec<String>, GitError> {
        let output = git_ok(
            &self.path,
            &[
                "--no-optional-locks",
                "status",
                "--porcelain",
                "--untracked-files=all",
            ],
        )?;
        let mut paths = BTreeSet::new();
        for line in output.lines() {
            if line.trim().is_empty() || line.len() < 4 {
                continue;
            }
            let rest = line[3..].trim();
            let path = rest
                .rsplit_once(" -> ")
                .map(|(_, target)| target)
                .unwrap_or(rest)
                .trim_matches('"');
            if path.is_empty() || is_intentra_path(path) {
                continue;
            }
            paths.insert(path.to_string());
        }
        Ok(paths.into_iter().collect())
    }

    fn has_origin(&self) -> Result<bool, GitError> {
        git_succeeds(&self.path, &["remote", "get-url", "origin"])
    }

    pub fn push(&self) -> Result<Option<String>, GitError> {
        let _guard = git_guard();
        if !self.has_origin()? {
            return Ok(None);
        }
        git_ok(&self.path, &["push", "-q", "-u", "origin", &self.branch])?;
        let remote = git_ok(&self.path, &["remote", "get-url", "origin"])?
            .trim()
            .to_string();
        Ok(pr_link(&remote, &self.branch))
    }

    pub fn diff_summary(&self, base: Option<&str>) -> Result<DiffSummary, GitError> {
        diff_summary_at(&self.path, base)
    }

    pub fn tree_hash(&self) -> Result<String, GitError> {
        tree_hash_at(&self.path)
    }
}

pub fn guard_git_dir(dir: &Path) -> Result<GitGuard, GitError> {
    git_guard_capture(dir)
}

pub fn git_dir_changed(dir: &Path, guard: &GitGuard) -> Result<bool, GitError> {
    git_guard_changed(dir, guard)
}

pub fn restore_git_dir(dir: &Path, guard: &GitGuard) -> Result<(), GitError> {
    git_guard_restore(dir, guard)
}

pub fn tree_hash_at(dir: &Path) -> Result<String, GitError> {
    let head = git_ok(dir, &["rev-parse", "HEAD"])?.trim().to_string();
    let status: Vec<String> = status_entries(dir)?
        .into_iter()
        .filter(|line| !line.contains(&format!("{INTENTRA_DIR}/")))
        .collect();
    Ok(sha256_hex(
        format!("{head}\n{}", status.join("\n")).as_bytes(),
    ))
}

/// List every worktree path that is tracked or untracked and not ignored by git. This is the
/// implementation and tooling input set a documented generator may rely on; ignored build and
/// reporter outputs are excluded.
pub fn worktree_input_paths(dir: &Path) -> Result<BTreeSet<String>, GitError> {
    let args = [
        "ls-files",
        "-z",
        "--cached",
        "--others",
        "--exclude-standard",
        "--",
    ];
    let output = Command::new("git")
        .args(args)
        .current_dir(dir)
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .output()
        .map_err(GitError::Spawn)?;
    if !output.status.success() {
        return Err(GitError::Command {
            cwd: dir.to_path_buf(),
            args: args.join(" "),
            message: tail(
                String::from_utf8_lossy(&output.stderr).trim(),
                MERGE_FAILURE_OUTPUT_BUDGET,
            ),
        });
    }
    let mut paths = BTreeSet::new();
    for entry in output.stdout.split(|byte| *byte == 0) {
        if entry.is_empty() {
            continue;
        }
        let path = String::from_utf8_lossy(entry).replace('\\', "/");
        paths.insert(path);
    }
    Ok(paths)
}

/// Read a file from the current HEAD commit without reading the mutable worktree copy.
pub fn file_at_head(dir: &Path, relative: &str) -> Result<Option<String>, GitError> {
    let output = git(dir, &["show", &format!("HEAD:{relative}")])?;
    if output.code == Some(0) {
        Ok(Some(output.stdout))
    } else {
        Ok(None)
    }
}

pub fn blob_sha_at(dir: &Path, relative: &str) -> Result<String, GitError> {
    let resolved = crate::util::resolve_inside(dir, relative).map_err(|source| GitError::Io {
        path: dir.join(relative),
        source,
    })?;
    Ok(
        git_ok(dir, &["hash-object", "--", &resolved.to_string_lossy()])?
            .trim()
            .to_string(),
    )
}

fn resolve_base(dir: &Path, base: &str) -> Result<String, GitError> {
    let output = git(
        dir,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            "--end-of-options",
            &format!("{base}^{{commit}}"),
        ],
    )?;
    if output.code != Some(0) {
        return Err(GitError::InvalidBase(base.to_string()));
    }
    Ok(output.stdout.trim().to_string())
}

pub fn diff_summary_at(dir: &Path, base: Option<&str>) -> Result<DiffSummary, GitError> {
    let base = resolve_base(dir, base.unwrap_or("HEAD"))?;
    let mut entries: BTreeMap<String, JobDiffEntry> = BTreeMap::new();
    let numstat = git_ok(dir, &["diff", "--numstat", &base, "--"])?;
    let mut counts: BTreeMap<String, (u64, u64, bool)> = BTreeMap::new();
    for line in numstat.lines() {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 3 {
            continue;
        }
        let additions = parts[0].parse::<u64>().unwrap_or(0);
        let deletions = parts[1].parse::<u64>().unwrap_or(0);
        let binary = parts[0] == "-" || parts[1] == "-";
        let target = rename_target(parts[2]);
        if is_intentra_path(&target) {
            continue;
        }
        counts.insert(target, (additions, deletions, binary));
    }
    let name_status = git_ok(dir, &["diff", "--name-status", &base, "--"])?;
    for line in name_status.lines() {
        let parts: Vec<&str> = line.split('\t').collect();
        if parts.len() < 2 {
            continue;
        }
        let status = status_name(parts[0]);
        let path = if parts.len() >= 3 {
            parts[2].to_string()
        } else {
            parts[1].to_string()
        };
        if is_intentra_path(&path) {
            continue;
        }
        let (additions, deletions, binary) = counts.get(&path).copied().unwrap_or((0, 0, false));
        entries.insert(
            path.clone(),
            JobDiffEntry {
                path,
                status: status.to_string(),
                additions,
                deletions,
                binary,
            },
        );
    }
    let untracked = git_ok(dir, &["ls-files", "--others", "--exclude-standard", "--"])?;
    for line in untracked.lines() {
        if line.trim().is_empty() || is_intentra_path(line) {
            continue;
        }
        let (additions, binary) = untracked_stats(dir, line);
        entries.insert(
            line.to_string(),
            JobDiffEntry {
                path: line.to_string(),
                status: "added".to_string(),
                additions,
                deletions: 0,
                binary,
            },
        );
    }
    let entries: Vec<JobDiffEntry> = entries.into_values().collect();
    Ok(DiffSummary {
        files: entries.len() as u64,
        additions: entries.iter().map(|entry| entry.additions).sum(),
        deletions: entries.iter().map(|entry| entry.deletions).sum(),
        entries,
    })
}

pub fn exclude_intentra(dir: &Path) -> Result<(), GitError> {
    let _guard = git_guard();
    let common = git_ok(dir, &["rev-parse", "--git-common-dir"])?;
    let exclude = dir.join(common.trim()).join("info").join("exclude");
    if let Some(parent) = exclude.parent() {
        std::fs::create_dir_all(parent).map_err(|source| GitError::Io {
            path: parent.to_path_buf(),
            source,
        })?;
    }
    let existing = std::fs::read_to_string(&exclude).unwrap_or_default();
    if existing.lines().any(|line| line.trim() == ".intentra/") {
        return Ok(());
    }
    let mut body = existing;
    if !body.ends_with('\n') && !body.is_empty() {
        body.push('\n');
    }
    body.push_str(".intentra/\n");
    std::fs::write(&exclude, body).map_err(|source| GitError::Io {
        path: exclude.clone(),
        source,
    })?;
    Ok(())
}

fn status_entries(dir: &Path) -> Result<Vec<String>, GitError> {
    status_lines(dir, &["--no-optional-locks", "status", "--porcelain"])
}

fn status_lines(dir: &Path, args: &[&str]) -> Result<Vec<String>, GitError> {
    let output = git_ok(dir, args)?;
    Ok(output
        .lines()
        .map(str::trim_end)
        .filter(|line| !line.is_empty())
        .filter(|line| !line.contains(&format!("{INTENTRA_DIR}/")))
        .map(str::to_string)
        .collect())
}

const MAX_UNTRACKED_BYTES: u64 = 1 << 20;

// shortcut: untracked files over 1 MiB are reported as binary with no line count;
// stream-count them if a project ever needs exact additions that large.
fn untracked_stats(root: &Path, relative: &str) -> (u64, bool) {
    let Ok(path) = crate::util::resolve_inside(root, relative) else {
        return (0, true);
    };
    let Ok(metadata) = std::fs::symlink_metadata(&path) else {
        return (0, true);
    };
    if !metadata.file_type().is_file() || metadata.len() > MAX_UNTRACKED_BYTES {
        return (0, true);
    }
    let Ok(file) = std::fs::File::open(&path) else {
        return (0, false);
    };
    let mut bytes = Vec::new();
    if file
        .take(MAX_UNTRACKED_BYTES)
        .read_to_end(&mut bytes)
        .is_err()
    {
        return (0, false);
    }
    if bytes.contains(&0) {
        return (0, true);
    }
    let lines = if bytes.is_empty() {
        0
    } else {
        bytes.iter().filter(|byte| **byte == b'\n').count() as u64
            + u64::from(*bytes.last().unwrap_or(&b'\n') != b'\n')
    };
    (lines, false)
}

fn status_name(code: &str) -> &'static str {
    match code.chars().next() {
        Some('A') => "added",
        Some('D') => "deleted",
        Some('R') => "renamed",
        Some('C') => "copied",
        Some('T') => "type-changed",
        Some('U') => "unmerged",
        _ => "modified",
    }
}

fn rename_target(path: &str) -> String {
    if let Some(open) = path.find('{')
        && let Some(close) = path[open..].find('}')
    {
        let close = open + close;
        let inside = &path[open + 1..close];
        if let Some((_, target)) = inside.split_once(" => ") {
            return format!("{}{}{}", &path[..open], target.trim(), &path[close + 1..]);
        }
    }
    if let Some((_, target)) = path.split_once(" => ") {
        return target.trim().to_string();
    }
    path.to_string()
}

fn is_intentra_path(path: &str) -> bool {
    path == INTENTRA_DIR || path.starts_with(&format!("{INTENTRA_DIR}/"))
}

fn pr_link(remote: &str, branch: &str) -> Option<String> {
    let repo = remote
        .trim()
        .strip_prefix("git@github.com:")
        .or_else(|| remote.trim().strip_prefix("ssh://git@github.com/"))
        .or_else(|| remote.trim().strip_prefix("https://github.com/"))
        .map(|path| path.trim_end_matches(".git"));
    repo.map(|repo| format!("https://github.com/{repo}/compare/{branch}?expand=1"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn init_repo(dir: &Path) -> Repo {
        git_ok(dir, &["init", "-q", "-b", "main"]).unwrap();
        git_ok(dir, &["config", "user.email", "runner@example.test"]).unwrap();
        git_ok(dir, &["config", "user.name", "Intentra Runner"]).unwrap();
        std::fs::write(dir.join("README.md"), "hello\n").unwrap();
        git_ok(dir, &["add", "."]).unwrap();
        git_ok(dir, &["commit", "-q", "-m", "initial"]).unwrap();
        Repo {
            root: strip_verbatim(dir.canonicalize().unwrap()),
        }
    }

    #[test]
    fn worktree_lifecycle_commit_diff_and_tree_hash() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let worktree = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-add-thing",
                "HEAD",
                WorktreeMode::Keep,
            )
            .unwrap();
        assert_eq!(worktree.branch, "intentra/intent-one-add-thing");
        assert!(worktree.path.is_dir());
        let clean_hash = worktree.tree_hash().unwrap();
        std::fs::write(worktree.path.join("new.txt"), "one\ntwo\n").unwrap();
        let summary = worktree.diff_summary(Some(&worktree.base)).unwrap();
        assert_eq!(summary.files, 1);
        assert_eq!(summary.entries[0].path, "new.txt");
        assert_eq!(summary.entries[0].status, "added");
        assert_eq!(summary.entries[0].additions, 2);
        let committed = worktree.commit_all(None, "add thing").unwrap().unwrap();
        assert_eq!(
            git_ok(&worktree.path, &["rev-parse", "HEAD"])
                .unwrap()
                .trim(),
            committed
        );
        assert_ne!(clean_hash, worktree.tree_hash().unwrap());
        let after = worktree.diff_summary(Some(&worktree.base)).unwrap();
        assert_eq!(after.files, 1);
        repo.worktree_remove(&worktree).unwrap();
        assert!(!worktree.path.exists());
    }

    #[test]
    fn untracked_files_do_not_block_a_new_job() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        std::fs::write(dir.path().join("scratch.txt"), "notes\n").unwrap();
        let worktree = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-add-thing",
                "HEAD",
                WorktreeMode::Keep,
            )
            .unwrap();
        assert!(worktree.path.is_dir());
    }

    #[test]
    fn uncommitted_tracked_changes_do_not_block_a_new_job() {
        for (name, contents) in [("modified", Some("changed\n")), ("deleted", None)] {
            let dir = tempfile::tempdir().unwrap();
            let repo = init_repo(dir.path());
            match contents {
                Some(contents) => std::fs::write(repo.root.join("README.md"), contents).unwrap(),
                None => std::fs::remove_file(repo.root.join("README.md")).unwrap(),
            }
            let worktree = repo
                .worktree_add(
                    "job-1",
                    "intentra/intent-one-add-thing",
                    "HEAD",
                    WorktreeMode::Keep,
                )
                .unwrap();
            assert!(
                worktree.path.is_dir(),
                "{name}: a dirty main checkout must not block a job"
            );
            assert_eq!(
                std::fs::read_to_string(worktree.path.join("README.md"))
                    .unwrap()
                    .replace("\r\n", "\n"),
                "hello\n",
                "{name}: the job worktree must be cut from HEAD"
            );
            match contents {
                Some(contents) => assert_eq!(
                    std::fs::read_to_string(repo.root.join("README.md")).unwrap(),
                    contents,
                    "{name}: the main checkout must stay untouched"
                ),
                None => assert!(
                    !repo.root.join("README.md").exists(),
                    "{name}: the main checkout must stay untouched"
                ),
            }
        }
    }

    #[test]
    fn repositories_outside_the_allowlist_are_refused() {
        let dir = tempfile::tempdir().unwrap();
        let other = tempfile::tempdir().unwrap();
        init_repo(dir.path());
        let error = Repo::open(dir.path(), &[other.path().to_path_buf()]).unwrap_err();
        assert!(matches!(error, GitError::OutsideAllowlist(_)));
    }

    #[test]
    fn push_creates_a_compare_link_when_origin_is_github() {
        assert_eq!(
            pr_link("git@github.com:intentra/runner.git", "intentra/x-y"),
            Some("https://github.com/intentra/runner/compare/intentra/x-y?expand=1".to_string())
        );
        assert_eq!(pr_link("https://example.test/repo.git", "b"), None);
    }

    #[test]
    fn rename_targets_keep_the_new_path() {
        assert_eq!(rename_target("src/{old => new}/file.rs"), "src/new/file.rs");
        assert_eq!(rename_target("src/old.rs => src/new.rs"), "src/new.rs");
        assert_eq!(rename_target("src/plain.rs"), "src/plain.rs");
    }

    #[test]
    fn diff_summary_refuses_an_option_shaped_base() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let target = dir.path().join("overwritten");
        for base in ["--output=overwritten", "-p", "--stat"] {
            let error = diff_summary_at(&repo.root, Some(base)).unwrap_err();
            assert!(matches!(error, GitError::InvalidBase(_)), "{base}: {error}");
        }
        assert!(!target.exists());
    }

    #[cfg(unix)]
    #[test]
    fn untracked_entries_are_never_read_through_symlinks_or_special_files() {
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let outside = tempfile::tempdir().unwrap();
        let secret = outside.path().join("secret.txt");
        std::fs::write(&secret, "one\ntwo\nthree\n").unwrap();
        symlink(&secret, repo.root.join("link.txt")).unwrap();
        std::fs::write(repo.root.join("plain.txt"), "one\ntwo\n").unwrap();
        std::fs::write(repo.root.join("huge.txt"), "x\n".repeat(600_000)).unwrap();

        let summary = diff_summary_at(&repo.root, None).unwrap();
        let entry = |name: &str| {
            summary
                .entries
                .iter()
                .find(|entry| entry.path == name)
                .unwrap_or_else(|| panic!("missing {name}"))
        };
        let link = entry("link.txt");
        assert_eq!(link.additions, 0, "the symlink target was read");
        assert!(link.binary);
        assert_eq!(entry("plain.txt").additions, 2);
        assert!(!entry("plain.txt").binary);
        let huge = entry("huge.txt");
        assert_eq!(huge.additions, 0, "the huge untracked file was read");
        assert!(huge.binary);
    }

    #[cfg(unix)]
    #[test]
    fn an_untracked_fifo_does_not_block_the_diff_summary() {
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let fifo = repo.root.join("real-pipe");
        let status = std::process::Command::new("mkfifo")
            .arg(&fifo)
            .status()
            .unwrap();
        assert!(status.success());
        symlink(&fifo, repo.root.join("pipe")).unwrap();
        let (sender, receiver) = std::sync::mpsc::channel();
        let root = repo.root.clone();
        std::thread::spawn(move || {
            let _ = sender.send(diff_summary_at(&root, None).map(|summary| summary.entries));
        });
        let entries = receiver
            .recv_timeout(std::time::Duration::from_secs(10))
            .expect("diff summary waits on an untracked FIFO")
            .unwrap();
        assert!(entries.iter().any(|entry| entry.path == "pipe"));
    }

    #[test]
    fn an_isolated_job_merges_into_the_intent_branch_and_the_next_job_starts_from_the_merge() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        assert!(repo.branch_exists(integration).unwrap());

        let first = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        assert_eq!(first.branch, "intentra/intent-one-task--api");
        assert!(first.path.is_dir());
        std::fs::write(first.path.join("api.txt"), "api\n").unwrap();
        let commit = first
            .commit_all(None, "Add the API setup file")
            .unwrap()
            .unwrap();
        let merge = repo
            .integrate(
                "job-1",
                integration,
                &first.branch,
                "api-setup",
                None,
                "Add the API setup file",
            )
            .unwrap()
            .expect("the merge must produce a merge commit");
        repo.worktree_remove(&first).unwrap();
        assert!(!first.path.exists());
        assert_eq!(
            merge,
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim()
        );
        assert_ne!(merge, commit, "the intent branch must carry a merge commit");

        let second = repo
            .worktree_add(
                "job-2",
                "intentra/intent-one-task--web",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        assert_eq!(second.base, merge);
        assert!(
            second.path.join("api.txt").exists(),
            "a dependent job must see the merged work of its dependency"
        );
    }

    #[test]
    fn a_task_branch_is_recreated_from_the_intent_branch_on_a_retry() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let first = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(first.path.join("api.txt"), "api\n").unwrap();
        first
            .commit_all(None, "Add the API setup file")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-1",
            integration,
            &first.branch,
            "api-setup",
            None,
            "Add the API setup file",
        )
        .unwrap();
        repo.worktree_remove(&first).unwrap();

        let retry = repo
            .worktree_add(
                "job-3",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        assert_eq!(
            retry.base,
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            "a retried task starts on the current intent branch"
        );
        assert!(retry.path.join("api.txt").exists());
    }

    #[test]
    fn a_fresh_worktree_discards_an_unmerged_task_commit() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let abandoned = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(abandoned.path.join("draft.txt"), "draft\n").unwrap();
        let draft_commit = abandoned
            .commit_all(None, "draft the abandoned change")
            .unwrap()
            .unwrap();
        repo.worktree_remove(&abandoned).unwrap();

        let fresh = repo
            .worktree_add(
                "job-2",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let integration_tip = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", &fresh.branch])
                .unwrap()
                .trim(),
            integration_tip,
            "a fresh job resets the task branch to the integration tip"
        );
        assert_ne!(fresh.head().unwrap(), draft_commit);
        assert!(
            !fresh.path.join("draft.txt").exists(),
            "the reset kept the abandoned commit"
        );
        assert_eq!(fresh.base, integration_tip);
    }

    #[test]
    fn a_resumed_worktree_keeps_the_task_commit_and_uses_the_merge_base_as_its_base() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let fork = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();

        let build = repo
            .worktree_add(
                "job-build",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(build.path.join("api.txt"), "api\n").unwrap();
        let build_commit = build
            .commit_all(None, "Add the API implementation")
            .unwrap()
            .unwrap();
        // A sibling task merges first. The build worktree stays behind as a stale worktree on the
        // branch, as it does when the build stage did not clean it up.
        let sibling = repo
            .worktree_add(
                "job-review",
                "intentra/intent-one-task--web",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(sibling.path.join("web.txt"), "web\n").unwrap();
        sibling
            .commit_all(None, "Add the web implementation")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-review",
            integration,
            &sibling.branch,
            "review-web",
            None,
            "Add the web implementation",
        )
        .unwrap();
        repo.worktree_remove(&sibling).unwrap();

        let resumed = repo
            .worktree_add(
                "job-verify",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Resume,
            )
            .unwrap();
        assert!(
            !build.path.exists(),
            "a stale worktree on the branch must be removed"
        );
        assert_eq!(
            resumed.head().unwrap(),
            build_commit,
            "resume must keep the previous stage's commit"
        );
        assert!(resumed.path.join("api.txt").exists());
        assert_eq!(
            resumed.base, fork,
            "the diff base is the merge-base before the sibling merge"
        );
        let summary = resumed.diff_summary(Some(&resumed.base)).unwrap();
        assert_eq!(summary.files, 1, "{:?}", summary.entries);
        assert_eq!(summary.entries[0].path, "api.txt");
    }

    #[test]
    fn a_resume_without_a_branch_creates_it_from_the_integration_tip() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let resumed = repo
            .worktree_add(
                "job-verify",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Resume,
            )
            .unwrap();
        let integration_tip = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();
        assert_eq!(resumed.base, integration_tip);
        assert_eq!(resumed.head().unwrap(), integration_tip);
    }

    #[test]
    fn a_conflicting_merge_leaves_the_intent_branch_and_the_task_worktree_alone() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-2",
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
        let web_commit = web
            .commit_all(None, "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-1",
            integration,
            &api.branch,
            "api",
            None,
            "Update README.md for the API",
        )
        .unwrap();
        let merged = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();

        let error = repo
            .integrate(
                "job-2",
                integration,
                &web.branch,
                "web",
                None,
                "Update README.md for the web",
            )
            .unwrap_err();
        assert!(matches!(error, GitError::Command { .. }), "{error}");
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            merged,
            "a conflict must not move the intent branch"
        );
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", &web.branch])
                .unwrap()
                .trim(),
            web_commit,
            "a conflict must leave the task branch untouched"
        );
        let listed = git_ok(&repo.root, &["worktree", "list"]).unwrap();
        assert!(
            !listed.contains("merge-job-2"),
            "the merge worktree must be removed after a conflict"
        );
        assert!(web.path.join("README.md").exists());
    }

    #[test]
    fn a_conflict_failure_keeps_the_reason_and_files_before_the_merge_output() {
        let conflict = MergeConflict {
            path: PathBuf::from("/tmp/merge-job-1"),
            integration: "intentra/intent-one-task".to_string(),
            task_branch: "945c7ec4".to_string(),
            label: "base".to_string(),
            before: "abc".to_string(),
            files: vec![
                "apps/api/src/a.ts".to_string(),
                "docs/development/web-ui.md".to_string(),
            ],
            message: format!(
                "{}\nCONFLICT (content): Merge conflict in docs/development/web-ui.md",
                "x".repeat(5000)
            ),
        };
        let GitError::Command { message, .. } =
            conflict.failure(Some("the merge resolver timed out after 1800s"))
        else {
            panic!("a merge conflict failure has to be a command error");
        };
        assert!(
            message.contains("the merge resolver timed out after 1800s"),
            "{message}"
        );
        assert!(
            message.contains("conflicted files: apps/api/src/a.ts, docs/development/web-ui.md"),
            "{message}"
        );
        assert!(
            message.contains("CONFLICT (content): Merge conflict in docs/development/web-ui.md"),
            "{message}"
        );
        assert!(message.len() <= 1024, "{}", message.len());
    }

    #[test]
    fn a_conflicting_merge_finishes_after_the_files_are_resolved() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-2",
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
            "job-1",
            integration,
            &api.branch,
            "api",
            None,
            "Update README.md for the API",
        )
        .unwrap();

        let attempt = repo
            .integrate_begin(
                "job-2",
                integration,
                &web.branch,
                "web",
                Some("task-2"),
                "Resolve the README conflict",
            )
            .unwrap();
        let MergeAttempt::Conflict(conflict) = attempt else {
            panic!("the merge must report a conflict");
        };
        assert_eq!(conflict.files, vec!["README.md".to_string()]);
        assert!(conflict.path.join("README.md").is_file());
        assert!(
            std::fs::read_to_string(conflict.path.join("README.md"))
                .unwrap()
                .contains("<<<<<<<")
        );
        std::fs::write(conflict.path.join("README.md"), "api\nweb\n").unwrap();
        std::fs::write(conflict.path.join("extra.txt"), "untracked\n").unwrap();

        let merge = repo
            .finish_conflict(
                &conflict,
                Some("task-2"),
                "Resolved the README conflict by keeping both sides",
            )
            .unwrap()
            .expect("the resolved conflict must produce a merge commit");
        assert_eq!(
            merge,
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim()
        );
        assert_eq!(
            git_ok(&repo.root, &["show", &format!("{integration}:README.md")]).unwrap(),
            "api\nweb\n"
        );
        let message = git_ok(&repo.root, &["log", "-1", "--format=%B", &merge]).unwrap();
        assert_eq!(
            message.lines().next(),
            Some("task-2: Resolved the README conflict by keeping both sides")
        );
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        assert!(!message.contains("# Conflicts:"), "{message}");
        assert!(!message.contains("<<<<<<<"), "{message}");
        assert!(!message.contains(">>>>>>>"), "{message}");
        assert!(
            git_ok(
                &repo.root,
                &["ls-tree", "--name-only", integration, "extra.txt"]
            )
            .unwrap()
            .is_empty(),
            "an untracked resolver scratch file must not enter the merge"
        );
        assert!(!conflict.path.exists());
        let listed = git_ok(&repo.root, &["worktree", "list"]).unwrap();
        assert!(!listed.contains("merge-job-2"));
    }

    #[test]
    fn an_unresolved_conflict_is_aborted_and_removed() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let api = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        let web = repo
            .worktree_add(
                "job-2",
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
        let web_commit = web
            .commit_all(None, "Update README.md for the web")
            .unwrap()
            .unwrap();
        repo.integrate(
            "job-1",
            integration,
            &api.branch,
            "api",
            None,
            "Update README.md for the API",
        )
        .unwrap();
        let merged = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();

        let attempt = repo
            .integrate_begin(
                "job-2",
                integration,
                &web.branch,
                "web",
                Some("task-2"),
                "Resolve the README conflict",
            )
            .unwrap();
        let MergeAttempt::Conflict(conflict) = attempt else {
            panic!("the merge must report a conflict");
        };
        let error = repo
            .finish_conflict(&conflict, Some("task-2"), "Resolve the README conflict")
            .unwrap_err();
        assert!(
            error.to_string().contains("conflict markers remain"),
            "{error}"
        );
        assert!(!conflict.path.exists());
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            merged
        );
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", &web.branch])
                .unwrap()
                .trim(),
            web_commit
        );
    }

    #[test]
    fn integrate_reports_no_merge_when_the_job_added_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let head = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();
        let review = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--review",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        // A review writes nothing; the merge reports no commit and leaves the branch in place.
        assert!(
            review
                .commit_all(None, "Review the task changes")
                .unwrap()
                .is_none()
        );
        assert!(
            repo.integrate(
                "job-1",
                integration,
                &review.branch,
                "review",
                None,
                "Review the task changes"
            )
            .unwrap()
            .is_none()
        );
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            head
        );
    }

    #[test]
    fn commit_message_builds_the_subject_and_trailer() {
        assert_eq!(
            commit_message(Some("task-42"), "Add the login form"),
            format!("task-42: Add the login form\n\n{COMMIT_TRAILER}")
        );
        assert_eq!(
            commit_message(Some("  task-7  "), "Add the login form"),
            format!("task-7: Add the login form\n\n{COMMIT_TRAILER}")
        );
        for task_id in [None, Some(""), Some("   "), Some("\t\n")] {
            let message = commit_message(task_id, "Add the login form");
            assert_eq!(message, format!("Add the login form\n\n{COMMIT_TRAILER}"));
            assert!(!message.starts_with(':'), "{message}");
            assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        }
    }

    #[test]
    fn commit_message_rejects_legacy_and_stage_subjects() {
        let legacy = format!(
            "{} merge base\n\n# Conflicts:\n#\tREADME.md",
            concat!("intent", "ra:")
        );
        let message = commit_message(Some("task-1"), &legacy);
        assert_eq!(
            message.lines().next(),
            Some("task-1: Update repository files"),
            "{message}"
        );
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
        assert!(!message.contains("# Conflicts:"), "{message}");
        assert!(!message.contains("merge base"), "{message}");
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        // Every StageKindSchema value, its dashed variant and the legacy stage aliases are not
        // usable subjects even after the task identifier prefix.
        for forbidden in [
            "intake",
            "spec",
            "spec_critic",
            "spec-critic",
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
        ] {
            for task_id in [Some("task-1"), None] {
                let message = commit_message(task_id, forbidden);
                let expected = match task_id {
                    Some(task_id) => format!("{task_id}: Update repository files"),
                    None => "Update repository files".to_string(),
                };
                assert_eq!(
                    message.lines().next(),
                    Some(expected.as_str()),
                    "{forbidden}: {message}"
                );
                assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
            }
        }
        assert_eq!(
            commit_message(
                Some("task-1"),
                &format!("{} verify", concat!("intent", "ra:"))
            )
            .lines()
            .next(),
            Some("task-1: Update repository files")
        );
    }

    #[test]
    fn commit_message_cleans_conflict_markers_and_conflict_sections() {
        let summary = "Resolve README by keeping both sides\n\
                       <<<<<<< HEAD\napi\n=======\nweb\n>>>>>>> task\n\
                       # Conflicts:\n#\tREADME.md";
        let message = commit_message(Some("task-9"), summary);
        assert_eq!(
            message.lines().next(),
            Some("task-9: Resolve README by keeping both sides")
        );
        assert!(!message.contains("<<<<<<<"), "{message}");
        assert!(!message.contains("======="), "{message}");
        assert!(!message.contains(">>>>>>>"), "{message}");
        assert!(!message.contains("# Conflicts:"), "{message}");
        assert!(message.ends_with(COMMIT_TRAILER), "{message}");
    }

    #[test]
    fn a_clean_merge_commit_uses_the_task_id_and_change_description() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let task = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(task.path.join("api.txt"), "api\n").unwrap();
        task.commit_all(Some("task-5"), "Add the API file")
            .unwrap()
            .unwrap();
        let merge = repo
            .integrate(
                "job-1",
                integration,
                &task.branch,
                "api",
                Some("task-5"),
                "Add the API file",
            )
            .unwrap()
            .expect("the merge must produce a merge commit");
        let message = git_ok(&repo.root, &["log", "-1", "--format=%B", &merge]).unwrap();
        assert_eq!(message.lines().next(), Some("task-5: Add the API file"));
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
        assert!(!message.contains("merge api"), "{message}");
        assert!(!message.contains(concat!("intent", "ra:")), "{message}");
    }

    #[test]
    fn a_merge_without_a_usable_summary_describes_the_merged_diff() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let task = repo
            .worktree_add(
                "job-1",
                "intentra/intent-one-task--api",
                integration,
                WorktreeMode::Fresh,
            )
            .unwrap();
        std::fs::write(task.path.join("api.txt"), "api\n").unwrap();
        task.commit_all(None, "Add the API file").unwrap().unwrap();
        let merge = repo
            .integrate(
                "job-1",
                integration,
                &task.branch,
                "api",
                Some("task-6"),
                "api",
            )
            .unwrap()
            .expect("the merge must produce a merge commit");
        let message = git_ok(&repo.root, &["log", "-1", "--format=%B", &merge]).unwrap();
        assert_eq!(message.lines().next(), Some("task-6: Add api.txt"));
        assert_eq!(message.trim_end().lines().last(), Some(COMMIT_TRAILER));
    }

    #[test]
    fn ensure_branch_creates_the_intent_branch_once_and_keeps_its_commits() {
        let dir = tempfile::tempdir().unwrap();
        let repo = init_repo(dir.path());
        let roots = vec![dir.path().to_path_buf()];
        let repo = Repo::open(&repo.root, &roots).unwrap();
        let integration = "intentra/intent-one-task";
        repo.ensure_branch(integration).unwrap();
        let head = git_ok(&repo.root, &["rev-parse", "HEAD"])
            .unwrap()
            .trim()
            .to_string();
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            head
        );
        git_ok(&repo.root, &["checkout", "-q", integration]).unwrap();
        std::fs::write(repo.root.join("later.txt"), "later\n").unwrap();
        git_ok(&repo.root, &["add", "."]).unwrap();
        git_ok(&repo.root, &["commit", "-q", "-m", "later"]).unwrap();
        let later = git_ok(&repo.root, &["rev-parse", integration])
            .unwrap()
            .trim()
            .to_string();
        git_ok(&repo.root, &["checkout", "-q", "main"]).unwrap();
        repo.ensure_branch(integration).unwrap();
        assert_eq!(
            git_ok(&repo.root, &["rev-parse", integration])
                .unwrap()
                .trim(),
            later,
            "ensure_branch must not reset an existing intent branch"
        );
    }
}

#[cfg(test)]
pub(crate) mod tests_support {
    use super::*;

    pub fn init_repo(dir: &Path) -> Repo {
        git_ok(dir, &["init", "-q", "-b", "main"]).unwrap();
        git_ok(dir, &["config", "user.email", "runner@example.test"]).unwrap();
        git_ok(dir, &["config", "user.name", "Intentra Runner"]).unwrap();
        std::fs::write(dir.join("README.md"), "hello\n").unwrap();
        git_ok(dir, &["add", "."]).unwrap();
        git_ok(dir, &["commit", "-q", "-m", "initial"]).unwrap();
        Repo {
            root: strip_verbatim(dir.canonicalize().unwrap()),
        }
    }

    pub fn run(dir: &Path, args: &[&str]) {
        git_ok(dir, args).unwrap();
    }
}
