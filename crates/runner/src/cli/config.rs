use std::path::PathBuf;

use intentra_runner_core::config;
use intentra_runner_core::util;

use super::error::CliError;
use super::store::CliConfig;

pub const DEFAULT_SERVER: Option<&str> = match option_env!("INTENTRA_DEFAULT_SERVER") {
    Some(value) => Some(value),
    None => option_env!("CENTER_URL"),
};

pub struct ResolvedServer {
    pub url: String,
    pub source: &'static str,
}

pub fn daemon_config_path() -> PathBuf {
    std::env::var_os("INTENTRA_CONFIG")
        .map(PathBuf::from)
        .unwrap_or_else(|| util::expand_tilde("~/.intentra/config.toml"))
}

pub fn load_daemon_config() -> Option<config::Config> {
    config::Config::load(&daemon_config_path()).ok()
}

pub fn resolve_server(
    flag: Option<&str>,
    config: Option<&CliConfig>,
    daemon: Option<&config::Config>,
) -> Result<ResolvedServer, CliError> {
    if let Some(value) = flag {
        return validated(value, "--server", "flag");
    }
    if let Some(value) = std::env::var_os("INTENTRA_SERVER") {
        return validated(&value.to_string_lossy(), "INTENTRA_SERVER", "env");
    }
    if let Some(current) = config.and_then(|config| config.current.as_deref()) {
        return Ok(ResolvedServer {
            url: trim(current),
            source: "current",
        });
    }
    if let Some(daemon) = daemon
        && let Some(url) = daemon_url(&daemon.server_url)
    {
        return Ok(ResolvedServer {
            url,
            source: "daemon",
        });
    }
    if let Some(value) = DEFAULT_SERVER
        && is_http_url(&trim(value))
    {
        return Ok(ResolvedServer {
            url: trim(value),
            source: "baked",
        });
    }
    Err(CliError::Config(
        "no server configured; run intentra auth login --server <url>".to_string(),
    ))
}

fn validated(
    value: &str,
    source: &'static str,
    label: &'static str,
) -> Result<ResolvedServer, CliError> {
    let url = trim(value);
    if !is_http_url(&url) {
        return Err(CliError::Usage(format!(
            "invalid {source}: not an absolute http(s) URL: {value}"
        )));
    }
    Ok(ResolvedServer { url, source: label })
}

pub fn trim(value: &str) -> String {
    value.trim_end_matches('/').to_string()
}

pub fn is_http_url(value: &str) -> bool {
    let rest = value
        .strip_prefix("http://")
        .or_else(|| value.strip_prefix("https://"));
    match rest {
        Some(rest) => !rest.is_empty() && !rest.starts_with('/') && !rest.contains(' '),
        None => false,
    }
}

fn daemon_url(value: &str) -> Option<String> {
    let converted = if let Some(rest) = value.strip_prefix("wss://") {
        format!("https://{rest}")
    } else if let Some(rest) = value.strip_prefix("ws://") {
        format!("http://{rest}")
    } else if is_http_url(value) {
        trim(value)
    } else {
        return None;
    };
    let url = reqwest::Url::parse(&converted).ok()?;
    Some(url.origin().ascii_serialization())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn baked_default_is_compiled_in() {
        assert_eq!(DEFAULT_SERVER, Some("https://baked.example"));
        let resolved = resolve_server(None, None, None).expect("baked default resolves");
        assert_eq!(resolved.source, "baked");
        assert_eq!(resolved.url, "https://baked.example");
    }
}
