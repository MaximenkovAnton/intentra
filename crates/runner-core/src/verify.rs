use std::collections::{BTreeMap, HashMap};
use std::ffi::OsString;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

#[cfg(test)]
use std::cell::RefCell;

use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::cache::{CacheError, GateCache};
use crate::git::{self, GitError};
use crate::index::Index;
use crate::packages::{PackageError, PackageOutcome, TestPackage};
use crate::protocol::DiffSummary;
use crate::util::{resolve_inside, sha256_hex, tail, validate_job_id};

pub const OUTPUT_TAIL_BYTES: usize = 4096;
pub const DEFAULT_GATE_TIMEOUT_SECONDS: u64 = 300;
pub const MAX_GATE_TIMEOUT_SECONDS: u64 = 86_400;

#[derive(Debug, thiserror::Error)]
pub enum VerifyError {
    #[error("invalid cwd {0}")]
    InvalidCwd(String),
    #[error("gate command must not be empty")]
    EmptyCommand,
    #[error("gate command {0} has no executable")]
    MissingExecutable(String),
    #[error(
        "a documented generator gate must run its exact documented command without packages, cwd or environment overrides"
    )]
    GeneratorOverride,
    #[error("documented generator attestation rejected: {0}")]
    GeneratorUntrusted(String),
    #[error(transparent)]
    Git(#[from] GitError),
    #[error("index error: {0}")]
    Index(#[from] crate::index::IndexError),
    #[error("cannot write evidence {path}: {source}")]
    Evidence {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("invalid job id for evidence: {0}")]
    JobId(String),
    #[error(transparent)]
    Cache(#[from] CacheError),
    #[error(transparent)]
    Package(#[from] PackageError),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateSpec {
    pub criterion: String,
    pub command: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
    #[serde(default = "default_timeout")]
    pub timeout_seconds: u64,
    /// Files and directories whose contents form the gate input hash. An empty list hashes the
    /// whole worktree so any tree change reruns the gate.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub input_paths: Vec<String>,
    /// Extra environment variables passed to the gate command. They participate in the cache key
    /// together with the inherited minimal environment.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub env: BTreeMap<String, String>,
    /// Independent test package units of this gate. When set, the packages run concurrently with
    /// isolated ports, databases and temporary directories instead of the top-level command.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub packages: Vec<TestPackage>,
}

fn default_timeout() -> u64 {
    DEFAULT_GATE_TIMEOUT_SECONDS
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateAttempt {
    pub attempt: u32,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub output_sha256: String,
    pub output_tail: String,
    pub timeout_seconds: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProducedFile {
    pub path: String,
    pub sha256: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GateOutcome {
    pub criterion: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub output_sha256: String,
    pub output_tail: String,
    pub command: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub attempts: Vec<GateAttempt>,
    #[serde(default = "default_timeout")]
    pub timeout_seconds: u64,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub packages: Vec<PackageOutcome>,
    /// Files a documented generator produced during an intent verify run. The runner attests
    /// each file with the hash it had right after the generator command passed.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub produced_files: Vec<ProducedFile>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Claim {
    pub id: String,
    pub probe: ClaimProbe,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub blob_sha: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ClaimProbe {
    FileLine {
        path: String,
        line: u32,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        contains: Option<String>,
    },
    Symbol {
        path: String,
        symbol: String,
    },
    Command {
        command: Vec<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        cwd: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        timeout_seconds: Option<u64>,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClaimVerdict {
    pub claim_id: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub blob_sha: Option<String>,
    pub detail: String,
}

#[cfg(test)]
thread_local! {
    static TEST_SEARCH_PATH: RefCell<Option<OsString>> = const { RefCell::new(None) };
}

fn effective_search_path() -> Option<OsString> {
    #[cfg(test)]
    if let Some(path) = TEST_SEARCH_PATH.with(|slot| slot.borrow().clone()) {
        return Some(path);
    }
    std::env::var_os("PATH")
}

#[cfg(all(test, unix))]
pub(crate) struct TestSearchPath {
    previous: Option<OsString>,
}

#[cfg(all(test, unix))]
impl Drop for TestSearchPath {
    fn drop(&mut self) {
        TEST_SEARCH_PATH.with(|slot| *slot.borrow_mut() = self.previous.take());
    }
}

#[cfg(all(test, unix))]
pub(crate) fn set_test_search_path(path: impl Into<OsString>) -> TestSearchPath {
    let previous = TEST_SEARCH_PATH.with(|slot| slot.borrow().clone());
    TEST_SEARCH_PATH.with(|slot| *slot.borrow_mut() = Some(path.into()));
    TestSearchPath { previous }
}

fn gate_env(spec: &GateSpec) -> BTreeMap<String, OsString> {
    let mut env = BTreeMap::new();
    for key in [
        "PATH",
        "HOME",
        "USERPROFILE",
        "TMPDIR",
        "TMP",
        "TEMP",
        "SystemRoot",
        "ComSpec",
        "PATHEXT",
        "LANG",
        "LC_ALL",
    ] {
        let value = if key == "PATH" {
            effective_search_path()
        } else {
            std::env::var_os(key)
        };
        if let Some(value) = value {
            env.insert(key.to_string(), value);
        }
    }
    for (key, value) in &spec.env {
        env.insert(key.clone(), OsString::from(value));
    }
    env
}

pub(crate) fn resolve_program(program: &str) -> Result<PathBuf, VerifyError> {
    let path = Path::new(program);
    if path.is_absolute() || program.contains('/') || program.contains('\\') {
        return Ok(path.to_path_buf());
    }
    let search_path = effective_search_path().unwrap_or_default();
    let extensions: Vec<String> = if cfg!(windows) {
        std::env::var("PATHEXT")
            .unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_string())
            .split(';')
            .map(str::to_string)
            .collect()
    } else {
        vec![String::new()]
    };
    for dir in std::env::split_paths(&search_path) {
        for extension in &extensions {
            let candidate = dir.join(format!("{program}{extension}"));
            if candidate.is_file() {
                return Ok(candidate);
            }
        }
    }
    Err(VerifyError::MissingExecutable(program.to_string()))
}

fn is_e2e_gate(spec: &GateSpec) -> bool {
    spec.criterion.to_ascii_lowercase().contains("e2e")
        || spec
            .command
            .iter()
            .any(|part| part.to_ascii_lowercase().contains("e2e"))
}

async fn run_gate_once(
    program: &Path,
    spec: &GateSpec,
    cwd: &Path,
    timeout_seconds: u64,
    attempt: u32,
    env: &BTreeMap<String, OsString>,
) -> GateAttempt {
    let mut command = Command::new(program);
    command
        .args(&spec.command[1..])
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .env_clear();
    for (key, value) in env {
        command.env(key, value);
    }
    let started = Instant::now();
    let outcome =
        tokio::time::timeout(Duration::from_secs(timeout_seconds), command.output()).await;
    let duration_ms = started.elapsed().as_millis() as u64;
    let (status, exit_code, full_output) = match outcome {
        Ok(Ok(output)) => {
            let mut body = String::from_utf8_lossy(&output.stdout).to_string();
            body.push_str(&String::from_utf8_lossy(&output.stderr));
            let status = if output.status.success() {
                "passed"
            } else {
                "failed"
            };
            (status, output.status.code(), body)
        }
        Ok(Err(error)) => ("error", None, format!("cannot start gate: {error}\n")),
        Err(_) => (
            "timeout",
            None,
            format!("gate timed out after {timeout_seconds}s\n"),
        ),
    };
    GateAttempt {
        attempt,
        status: status.to_string(),
        exit_code,
        duration_ms,
        output_sha256: sha256_hex(full_output.as_bytes()),
        output_tail: tail(&full_output, OUTPUT_TAIL_BYTES),
        timeout_seconds,
    }
}

pub async fn run_gate(worktree: &Path, spec: &GateSpec) -> Result<GateOutcome, VerifyError> {
    run_gate_with_policy(worktree, spec, false).await
}

/// Run a gate with the intent-verify retry policy. Only an intent verify passes `true`, so other
/// callers keep the single-run behaviour.
pub async fn run_gate_with_policy(
    worktree: &Path,
    spec: &GateSpec,
    retry_e2e: bool,
) -> Result<GateOutcome, VerifyError> {
    run_gate_with_cache_policy(worktree, spec, GateCache::for_worktree(worktree), retry_e2e).await
}

pub async fn run_gate_with_cache(
    worktree: &Path,
    spec: &GateSpec,
    cache: Option<GateCache>,
) -> Result<GateOutcome, VerifyError> {
    run_gate_with_cache_policy(worktree, spec, cache, false).await
}

pub async fn run_gate_with_cache_policy(
    worktree: &Path,
    spec: &GateSpec,
    cache: Option<GateCache>,
    retry_e2e: bool,
) -> Result<GateOutcome, VerifyError> {
    if spec.command.is_empty() {
        return Err(VerifyError::EmptyCommand);
    }
    // A documented generator is attested from the files it produces during verify. Only its exact
    // documented command may run: packages, a cwd or environment overrides would let an agent run
    // another command under the generator's attestation path.
    let generator_outputs = crate::job::documented_generator_outputs(worktree, &spec.command);
    let documented_generator = generator_outputs.is_some();
    if documented_generator
        && (!spec.packages.is_empty() || spec.cwd.is_some() || !spec.env.is_empty())
    {
        return Err(VerifyError::GeneratorOverride);
    }
    // Full intent verify passes the workspace test command without a caller-supplied package list.
    // Derive the independent package units from the workspace manifests and root test script so
    // the production verify path runs them in parallel while preserving sequential prerequisites.
    // A documented generator runs its exact documented command and is never split into packages.
    let derived_plan = if spec.packages.is_empty() && retry_e2e && !documented_generator {
        let plan = crate::packages::derive_package_plan(worktree, &spec.command);
        (!plan.packages.is_empty()).then_some(plan)
    } else {
        None
    };
    let derived_spec = derived_plan.as_ref().map(|plan| GateSpec {
        packages: plan.packages.clone(),
        ..spec.clone()
    });
    let spec = derived_spec.as_ref().unwrap_or(spec);
    let cwd = match spec.cwd.as_deref() {
        Some(relative) if !relative.is_empty() => resolve_inside(worktree, relative)
            .map_err(|_| VerifyError::InvalidCwd(relative.to_string()))?,
        _ => worktree.to_path_buf(),
    };
    let env = gate_env(spec);
    let cache_key = match &cache {
        Some(cache) => Some((cache, cache.key(worktree, spec, &cwd, &env)?)),
        None => None,
    };
    if let Some((cache, key)) = &cache_key
        && let Some(mut cached) = cache.lookup(key)?
    {
        cached.criterion = spec.criterion.clone();
        return Ok(cached);
    }
    let generator_precheck = if documented_generator && retry_e2e {
        generator_outputs
            .as_deref()
            .map(|paths| crate::job::check_generator_baseline(worktree, paths))
    } else {
        None
    };
    let timeout_seconds = spec.timeout_seconds.clamp(1, MAX_GATE_TIMEOUT_SECONDS);
    let retry_once = retry_e2e && is_e2e_gate(spec);
    let outcome = if derived_plan.is_some() || !spec.packages.is_empty() {
        let prerequisites = derived_plan
            .as_ref()
            .map(|plan| plan.prerequisites.as_slice())
            .unwrap_or(&[]);
        let context = crate::packages::PackageRunContext {
            worktree,
            default_cwd: &cwd,
            timeout_seconds,
            base_env: &env,
            explicit_env: &spec.env,
            max_concurrency: crate::packages::DEFAULT_MAX_CONCURRENCY,
        };
        let mut attempts: Vec<GateAttempt> = Vec::new();
        let mut total_duration = 0;
        let mut aggregate = loop {
            let started = Instant::now();
            let run =
                crate::packages::run_package_plan(prerequisites, &spec.packages, &context).await?;
            let duration = started.elapsed().as_millis() as u64;
            let aggregate =
                crate::packages::aggregate_outcome(spec, run, duration, timeout_seconds);
            let attempt_number = attempts.len() as u32 + 1;
            attempts.push(GateAttempt {
                attempt: attempt_number,
                status: aggregate.status.clone(),
                exit_code: aggregate.exit_code,
                duration_ms: aggregate.duration_ms,
                output_sha256: aggregate.output_sha256.clone(),
                output_tail: aggregate.output_tail.clone(),
                timeout_seconds,
            });
            total_duration += aggregate.duration_ms;
            let passed = aggregate.status == "passed";
            if passed || !retry_once || attempts.len() >= 2 {
                break aggregate;
            }
        };
        aggregate.duration_ms = if retry_once {
            total_duration
        } else {
            aggregate.duration_ms
        };
        aggregate.attempts = if retry_once { attempts } else { Vec::new() };
        aggregate
    } else {
        let program = resolve_program(&spec.command[0])?;
        let mut attempts = Vec::with_capacity(if retry_once { 2 } else { 1 });
        loop {
            let attempt_number = attempts.len() as u32 + 1;
            let attempt =
                run_gate_once(&program, spec, &cwd, timeout_seconds, attempt_number, &env).await;
            let passed = attempt.status == "passed";
            attempts.push(attempt);
            if passed || !retry_once || attempts.len() >= 2 {
                break;
            }
        }
        let last = attempts
            .last()
            .cloned()
            .expect("run_gate records at least one attempt");
        let duration_ms = attempts.iter().map(|attempt| attempt.duration_ms).sum();
        GateOutcome {
            criterion: spec.criterion.clone(),
            status: last.status,
            exit_code: last.exit_code,
            duration_ms,
            output_sha256: last.output_sha256,
            output_tail: last.output_tail,
            command: spec.command.clone(),
            attempts,
            timeout_seconds,
            packages: Vec::new(),
            produced_files: Vec::new(),
        }
    };
    if let Some(precheck) = generator_precheck {
        let paths = generator_outputs.as_deref().unwrap_or(&[]);
        let postcheck = if precheck.is_ok() && outcome.status == "passed" {
            crate::job::advance_generator_baseline(worktree, paths)
        } else {
            crate::job::check_generator_baseline(worktree, paths)
        };
        let failure = match (precheck, postcheck) {
            (Ok(()), Ok(())) => None,
            (Err(reason), _) | (_, Err(reason)) => Some(reason),
        };
        if let Some(reason) = failure {
            crate::job::record_generator_violation(worktree, reason.clone());
            return Err(VerifyError::GeneratorUntrusted(reason));
        }
    }
    if let Some((cache, key)) = &cache_key
        && outcome.status == "passed"
    {
        cache.store(key, &outcome)?;
    }
    Ok(outcome)
}

/// Evidence files written by the runner during this process, keyed by the file path and the hash
/// of the exact body the runner wrote. A gate command can run unsandboxed and write into the
/// repository, so evidence read from disk is accepted only when the runner itself recorded it.
fn runner_evidence_hashes() -> &'static Mutex<HashMap<PathBuf, String>> {
    static HASHES: OnceLock<Mutex<HashMap<PathBuf, String>>> = OnceLock::new();
    HASHES.get_or_init(|| Mutex::new(HashMap::new()))
}

fn evidence_path_key(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

/// Read the gate evidence the runner recorded for a job. Older evidence files without the
/// attempts or timeout fields decode with their defaults. Files the runner did not write in this
/// process are ignored, so a gate command cannot forge a mechanical-edit attestation.
pub fn recorded_gates(evidence_dir: &Path) -> Vec<GateOutcome> {
    let Ok(entries) = std::fs::read_dir(evidence_dir) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> = entries
        .filter_map(|entry| entry.ok().map(|entry| entry.path()))
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("gate-") && name.ends_with(".json"))
        })
        .collect();
    files.sort();
    let hashes = runner_evidence_hashes()
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    files
        .into_iter()
        .filter_map(|path| {
            let key = evidence_path_key(&path);
            let expected = hashes.get(&key)?;
            let body = std::fs::read_to_string(&path).ok()?;
            (sha256_hex(body.as_bytes()) == *expected).then_some(body)
        })
        .filter_map(|body| serde_json::from_str::<GateOutcome>(&body).ok())
        .collect()
}

pub async fn verify_claim(worktree: &Path, claim: &Claim) -> Result<ClaimVerdict, VerifyError> {
    match &claim.probe {
        ClaimProbe::FileLine {
            path,
            line,
            contains,
        } => {
            let blob_sha = git::blob_sha_at(worktree, path).ok();
            if let (Some(expected), Some(actual)) = (&claim.blob_sha, &blob_sha)
                && expected != actual
            {
                return Ok(verdict(
                    claim,
                    "stale",
                    blob_sha,
                    "file changed since the claim was recorded",
                ));
            }
            let body = match crate::util::resolve_inside(worktree, path)
                .and_then(std::fs::read_to_string)
            {
                Ok(body) => body,
                Err(error) => {
                    return Ok(verdict(
                        claim,
                        "stale",
                        blob_sha,
                        format!("cannot read {path}: {error}"),
                    ));
                }
            };
            let Some(text) = body.lines().nth((*line).saturating_sub(1) as usize) else {
                return Ok(verdict(claim, "stale", blob_sha, "line is out of range"));
            };
            if let Some(needle) = contains
                && !text.contains(needle)
            {
                return Ok(verdict(
                    claim,
                    "stale",
                    blob_sha,
                    format!("line {line} no longer contains {needle:?}"),
                ));
            }
            Ok(verdict(claim, "fresh", blob_sha, "file line matches"))
        }
        ClaimProbe::Symbol { path, symbol } => {
            let blob_sha = git::blob_sha_at(worktree, path).ok();
            if let (Some(expected), Some(actual)) = (&claim.blob_sha, &blob_sha)
                && expected != actual
            {
                return Ok(verdict(
                    claim,
                    "stale",
                    blob_sha,
                    "file changed since the claim was recorded",
                ));
            }
            let tree_hash = git::tree_hash_at(worktree).unwrap_or_default();
            let index = Index::build(worktree, &tree_hash)?;
            let outline = index.outline(Some(path))?;
            for entry in outline {
                if entry.symbols.iter().any(|found| &found.name == symbol) {
                    return Ok(verdict(
                        claim,
                        "fresh",
                        blob_sha,
                        format!("symbol {symbol} present in {path}"),
                    ));
                }
            }
            Ok(verdict(
                claim,
                "stale",
                blob_sha,
                format!("symbol {symbol} not found in {path}"),
            ))
        }
        ClaimProbe::Command {
            command,
            cwd,
            timeout_seconds,
        } => {
            // A claim command is a probe, not a cacheable project gate: every claim_verify call
            // must execute the command and observe its current result.
            let outcome = run_gate_with_cache(
                worktree,
                &GateSpec {
                    criterion: claim.id.clone(),
                    command: command.clone(),
                    cwd: cwd.clone(),
                    timeout_seconds: timeout_seconds.unwrap_or(DEFAULT_GATE_TIMEOUT_SECONDS),
                    input_paths: Vec::new(),
                    env: BTreeMap::new(),
                    packages: Vec::new(),
                },
                None,
            )
            .await?;
            let status = if outcome.status == "passed" {
                "fresh"
            } else {
                "stale"
            };
            Ok(verdict(
                claim,
                status,
                None,
                format!(
                    "command {} {}",
                    outcome.status,
                    outcome
                        .exit_code
                        .map(|code| format!("with exit {code}"))
                        .unwrap_or_default()
                ),
            ))
        }
    }
}

fn verdict(
    claim: &Claim,
    status: &str,
    blob_sha: Option<String>,
    detail: impl Into<String>,
) -> ClaimVerdict {
    ClaimVerdict {
        claim_id: claim.id.clone(),
        status: status.to_string(),
        blob_sha,
        detail: detail.into(),
    }
}

pub fn diff_summary(worktree: &Path, base: Option<&str>) -> Result<DiffSummary, VerifyError> {
    Ok(git::diff_summary_at(worktree, base)?)
}

pub fn evidence_dir(repo_root: &Path, job_id: &str) -> Result<PathBuf, VerifyError> {
    if !validate_job_id(job_id) {
        return Err(VerifyError::JobId(job_id.to_string()));
    }
    Ok(repo_root
        .join(crate::git::INTENTRA_DIR)
        .join("evidence")
        .join(job_id))
}

pub fn record_gate(evidence_dir: &Path, outcome: &GateOutcome) -> Result<PathBuf, VerifyError> {
    let name = format!(
        "gate-{}-{}.json",
        crate::util::slug(&outcome.criterion),
        &outcome.output_sha256[..12]
    );
    std::fs::create_dir_all(evidence_dir).map_err(|source| VerifyError::Evidence {
        path: evidence_dir.to_path_buf(),
        source,
    })?;
    let path = evidence_dir.join(name);
    let body = serde_json::to_string_pretty(outcome).expect("evidence serializes");
    std::fs::write(&path, &body).map_err(|source| VerifyError::Evidence {
        path: path.clone(),
        source,
    })?;
    runner_evidence_hashes()
        .lock()
        .unwrap_or_else(|error| error.into_inner())
        .insert(evidence_path_key(&path), sha256_hex(body.as_bytes()));
    Ok(path)
}

pub fn record_claim(evidence_dir: &Path, verdict: &ClaimVerdict) -> Result<PathBuf, VerifyError> {
    let name = format!("claim-{}.json", crate::util::slug(&verdict.claim_id));
    write_json(evidence_dir, &name, verdict)
}

fn write_json<T: Serialize>(dir: &Path, name: &str, value: &T) -> Result<PathBuf, VerifyError> {
    std::fs::create_dir_all(dir).map_err(|source| VerifyError::Evidence {
        path: dir.to_path_buf(),
        source,
    })?;
    let path = dir.join(name);
    let body = serde_json::to_string_pretty(value).expect("evidence serializes");
    std::fs::write(&path, body).map_err(|source| VerifyError::Evidence {
        path: path.clone(),
        source,
    })?;
    Ok(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn git_repo(dir: &Path) -> git::Repo {
        crate::git::tests_support::init_repo(dir)
    }

    fn shell(script: &str) -> Vec<String> {
        if cfg!(windows) {
            vec!["cmd".to_string(), "/C".to_string(), script.to_string()]
        } else {
            vec!["sh".to_string(), "-c".to_string(), script.to_string()]
        }
    }

    #[tokio::test]
    async fn gate_outcomes_capture_exit_and_tail() {
        let dir = tempfile::tempdir().unwrap();
        let repo = git_repo(dir.path());
        let passed = run_gate(
            &repo.root,
            &GateSpec {
                criterion: "unit".to_string(),
                command: shell("echo ok"),
                cwd: None,
                timeout_seconds: 30,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap();
        assert_eq!(passed.status, "passed");
        assert_eq!(passed.exit_code, Some(0));
        assert!(passed.output_tail.contains("ok"));
        let failed = run_gate(
            &repo.root,
            &GateSpec {
                criterion: "unit".to_string(),
                command: shell("exit 3"),
                cwd: None,
                timeout_seconds: 30,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap();
        assert_eq!(failed.status, "failed");
        assert_eq!(failed.exit_code, Some(3));
    }

    #[tokio::test]
    async fn gate_output_is_hashed_whole_and_reported_as_a_four_kilobyte_tail() {
        let dir = tempfile::tempdir().unwrap();
        let script = if cfg!(windows) {
            "echo START-OUTPUT&for /L %i in (1,1,600) do @echo 0123456789&echo END-OUTPUT"
        } else {
            "echo START-OUTPUT; i=0; while [ $i -lt 600 ]; do echo 0123456789; i=$((i+1)); done; echo END-OUTPUT"
        };
        let command = shell(script);
        let expected = std::process::Command::new(&command[0])
            .args(&command[1..])
            .output()
            .unwrap();
        let mut full = String::from_utf8_lossy(&expected.stdout).to_string();
        full.push_str(&String::from_utf8_lossy(&expected.stderr));
        let outcome = run_gate(
            dir.path(),
            &GateSpec {
                criterion: "big".to_string(),
                command,
                cwd: None,
                timeout_seconds: 30,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap();
        assert_eq!(outcome.output_sha256, sha256_hex(full.as_bytes()));
        assert!(outcome.output_tail.len() <= OUTPUT_TAIL_BYTES + 4);
        assert!(outcome.output_tail.starts_with('…'));
        assert!(!outcome.output_tail.contains("START-OUTPUT"));
        assert!(outcome.output_tail.trim_end().ends_with("END-OUTPUT"));
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn gate_timeouts_are_reported() {
        let dir = tempfile::tempdir().unwrap();
        let outcome = run_gate(
            dir.path(),
            &GateSpec {
                criterion: "slow".to_string(),
                command: vec!["sh".to_string(), "-c".to_string(), "sleep 5".to_string()],
                cwd: None,
                timeout_seconds: 1,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap();
        assert_eq!(outcome.status, "timeout");
    }

    #[tokio::test]
    async fn gate_cwd_cannot_escape_the_worktree() {
        let dir = tempfile::tempdir().unwrap();
        let error = run_gate(
            dir.path(),
            &GateSpec {
                criterion: "escape".to_string(),
                command: vec!["true".to_string()],
                cwd: Some("../".to_string()),
                timeout_seconds: 5,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap_err();
        assert!(matches!(error, VerifyError::InvalidCwd(_)));
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn claim_command_probes_execute_on_every_verify_in_a_runner_worktree() {
        let dir = tempfile::tempdir().unwrap();
        let repo = git_repo(dir.path());
        let worktree = repo.root.join(".intentra").join("worktrees").join("job-1");
        std::fs::create_dir_all(&worktree).unwrap();
        let markers = tempfile::tempdir().unwrap();
        let log = markers.path().join("claim-runs.log");
        let claim = Claim {
            id: "c-command".to_string(),
            probe: ClaimProbe::Command {
                command: shell(&format!("printf 'run\\n' >> '{}'", log.display())),
                cwd: None,
                timeout_seconds: Some(10),
            },
            blob_sha: None,
        };
        for _ in 0..2 {
            let verdict = verify_claim(&worktree, &claim).await.unwrap();
            assert_eq!(verdict.status, "fresh", "{}", verdict.detail);
        }
        assert_eq!(
            std::fs::read_to_string(&log).unwrap().lines().count(),
            2,
            "claim command probes must execute on every verify_claim call, not reuse the gate cache"
        );
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn symlink_input_target_change_reruns_a_cached_gate() {
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().unwrap();
        let worktree = dir
            .path()
            .join("repo")
            .join(".intentra")
            .join("worktrees")
            .join("job-1");
        std::fs::create_dir_all(&worktree).unwrap();
        std::fs::write(worktree.join("real.txt"), "one\n").unwrap();
        symlink("real.txt", worktree.join("alias.txt")).unwrap();
        let markers = tempfile::tempdir().unwrap();
        let log = markers.path().join("runs.log");
        let spec = GateSpec {
            criterion: "symlink-gate".to_string(),
            command: shell(&format!("printf 'run\\n' >> '{}'", log.display())),
            cwd: None,
            timeout_seconds: 30,
            input_paths: vec!["alias.txt".to_string()],
            env: BTreeMap::new(),
            packages: Vec::new(),
        };
        let cache = crate::cache::GateCache::new(dir.path().join("cache"));
        let first = run_gate_with_cache(&worktree, &spec, Some(cache.clone()))
            .await
            .unwrap();
        assert_eq!(first.status, "passed");
        let second = run_gate_with_cache(&worktree, &spec, Some(cache.clone()))
            .await
            .unwrap();
        assert_eq!(second.status, "passed");
        assert_eq!(
            std::fs::read_to_string(&log).unwrap().lines().count(),
            1,
            "an unchanged linked target must reuse the cached gate result"
        );
        std::fs::write(worktree.join("real.txt"), "two\n").unwrap();
        let third = run_gate_with_cache(&worktree, &spec, Some(cache))
            .await
            .unwrap();
        assert_eq!(third.status, "passed");
        assert_eq!(
            std::fs::read_to_string(&log).unwrap().lines().count(),
            2,
            "changing the linked file must rerun the gate"
        );
    }

    #[tokio::test]
    async fn claims_verify_file_line_symbol_and_commands() {
        let dir = tempfile::tempdir().unwrap();
        let repo = git_repo(dir.path());
        std::fs::write(
            repo.root.join("lib.ts"),
            "export function present() {}\nconst marker = 42;\n",
        )
        .unwrap();
        crate::git::tests_support::run(&repo.root, &["add", "."]);
        crate::git::tests_support::run(&repo.root, &["commit", "-q", "-m", "add lib"]);
        let line_claim = Claim {
            id: "c1".to_string(),
            probe: ClaimProbe::FileLine {
                path: "lib.ts".to_string(),
                line: 2,
                contains: Some("marker".to_string()),
            },
            blob_sha: None,
        };
        assert_eq!(
            verify_claim(&repo.root, &line_claim).await.unwrap().status,
            "fresh"
        );
        let symbol_claim = Claim {
            id: "c2".to_string(),
            probe: ClaimProbe::Symbol {
                path: "lib.ts".to_string(),
                symbol: "present".to_string(),
            },
            blob_sha: None,
        };
        assert_eq!(
            verify_claim(&repo.root, &symbol_claim)
                .await
                .unwrap()
                .status,
            "fresh"
        );
        let command_claim = Claim {
            id: "c3".to_string(),
            probe: ClaimProbe::Command {
                command: shell("exit 0"),
                cwd: None,
                timeout_seconds: Some(10),
            },
            blob_sha: None,
        };
        assert_eq!(
            verify_claim(&repo.root, &command_claim)
                .await
                .unwrap()
                .status,
            "fresh"
        );
        let stale = Claim {
            id: "c4".to_string(),
            probe: ClaimProbe::FileLine {
                path: "lib.ts".to_string(),
                line: 2,
                contains: Some("absent".to_string()),
            },
            blob_sha: None,
        };
        assert_eq!(
            verify_claim(&repo.root, &stale).await.unwrap().status,
            "stale"
        );
    }

    #[tokio::test]
    async fn changed_files_make_a_recorded_blob_sha_stale() {
        let dir = tempfile::tempdir().unwrap();
        let repo = git_repo(dir.path());
        std::fs::write(repo.root.join("a.txt"), "one\n").unwrap();
        let claim = Claim {
            id: "c1".to_string(),
            probe: ClaimProbe::FileLine {
                path: "a.txt".to_string(),
                line: 1,
                contains: None,
            },
            blob_sha: Some(git::blob_sha_at(&repo.root, "a.txt").unwrap()),
        };
        assert_eq!(
            verify_claim(&repo.root, &claim).await.unwrap().status,
            "fresh"
        );
        std::fs::write(repo.root.join("a.txt"), "two\n").unwrap();
        assert_eq!(
            verify_claim(&repo.root, &claim).await.unwrap().status,
            "stale"
        );
    }

    #[tokio::test]
    #[cfg(unix)]
    async fn e2e_retry_is_opt_in_for_intent_verify() {
        let dir = tempfile::tempdir().unwrap();
        let count = dir.path().join("count");
        let spec = GateSpec {
            criterion: "e2e".to_string(),
            command: shell(&format!(
                r#"count=0; [ -f '{0}' ] && count=$(cat '{0}'); count=$((count+1)); printf '%s' "$count" > '{0}'; [ "$count" -eq 1 ] && exit 1; exit 0"#,
                count.display()
            )),
            cwd: None,
            timeout_seconds: 30,
            input_paths: Vec::new(),
            env: BTreeMap::new(),
            packages: Vec::new(),
        };
        let single = run_gate(dir.path(), &spec).await.unwrap();
        assert_eq!(single.status, "failed");
        assert_eq!(single.attempts.len(), 1);
        assert_eq!(std::fs::read_to_string(&count).unwrap(), "1");

        std::fs::remove_file(&count).unwrap();
        let retried = run_gate_with_policy(dir.path(), &spec, true).await.unwrap();
        assert_eq!(retried.status, "passed");
        assert_eq!(retried.attempts.len(), 2);
        assert_eq!(retried.attempts[0].status, "failed");
        assert_eq!(retried.attempts[1].status, "passed");
        assert_eq!(std::fs::read_to_string(&count).unwrap(), "2");
    }

    #[tokio::test]
    async fn gate_evidence_lands_under_the_job_directory() {
        let dir = tempfile::tempdir().unwrap();
        let outcome = run_gate(
            dir.path(),
            &GateSpec {
                criterion: "unit tests".to_string(),
                command: shell("echo hi"),
                cwd: None,
                timeout_seconds: 10,
                input_paths: Vec::new(),
                env: BTreeMap::new(),
                packages: Vec::new(),
            },
        )
        .await
        .unwrap();
        let evidence = evidence_dir(dir.path(), "job-1").unwrap();
        let path = record_gate(&evidence, &outcome).unwrap();
        assert!(path.starts_with(evidence_dir(dir.path(), "job-1").unwrap()));
        assert!(
            std::fs::read_to_string(path)
                .unwrap()
                .contains("\"status\": \"passed\"")
        );
    }
}
