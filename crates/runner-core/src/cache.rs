use std::collections::BTreeMap;
use std::ffi::{OsStr, OsString};
use std::fs::File;
use std::io::Read;
use std::path::{Component, Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::git::INTENTRA_DIR;
use crate::util::{random_token, strip_verbatim};
use crate::verify::{GateOutcome, GateSpec};

pub const GATE_CACHE_DIR: &str = "gate-cache";
const CACHE_KEY_VERSION: &str = "intentra-gate-cache-v1";
const SKIPPED_ENTRIES: &[&str] = &[".git", ".intentra", "node_modules", ".pnpm-store"];

#[derive(Debug, thiserror::Error)]
pub enum CacheError {
    #[error("cannot resolve worktree {path}: {source}")]
    Worktree {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("gate working directory {cwd} is outside the worktree {worktree}")]
    CwdOutside { cwd: PathBuf, worktree: PathBuf },
    #[error("invalid gate input path {input:?}: it escapes the worktree")]
    InvalidInputPath { input: String },
    #[error("cannot hash worktree path {path}: {source}")]
    HashIo {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("cannot create gate cache directory {path}: {source}")]
    CreateDir {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("cannot read gate cache entry {path}: {source}")]
    Read {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("cannot decode gate cache entry {path}: {source}")]
    Decode {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
    #[error("cannot write gate cache entry {path}: {source}")]
    Write {
        path: PathBuf,
        #[source]
        source: std::io::Error,
    },
    #[error("cannot encode gate cache entry {path}: {source}")]
    Encode {
        path: PathBuf,
        #[source]
        source: serde_json::Error,
    },
}

/// The gate result cache. Entries are JSON files keyed by the gate input hash, command, working
/// directory and environment. The cache lives outside every worktree, in the repository metadata
/// directory that git excludes, and persists until an entry is replaced or removed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GateCache {
    dir: PathBuf,
}

impl GateCache {
    pub fn new(dir: impl Into<PathBuf>) -> Self {
        GateCache { dir: dir.into() }
    }

    pub fn for_repo(repo_root: &Path) -> Self {
        Self::new(repo_root.join(INTENTRA_DIR).join(GATE_CACHE_DIR))
    }

    /// The default cache of a job worktree. The worktree layout is
    /// `<repo>/.intentra/worktrees/<job>`, so the cache sits in `<repo>/.intentra/gate-cache`:
    /// outside the worktree and excluded from commits by the repository's `.intentra/` ignore rule.
    pub fn for_worktree(worktree: &Path) -> Option<Self> {
        let resolved = worktree
            .canonicalize()
            .map(strip_verbatim)
            .unwrap_or_else(|_| worktree.to_path_buf());
        let worktrees = resolved.parent()?;
        if worktrees.file_name()? != "worktrees" {
            return None;
        }
        let metadata = worktrees.parent()?;
        if metadata.file_name()? != INTENTRA_DIR {
            return None;
        }
        let repo = metadata.parent()?;
        let cache = Self::for_repo(repo);
        if cache.dir.starts_with(&resolved) {
            return None;
        }
        Some(cache)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    /// Compute the stable cache key of a gate run. The key covers the hash of files in the
    /// declared input paths (or the whole worktree when no input paths are declared), the command,
    /// the worktree-relative working directory and the exact environment passed to the command.
    pub fn key(
        &self,
        worktree: &Path,
        spec: &GateSpec,
        cwd: &Path,
        env: &BTreeMap<String, OsString>,
    ) -> Result<String, CacheError> {
        let root = worktree
            .canonicalize()
            .map(strip_verbatim)
            .map_err(|source| CacheError::Worktree {
                path: worktree.to_path_buf(),
                source,
            })?;
        let resolved_cwd = cwd
            .canonicalize()
            .map(strip_verbatim)
            .unwrap_or_else(|_| cwd.to_path_buf());
        let relative_cwd =
            resolved_cwd
                .strip_prefix(&root)
                .map_err(|_| CacheError::CwdOutside {
                    cwd: resolved_cwd.clone(),
                    worktree: root.clone(),
                })?;
        let cwd_text = relative_slash(&root, &root.join(relative_cwd));

        let mut hasher = Sha256::new();
        hash_field(&mut hasher, "version", CACHE_KEY_VERSION.as_bytes());
        for part in &spec.command {
            hash_field(&mut hasher, "command", part.as_bytes());
        }
        hash_field(&mut hasher, "cwd", cwd_text.as_bytes());
        for (key, value) in env {
            hash_field(&mut hasher, "env-key", key.as_bytes());
            hash_field(&mut hasher, "env-value", os_bytes(value));
        }
        for package in &spec.packages {
            hash_field(&mut hasher, "package-name", package.name.as_bytes());
            for part in &package.command {
                hash_field(&mut hasher, "package-command", part.as_bytes());
            }
            if let Some(cwd) = &package.cwd {
                hash_field(&mut hasher, "package-cwd", cwd.as_bytes());
            }
            for (key, value) in &package.env {
                hash_field(&mut hasher, "package-env-key", key.as_bytes());
                hash_field(&mut hasher, "package-env-value", value.as_bytes());
            }
        }
        let inputs = if spec.input_paths.is_empty() {
            hash_tree(&root)?
        } else {
            hash_input_paths(&root, &spec.input_paths)?
        };
        hash_field(&mut hasher, "inputs", inputs.as_bytes());
        Ok(hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect())
    }

    pub fn lookup(&self, key: &str) -> Result<Option<GateOutcome>, CacheError> {
        let path = self.entry_path(key);
        let body = match std::fs::read_to_string(&path) {
            Ok(body) => body,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(source) => return Err(CacheError::Read { path, source }),
        };
        let outcome: GateOutcome =
            serde_json::from_str(&body).map_err(|source| CacheError::Decode {
                path: path.clone(),
                source,
            })?;
        if outcome.status != "passed" {
            return Ok(None);
        }
        Ok(Some(outcome))
    }

    pub fn store(&self, key: &str, outcome: &GateOutcome) -> Result<(), CacheError> {
        if outcome.status != "passed" {
            return Ok(());
        }
        std::fs::create_dir_all(&self.dir).map_err(|source| CacheError::CreateDir {
            path: self.dir.clone(),
            source,
        })?;
        let path = self.entry_path(key);
        let body = serde_json::to_string_pretty(outcome).map_err(|source| CacheError::Encode {
            path: path.clone(),
            source,
        })?;
        let temporary = self.dir.join(format!(".{key}.{}.tmp", random_token()));
        std::fs::write(&temporary, body).map_err(|source| CacheError::Write {
            path: temporary.clone(),
            source,
        })?;
        if let Err(error) = std::fs::rename(&temporary, &path) {
            if path.exists() {
                let _ = std::fs::remove_file(&path);
                if std::fs::rename(&temporary, &path).is_ok() {
                    return Ok(());
                }
            }
            let _ = std::fs::remove_file(&temporary);
            return Err(CacheError::Write {
                path,
                source: error,
            });
        }
        Ok(())
    }

    fn entry_path(&self, key: &str) -> PathBuf {
        self.dir.join(format!("{key}.json"))
    }
}

fn os_bytes(value: &OsStr) -> &[u8] {
    value.as_encoded_bytes()
}

fn hash_field(hasher: &mut Sha256, tag: &str, bytes: &[u8]) {
    hasher.update((tag.len() as u64).to_be_bytes());
    hasher.update(tag.as_bytes());
    hasher.update((bytes.len() as u64).to_be_bytes());
    hasher.update(bytes);
}

fn hash_tree(root: &Path) -> Result<String, CacheError> {
    let mut hasher = Sha256::new();
    let mut active_dirs = Vec::new();
    hash_directory(root, root, &mut hasher, &mut active_dirs)?;
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn hash_input_paths(root: &Path, inputs: &[String]) -> Result<String, CacheError> {
    let mut paths: Vec<(String, PathBuf)> = Vec::with_capacity(inputs.len());
    for input in inputs {
        let path = resolve_input_path(root, input)?;
        let relative = relative_slash(root, &path);
        paths.push((relative, path));
    }
    paths.sort_by(|left, right| left.0.cmp(&right.0));
    paths.dedup_by(|left, right| left.0 == right.0);

    let mut hasher = Sha256::new();
    let mut active_dirs = Vec::new();
    for (relative, path) in paths {
        match std::fs::symlink_metadata(&path) {
            Ok(metadata) if metadata.file_type().is_symlink() => {
                hash_field(&mut hasher, "input-symlink", relative.as_bytes());
                hash_symlink(root, &path, &mut hasher, &mut active_dirs)?;
            }
            Ok(metadata) if metadata.is_dir() => {
                hash_field(&mut hasher, "input-dir", relative.as_bytes());
                hash_directory(root, &path, &mut hasher, &mut active_dirs)?;
            }
            Ok(metadata) if metadata.is_file() => {
                hash_field(&mut hasher, "input-file", relative.as_bytes());
                hash_file(&path, metadata.len(), &mut hasher)?;
            }
            Ok(_) => hash_field(&mut hasher, "input-other", relative.as_bytes()),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                hash_field(&mut hasher, "input-missing", relative.as_bytes());
            }
            Err(source) => {
                return Err(CacheError::HashIo { path, source });
            }
        }
    }
    Ok(hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect())
}

fn resolve_input_path(root: &Path, input: &str) -> Result<PathBuf, CacheError> {
    let candidate = Path::new(input);
    let relative = if candidate.is_absolute() {
        candidate
            .strip_prefix(root)
            .map_err(|_| CacheError::InvalidInputPath {
                input: input.to_string(),
            })?
    } else {
        candidate
    };
    let invalid = || CacheError::InvalidInputPath {
        input: input.to_string(),
    };
    let mut lexical = root.to_path_buf();
    let mut resolved = root.to_path_buf();
    let mut missing = false;
    for component in relative.components() {
        match component {
            Component::CurDir => {}
            Component::Normal(part) => {
                lexical.push(part);
                if missing {
                    continue;
                }
                resolved.push(part);
                let metadata = match std::fs::symlink_metadata(&resolved) {
                    Ok(metadata) => metadata,
                    Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                        missing = true;
                        continue;
                    }
                    Err(source) => {
                        return Err(CacheError::HashIo {
                            path: resolved,
                            source,
                        });
                    }
                };
                if metadata.file_type().is_symlink() {
                    let target = match std::fs::canonicalize(&resolved).map(strip_verbatim) {
                        Ok(target) => target,
                        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                            return Err(invalid());
                        }
                        Err(source) => {
                            return Err(CacheError::HashIo {
                                path: resolved,
                                source,
                            });
                        }
                    };
                    if !target.starts_with(root) {
                        return Err(invalid());
                    }
                    resolved = target;
                }
            }
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(invalid());
            }
        }
    }
    Ok(lexical)
}

