use serde_json::{Value, json};

use crate::cli::Options;

const MISSING_TOKEN: &str = "not signed in; run intentra auth login";
use crate::cli::client::Client;
use crate::cli::config;
use crate::cli::error::{CliError, EXIT_AUTH, EXIT_FAILURE, EXIT_OK};
use crate::cli::output::Renderer;
use crate::cli::store;

pub async fn run(options: &Options, renderer: &Renderer) -> i32 {
    let config = match store::load() {
        Ok(config) => config,
        Err(error) => return renderer.emit_error(&error),
    };
    let mut checks: Vec<Value> = Vec::new();
    let mut auth_failed = false;
    let mut failed = false;
    let resolved = config::resolve_server(
        options.server.as_deref(),
        config.as_ref(),
        config::load_daemon_config().as_ref(),
    );
    let (server, token, token_source) = match resolved {
        Ok(resolved) => {
            checks.push(check("server_url", true, resolved.url.clone()));
            let env_token = std::env::var("INTENTRA_TOKEN")
                .ok()
                .filter(|token| !token.is_empty());
            let host = config
                .as_ref()
                .and_then(|config| config.hosts.get(&resolved.url));
            match (env_token, host) {
                (Some(token), _) => (Some(resolved.url), Some(token), "env"),
                (None, Some(host)) => (Some(resolved.url), Some(host.token.clone()), "file"),
                (None, None) => (Some(resolved.url), None, ""),
            }
        }
        Err(error) => {
            checks.push(check("server_url", false, error.message().to_string()));
            (None, None, "")
        }
    };
    if token.is_none() {
        checks.push(check("token", false, MISSING_TOKEN.to_string()));
        checks.push(check("session", false, MISSING_TOKEN.to_string()));
        auth_failed = true;
        return report(checks, auth_failed, failed, renderer);
    }
    let source = token_source.to_string();
    checks.push(check("token", true, source.clone()));
    let client = match (&server, &token) {
        (Some(server), Some(token)) => Client::new(server, Some(token.clone())),
        _ => {
            checks.push(check("session", false, MISSING_TOKEN.to_string()));
            auth_failed = true;
            return report(checks, auth_failed, failed, renderer);
        }
    };
    let client = match client {
        Ok(client) => client,
        Err(error) => {
            checks.push(check("session", false, error.message().to_string()));
            failed = true;
            return report(checks, auth_failed, failed, renderer);
        }
    };
    match client.me().await {
        Ok(me) => checks.push(check("session", true, me.email)),
        Err(CliError::Api { status: 401, .. }) => {
            checks.push(check("session", false, "Session expired".to_string()));
            auth_failed = true;
        }
        Err(error) => {
            checks.push(check("session", false, error.message().to_string()));
            if error.exit_code() == EXIT_AUTH {
                auth_failed = true;
            } else {
                failed = true;
            }
        }
    }
    report(checks, auth_failed, failed, renderer)
}

fn check(name: &str, ok: bool, detail: String) -> Value {
    json!({"name": name, "ok": ok, "detail": detail})
}

fn report(checks: Vec<Value>, auth_failed: bool, failed: bool, renderer: &Renderer) -> i32 {
    let ok = !auth_failed && !failed;
    if renderer.is_json() {
        renderer.emit_object("doctor", &json!({"ok": ok, "checks": checks}));
    } else {
        renderer.emit_list("doctor", &checks, &["name", "ok", "detail"]);
    }
    if auth_failed {
        EXIT_AUTH
    } else if failed || !ok {
        EXIT_FAILURE
    } else {
        EXIT_OK
    }
}
