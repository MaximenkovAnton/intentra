use std::path::PathBuf;

use indexmap::IndexMap;
use intentra_runner_core::daemon::{McpServer, Registry};
use intentra_runner_core::job::{ExecutorConfig, JobManager};
use intentra_runner_core::state::RunnerState;
use intentra_runner_core::transport::{self, ClientConfig};
use intentra_runner_core::update::apply::{
    ApplyRequest, ProcessRestarter, ReconcileRequest, SelfReplaceInstaller, apply_release,
    reconcile_pending, report_outcome,
};
use intentra_runner_core::update::client::UpdateClient;
use intentra_runner_core::update::daemon::{self as update_daemon, UpdateDaemon};
use intentra_runner_core::update::sanitize_for_log;
use intentra_runner_core::update::state::UpdateState;
use intentra_runner_core::{
    EXIT_AUTH, EXIT_CONFIG, EXIT_FAILURE, EXIT_NOT_RUNNING, EXIT_OK, config, mcp, register, token,
    util,
};
use serde_json::{Value, json};
use tokio::sync::watch;
use tracing_subscriber::EnvFilter;

use crate::cli::Options;
use crate::cli::args::DaemonCommand;
use crate::cli::commands::confirm;
use crate::cli::output::Renderer;

pub async fn run(
    options: &Options,
    renderer: &Renderer,
    command: DaemonCommand,
    cli_mode: bool,
) -> i32 {
    match command {
        DaemonCommand::Register {
            server,
            token,
            name,
            config,
        } => command_register(renderer, server, token, name, config).await,
        DaemonCommand::Start { config } => command_start(config).await,
        DaemonCommand::Status { config } => command_status(renderer, config),
        DaemonCommand::Doctor { config } => command_doctor(renderer, config),
        DaemonCommand::Mcp { job, socket } => command_mcp(job, socket).await,
        DaemonCommand::Update { apply, config } => {
            command_update(renderer, options, apply, config, cli_mode).await
        }
    }
}

fn default_config_path() -> PathBuf {
    std::env::var_os("INTENTRA_CONFIG")
        .map(PathBuf::from)
        .unwrap_or_else(|| util::expand_tilde("~/.intentra/config.toml"))
}

fn load_config(flag: Option<PathBuf>) -> Result<(config::Config, PathBuf), i32> {
    let path = flag.unwrap_or_else(default_config_path);
    match config::Config::load(&path) {
        Ok(config) => Ok((config, path)),
        Err(error) => {
            eprintln!("config: {error}");
            Err(EXIT_CONFIG)
        }
    }
}

fn declared_project_keys(workspaces: &IndexMap<String, String>) -> Vec<String> {
    workspaces.keys().cloned().collect()
}

