use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use intentra_runner_core::util;
use serde::{Deserialize, Serialize};

use super::error::CliError;

pub const SCHEMA_VERSION: u32 = 1;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CliConfig {
    pub schema_version: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub current: Option<String>,
    #[serde(default)]
    pub hosts: BTreeMap<String, HostEntry>,
}

impl CliConfig {
    pub fn empty() -> Self {
        CliConfig {
            schema_version: SCHEMA_VERSION,
            current: None,
            hosts: BTreeMap::new(),
        }
    }
}

#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostEntry {
    pub token: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expires_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub user: Option<StoredUser>,
}

impl std::fmt::Debug for HostEntry {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("HostEntry")
            .field("token", &"[redacted]")
            .field("expires_at", &self.expires_at)
            .field("user", &self.user)
            .finish()
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoredUser {
    pub id: String,
    pub email: String,
    pub name: String,
    #[serde(default)]
    pub is_admin: bool,
}

pub fn config_path() -> Result<PathBuf, CliError> {
    let home = util::home_dir_opt().ok_or_else(|| {
        CliError::Config("cannot locate the home directory: set HOME or USERPROFILE".to_string())
    })?;
    Ok(home.join(".intentra").join("cli.json"))
}

pub fn load() -> Result<Option<CliConfig>, CliError> {
    load_from(&config_path()?)
}

pub fn load_from(path: &Path) -> Result<Option<CliConfig>, CliError> {
    let raw = match std::fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => {
            return Err(CliError::Config(format!(
                "cli.json is unreadable: {error}; fix or delete {}",
                path.display()
            )));
        }
    };
    check_private(path)?;
    let config: CliConfig = serde_json::from_str(&raw).map_err(|error| {
        CliError::Config(format!(
            "cli.json is not valid JSON: {error}; fix or delete {}",
            path.display()
        ))
    })?;
    if config.schema_version != SCHEMA_VERSION {
        return Err(CliError::Config(format!(
            "cli.json has unsupported schemaVersion {}; fix or delete {}",
            config.schema_version,
            path.display()
        )));
    }
    Ok(Some(config))
}

pub fn save(config: &CliConfig) -> Result<(), CliError> {
    save_to(config, &config_path()?)
}

pub fn save_to(config: &CliConfig, path: &Path) -> Result<(), CliError> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).map_err(|error| {
            CliError::Config(format!(
                "cannot create {}: {error}; fix or delete {}",
                parent.display(),
                path.display()
            ))
        })?;
    }
    let body = serde_json::to_string(config)
        .map_err(|error| CliError::Config(format!("cannot serialize cli.json: {error}")))?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("cli.json");
    let temp = path.with_file_name(format!(".{file_name}.{}.tmp", util::random_token()));
    write_private(&temp, body.as_bytes()).map_err(|error| {
        CliError::Config(format!(
            "cannot write cli.json {}: {error}; fix or delete {}",
            temp.display(),
            path.display()
        ))
    })?;
    if let Err(error) = commit(&temp, path) {
        let _ = std::fs::remove_file(&temp);
        return Err(CliError::Config(format!(
            "cannot write cli.json {}: {error}; fix or delete {}",
            path.display(),
            path.display()
        )));
    }
    Ok(())
}

fn commit(temp: &Path, path: &Path) -> std::io::Result<()> {
    #[cfg(test)]
    if FAIL_COMMIT.swap(false, std::sync::atomic::Ordering::SeqCst) {
        return Err(std::io::Error::other("injected commit failure"));
    }
    std::fs::rename(temp, path)
}

#[cfg(test)]
static FAIL_COMMIT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(unix)]
fn check_private(path: &Path) -> Result<(), CliError> {
    use std::os::unix::fs::PermissionsExt;
    let mode = std::fs::metadata(path)
        .map_err(|error| {
            CliError::Config(format!(
                "cli.json is unreadable: {error}; fix or delete {}",
                path.display()
            ))
        })?
        .permissions()
        .mode()
        & 0o777;
    if mode != 0o600 {
        return Err(CliError::Config(format!(
            "token file {} is accessible by other users; expected mode 0600",
            path.display()
        )));
    }
    Ok(())
}

#[cfg(unix)]
fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(path)?;
    file.write_all(bytes)
}

#[cfg(windows)]
fn check_private(path: &Path) -> Result<(), CliError> {
    super::store_windows::check_private(path)
        .map_err(|message| CliError::Config(format!("token file {}: {message}", path.display())))
}

#[cfg(windows)]
fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    super::store_windows::write_private(path, bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    static SAVE_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

    fn save_guard() -> std::sync::MutexGuard<'static, ()> {
        SAVE_LOCK
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn atomic_write_keeps_the_old_file() {
        let _guard = save_guard();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("cli.json");
        save_to(&CliConfig::empty(), &path).unwrap();
        let old = std::fs::read(&path).unwrap();
        let mut config = CliConfig::empty();
        config.current = Some("https://intentra.example".to_string());
        FAIL_COMMIT.store(true, std::sync::atomic::Ordering::SeqCst);
        let error = save_to(&config, &path).expect_err("commit fails");
        assert!(matches!(error, CliError::Config(_)));
        assert_eq!(error.exit_code(), 3);
        assert!(error.message().contains("cli.json"));
        assert_eq!(std::fs::read(&path).unwrap(), old);
        assert_eq!(names(dir.path()), ["cli.json"]);
    }

    #[test]
    fn debug_redacts_the_stored_token() {
        let entry = HostEntry {
            token: "secret-token".to_string(),
            expires_at: None,
            user: None,
        };
        let debug = format!("{entry:?}");
        assert!(!debug.contains("secret-token"), "{debug}");
        assert!(debug.contains("[redacted]"), "{debug}");
    }

    #[cfg(unix)]
    #[test]
    fn the_temp_file_never_follows_a_planted_symlink() {
        use std::os::unix::fs::symlink;
        let _guard = save_guard();
        let dir = tempfile::tempdir().unwrap();
        let victim = dir.path().join("victim");
        std::fs::write(&victim, b"keep").unwrap();
        symlink(&victim, dir.path().join("cli.json.tmp")).unwrap();
        let path = dir.path().join("cli.json");
        save_to(&CliConfig::empty(), &path).unwrap();
        assert_eq!(std::fs::read(&victim).unwrap(), b"keep");
        assert!(path.exists());
        assert_eq!(
            names(dir.path()),
            ["cli.json", "cli.json.tmp", "victim"],
            "no temporary file is left behind"
        );
    }
}
