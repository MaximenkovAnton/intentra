use std::ffi::OsString;
use std::path::{Component, Path, PathBuf};
use std::process::Stdio;
use std::time::Duration;

use tokio::process::Command;

use crate::git::INTENTRA_DIR;
use crate::util::{sha256_hex, strip_verbatim, tail};

pub const PNPM_LOCKFILE: &str = "pnpm-lock.yaml";
pub const SHARED_STORE_DIR: &str = "pnpm-store";
const READY_DIR: &str = ".intentra-ready";
const OUTPUT_TAIL_BYTES: usize = 2048;
const INSTALL_TIMEOUT_SECONDS: u64 = 900;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("cannot create the shared pnpm store {path}: {source}")]
    Io {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("cannot run pnpm at {program}: {source}")]
    Spawn {
        program: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("pnpm {mode} install in {cwd} timed out after {timeout_seconds}s")]
    Timeout {
        mode: &'static str,
        cwd: PathBuf,
        timeout_seconds: u64,
    },
    #[error("pnpm {mode} install in {cwd} failed ({status}): {detail}")]
    InstallFailed {
        mode: &'static str,
        cwd: PathBuf,
        status: String,
        detail: String,
    },
    #[error(
        "the shared pnpm store {store} is missing package data for {lockfile}: {detail}; refresh the shared store online from the lockfile and retry"
    )]
    MissingPackage {
        store: PathBuf,
        lockfile: PathBuf,
        detail: String,
    },
    #[error("the pnpm store {store} must stay outside the worktree {worktree}")]
    StoreInsideWorktree { store: PathBuf, worktree: PathBuf },
    #[error(
        "the pnpm store {store} must stay outside the committed repository paths of {repo_root}"
    )]
    StoreInCommittedPath { store: PathBuf, repo_root: PathBuf },
    #[error(
        "pnpm created {path} inside the worktree; the shared store must stay outside the worktree and out of the commit"
    )]
    StoreInWorktree { path: PathBuf },
    #[error("{path} is a symlink; node_modules must be a real directory installed by pnpm")]
    SymlinkedNodeModules { path: PathBuf },
}

/// A shared pnpm store located outside every job worktree. The store is populated online from a
/// repository lockfile before jobs start; each worktree then installs node_modules from it with
/// `pnpm install --offline --frozen-lockfile`.
#[derive(Debug, Clone)]
pub struct PnpmStore {
    store_dir: PathBuf,
    path_env: Option<OsString>,
    timeout_seconds: u64,
}

impl PnpmStore {
    pub fn new(store_dir: impl Into<PathBuf>) -> Self {
        PnpmStore {
            store_dir: store_dir.into(),
            path_env: None,
            timeout_seconds: INSTALL_TIMEOUT_SECONDS,
        }
    }

    /// The default shared store for a repository: under the runner metadata directory, outside
    /// the worktrees and excluded from git status, diffs and commits.
    pub fn for_repo(repo_root: &Path) -> Self {
        Self::new(default_store_dir(repo_root))
    }

    /// Override the PATH used to resolve the pnpm executable.
    pub fn with_path_env(mut self, path: impl Into<OsString>) -> Self {
        self.path_env = Some(path.into());
        self
    }

    /// Populate the shared store from the repository lockfile with an online locked install.
    pub async fn populate(&self, repo_root: &Path) -> Result<(), StoreError> {
        self.validate_repo_location(repo_root)?;
        let lockfile = repo_root.join(PNPM_LOCKFILE);
        if !lockfile.is_file() {
            return Ok(());
        }
        self.ensure_store_dir()?;
        self.run_install(repo_root, false).await?;
        self.write_ready_marker(repo_root)?;
        Ok(())
    }

    /// Populate the shared store once for the current repository lockfile. A matching ready marker
    /// skips the online install; a changed lockfile refreshes the store before jobs start.
    pub async fn ensure_populated(&self, repo_root: &Path) -> Result<(), StoreError> {
        self.validate_repo_location(repo_root)?;
        let lockfile = repo_root.join(PNPM_LOCKFILE);
        if !lockfile.is_file() {
            return Ok(());
        }
        if self.ready_marker(repo_root)?.is_file() {
            return Ok(());
        }
        self.populate(repo_root).await
    }

    /// Prepare a worktree's node_modules from the shared store with an offline locked install.
    pub async fn prepare_worktree(&self, worktree: &Path) -> Result<(), StoreError> {
        ensure_outside_worktree(&self.store_dir, worktree)?;
        let lockfile = worktree.join(PNPM_LOCKFILE);
        if !lockfile.is_file() {
            return Ok(());
        }
        if !self.store_dir.is_dir() {
            return Err(StoreError::MissingPackage {
                store: self.store_dir.clone(),
                lockfile,
                detail: format!(
                    "shared store {} does not exist or was not populated",
                    self.store_dir.display()
                ),
            });
        }
        check_worktree_install(worktree)?;
        self.run_install(worktree, true).await?;
        check_worktree_install(worktree)?;
        Ok(())
    }

    fn validate_repo_location(&self, repo_root: &Path) -> Result<(), StoreError> {
        let root = resolve_path(repo_root);
        let store = resolve_path(&self.store_dir);
        if store.starts_with(&root) && !store.starts_with(root.join(INTENTRA_DIR)) {
            return Err(StoreError::StoreInCommittedPath {
                store,
                repo_root: root,
            });
        }
        Ok(())
    }