fn hash_directory(
    root: &Path,
    dir: &Path,
    hasher: &mut Sha256,
    active_dirs: &mut Vec<PathBuf>,
) -> Result<(), CacheError> {
    let canonical = std::fs::canonicalize(dir)
        .map(strip_verbatim)
        .map_err(|source| CacheError::HashIo {
            path: dir.to_path_buf(),
            source,
        })?;
    if active_dirs.iter().any(|seen| seen == &canonical) {
        hash_field(
            hasher,
            "directory-cycle",
            relative_slash(root, dir).as_bytes(),
        );
        return Ok(());
    }
    active_dirs.push(canonical);
    let result = hash_directory_entries(root, dir, hasher, active_dirs);
    active_dirs.pop();
    result
}

fn hash_directory_entries(
    root: &Path,
    dir: &Path,
    hasher: &mut Sha256,
    active_dirs: &mut Vec<PathBuf>,
) -> Result<(), CacheError> {
    let mut entries = std::fs::read_dir(dir)
        .map_err(|source| CacheError::HashIo {
            path: dir.to_path_buf(),
            source,
        })?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|source| CacheError::HashIo {
            path: dir.to_path_buf(),
            source,
        })?;
    entries.sort_by_key(|entry| entry.file_name());

    for entry in entries {
        let name = entry.file_name();
        if name
            .to_str()
            .is_some_and(|name| SKIPPED_ENTRIES.contains(&name))
        {
            continue;
        }
        let path = entry.path();
        let relative = relative_slash(root, &path);
        let metadata = std::fs::symlink_metadata(&path).map_err(|source| CacheError::HashIo {
            path: path.clone(),
            source,
        })?;
        if metadata.file_type().is_symlink() {
            hash_field(hasher, "symlink", relative.as_bytes());
            hash_symlink(root, &path, hasher, active_dirs)?;
        } else if metadata.is_dir() {
            hash_field(hasher, "dir", relative.as_bytes());
            hash_directory(root, &path, hasher, active_dirs)?;
        } else if metadata.is_file() {
            hash_field(hasher, "file", relative.as_bytes());
            hash_file(&path, metadata.len(), hasher)?;
        } else {
            hash_field(hasher, "other", relative.as_bytes());
        }
    }
    Ok(())
}