fn init_tracing(level: &str) {
    let filter = EnvFilter::try_from_default_env()
        .or_else(|_| EnvFilter::try_new(level))
        .unwrap_or_else(|_| EnvFilter::new("info"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .try_init();
}

fn spawn_shutdown(sender: watch::Sender<bool>) {
    tokio::spawn(async move {
        #[cfg(unix)]
        {
            use tokio::signal::unix::{SignalKind, signal};
            let mut terminate = match signal(SignalKind::terminate()) {
                Ok(terminate) => terminate,
                Err(_) => {
                    let _ = tokio::signal::ctrl_c().await;
                    let _ = sender.send(true);
                    return;
                }
            };
            tokio::select! {
                _ = tokio::signal::ctrl_c() => {}
                _ = terminate.recv() => {}
            }
        }
        #[cfg(not(unix))]
        {
            let _ = tokio::signal::ctrl_c().await;
        }
        let _ = sender.send(true);
    });
}

async fn command_register(
    renderer: &Renderer,
    server: String,
    registration_token: String,
    name: String,
    config_flag: Option<PathBuf>,
) -> i32 {
    let token_path = match config_flag {
        Some(path) => match config::Config::load(&path) {
            Ok(config) => config.token_path(),
            Err(error) => {
                eprintln!("config: {error}");
                return EXIT_CONFIG;
            }
        },
        None => register::default_token_path(),
    };
    match register::register(&server, &registration_token, &name, &token_path).await {
        Ok(stored) => {
            renderer.emit_object(
                "daemon register",
                &json!({
                    "runnerId": stored.runner_id,
                    "tokenPath": token_path.display().to_string(),
                }),
            );
            EXIT_OK
        }
        Err(error) => {
            eprintln!("register: {error}");
            EXIT_FAILURE
        }
    }
}

async fn command_start(config_flag: Option<PathBuf>) -> i32 {
    let (config, config_path) = match load_config(config_flag) {
        Ok(loaded) => loaded,
        Err(code) => return code,
    };
    init_tracing(&config.log_level);
    let token_path = config.token_path();
    let stored = match token::load(&token_path) {
        Ok(stored) => stored,
        Err(error) => {
            eprintln!("token: {error}; run `intentra-runner register` first");
            return EXIT_AUTH;
        }
    };
    let state_dir = config.state_dir();
    let version = intentra_runner_core::version();
    let installer = SelfReplaceInstaller;
    let restarter = ProcessRestarter::new(state_dir.clone());
    let update_client = UpdateClient::new(
        &config.server_url,
        &stored.token,
        config.update.allow_insecure_http,
    );
    if let Err(error) = &update_client {
        tracing::warn!(error = %error, "cannot build the update client");
    }
    let update_client = update_client.ok();
    reconcile_pending(&ReconcileRequest {
        state_dir: &state_dir,
        current_version: version,
        config_path: &config_path,
        token_path: &token_path,
        installer: &installer,
        restarter: &restarter,
        client: update_client.as_ref(),
    })
    .await;
    let registry = Registry::new();
    let mcp_server = match McpServer::bind(std::sync::Arc::clone(&registry)).await {
        Ok(server) => std::sync::Arc::new(server),
        Err(error) => {
            eprintln!("mcp listener: {error}");
            return EXIT_FAILURE;
        }
    };
    let mcp_endpoint = mcp_server.endpoint();
    let state = RunnerState::new(&config.server_url, &mcp_endpoint);
    if let Err(error) = state.write(&state_dir) {
        eprintln!("state file: {error}");
        return EXIT_FAILURE;
    }
    let host =
        intentra_runner_core::adapters::host::RunnerHost::new(std::sync::Arc::clone(&registry));
    let adapters = intentra_runner_core::adapters::from_config(&config, host.clone()).await;
    if adapters.is_empty() {
        tracing::warn!("no runtime adapters are configured; job offers will be declined");
    }
    let adapter_infos = adapters.infos();
    let workspaces = config
        .workspaces
        .iter()
        .map(|(key, path)| (key.clone(), util::expand_tilde(path)))
        .collect();
    let jobs = JobManager::new(
        ExecutorConfig {
            roots: config.roots(),
            workspaces,
            max_concurrent_jobs: config.max_concurrent_jobs,
        },
        adapters,
        mcp_server,
        host,
    );
    let mut client = ClientConfig::new(
        config.server_url.clone(),
        stored.token.clone(),
        declared_project_keys(&config.workspaces),
        adapter_infos,
    );
    client.token_path = Some(token_path);
    client.runner_id = stored.runner_id;
    client.max_concurrent_jobs = config.max_concurrent_jobs;
    let (shutdown_tx, shutdown_rx) = watch::channel(false);
    spawn_shutdown(shutdown_tx);
    let pending_update = UpdateState::load(&state_dir)
        .ok()
        .flatten()
        .and_then(|state| state.pending)
        .is_some();
    if (config.update.enabled || pending_update)
        && let Some(update_client) = update_client
    {
        let (hello_tx, hello_rx) = watch::channel(false);
        client.hello = Some(hello_tx);
        let daemon = std::sync::Arc::new(UpdateDaemon {
            client: update_client,
            update: config.update.clone(),
            current_version: version.to_string(),
            state_dir: state_dir.clone(),
            jobs: std::sync::Arc::clone(&jobs),
            installer: std::sync::Arc::new(SelfReplaceInstaller),
            restarter: std::sync::Arc::new(ProcessRestarter::new(state_dir.clone())),
            waiting_for_hello: None,
        });
        tokio::spawn(update_daemon::run(daemon, hello_rx, shutdown_rx.clone()));
    }
    tracing::info!(
        server = %config.server_url,
        mcp = %mcp_endpoint,
        "intentra runner started"
    );
    let result = transport::run(client, jobs, shutdown_rx).await;
    RunnerState::remove(&state_dir);
    match result {
        Ok(()) => EXIT_OK,
        Err(error) => {
            tracing::error!(error = %error, "runner stopped with an error");
            EXIT_FAILURE
        }
    }
}

fn command_status(renderer: &Renderer, config_flag: Option<PathBuf>) -> i32 {
    let (config, _config_path) = match load_config(config_flag) {
        Ok(loaded) => loaded,
        Err(code) => return code,
    };
    let state_dir = config.state_dir();
    let state = match RunnerState::read(&state_dir) {
        Ok(state) => state,
        Err(_) => {
            renderer.emit_object(
                "daemon status",
                &json!({"running": false, "stateDir": state_dir.display().to_string()}),
            );
            return EXIT_NOT_RUNNING;
        }
    };
    let token_state = match token::load(&config.token_path()) {
        Ok(_) => "present",
        Err(error) => {
            renderer.emit_object(
                "daemon status",
                &json!({
                    "running": false,
                    "stateDir": state_dir.display().to_string(),
                    "token": error.to_string(),
                }),
            );
            return EXIT_AUTH;
        }
    };
    renderer.emit_object(
        "daemon status",
        &json!({
            "running": true,
            "version": state.version,
            "pid": state.pid,
            "startedAt": state.started_at,
            "serverUrl": state.server_url,
            "mcpAddr": state.mcp_addr,
            "token": token_state,
        }),
    );
    EXIT_OK
}

fn command_doctor(renderer: &Renderer, config_flag: Option<PathBuf>) -> i32 {
    let (config, _config_path) = match load_config(config_flag) {
        Ok(loaded) => loaded,
        Err(code) => return code,
    };
    let mut failures = 0;
    let mut checks: Vec<Value> = Vec::new();
    let mut check = |ok: bool, name: String, detail: String| {
        if !ok {
            failures += 1;
        }
        checks.push(json!({"name": name, "ok": ok, "detail": detail}));
    };
    check(
        util::is_valid_ws_url(&config.server_url),
        "server_url".to_string(),
        config.server_url.clone(),
    );
    check(
        config.max_concurrent_jobs >= 1,
        "max_concurrent_jobs".to_string(),
        config.max_concurrent_jobs.to_string(),
    );
    let token_path = config.token_path();
    match token::load(&token_path) {
        Ok(stored) => check(
            true,
            "token".to_string(),
            format!(
                "{} (runner {})",
                token_path.display(),
                stored.runner_id.as_deref().unwrap_or("unknown")
            ),
        ),
        Err(error) => check(false, "token".to_string(), error.to_string()),
    }
    match std::process::Command::new("git").arg("--version").output() {
        Ok(output) if output.status.success() => check(
            true,
            "git".to_string(),
            String::from_utf8_lossy(&output.stdout).trim().to_string(),
        ),
        _ => check(
            false,
            "git".to_string(),
            "the git CLI is required".to_string(),
        ),
    }
    let roots = config.roots();
    for root in &config.allow_roots {
        let path = util::expand_tilde(root);
        check(
            path.is_dir(),
            "allow_root".to_string(),
            path.display().to_string(),
        );
    }
    for (key, path) in &config.workspaces {
        let path = util::expand_tilde(path);
        match std::fs::canonicalize(&path) {
            Ok(canonical) if util::inside_roots(&canonical, &roots) => check(
                true,
                format!("workspace {key}"),
                canonical.display().to_string(),
            ),
            Ok(canonical) => check(
                false,
                format!("workspace {key}"),
                format!("{} is outside allow_roots", canonical.display()),
            ),
            Err(error) => check(false, format!("workspace {key}"), error.to_string()),
        }
    }
    if let Ok(state) = RunnerState::read(&config.state_dir()) {
        check(
            true,
            "daemon".to_string(),
            format!(
                "pid {} since {} on {}",
                state.pid, state.started_at, state.server_url
            ),
        );
        check(true, "mcp".to_string(), state.mcp_addr);
    } else {
        check(
            true,
            "daemon".to_string(),
            "not running (no state file)".to_string(),
        );
    }
    if renderer.is_json() {
        renderer.emit_object(
            "daemon doctor",
            &json!({"failures": failures, "checks": checks}),
        );
    } else {
        renderer.emit_list("daemon doctor", &checks, &["name", "ok", "detail"]);
    }
    if failures == 0 { EXIT_OK } else { EXIT_FAILURE }
}

async fn command_update(
    renderer: &Renderer,
    options: &Options,
    apply: bool,
    config_flag: Option<PathBuf>,
    cli_mode: bool,
) -> i32 {
    if apply {
        match confirm("to apply an update", options.yes) {
            Ok(true) => {}
            Ok(false) => {
                eprintln!("update: aborted");
                return EXIT_FAILURE;
            }
            Err(error) => return renderer.emit_error(&error),
        }
    }
    let (config, _config_path) = match load_config(config_flag) {
        Ok(loaded) => loaded,
        Err(code) => return code,
    };
    let token_path = config.token_path();
    let stored = match token::load(&token_path) {
        Ok(stored) => stored,
        Err(error) => {
            eprintln!("token: {error}; run `intentra-runner register` first");
            return EXIT_AUTH;
        }
    };
    let state_dir = config.state_dir();
    if apply && RunnerState::read(&state_dir).is_ok() {
        eprintln!("update: daemon is running; stop it before applying an update");
        return EXIT_FAILURE;
    }
    let version = intentra_runner_core::version();
    let client = match UpdateClient::new(
        &config.server_url,
        stored.token,
        config.update.allow_insecure_http,
    ) {
        Ok(client) => client,
        Err(error) => {
            eprintln!("update: {error}");
            return EXIT_FAILURE;
        }
    };
    let update = match client.update(version, config.update.channel).await {
        Ok(update) => update,
        Err(error) => {
            eprintln!("update: {error}");
            return EXIT_FAILURE;
        }
    };
    if !apply {
        renderer.emit_object(
            "daemon update",
            &json!({
                "current": version,
                "latest": update.latest_version,
                "channel": config.update.channel.as_str(),
                "available": update.available,
                "pinnedVersion": update.pinned_version,
                "autoUpdate": update.auto_update,
                "reason": update.reason,
            }),
        );
        return EXIT_OK;
    }
    if !update.available {
        renderer.emit_object(
            "daemon update",
            &json!({"current": version, "available": false}),
        );
        return EXIT_OK;
    }
    if let Some(reason) = update.apply_blocker() {
        eprintln!("update: {reason}");
        return EXIT_FAILURE;
    }
    let installer = SelfReplaceInstaller;
    let request = ApplyRequest {
        client: &client,
        update: &config.update,
        current_version: version,
        state_dir: &state_dir,
        installer: &installer,
        restarter: None,
    };
    let outcome = apply_release(&request, &update).await;
    report_outcome(Some(&client), outcome.report()).await;
    match outcome {
        intentra_runner_core::update::apply::ApplyOutcome::Applied { version } => {
            let start = if cli_mode {
                "intentra daemon start"
            } else {
                "intentra-runner start"
            };
            renderer.emit_object(
                "daemon update",
                &json!({"applied": version, "restart": format!("run `{start}` to load it")}),
            );
            EXIT_OK
        }
        outcome => {
            let reason = outcome
                .report()
                .and_then(|report| report.reason.clone())
                .unwrap_or_else(|| "the update failed".to_string());
            eprintln!("update: {}", sanitize_for_log(&reason));
            EXIT_FAILURE
        }
    }
}

async fn command_mcp(job: String, socket: String) -> i32 {
    if !util::validate_job_id(&job) {
        eprintln!("mcp: invalid job id");
        return EXIT_FAILURE;
    }
    let Ok(addr) = socket.parse::<std::net::SocketAddr>() else {
        eprintln!("mcp: --socket must be a loopback address like 127.0.0.1:4555");
        return EXIT_FAILURE;
    };
    let Ok(job_token) = std::env::var("INTENTRA_JOB_TOKEN") else {
        eprintln!("mcp: INTENTRA_JOB_TOKEN is required");
        return EXIT_AUTH;
    };
    let mut client = match mcp::DaemonClient::connect(addr, &job, &job_token).await {
        Ok(client) => client,
        Err(mcp::McpError::Auth) => {
            eprintln!("mcp: the runner daemon rejected the job token");
            return EXIT_AUTH;
        }
        Err(error) => {
            eprintln!("mcp: {error}");
            return EXIT_FAILURE;
        }
    };
    let stdin = tokio::io::BufReader::new(tokio::io::stdin());
    match mcp::serve_stdio(stdin, tokio::io::stdout(), &mut client).await {
        Ok(()) => EXIT_OK,
        Err(error) => {
            eprintln!("mcp: {error}");
            EXIT_FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::declared_project_keys;
    use indexmap::IndexMap;

    #[test]
    fn hello_declares_project_keys_not_paths() {
        let workspaces = IndexMap::from([
            ("core".to_string(), "/srv/core".to_string()),
            ("api".to_string(), "/srv/api".to_string()),
        ]);
        let keys = declared_project_keys(&workspaces);
        assert_eq!(keys, ["core", "api"]);
        assert!(
            !keys
                .iter()
                .any(|key| key == "/srv/core" || key == "/srv/api")
        );
        assert!(keys.iter().all(|key| !key.contains('/')));
    }
}
