use std::collections::BTreeMap;
use std::future::Future;
use std::path::{Component, Path, PathBuf};
use std::pin::Pin;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::protocol::{AdapterInfo, JobResultStatus};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdapterCapabilities {
    pub sessions: bool,
    pub streaming: bool,
    pub mcp_tools: bool,
    pub approvals: bool,
    pub user_questions: bool,
    pub model_selection: bool,
    pub resume: bool,
}

impl Default for AdapterCapabilities {
    fn default() -> Self {
        AdapterCapabilities {
            sessions: false,
            streaming: false,
            mcp_tools: true,
            approvals: false,
            user_questions: false,
            model_selection: false,
            resume: false,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum AgentEvent {
    Status {
        state: String,
        at: String,
    },
    Tool {
        name: String,
        status: String,
        at: String,
    },
    Question {
        question: Value,
    },
    Usage {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        input_tokens: Option<u64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        output_tokens: Option<u64>,
        at: String,
    },
    Log {
        message: String,
        level: String,
        at: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectResult {
    pub available: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
}

impl DetectResult {
    pub fn available(version: impl Into<String>) -> Self {
        DetectResult {
            available: true,
            version: Some(version.into()),
            reason: None,
        }
    }

    pub fn unavailable(reason: impl Into<String>) -> Self {
        DetectResult {
            available: false,
            version: None,
            reason: Some(reason.into()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Permission {
    WorkspaceWrite,
    DangerFullAccess,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobLimits {
    pub timeout_seconds: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpEndpoint {
    pub socket: String,
    pub token: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JobSpec {
    pub id: String,
    pub intent_id: String,
    pub stage: String,
    pub prompt: String,
    #[serde(default)]
    pub context: Value,
    pub cwd: PathBuf,
    pub limits: JobLimits,
    pub tools: McpEndpoint,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub model: Option<String>,
    pub permission: Permission,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    /// A silent session is the runner's own helper work, such as resolving a merge conflict. The
    /// centre does not own its job id, so events and questions must stay local to the runner.
    pub interactive: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Usage {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub input_tokens: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output_tokens: Option<u64>,
    /// The structured commit message an adapter returns to the runner. It stays out of the
    /// serialized usage shape; the runner consumes it when it commits the job worktree.
    #[serde(skip)]
    pub commit_message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentResult {
    pub status: JobResultStatus,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub summary: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub findings: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub verdict: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub study: Option<Value>,
    #[serde(default)]
    pub usage: Usage,
    #[serde(default)]
    pub links: Vec<String>,
}

/// The limits of the centre's `StudyResultSchema`. A study the runner reports must parse there,
/// so the runner rejects a shape the centre would refuse instead of forwarding it.
const MAX_STUDY_SUMMARY: usize = 4096;
const MAX_STUDY_CLAIMS: usize = 200;
const MAX_STUDY_CLAIM_KEY: usize = 200;
const MAX_STUDY_STATEMENT: usize = 8000;
const MAX_STUDY_PROBE_SPEC: usize = 2000;
const MAX_STUDY_EXPECTED: usize = 2000;
const MAX_STUDY_CODE_PATH: usize = 1000;
const MAX_STUDY_CODE_SYMBOL: usize = 500;
const MAX_STUDY_BLOB_SHA: usize = 200;
const MAX_STUDY_MISSING_PATHS: usize = 500;
const MAX_STUDY_SOURCE_PATH: usize = 500;
const MAX_STUDY_REASON: usize = 2000;

/// Validates the shape and limits of a study result without touching the filesystem.
pub(crate) fn validate_study_result(value: &Value) -> Result<(), String> {
    let object = value.as_object().ok_or("study must be an object")?;
    for key in object.keys() {
        if !matches!(
            key.as_str(),
            "summary" | "claims" | "missingPaths" | "reason"
        ) {
            return Err(format!("unknown study field {key}"));
        }
    }
    study_text(object, "summary", "study.summary", MAX_STUDY_SUMMARY)?;
    let claims = object
        .get("claims")
        .and_then(Value::as_array)
        .ok_or("study.claims must be an array")?;
    if claims.len() > MAX_STUDY_CLAIMS {
        return Err(format!(
            "study.claims must hold at most {MAX_STUDY_CLAIMS} claims"
        ));
    }
    for claim in claims {
        validate_study_claim(claim)?;
    }
    let missing = object
        .get("missingPaths")
        .and_then(Value::as_array)
        .ok_or("study.missingPaths must be an array")?;
    if missing.len() > MAX_STUDY_MISSING_PATHS {
        return Err(format!(
            "study.missingPaths must hold at most {MAX_STUDY_MISSING_PATHS} paths"
        ));
    }
    for path in missing {
        let path = path
            .as_str()
            .ok_or("study.missingPaths must contain strings")?;
        validate_study_source_path(path, "study.missingPaths")?;
    }
    let reason = match object.get("reason") {
        None => None,
        Some(Value::String(text)) => {
            validate_study_text(text, "study.reason", MAX_STUDY_REASON)?;
            Some(text)
        }
        Some(_) => return Err("study.reason must be a string".to_string()),
    };
    if claims.is_empty() && reason.is_none() {
        return Err("a study with no claims needs a non-empty reason".to_string());
    }
    Ok(())
}

/// Rejects a study claim whose `codeRef.path` is not an existing file inside the worktree.
pub(crate) fn validate_study_code_refs(worktree: &Path, value: &Value) -> Result<(), String> {
    let claims = value
        .get("claims")
        .and_then(Value::as_array)
        .ok_or("study.claims must be an array")?;
    let root = std::fs::canonicalize(worktree)
        .map_err(|error| format!("cannot inspect the worktree: {error}"))?;
    for claim in claims {
        let path = claim
            .get("codeRef")
            .and_then(|code_ref| code_ref.get("path"))
            .and_then(Value::as_str)
            .ok_or("a study claim needs a codeRef.path")?;
        let candidate = root.join(path);
        let resolved = std::fs::canonicalize(&candidate)
            .map_err(|_| format!("the study claim references a missing file: {path}"))?;
        if !resolved.starts_with(&root) {
            return Err(format!(
                "the study claim path must stay inside the worktree: {path}"
            ));
        }
        if !resolved.is_file() {
            return Err(format!("the study claim references a missing file: {path}"));
        }
    }
    Ok(())
}

fn validate_study_claim(value: &Value) -> Result<(), String> {
    let object = value.as_object().ok_or("a study claim must be an object")?;
    for key in object.keys() {
        if !matches!(
            key.as_str(),
            "key" | "statement" | "probe" | "expected" | "codeRef"
        ) {
            return Err(format!("unknown study claim field {key}"));
        }
    }
    study_text(object, "key", "study claim key", MAX_STUDY_CLAIM_KEY)?;
    study_text(
        object,
        "statement",
        "study claim statement",
        MAX_STUDY_STATEMENT,
    )?;
    study_text(
        object,
        "expected",
        "study claim expected",
        MAX_STUDY_EXPECTED,
    )?;
    let probe = object
        .get("probe")
        .and_then(Value::as_object)
        .ok_or("study claim probe must be an object")?;
    for key in probe.keys() {
        if !matches!(key.as_str(), "type" | "spec") {
            return Err(format!("unknown study probe field {key}"));
        }
    }
    match probe.get("type").and_then(Value::as_str) {
        Some("test" | "command" | "grep" | "file-exists") => {}
        _ => {
            return Err("study probe type must be test, command, grep or file-exists".to_string());
        }
    }
    study_text(probe, "spec", "study probe spec", MAX_STUDY_PROBE_SPEC)?;
    let code_ref = object
        .get("codeRef")
        .and_then(Value::as_object)
        .ok_or("study claim codeRef must be an object")?;
    for key in code_ref.keys() {
        if !matches!(key.as_str(), "path" | "symbol" | "blobSha") {
            return Err(format!("unknown study codeRef field {key}"));
        }
    }
    let path = study_text(
        code_ref,
        "path",
        "study claim codeRef.path",
        MAX_STUDY_CODE_PATH,
    )?;
    validate_study_relative_path(path, "study claim codeRef.path")?;
    if let Some(symbol) = code_ref.get("symbol") {
        let symbol = symbol
            .as_str()
            .ok_or("study claim codeRef.symbol must be a string")?;
        validate_study_text(symbol, "study claim codeRef.symbol", MAX_STUDY_CODE_SYMBOL)?;
    }
    study_text(
        code_ref,
        "blobSha",
        "study claim codeRef.blobSha",
        MAX_STUDY_BLOB_SHA,
    )?;
    Ok(())
}

fn study_text<'a>(
    object: &'a serde_json::Map<String, Value>,
    key: &str,
    label: &str,
    max: usize,
) -> Result<&'a str, String> {
    let text = object
        .get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("{label} must be a string"))?;
    validate_study_text(text, label, max)?;
    Ok(text)
}

fn validate_study_text(text: &str, label: &str, max: usize) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err(format!("{label} must not be empty"));
    }
    // The centre's Zod limits count UTF-16 code units, so count the same way.
    if text.encode_utf16().count() > max {
        return Err(format!("{label} must stay under {max} characters"));
    }
    Ok(())
}

fn validate_study_source_path(path: &str, label: &str) -> Result<(), String> {
    let path = path.trim();
    validate_study_text(path, label, MAX_STUDY_SOURCE_PATH)?;
    validate_study_relative_path(path, label)
}

fn validate_study_relative_path(path: &str, label: &str) -> Result<(), String> {
    if path.starts_with('/') {
        return Err(format!("{label} must be relative"));
    }
    if path.contains('\\') {
        return Err(format!("{label} must use forward slashes"));
    }
    let parsed = Path::new(path);
    if parsed.is_absolute()
        || parsed.components().any(|component| {
            matches!(
                component,
                Component::ParentDir | Component::RootDir | Component::Prefix(_)
            )
        })
    {
        return Err(format!("{label} must stay inside the worktree"));
    }
    if path.split('/').any(|segment| segment == "..") {
        return Err(format!("{label} must stay inside the worktree"));
    }
    Ok(())
}

#[derive(Debug, thiserror::Error)]
#[error("adapter {adapter}: {message}")]
pub struct AdapterError {
    pub adapter: String,
    pub message: String,
}

impl AdapterError {
    pub fn new(adapter: &str, message: impl Into<String>) -> Self {
        AdapterError {
            adapter: adapter.to_string(),
            message: message.into(),
        }
    }
}

pub type AdapterFuture<'a, T> = Pin<Box<dyn Future<Output = T> + Send + 'a>>;

pub trait AgentAdapter: Send + Sync {
    fn info(&self) -> AdapterInfo;
    fn capabilities(&self) -> AdapterCapabilities;
    fn detect<'a>(&'a self) -> AdapterFuture<'a, DetectResult>;
    fn run<'a>(&'a self, spec: JobSpec) -> AdapterFuture<'a, Result<AgentResult, AdapterError>>;
    fn cancel<'a>(&'a self, job_id: &'a str) -> AdapterFuture<'a, ()>;
}

pub trait AdapterHost: Send + Sync {
    fn event(&self, job_id: &str, event: AgentEvent);
    fn ask<'a>(&'a self, job_id: &'a str, question: Value) -> AdapterFuture<'a, Option<Value>>;
}

pub struct NoHost;

impl AdapterHost for NoHost {
    fn event(&self, _job_id: &str, _event: AgentEvent) {}

    fn ask<'a>(&'a self, _job_id: &'a str, _question: Value) -> AdapterFuture<'a, Option<Value>> {
        Box::pin(async { None })
    }
}

#[derive(Default)]
pub struct AdapterRegistry {
    adapters: Vec<Arc<dyn AgentAdapter>>,
}

impl AdapterRegistry {
    pub fn new(adapters: Vec<Arc<dyn AgentAdapter>>) -> Self {
        AdapterRegistry { adapters }
    }

    pub fn register(&mut self, adapter: Arc<dyn AgentAdapter>) {
        self.adapters.push(adapter);
    }

    pub fn get(&self, id: &str) -> Option<Arc<dyn AgentAdapter>> {
        self.adapters
            .iter()
            .find(|adapter| adapter.info().id == id)
            .cloned()
    }

    pub fn select(&self, runtime: &str) -> Option<Arc<dyn AgentAdapter>> {
        let exact = self.get(runtime);
        if exact.is_some() || runtime != "dsh" {
            return exact;
        }
        self.get("cli")
    }

    pub fn infos(&self) -> Vec<AdapterInfo> {
        self.adapters.iter().map(|adapter| adapter.info()).collect()
    }

    pub fn is_empty(&self) -> bool {
        self.adapters.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adapter_events_serialize_with_a_type_tag() {
        let event = AgentEvent::Log {
            message: "hello".to_string(),
            level: "info".to_string(),
            at: "2026-11-26T10:00:00.000Z".to_string(),
        };
        let value = serde_json::to_value(event).unwrap();
        assert_eq!(value["type"], "log");
        assert_eq!(value["message"], "hello");
    }

    #[test]
    fn an_empty_registry_selects_nothing() {
        let registry = AdapterRegistry::default();
        assert!(registry.is_empty());
        assert!(registry.select("dsh").is_none());
    }
}