fn hash_symlink(
    root: &Path,
    path: &Path,
    hasher: &mut Sha256,
    active_dirs: &mut Vec<PathBuf>,
) -> Result<(), CacheError> {
    let target = std::fs::read_link(path).map_err(|source| CacheError::HashIo {
        path: path.to_path_buf(),
        source,
    })?;
    hash_field(hasher, "target", target.to_string_lossy().as_bytes());
    match std::fs::canonicalize(path) {
        Ok(resolved) => {
            let resolved = strip_verbatim(resolved);
            if !resolved.starts_with(root) {
                return Err(CacheError::InvalidInputPath {
                    input: relative_slash(root, path),
                });
            }
            let target_relative = relative_slash(root, &resolved);
            hash_field(hasher, "resolved-target", target_relative.as_bytes());
            let metadata = std::fs::metadata(&resolved).map_err(|source| CacheError::HashIo {
                path: path.to_path_buf(),
                source,
            })?;
            if metadata.is_dir() {
                hash_field(hasher, "resolved-dir", target_relative.as_bytes());
                hash_directory(root, &resolved, hasher, active_dirs)?;
            } else if metadata.is_file() {
                hash_field(hasher, "resolved-file", target_relative.as_bytes());
                hash_file(&resolved, metadata.len(), hasher)?;
            } else {
                hash_field(hasher, "resolved-other", target_relative.as_bytes());
            }
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            hash_field(hasher, "resolved-missing", b"");
        }
        Err(source) => {
            return Err(CacheError::HashIo {
                path: path.to_path_buf(),
                source,
            });
        }
    }
    Ok(())
}

