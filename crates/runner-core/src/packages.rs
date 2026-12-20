use std::collections::{BTreeMap, HashSet};
use std::ffi::OsString;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::time::{Duration, Instant};

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::util::{now_iso, random_token, resolve_inside, sha256_hex, slug, tail};
use crate::verify::{GateOutcome, GateSpec, MAX_GATE_TIMEOUT_SECONDS, OUTPUT_TAIL_BYTES};

/// Upper bound on test packages that run at the same time. Independent packages still finish
/// concurrently up to this limit, while the port and database allocator space stays bounded.
pub const DEFAULT_MAX_CONCURRENCY: usize = 4;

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

struct PreparedPackage {
    name: String,
    command: Vec<String>,
    program: PathBuf,
    cwd: PathBuf,
    env: BTreeMap<String, OsString>,
    port: u16,
    database_name: String,
    data_dir: PathBuf,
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

fn allocate_port(used: &mut HashSet<u16>) -> Result<u16, PackageError> {
    for _ in 0..64 {
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(PackageError::Port)?;
        let port = listener.local_addr().map_err(PackageError::Port)?.port();
        drop(listener);
        if used.insert(port) {
            return Ok(port);
        }
    }
    Err(PackageError::Port(std::io::Error::new(
        std::io::ErrorKind::AddrInUse,
        "could not find an unused loopback port",
    )))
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
    root: &Path,
    used_ports: &mut HashSet<u16>,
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
        let port = allocate_port(used_ports)?;
        let database_port = allocate_port(used_ports)?;
        let database_name = database_name(&package.name);
        let data_dir = root.join(format!("{index}-{}", safe_folder(&package.name)));
        std::fs::create_dir_all(&data_dir).map_err(|source| PackageError::CreateDir {
            path: data_dir.clone(),
            source,
        })?;
        let mut env = base_env.clone();
        for (key, value) in &package.env {
            env.insert(key.clone(), OsString::from(value));
        }
        let database_url =
            format!("postgres://intentra:intentra@127.0.0.1:{database_port}/{database_name}");
        let data_dir_text = data_dir.to_string_lossy().into_owned();
        let isolation_env = [
            ("PORT", port.to_string()),
            ("TEST_PORT", port.to_string()),
            ("DATABASE_URL", database_url.clone()),
            ("TEST_DATABASE_URL", database_url),
            ("TEST_DATABASE_NAME", database_name.clone()),
            ("TEST_DATABASE_DIR", data_dir_text.clone()),
            ("PGDATA", data_dir_text.clone()),
            ("INTENTRA_PACKAGE", package.name.clone()),
            ("INTENTRA_PACKAGE_INDEX", index.to_string()),
            ("TMPDIR", data_dir_text.clone()),
            ("TMP", data_dir_text.clone()),
            ("TEMP", data_dir_text),
        ];
        for (key, value) in isolation_env {
            env.insert(key.to_string(), OsString::from(value));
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
        });
    }
    Ok(prepared)
}

async fn run_package(package: PreparedPackage, timeout_seconds: u64) -> PackageOutcome {
    let started_at = now_iso();
    let started = Instant::now();
    let mut command = Command::new(&package.program);
    command
        .args(&package.command[1..])
        .current_dir(&package.cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .env_clear();
    for (key, value) in &package.env {
        command.env(key, value);
    }
    let outcome =
        tokio::time::timeout(Duration::from_secs(timeout_seconds), command.output()).await;
    let duration_ms = started.elapsed().as_millis() as u64;
    let (status, exit_code, output) = match outcome {
        Ok(Ok(output)) => {
            let mut body = String::from_utf8_lossy(&output.stdout).to_string();
            body.push_str(&String::from_utf8_lossy(&output.stderr));
            if output.status.success() {
                ("passed", Some(0), body)
            } else {
                ("failed", output.status.code(), body)
            }
        }
        Ok(Err(error)) => (
            "error",
            None,
            format!("cannot start test package: {error}\n"),
        ),
        Err(_) => (
            "timeout",
            None,
            format!("test package timed out after {timeout_seconds}s\n"),
        ),
    };
    let finished_at = now_iso();
    PackageOutcome {
        name: package.name,
        status: status.to_string(),
        exit_code,
        duration_ms,
        started_at,
        finished_at,
        output_sha256: sha256_hex(output.as_bytes()),
        output_tail: tail(&output, OUTPUT_TAIL_BYTES),
        command: package.command,
        port: package.port,
        database: package.database_name,
        data_dir: package.data_dir.to_string_lossy().into_owned(),
    }
}

/// Run independent test packages concurrently up to `max_concurrency`. Every package receives
/// unique loopback ports, a unique database URL and name, and its own temporary directory. The
/// returned outcomes stay in declaration order regardless of completion order.
pub async fn run_packages(
    worktree: &Path,
    packages: &[TestPackage],
    default_cwd: &Path,
    timeout_seconds: u64,
    base_env: &BTreeMap<String, OsString>,
    max_concurrency: usize,
) -> Result<Vec<PackageOutcome>, PackageError> {
    if packages.is_empty() {
        return Ok(Vec::new());
    }
    validate_packages(packages)?;
    let root = std::env::temp_dir().join(format!("intentra-test-packages-{}", random_token()));
    std::fs::create_dir_all(&root).map_err(|source| PackageError::CreateDir {
        path: root.clone(),
        source,
    })?;
    let _cleanup = CleanupDir { path: root.clone() };
    let mut used_ports = HashSet::new();
    let prepared = prepare_packages(
        worktree,
        packages,
        default_cwd,
        base_env,
        &root,
        &mut used_ports,
    )?;
    let limit = max_concurrency.max(1).min(prepared.len());
    let timeout_seconds = timeout_seconds.clamp(1, MAX_GATE_TIMEOUT_SECONDS);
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
    Ok(outcomes.into_iter().map(|(_, outcome)| outcome).collect())
}

/// Fold package outcomes into one deterministic gate result. All packages must pass for the gate
/// to pass, and the first failing package in declaration order supplies the exit code and output
/// ordering, so the aggregate matches running the packages sequentially.
pub fn aggregate_outcome(
    spec: &GateSpec,
    packages: Vec<PackageOutcome>,
    duration_ms: u64,
    timeout_seconds: u64,
) -> GateOutcome {
    let passed = packages.iter().all(|package| package.status == "passed");
    let status = if passed { "passed" } else { "failed" };
    let exit_code = if passed {
        Some(0)
    } else {
        packages
            .iter()
            .find(|package| package.status != "passed")
            .and_then(|package| package.exit_code)
    };
    let mut combined = String::new();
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
    GateOutcome {
        criterion: spec.criterion.clone(),
        status: status.to_string(),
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
