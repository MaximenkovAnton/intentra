use std::collections::{BTreeMap, HashSet};
use std::ffi::OsString;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncReadExt;
use tokio::process::Command;

use crate::util::{random_token, resolve_inside, sha256_hex, slug, tail};
use crate::verify::{GateOutcome, GateSpec, MAX_GATE_TIMEOUT_SECONDS, OUTPUT_TAIL_BYTES};

const ISO_MICROS: &[time::format_description::FormatItem<'static>] = time::macros::format_description!(
    "[year]-[month]-[day]T[hour]:[minute]:[second].[subsecond digits:6]Z"
);

fn now_iso_precise() -> String {
    time::OffsetDateTime::now_utc()
        .format(ISO_MICROS)
        .unwrap_or_else(|_| "1970-01-01T00:00:00.000000Z".to_string())
}

/// Upper bound on test packages that run at the same time. Independent packages still finish
/// concurrently up to this limit, while the port and database allocator space stays bounded.
pub const DEFAULT_MAX_CONCURRENCY: usize = 4;

/// Time allowed for stdout/stderr readers to finish after the direct child exits or is killed.
/// Background descendants that keep inherited pipes open must not block the package gate.
const PIPE_DRAIN_GRACE: Duration = Duration::from_millis(500);

#[derive(Debug, thiserror::Error)]
pub enum PackageError {
    #[error("test package name must not be empty")]
    EmptyName,
    #[error("duplicate test package name {0}")]
    DuplicateName(String),
    #[error("test package {0} has no command")]
    EmptyCommand(String),
    #[error("invalid test package working directory {cwd} for {package}: it escapes the worktree")]
    InvalidCwd { package: String, cwd: String },
    #[error("test package {package} cannot resolve its command: {reason}")]
    Command { package: String, reason: String },
    #[error("cannot allocate an isolated port: {0}")]
    Port(#[source] std::io::Error),
    #[error("cannot allocate an isolated database name for test package {0}")]
    Database(String),
    #[error("cannot create test package directory {path}: {source}")]
    CreateDir {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TestPackage {
    pub name: String,
    pub command: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cwd: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub env: BTreeMap<String, String>,
}

/// Derived package units for a workspace test command plus the root test script prerequisites
/// that must finish before those units run.
#[derive(Debug, Clone, Default)]
pub struct PackagePlan {
    pub prerequisites: Vec<TestPackage>,
    pub packages: Vec<TestPackage>,
}

#[derive(Debug, Default)]
pub struct PackageRun {
    pub packages: Vec<PackageOutcome>,
    setup_output: String,
    setup_failure: Option<SetupOutcome>,
}

#[derive(Debug)]
struct SetupOutcome {
    status: String,
    exit_code: Option<i32>,
    output: String,
}

#[derive(Debug)]
struct CommandResult {
    status: String,
    exit_code: Option<i32>,
    output: String,
    duration_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PackageOutcome {
    pub name: String,
    pub status: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    pub started_at: String,
    pub finished_at: String,
    pub output_sha256: String,
    pub output_tail: String,
    pub command: Vec<String>,
    pub port: u16,
    pub database: String,
    pub data_dir: String,
}

#[derive(Default)]
struct Reservations {
    ports: HashSet<u16>,
    databases: HashSet<String>,
}

fn reservations() -> &'static Mutex<Reservations> {
    static RESERVATIONS: OnceLock<Mutex<Reservations>> = OnceLock::new();
    RESERVATIONS.get_or_init(|| Mutex::new(Reservations::default()))
}

struct PortReservation {
    port: u16,
}

impl Drop for PortReservation {
    fn drop(&mut self) {
        let mut registry = reservations()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        registry.ports.remove(&self.port);
    }
}

struct DatabaseReservation {
    name: String,
}

impl Drop for DatabaseReservation {
    fn drop(&mut self) {
        let mut registry = reservations()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        registry.databases.remove(&self.name);
    }
}

struct PackageReservation {
    _ports: Vec<PortReservation>,
    _database: DatabaseReservation,
}

struct PreparedPackage {
    name: String,
    command: Vec<String>,
    program: PathBuf,
    cwd: PathBuf,
    env: BTreeMap<String, OsString>,
    port: u16,
    database_name: String,
    data_dir: PathBuf,
    _reservation: PackageReservation,
}

struct PreparedSetup {
    command: Vec<String>,
    program: PathBuf,
    cwd: PathBuf,
    env: BTreeMap<String, OsString>,
}

struct CleanupDir {
    path: PathBuf,
}

impl Drop for CleanupDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

fn validate_packages(packages: &[TestPackage]) -> Result<(), PackageError> {
    let mut seen = HashSet::new();
    for package in packages {
        let name = package.name.trim();
        if name.is_empty() {
            return Err(PackageError::EmptyName);
        }
        if !seen.insert(name.to_string()) {
            return Err(PackageError::DuplicateName(package.name.clone()));
        }
        if package.command.is_empty() || package.command[0].trim().is_empty() {
            return Err(PackageError::EmptyCommand(package.name.clone()));
        }
    }
    Ok(())
}

fn reserve_port() -> Result<PortReservation, PackageError> {
    for _ in 0..64 {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(PackageError::Port)?;
        let port = listener.local_addr().map_err(PackageError::Port)?.port();
        let mut registry = reservations()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let inserted = registry.ports.insert(port);
        drop(registry);
        drop(listener);
        if inserted {
            return Ok(PortReservation { port });
        }
    }
    Err(PackageError::Port(std::io::Error::new(
        std::io::ErrorKind::AddrInUse,
        "could not find an unused loopback port",
    )))
}

fn reserve_database(package: &str) -> Result<DatabaseReservation, PackageError> {
    for _ in 0..64 {
        let candidate = database_name(package);
        let mut registry = reservations()
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        if registry.databases.insert(candidate.clone()) {
            return Ok(DatabaseReservation { name: candidate });
        }
    }
    Err(PackageError::Database(package.to_string()))
}

fn safe_folder(name: &str) -> String {
    let folder = slug(name);
    if folder.is_empty() {
        "package".to_string()
    } else {
        folder
    }
}

fn database_name(name: &str) -> String {
    let base = slug(name).replace('-', "_");
    let base: String = base.chars().take(32).collect();
    let base = if base.is_empty() {
        "package".to_string()
    } else {
        base
    };
    let token = random_token();
    format!("intentra_test_{base}_{}", &token[..12])
}

fn prepare_packages(
    worktree: &Path,
    packages: &[TestPackage],
    default_cwd: &Path,
    base_env: &BTreeMap<String, OsString>,
    explicit_env: &BTreeMap<String, String>,
    root: &Path,
) -> Result<Vec<PreparedPackage>, PackageError> {
    let mut prepared = Vec::with_capacity(packages.len());
    for (index, package) in packages.iter().enumerate() {
        let cwd = match package.cwd.as_deref() {
            Some(relative) if !relative.is_empty() => {
                resolve_inside(worktree, relative).map_err(|_| PackageError::InvalidCwd {
                    package: package.name.clone(),
                    cwd: relative.to_string(),
                })?
            }
            _ => default_cwd.to_path_buf(),
        };
        let program = crate::verify::resolve_program(&package.command[0]).map_err(|error| {
            PackageError::Command {
                package: package.name.clone(),
                reason: error.to_string(),
            }
        })?;
        let port_reservation = reserve_port()?;
        let database_reservation = reserve_database(&package.name)?;
        let port = port_reservation.port;
        let database_name = database_reservation.name.clone();
        let data_dir = root.join(format!("{index}-{}", safe_folder(&package.name)));
        std::fs::create_dir_all(&data_dir).map_err(|source| PackageError::CreateDir {
            path: data_dir.clone(),
            source,
        })?;
        let mut env = base_env.clone();
        let data_dir_text = data_dir.to_string_lossy().into_owned();
        // Ports and temporary directories are isolated per package. Database connection
        // variables are deliberately not injected: no database server is started for a package,
        // so database-gated tests must skip exactly as they do in the sequential gate. Explicit
        // gate and package environment values always win over runner defaults.
        let isolation_env = [
            ("PORT", port.to_string()),
            ("TEST_PORT", port.to_string()),
            ("INTENTRA_PACKAGE", package.name.clone()),
            ("INTENTRA_PACKAGE_INDEX", index.to_string()),
            ("INTENTRA_PACKAGE_DATA_DIR", data_dir_text.clone()),
            ("TMPDIR", data_dir_text.clone()),
            ("TMP", data_dir_text.clone()),
            ("TEMP", data_dir_text),
        ];
        for (key, value) in isolation_env {
            if !explicit_env.contains_key(key) {
                env.insert(key.to_string(), OsString::from(value));
            }
        }
        for (key, value) in &package.env {
            env.insert(key.clone(), OsString::from(value));
        }
        prepared.push(PreparedPackage {
            name: package.name.clone(),
            command: package.command.clone(),
            program,
            cwd,
            env,
            port,
            database_name,
            data_dir,
            _reservation: PackageReservation {
                _ports: vec![port_reservation],
                _database: database_reservation,
            },
        });
    }
    Ok(prepared)
}

async fn read_pipe<R: tokio::io::AsyncRead + Unpin>(pipe: Option<R>, buffer: Arc<Mutex<Vec<u8>>>) {
    let Some(mut pipe) = pipe else {
        return;
    };
    let mut chunk = [0u8; 8192];
    loop {
        match pipe.read(&mut chunk).await {
            Ok(0) | Err(_) => break,
            Ok(read) => {
                let mut guard = buffer
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                guard.extend_from_slice(&chunk[..read]);
            }
        }
    }
}

#[cfg(unix)]
fn kill_process_group(process_id: Option<u32>) {
    unsafe extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }
    let Some(pid) = process_id.and_then(|pid| i32::try_from(pid).ok()) else {
        return;
    };
    if pid <= 0 {
        return;
    }
    // SAFETY: the child runs in its own process group (process_group(0)), so a negative pid
    // signals only that group. The return value is ignored because the group may already be gone.
    unsafe {
        let _ = kill(-pid, 9);
    }
}

#[cfg(not(unix))]
fn kill_process_group(_process_id: Option<u32>) {}

async fn finish_pipe_tasks(
    stdout_task: tokio::task::JoinHandle<()>,
    stderr_task: tokio::task::JoinHandle<()>,
    stdout_buffer: &Arc<Mutex<Vec<u8>>>,
    stderr_buffer: &Arc<Mutex<Vec<u8>>>,
    grace: Duration,
) -> Vec<u8> {
    let stdout_abort = stdout_task.abort_handle();
    let stderr_abort = stderr_task.abort_handle();
    let wait = async {
        let _ = stdout_task.await;
        let _ = stderr_task.await;
    };
    if tokio::time::timeout(grace, wait).await.is_err() {
        stdout_abort.abort();
        stderr_abort.abort();
    }
    let stdout = stdout_buffer
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    let stderr = stderr_buffer
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    let mut bytes = stdout;
    bytes.extend(stderr);
    bytes
}

async fn abort_pipe_tasks(
    stdout_task: tokio::task::JoinHandle<()>,
    stderr_task: tokio::task::JoinHandle<()>,
) {
    stdout_task.abort();
    stderr_task.abort();
    let _ = tokio::join!(stdout_task, stderr_task);
}

async fn run_bounded_command(
    program: &Path,
    args: &[String],
    cwd: &Path,
    env: &BTreeMap<String, OsString>,
    timeout_seconds: u64,
    label: &str,
) -> CommandResult {
    let started = Instant::now();
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .env_clear();
    #[cfg(unix)]
    command.process_group(0);
    for (key, value) in env {
        command.env(key, value);
    }
    let (status, exit_code, output) = match command.spawn() {
        Err(error) => (
            "error".to_string(),
            None,
            format!("cannot start {label}: {error}\n"),
        ),
        Ok(mut child) => {
            let process_id = child.id();
            let stdout = child.stdout.take();
            let stderr = child.stderr.take();
            let stdout_buffer = Arc::new(Mutex::new(Vec::new()));
            let stderr_buffer = Arc::new(Mutex::new(Vec::new()));
            let stdout_task = tokio::spawn(read_pipe(stdout, Arc::clone(&stdout_buffer)));
            let stderr_task = tokio::spawn(read_pipe(stderr, Arc::clone(&stderr_buffer)));
            let waited =
                tokio::time::timeout(Duration::from_secs(timeout_seconds), child.wait()).await;
            match waited {
                Ok(Ok(exit)) => {
                    kill_process_group(process_id);
                    let bytes = finish_pipe_tasks(
                        stdout_task,
                        stderr_task,
                        &stdout_buffer,
                        &stderr_buffer,
                        PIPE_DRAIN_GRACE,
                    )
                    .await;
                    let body = String::from_utf8_lossy(&bytes).to_string();
                    if exit.success() {
                        ("passed".to_string(), exit.code(), body)
                    } else {
                        ("failed".to_string(), exit.code(), body)
                    }
                }
                Ok(Err(error)) => {
                    kill_process_group(process_id);
                    let _ = child.kill().await;
                    abort_pipe_tasks(stdout_task, stderr_task).await;
                    (
                        "error".to_string(),
                        None,
                        format!("cannot run {label}: {error}\n"),
                    )
                }
                Err(_) => {
                    kill_process_group(process_id);
                    let _ = child.kill().await;
                    let _ = tokio::time::timeout(Duration::from_secs(1), child.wait()).await;
                    abort_pipe_tasks(stdout_task, stderr_task).await;
                    (
                        "timeout".to_string(),
                        None,
                        format!("{label} timed out after {timeout_seconds}s\n"),
                    )
                }
            }
        }
    };
    CommandResult {
        status,
        exit_code,
        output,
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

async fn run_package(package: PreparedPackage, timeout_seconds: u64) -> PackageOutcome {
    let started_at = now_iso_precise();
    let result = run_bounded_command(
        &package.program,
        &package.command[1..],
        &package.cwd,
        &package.env,
        timeout_seconds,
        "test package",
    )
    .await;
    let finished_at = now_iso_precise();
    PackageOutcome {
        name: package.name,
        status: result.status,
        exit_code: result.exit_code,
        duration_ms: result.duration_ms,
        started_at,
        finished_at,
        output_sha256: sha256_hex(result.output.as_bytes()),
        output_tail: tail(&result.output, OUTPUT_TAIL_BYTES),
        command: package.command,
        port: package.port,
        database: package.database_name,
        data_dir: package.data_dir.to_string_lossy().into_owned(),
    }
}

fn prepare_setup(
    worktree: &Path,
    prerequisite: &TestPackage,
    default_cwd: &Path,
    base_env: &BTreeMap<String, OsString>,
) -> Result<PreparedSetup, PackageError> {
    let cwd = match prerequisite.cwd.as_deref() {
        Some(relative) if !relative.is_empty() => {
            resolve_inside(worktree, relative).map_err(|_| PackageError::InvalidCwd {
                package: prerequisite.name.clone(),
                cwd: relative.to_string(),
            })?
        }
        _ => default_cwd.to_path_buf(),
    };
    let program = crate::verify::resolve_program(&prerequisite.command[0]).map_err(|error| {
        PackageError::Command {
            package: prerequisite.name.clone(),
            reason: error.to_string(),
        }
    })?;
    let mut env = base_env.clone();
    for (key, value) in &prerequisite.env {
        env.insert(key.clone(), OsString::from(value));
    }
    Ok(PreparedSetup {
        command: prerequisite.command.clone(),
        program,
        cwd,
        env,
    })
}

pub struct PackageRunContext<'a> {
    pub worktree: &'a Path,
    pub default_cwd: &'a Path,
    pub timeout_seconds: u64,
    pub base_env: &'a BTreeMap<String, OsString>,
    pub explicit_env: &'a BTreeMap<String, String>,
    pub max_concurrency: usize,
}

/// Run the root test script prerequisites first, then independent test packages concurrently up
/// to `max_concurrency`. Every package receives a unique loopback port, database name, and
/// temporary directory. The returned outcomes stay in declaration order regardless of completion
/// order.
pub async fn run_package_plan(
    prerequisites: &[TestPackage],
    packages: &[TestPackage],
    context: &PackageRunContext<'_>,
) -> Result<PackageRun, PackageError> {
    if packages.is_empty() {
        return Ok(PackageRun::default());
    }
    validate_packages(packages)?;
    validate_packages(prerequisites)?;
    let timeout_seconds = context.timeout_seconds.clamp(1, MAX_GATE_TIMEOUT_SECONDS);
    let mut setup_output = String::new();
    let mut setup_failure = None;
    for prerequisite in prerequisites {
        let prepared = prepare_setup(
            context.worktree,
            prerequisite,
            context.default_cwd,
            context.base_env,
        )?;
        let result = run_bounded_command(
            &prepared.program,
            &prepared.command[1..],
            &prepared.cwd,
            &prepared.env,
            timeout_seconds,
            "test prerequisite",
        )
        .await;
        if result.status == "passed" {
            setup_output.push_str(&result.output);
            if !setup_output.is_empty() && !setup_output.ends_with('\n') {
                setup_output.push('\n');
            }
        } else {
            setup_failure = Some(SetupOutcome {
                status: result.status,
                exit_code: result.exit_code,
                output: result.output,
            });
            break;
        }
    }
    if setup_failure.is_some() {
        return Ok(PackageRun {
            packages: Vec::new(),
            setup_output,
            setup_failure,
        });
    }
    let root = std::env::temp_dir().join(format!("intentra-test-packages-{}", random_token()));
    std::fs::create_dir_all(&root).map_err(|source| PackageError::CreateDir {
        path: root.clone(),
        source,
    })?;
    let _cleanup = CleanupDir { path: root.clone() };
    let prepared = prepare_packages(
        context.worktree,
        packages,
        context.default_cwd,
        context.base_env,
        context.explicit_env,
        &root,
    )?;
    let limit = context.max_concurrency.max(1).min(prepared.len());
    let mut outcomes: Vec<(usize, PackageOutcome)> =
        futures_util::stream::iter(prepared.into_iter().enumerate())
            .map(|(index, package)| async move {
                let outcome = run_package(package, timeout_seconds).await;
                (index, outcome)
            })
            .buffer_unordered(limit)
            .collect()
            .await;
    outcomes.sort_by_key(|(index, _)| *index);
    Ok(PackageRun {
        packages: outcomes.into_iter().map(|(_, outcome)| outcome).collect(),
        setup_output,
        setup_failure: None,
    })
}

fn executable_stem(program: &str) -> String {
    let name = Path::new(program)
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or(program)
        .to_ascii_lowercase();
    for suffix in [".cmd", ".exe", ".bat"] {
        if let Some(stem) = name.strip_suffix(suffix) {
            return stem.to_string();
        }
    }
    name
}

fn is_pnpm_workspace_test(args: &[String]) -> bool {
    let mut saw_test = false;
    for arg in args {
        if matches!(arg.as_str(), "--filter" | "-F" | "--dir" | "-C")
            || arg.starts_with("--filter=")
            || arg.starts_with("--dir=")
        {
            return false;
        }
        if arg == "test" {
            saw_test = true;
        }
    }
    saw_test
}

fn is_cargo_workspace_test(args: &[String]) -> bool {
    let mut saw_test = false;
    for arg in args {
        if matches!(arg.as_str(), "-p" | "--package") || arg.starts_with("--package=") {
            return false;
        }
        if arg == "test" {
            saw_test = true;
        }
    }
    saw_test
}

fn wildcard_match(pattern: &str, text: &str) -> bool {
    let pattern: Vec<char> = pattern.chars().collect();
    let text: Vec<char> = text.chars().collect();
    let mut p = 0usize;
    let mut t = 0usize;
    let mut star: Option<usize> = None;
    let mut star_text = 0usize;
    while t < text.len() {
        if p < pattern.len() && (pattern[p] == '?' || pattern[p] == text[t]) {
            p += 1;
            t += 1;
        } else if p < pattern.len() && pattern[p] == '*' {
            star = Some(p);
            star_text = t;
            p += 1;
        } else if let Some(position) = star {
            p = position + 1;
            star_text += 1;
            t = star_text;
        } else {
            return false;
        }
    }
    while p < pattern.len() && pattern[p] == '*' {
        p += 1;
    }
    p == pattern.len()
}

fn expand_workspace_pattern(worktree: &Path, pattern: &str) -> Vec<String> {
    let segments: Vec<&str> = pattern
        .split('/')
        .filter(|segment| !segment.is_empty() && *segment != ".")
        .collect();
    let mut current = vec![String::new()];
    for segment in segments {
        let mut next = Vec::new();
        for base in current {
            if segment.contains('*') || segment.contains('?') {
                let directory = if base.is_empty() {
                    worktree.to_path_buf()
                } else {
                    worktree.join(&base)
                };
                let Ok(entries) = std::fs::read_dir(&directory) else {
                    continue;
                };
                let mut names: Vec<String> = entries
                    .filter_map(|entry| entry.ok())
                    .filter(|entry| entry.file_type().map(|kind| kind.is_dir()).unwrap_or(false))
                    .filter_map(|entry| entry.file_name().into_string().ok())
                    .filter(|name| !name.starts_with('.') && wildcard_match(segment, name))
                    .collect();
                names.sort();
                for name in names {
                    next.push(if base.is_empty() {
                        name
                    } else {
                        format!("{base}/{name}")
                    });
                }
            } else {
                let candidate = if base.is_empty() {
                    (*segment).to_string()
                } else {
                    format!("{base}/{segment}")
                };
                if worktree.join(&candidate).is_dir() {
                    next.push(candidate);
                }
            }
        }
        current = next;
        if current.is_empty() {
            break;
        }
    }
    current
}

fn expand_workspace_dirs(worktree: &Path, patterns: &[String]) -> Vec<String> {
    let mut dirs = Vec::new();
    let mut seen = HashSet::new();
    for pattern in patterns {
        let normalized = pattern
            .trim()
            .trim_matches(['"', '\''])
            .trim_start_matches("./")
            .trim_end_matches('/');
        if normalized.is_empty() || normalized.starts_with('!') {
            continue;
        }
        for directory in expand_workspace_pattern(worktree, normalized) {
            if seen.insert(directory.clone()) {
                dirs.push(directory);
            }
        }
    }
    dirs
}

fn pnpm_workspace_patterns(worktree: &Path) -> Vec<String> {
    let Ok(body) = std::fs::read_to_string(worktree.join("pnpm-workspace.yaml")) else {
        return Vec::new();
    };
    let mut patterns = Vec::new();
    let mut in_packages = false;
    for line in body.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let indent = line.len() - line.trim_start().len();
        if indent == 0 {
            in_packages = trimmed == "packages:" || trimmed.starts_with("packages:");
            continue;
        }
        if !in_packages {
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix('-') {
            let value = rest.trim().trim_matches(['"', '\'']);
            if !value.is_empty() && !value.starts_with('!') {
                patterns.push(value.to_string());
            }
        }
    }
    patterns
}

fn pnpm_workspace_packages(worktree: &Path, program: &str) -> Vec<TestPackage> {
    let patterns = pnpm_workspace_patterns(worktree);
    let dirs = expand_workspace_dirs(worktree, &patterns);
    let mut packages = Vec::new();
    let mut seen = HashSet::new();
    for relative in dirs {
        let manifest = worktree.join(&relative).join("package.json");
        let Ok(body) = std::fs::read_to_string(manifest) else {
            continue;
        };
        let Ok(manifest) = serde_json::from_str::<serde_json::Value>(&body) else {
            continue;
        };
        let has_test = manifest
            .get("scripts")
            .and_then(|scripts| scripts.get("test"))
            .and_then(serde_json::Value::as_str)
            .is_some_and(|script| !script.trim().is_empty());
        if !has_test {
            continue;
        }
        let name = manifest
            .get("name")
            .and_then(serde_json::Value::as_str)
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map(str::to_string)
            .unwrap_or_else(|| relative.clone());
        if !seen.insert(name.clone()) {
            continue;
        }
        packages.push(TestPackage {
            command: vec![
                program.to_string(),
                "--filter".to_string(),
                name.clone(),
                "test".to_string(),
            ],
            name,
            cwd: None,
            env: BTreeMap::new(),
        });
    }
    packages
}

fn cargo_workspace_packages(worktree: &Path, program: &str) -> Vec<TestPackage> {
    let Ok(body) = std::fs::read_to_string(worktree.join("Cargo.toml")) else {
        return Vec::new();
    };
    let Ok(manifest) = body.parse::<toml::Value>() else {
        return Vec::new();
    };
    let mut patterns: Vec<String> = manifest
        .get("workspace")
        .and_then(|workspace| workspace.get("members"))
        .and_then(toml::Value::as_array)
        .map(|members| {
            members
                .iter()
                .filter_map(toml::Value::as_str)
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    if manifest
        .get("package")
        .and_then(|package| package.get("name"))
        .and_then(toml::Value::as_str)
        .is_some()
    {
        patterns.push(".".to_string());
    }
    let dirs = expand_workspace_dirs(worktree, &patterns);
    let mut packages = Vec::new();
    let mut seen = HashSet::new();
    for relative in dirs {
        let manifest_path = if relative.is_empty() || relative == "." {
            worktree.join("Cargo.toml")
        } else {
            worktree.join(&relative).join("Cargo.toml")
        };
        let Ok(body) = std::fs::read_to_string(manifest_path) else {
            continue;
        };
        let Ok(manifest) = body.parse::<toml::Value>() else {
            continue;
        };
        let Some(name) = manifest
            .get("package")
            .and_then(|package| package.get("name"))
            .and_then(toml::Value::as_str)
        else {
            continue;
        };
        if !seen.insert(name.to_string()) {
            continue;
        }
        packages.push(TestPackage {
            name: name.to_string(),
            command: vec![
                program.to_string(),
                "test".to_string(),
                "-p".to_string(),
                name.to_string(),
            ],
            cwd: None,
            env: BTreeMap::new(),
        });
    }
    packages
}

fn split_shell_segments(script: &str) -> Vec<String> {
    let mut segments = Vec::new();
    let mut current = String::new();
    let mut quote: Option<char> = None;
    let mut escaped = false;
    let chars: Vec<char> = script.chars().collect();
    let mut index = 0;
    while index < chars.len() {
        let ch = chars[index];
        if escaped {
            current.push(ch);
            escaped = false;
            index += 1;
            continue;
        }
        if ch == '\\' && quote != Some('\'') {
            current.push(ch);
            escaped = true;
            index += 1;
            continue;
        }
        if let Some(active) = quote {
            current.push(ch);
            if ch == active {
                quote = None;
            }
            index += 1;
            continue;
        }
        match ch {
            '\'' | '"' => {
                quote = Some(ch);
                current.push(ch);
            }
            ';' | '\n' => {
                let trimmed = current.trim();
                if !trimmed.is_empty() {
                    segments.push(trimmed.to_string());
                }
                current.clear();
            }
            '&' if chars.get(index + 1) == Some(&'&') => {
                let trimmed = current.trim();
                if !trimmed.is_empty() {
                    segments.push(trimmed.to_string());
                }
                current.clear();
                index += 1;
            }
            _ => current.push(ch),
        }
        index += 1;
    }
    let trimmed = current.trim();
    if !trimmed.is_empty() {
        segments.push(trimmed.to_string());
    }
    segments
}

fn tokenize_simple_command(segment: &str) -> Option<Vec<String>> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_token = false;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for ch in segment.chars() {
        if escaped {
            current.push(ch);
            in_token = true;
            escaped = false;
            continue;
        }
        if let Some(active) = quote {
            if ch == active {
                quote = None;
            } else if ch == '\\' && active == '"' {
                escaped = true;
            } else {
                current.push(ch);
            }
            continue;
        }
        match ch {
            '\\' => {
                escaped = true;
                in_token = true;
            }
            '\'' | '"' => {
                quote = Some(ch);
                in_token = true;
            }
            c if c.is_whitespace() => {
                if in_token {
                    tokens.push(std::mem::take(&mut current));
                    in_token = false;
                }
            }
            '|' | '&' | ';' | '<' | '>' | '(' | ')' | '`' | '$' => return None,
            _ => {
                current.push(ch);
                in_token = true;
            }
        }
    }
    if escaped || quote.is_some() {
        return None;
    }
    if in_token {
        tokens.push(current);
    }
    if tokens.is_empty() {
        None
    } else {
        Some(tokens)
    }
}

fn is_pnpm_workspace_test_tokens(tokens: &[String]) -> bool {
    tokens
        .first()
        .is_some_and(|program| executable_stem(program) == "pnpm")
        && is_pnpm_workspace_test(&tokens[1..])
}

fn pnpm_workspace_plan(worktree: &Path, program: &str) -> Option<PackagePlan> {
    let packages = pnpm_workspace_packages(worktree, program);
    if packages.is_empty() {
        return Some(PackagePlan::default());
    }
    let manifest_path = worktree.join("package.json");
    if !manifest_path.exists() {
        return Some(PackagePlan {
            prerequisites: Vec::new(),
            packages,
        });
    }
    let body = std::fs::read_to_string(&manifest_path).ok()?;
    let manifest: serde_json::Value = serde_json::from_str(&body).ok()?;
    let script = manifest
        .get("scripts")
        .and_then(|scripts| scripts.get("test"))
        .and_then(serde_json::Value::as_str)?;
    let segments = split_shell_segments(script);
    let tokened = segments
        .iter()
        .map(|segment| tokenize_simple_command(segment))
        .collect::<Option<Vec<_>>>()?;
    let test_index = tokened
        .iter()
        .rposition(|tokens| is_pnpm_workspace_test_tokens(tokens))?;
    if test_index + 1 != tokened.len() {
        return None;
    }
    let mut prerequisites = Vec::with_capacity(test_index);
    for (index, mut tokens) in tokened.into_iter().take(test_index).enumerate() {
        if tokens.is_empty() {
            return None;
        }
        if executable_stem(&tokens[0]) == "pnpm" {
            tokens[0] = program.to_string();
        }
        prerequisites.push(TestPackage {
            name: format!("prerequisite-{}", index + 1),
            command: tokens,
            cwd: None,
            env: BTreeMap::new(),
        });
    }
    Some(PackagePlan {
        prerequisites,
        packages,
    })
}

/// Derive independent package units for a full workspace test command plus the root test script
/// prerequisites that must run before them. The intent verify passes the workspace test command
/// with no package list; the runner expands it from the project manifests and root test script so
/// parallel package execution keeps the sequential result. Commands that already target one
/// package, workspaces with no testable packages, and root scripts whose prerequisites cannot be
/// split safely keep the top-level command.
pub fn derive_package_plan(worktree: &Path, command: &[String]) -> PackagePlan {
    let Some(program) = command.first() else {
        return PackagePlan::default();
    };
    let args = &command[1..];
    match executable_stem(program).as_str() {
        "pnpm" if is_pnpm_workspace_test(args) => {
            pnpm_workspace_plan(worktree, program).unwrap_or_default()
        }
        "cargo" if is_cargo_workspace_test(args) => PackagePlan {
            prerequisites: Vec::new(),
            packages: cargo_workspace_packages(worktree, program),
        },
        _ => PackagePlan::default(),
    }
}

/// Fold package outcomes into one deterministic gate result. A failed setup prerequisite fails the
/// gate before any package runs. Otherwise all packages must pass, and the first failing package
/// in declaration order supplies the exit code and output ordering, so the aggregate matches
/// running the packages sequentially.
pub fn aggregate_outcome(
    spec: &GateSpec,
    run: PackageRun,
    duration_ms: u64,
    timeout_seconds: u64,
) -> GateOutcome {
    let PackageRun {
        packages,
        setup_output,
        setup_failure,
    } = run;
    let (status, exit_code, combined, packages) = if let Some(failure) = setup_failure {
        (
            failure.status,
            failure.exit_code,
            failure.output,
            Vec::new(),
        )
    } else {
        let passed = packages.iter().all(|package| package.status == "passed");
        let status = if passed {
            "passed".to_string()
        } else {
            "failed".to_string()
        };
        let exit_code = if passed {
            Some(0)
        } else {
            packages
                .iter()
                .find(|package| package.status != "passed")
                .and_then(|package| package.exit_code)
        };
        let mut combined = String::new();
        if !setup_output.is_empty() {
            combined.push_str("== setup ==\n");
            combined.push_str(&setup_output);
            if !combined.ends_with('\n') {
                combined.push('\n');
            }
        }
        for package in &packages {
            combined.push_str("== package ");
            combined.push_str(&package.name);
            combined.push_str(" [");
            combined.push_str(&package.status);
            combined.push_str("] ==\n");
            combined.push_str(&package.output_tail);
            if !combined.ends_with('\n') {
                combined.push('\n');
            }
        }
        (status, exit_code, combined, packages)
    };
    GateOutcome {
        criterion: spec.criterion.clone(),
        status,
        exit_code,
        duration_ms,
        output_sha256: sha256_hex(combined.as_bytes()),
        output_tail: tail(&combined, OUTPUT_TAIL_BYTES),
        command: spec.command.clone(),
        attempts: Vec::new(),
        timeout_seconds,
        packages,
        produced_files: Vec::new(),
    }
}