fn hash_file(path: &Path, length: u64, hasher: &mut Sha256) -> Result<(), CacheError> {
    hasher.update(length.to_be_bytes());
    let mut file = File::open(path).map_err(|source| CacheError::HashIo {
        path: path.to_path_buf(),
        source,
    })?;
    let mut buffer = [0u8; 64 * 1024];
    loop {
        let read = file
            .read(&mut buffer)
            .map_err(|source| CacheError::HashIo {
                path: path.to_path_buf(),
                source,
            })?;
        if read == 0 {
            return Ok(());
        }
        hasher.update(&buffer[..read]);
    }
}

fn relative_slash(root: &Path, path: &Path) -> String {
    let relative = path.strip_prefix(root).unwrap_or(path);
    let mut parts = Vec::new();
    for component in relative.components() {
        match component {
            Component::CurDir => {}
            Component::Normal(part) => parts.push(part.to_string_lossy().into_owned()),
            other => parts.push(other.as_os_str().to_string_lossy().into_owned()),
        }
    }
    if parts.is_empty() {
        ".".to_string()
    } else {
        parts.join("/")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(command: &[&str], inputs: &[&str], env: &[(&str, &str)]) -> GateSpec {
        GateSpec {
            criterion: "gate".to_string(),
            command: command.iter().map(|part| part.to_string()).collect(),
            cwd: None,
            timeout_seconds: 30,
            input_paths: inputs.iter().map(|path| path.to_string()).collect(),
            env: env
                .iter()
                .map(|(key, value)| (key.to_string(), value.to_string()))
                .collect(),
            packages: Vec::new(),
        }
    }

    #[test]
    fn key_changes_with_inputs_command_cwd_and_environment() {
        let dir = tempfile::tempdir().unwrap();
        let cache = GateCache::new(dir.path().join("cache"));
        let worktree = dir.path().join(".intentra").join("worktrees").join("job-1");
        std::fs::create_dir_all(worktree.join("src")).unwrap();
        std::fs::create_dir_all(worktree.join("docs")).unwrap();
        std::fs::write(worktree.join("src/lib.rs"), "one\n").unwrap();
        std::fs::write(worktree.join("docs/readme.md"), "docs\n").unwrap();
        let env = BTreeMap::new();
        let base = cache
            .key(
                &worktree,
                &spec(&["tool", "a"], &["src"], &[]),
                &worktree,
                &env,
            )
            .unwrap();
        assert_eq!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree,
                    &env
                )
                .unwrap(),
            "the key must be stable"
        );
        assert_ne!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree.join("docs"),
                    &env,
                )
                .unwrap(),
            "a working directory change must change the key"
        );
        assert_ne!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "b"], &["src"], &[]),
                    &worktree,
                    &env,
                )
                .unwrap(),
            "a command change must change the key"
        );
        let mut changed_env = BTreeMap::new();
        changed_env.insert("FLAG".to_string(), OsString::from("one"));
        assert_ne!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree,
                    &changed_env,
                )
                .unwrap(),
            "an environment change must change the key"
        );
        assert_eq!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree,
                    &env
                )
                .unwrap()
        );
        std::fs::write(worktree.join("docs/readme.md"), "changed\n").unwrap();
        assert_eq!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree,
                    &env
                )
                .unwrap(),
            "a change outside the declared input paths must keep the key"
        );
        std::fs::write(worktree.join("src/lib.rs"), "two\n").unwrap();
        assert_ne!(
            base,
            cache
                .key(
                    &worktree,
                    &spec(&["tool", "a"], &["src"], &[]),
                    &worktree,
                    &env
                )
                .unwrap(),
            "a change inside a declared input path must change the key"
        );
        let whole_before = cache
            .key(&worktree, &spec(&["tool", "a"], &[], &[]), &worktree, &env)
            .unwrap();
        std::fs::write(worktree.join("docs/readme.md"), "changed again\n").unwrap();
        assert_ne!(
            whole_before,
            cache
                .key(&worktree, &spec(&["tool", "a"], &[], &[]), &worktree, &env)
                .unwrap(),
            "a gate with no input paths must follow any tree change"
        );
    }

    #[test]
    #[cfg(unix)]
    fn symlink_input_key_hashes_target_contents_and_rejects_escape() {
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().unwrap();
        let cache = GateCache::new(dir.path().join("cache"));
        let worktree = dir.path().join(".intentra").join("worktrees").join("job-1");
        std::fs::create_dir_all(&worktree).unwrap();
        std::fs::write(worktree.join("real.txt"), "one\n").unwrap();
        symlink("real.txt", worktree.join("alias.txt")).unwrap();
        let env = BTreeMap::new();
        let before = cache
            .key(
                &worktree,
                &spec(&["tool"], &["alias.txt"], &[]),
                &worktree,
                &env,
            )
            .unwrap();
        std::fs::write(worktree.join("real.txt"), "two\n").unwrap();
        let after = cache
            .key(
                &worktree,
                &spec(&["tool"], &["alias.txt"], &[]),
                &worktree,
                &env,
            )
            .unwrap();
        assert_ne!(
            before, after,
            "changing the linked file must change the cache key"
        );

        let outside = dir.path().join("outside.txt");
        std::fs::write(&outside, "secret\n").unwrap();
        symlink(&outside, worktree.join("escape.txt")).unwrap();
        let error = cache
            .key(
                &worktree,
                &spec(&["tool"], &["escape.txt"], &[]),
                &worktree,
                &env,
            )
            .unwrap_err();
        assert!(matches!(error, CacheError::InvalidInputPath { .. }));
    }

    #[test]
    #[cfg(unix)]
    fn rejects_input_paths_through_escaping_directory_symlinks_and_broken_links() {
        use std::os::unix::fs::symlink;

        let dir = tempfile::tempdir().unwrap();
        let cache = GateCache::new(dir.path().join("cache"));
        let worktree = dir.path().join(".intentra").join("worktrees").join("job-1");
        std::fs::create_dir_all(&worktree).unwrap();
        let outside = dir.path().join("outside");
        std::fs::create_dir_all(outside.join("dir")).unwrap();
        std::fs::write(outside.join("file.txt"), "secret\n").unwrap();
        std::fs::write(outside.join("dir/nested.txt"), "secret\n").unwrap();
        symlink(&outside, worktree.join("link")).unwrap();
        let env = BTreeMap::new();
        for input in ["link/file.txt", "link/dir", "link"] {
            let error = cache
                .key(&worktree, &spec(&["tool"], &[input], &[]), &worktree, &env)
                .unwrap_err();
            assert!(
                matches!(error, CacheError::InvalidInputPath { .. }),
                "input {input} escaped the worktree: {error:?}"
            );
        }

        symlink(outside.join("missing"), worktree.join("broken")).unwrap();
        for input in ["broken", "broken/child"] {
            let error = cache
                .key(&worktree, &spec(&["tool"], &[input], &[]), &worktree, &env)
                .unwrap_err();
            assert!(
                matches!(error, CacheError::InvalidInputPath { .. }),
                "broken escaping link {input} must be rejected: {error:?}"
            );
        }

        std::fs::create_dir_all(worktree.join("real")).unwrap();
        std::fs::write(worktree.join("real/file.txt"), "one\n").unwrap();
        symlink("real", worktree.join("inside")).unwrap();
        let before = cache
            .key(
                &worktree,
                &spec(&["tool"], &["inside/file.txt"], &[]),
                &worktree,
                &env,
            )
            .unwrap();
        std::fs::write(worktree.join("real/file.txt"), "two\n").unwrap();
        let after = cache
            .key(
                &worktree,
                &spec(&["tool"], &["inside/file.txt"], &[]),
                &worktree,
                &env,
            )
            .unwrap();
        assert_ne!(
            before, after,
            "an in-worktree directory symlink must hash its resolved target contents"
        );
    }

    #[test]
    fn entries_persist_store_passes_and_ignore_failures() {
        let dir = tempfile::tempdir().unwrap();
        let cache = GateCache::new(dir.path().join("cache"));
        let outcome = GateOutcome {
            criterion: "unit".to_string(),
            status: "passed".to_string(),
            exit_code: Some(0),
            duration_ms: 5,
            output_sha256: "abc".to_string(),
            output_tail: "ok".to_string(),
            command: vec!["tool".to_string()],
            attempts: Vec::new(),
            timeout_seconds: 30,
            packages: Vec::new(),
            produced_files: Vec::new(),
        };
        assert_eq!(cache.lookup("key").unwrap(), None);
        cache.store("key", &outcome).unwrap();
        let reopened = GateCache::new(dir.path().join("cache"));
        assert_eq!(reopened.lookup("key").unwrap(), Some(outcome.clone()));
        let failed = GateOutcome {
            status: "failed".to_string(),
            ..outcome
        };
        cache.store("failed-key", &failed).unwrap();
        assert_eq!(cache.lookup("failed-key").unwrap(), None);
    }
}