    fn ensure_store_dir(&self) -> Result<(), StoreError> {
        std::fs::create_dir_all(&self.store_dir).map_err(|source| StoreError::Io {
            path: self.store_dir.clone(),
            source,
        })
    }

    fn ready_marker(&self, repo_root: &Path) -> Result<PathBuf, StoreError> {
        let lockfile = repo_root.join(PNPM_LOCKFILE);
        let bytes = std::fs::read(&lockfile).map_err(|source| StoreError::Io {
            path: lockfile,
            source,
        })?;
        Ok(self.store_dir.join(READY_DIR).join(sha256_hex(&bytes)))
    }

    fn write_ready_marker(&self, repo_root: &Path) -> Result<(), StoreError> {
        let marker = self.ready_marker(repo_root)?;
        let parent = marker.parent().unwrap_or(&self.store_dir).to_path_buf();
        std::fs::create_dir_all(&parent).map_err(|source| StoreError::Io {
            path: parent,
            source,
        })?;
        std::fs::write(&marker, repo_root.display().to_string()).map_err(|source| StoreError::Io {
            path: marker,
            source,
        })
    }

    async fn run_install(&self, cwd: &Path, offline: bool) -> Result<(), StoreError> {
        let mode = if offline { "offline" } else { "online" };
        let mut args = vec![OsString::from("install")];
        if offline {
            args.push(OsString::from("--offline"));
        }
        args.push(OsString::from("--frozen-lockfile"));
        args.push(OsString::from("--store-dir"));
        args.push(self.store_dir.as_os_str().to_os_string());
        let mut command = Command::new("pnpm");
        command
            .args(&args)
            .current_dir(cwd)
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true)
            .env_clear();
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
            if let Some(value) = std::env::var_os(key) {
                command.env(key, value);
            }
        }
        if let Some(path) = &self.path_env {
            command.env("PATH", path);
        }
        command.env("npm_config_store_dir", &self.store_dir);
        let outcome =
            tokio::time::timeout(Duration::from_secs(self.timeout_seconds), command.output()).await;
        let output = match outcome {
            Ok(Ok(output)) => output,
            Ok(Err(source)) => {
                return Err(StoreError::Spawn {
                    program: PathBuf::from("pnpm"),
                    source,
                });
            }
            Err(_) => {
                return Err(StoreError::Timeout {
                    mode,
                    cwd: cwd.to_path_buf(),
                    timeout_seconds: self.timeout_seconds,
                });
            }
        };
        if output.status.success() {
            return Ok(());
        }
        let mut combined = String::from_utf8_lossy(&output.stdout).to_string();
        combined.push_str(&String::from_utf8_lossy(&output.stderr));
        let detail = tail(combined.trim(), OUTPUT_TAIL_BYTES);
        if offline && is_missing_package(&combined) {
            return Err(StoreError::MissingPackage {
                store: self.store_dir.clone(),
                lockfile: cwd.join(PNPM_LOCKFILE),
                detail,
            });
        }
        Err(StoreError::InstallFailed {
            mode,
            cwd: cwd.to_path_buf(),
            status: output
                .status
                .code()
                .map(|code| code.to_string())
                .unwrap_or_else(|| output.status.to_string()),
            detail,
        })
    }
}

pub fn default_store_dir(repo_root: &Path) -> PathBuf {
    repo_root.join(INTENTRA_DIR).join(SHARED_STORE_DIR)
}

fn ensure_outside_worktree(store: &Path, worktree: &Path) -> Result<(), StoreError> {
    let store = resolve_path(store);
    let worktree = resolve_path(worktree);
    if store == worktree || store.starts_with(&worktree) {
        return Err(StoreError::StoreInsideWorktree { store, worktree });
    }
    Ok(())
}

fn check_worktree_install(worktree: &Path) -> Result<(), StoreError> {
    let local_store = worktree.join(".pnpm-store");
    if std::fs::symlink_metadata(&local_store).is_ok() {
        return Err(StoreError::StoreInWorktree { path: local_store });
    }
    let node_modules = worktree.join("node_modules");
    if let Ok(metadata) = std::fs::symlink_metadata(&node_modules)
        && metadata.file_type().is_symlink()
    {
        return Err(StoreError::SymlinkedNodeModules { path: node_modules });
    }
    Ok(())
}

fn resolve_path(path: &Path) -> PathBuf {
    let absolute = if path.is_absolute() {
        path.to_path_buf()
    } else {
        std::env::current_dir().unwrap_or_default().join(path)
    };
    let mut existing = absolute.as_path();
    let mut suffix = Vec::new();
    loop {
        if let Ok(canonical) = existing.canonicalize() {
            let mut resolved = strip_verbatim(canonical);
            for part in suffix.iter().rev() {
                resolved.push(part);
            }
            return strip_verbatim(normalize_lexical(&resolved));
        }
        match (existing.file_name(), existing.parent()) {
            (Some(name), Some(parent)) => {
                suffix.push(name.to_os_string());
                existing = parent;
            }
            _ => break,
        }
    }
    strip_verbatim(normalize_lexical(&absolute))
}

fn normalize_lexical(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            other => normalized.push(other.as_os_str()),
        }
    }
    normalized
}

fn is_missing_package(output: &str) -> bool {
    let lower = output.to_ascii_lowercase();
    [
        "err_pnpm_no_offline_tarball",
        "err_pnpm_no_offline_metadata",
        "err_pnpm_package_not_found",
        "err_pnpm_missing",
        "missing package",
        "not found in the store",
        "not in the store",
        "cannot find package",
        "offline store",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}
