mod support;

use std::io::Write;
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;

use serde_json::{Value, json};
use support::*;

const EMAIL: &str = "ada@example.com";
const EXPIRES_AT: &str = "2026-12-17T00:00:00.000Z";

fn me_body(email: &str, name: &str, active_project: Option<&str>) -> String {
    json!({
        "id": "u1",
        "email": email,
        "name": name,
        "avatarUrl": null,
        "locale": "en",
        "isAdmin": false,
        "theme": "dark",
        "timezone": null,
        "activeProject": active_project,
    })
    .to_string()
}

fn unauthorized() -> String {
    json!({"code": "UNAUTHORIZED", "message": "session expired"}).to_string()
}

fn context_body(active_workspace: Option<&str>, active_project: Option<&str>) -> String {
    let workspace_ref = json!({
        "key": "demo-ws",
        "name": "Demo",
        "role": "owner",
        "projectCount": 1,
    });
    let user = json!({
        "id": "u1",
        "email": EMAIL,
        "name": "Ada",
        "avatarUrl": null,
        "locale": "en",
        "isAdmin": false,
        "theme": "dark",
        "timezone": null,
        "activeProject": active_project,
        "activeWorkspace": active_workspace,
    });
    let active_workspace = match active_workspace {
        Some(_) => workspace_ref.clone(),
        None => Value::Null,
    };
    let active_project = match active_project {
        Some(key) => json!({"id": "p1", "key": key, "name": "Demo", "role": "owner"}),
        None => Value::Null,
    };
    json!({
        "user": user,
        "workspaces": [workspace_ref],
        "activeWorkspace": active_workspace,
        "activeProject": active_project,
        "projects": [],
    })
    .to_string()
}

fn device_start(base: &str, interval_seconds: u32) -> String {
    json!({
        "flowId": "flow-1",
        "userCode": "ABCD-EFGH",
        "verificationUri": format!("{base}/verify"),
        "verificationUriComplete": format!("{base}/verify?user_code=ABCD-EFGH"),
        "expiresAt": EXPIRES_AT,
        "intervalSeconds": interval_seconds,
    })
    .to_string()
}

fn poll_pending(interval_seconds: u32) -> String {
    json!({"status": "pending", "intervalSeconds": interval_seconds}).to_string()
}

fn poll_slow_down(interval_seconds: u32) -> String {
    json!({"status": "slow_down", "intervalSeconds": interval_seconds}).to_string()
}

fn poll_authorized(token: &str) -> String {
    json!({
        "status": "authorized",
        "token": token,
        "expiresAt": EXPIRES_AT,
        "user": {
            "id": "u1",
            "email": EMAIL,
            "name": "Ada",
            "avatarUrl": null,
            "locale": "en",
            "isAdmin": false,
            "theme": "dark",
            "timezone": null,
            "activeProject": null,
        },
    })
    .to_string()
}

fn json_out(text: &str) -> Value {
    serde_json::from_str(text.trim())
        .unwrap_or_else(|error| panic!("expected JSON, got {error}: {text:?}"))
}

#[test]
fn both_binaries_print_their_own_basename_and_version() {
    for (binary, expected) in [
        (binary(), concat!("intentra ", env!("CARGO_PKG_VERSION"))),
        (
            legacy_binary(),
            concat!("intentra-runner ", env!("CARGO_PKG_VERSION")),
        ),
    ] {
        assert!(Path::new(binary).exists(), "binary path exists: {binary}");
        let output = std::process::Command::new(binary)
            .arg("--version")
            .output()
            .expect("run --version");
        assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
        assert_eq!(stdout_text(&output).trim(), expected);
    }
}

#[test]
fn help_lists_the_command_groups_and_first_steps() {
    let home = TempHome::new();
    for args in [vec!["--help"], vec!["help"]] {
        let output = run(&home, &args);
        assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
        let text = stdout_text(&output);
        for group in [
            "auth",
            "whoami",
            "config",
            "doctor",
            "use",
            "context",
            "workspace",
            "project",
            "intent",
            "runner",
            "queue",
            "work",
            "workflow",
            "daemon",
            "help",
            "schema",
            "agent-guide",
            "completions",
            "man",
            "shell",
        ] {
            assert!(text.contains(group), "help lists {group}: {text}");
        }
        for literal in [
            "First steps:",
            "intentra auth login",
            "intentra use <project-key>",
            "intentra whoami",
        ] {
            assert!(text.contains(literal), "help contains {literal:?}: {text}");
        }
    }
}

#[test]
fn verbose_help_names_the_daemon_logs_only() {
    let home = TempHome::new();
    for args in [vec!["--help"], vec!["whoami", "--help"]] {
        let output = run(&home, &args);
        assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
        let text = stdout_text(&output);
        assert!(
            text.contains("Enable debug logs for the daemon commands"),
            "{}",
            text
        );
        assert!(
            !text.contains("Log requests and configuration"),
            "the help does not promise request or configuration logging: {text}"
        );
    }
}

#[test]
fn legacy_binary_routes_to_the_daemon_group() {
    let home = TempHome::new();
    let dir = tempfile::tempdir().expect("temp daemon dir");
    let config = daemon_config(dir.path(), "wss://intentra.example/api/runner");
    let config = config.to_str().expect("config path is UTF-8");
    let legacy = run_legacy(&home, &["status", "--config", config]);
    let cli = run(&home, &["daemon", "status", "--config", config]);
    assert_eq!(exit_code(&legacy), Some(5), "{}", stderr_text(&legacy));
    assert_eq!(exit_code(&cli), Some(5), "{}", stderr_text(&cli));
    assert_eq!(stdout_text(&legacy), stdout_text(&cli));
    let status = json_out(&stdout_text(&cli));
    assert!(status["running"].is_boolean(), "{status}");
    assert_eq!(status["running"], json!(false), "{status}");
    assert!(status["stateDir"].is_string(), "{status}");

    let help = run_legacy(&home, &["--help"]);
    assert_eq!(exit_code(&help), Some(0), "{}", stderr_text(&help));
    let text = stdout_text(&help);
    for command in ["register", "start", "status", "doctor", "mcp", "update"] {
        assert!(
            text.contains(command),
            "daemon help lists {command}: {text}"
        );
    }
    assert!(
        !text.contains("auth login"),
        "daemon help must not list the CLI login: {text}"
    );
}

#[test]
fn config_show_reports_the_server_source() {
    let flag_home = TempHome::new();
    let output = run(
        &flag_home,
        &["config", "show", "--server", "https://flag.example"],
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let value = json_out(&stdout_text(&output));
    assert_eq!(value["server"], "https://flag.example", "{value}");
    assert_eq!(value["serverSource"], "flag", "{value}");

    let env_home = TempHome::new();
    let output = intentra(&env_home)
        .args(["config", "show"])
        .env("INTENTRA_SERVER", "https://env.example")
        .output()
        .expect("run config show under INTENTRA_SERVER");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let value = json_out(&stdout_text(&output));
    assert_eq!(value["server"], "https://env.example", "{value}");
    assert_eq!(value["serverSource"], "env", "{value}");

    let current_home = TempHome::new();
    current_home.write_cli_value(&cli_config(
        Some("https://current.example/"),
        &[("https://current.example", "token-a")],
    ));
    let output = run(&current_home, &["config", "show"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let value = json_out(&stdout_text(&output));
    assert_eq!(value["server"], "https://current.example", "{value}");
    assert_eq!(value["serverSource"], "current", "{value}");

    let daemon_home = TempHome::new();
    let dir = tempfile::tempdir().expect("temp daemon dir");
    let config = daemon_config(dir.path(), "wss://intentra.example/api/runners/ws/");
    let output = intentra(&daemon_home)
        .args(["config", "show"])
        .env("INTENTRA_CONFIG", &config)
        .output()
        .expect("run config show with a daemon config");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let value = json_out(&stdout_text(&output));
    assert_eq!(value["server"], "https://intentra.example", "{value}");
    assert_eq!(value["serverSource"], "daemon", "{value}");
}

#[test]
fn no_server_anywhere_exits_3() {
    let home = TempHome::new();
    let output = run(&home, &["whoami", "--output", "plain"]);
    assert_eq!(exit_code(&output), Some(3), "{}", stderr_text(&output));
    assert!(stdout_text(&output).is_empty(), "{}", stdout_text(&output));
    assert_eq!(
        stderr_text(&output).trim(),
        "error: no server configured; run intentra auth login --server <url>"
    );
}

#[test]
fn login_writes_and_keeps_the_host_map() {
    let home = TempHome::new();

    let stub_a = StubApi::scripted(Vec::new());
    let base_a = stub_a.base_url();
    stub_a.push(Response::json(200, device_start(&base_a, 1)));
    stub_a.push(Response::json(200, poll_authorized("token-a")));
    let login_a = run(&home, &["auth", "login", "--server", &base_a]);
    assert_eq!(exit_code(&login_a), Some(0), "{}", stderr_text(&login_a));
    assert!(
        stdout_text(&login_a).contains("\"email\":\"ada@example.com\""),
        "{}",
        stdout_text(&login_a)
    );
    let file = home.read_cli_value();
    assert_eq!(file["schemaVersion"], json!(1), "{file}");
    assert_eq!(file["current"], base_a.as_str(), "{file}");
    assert_eq!(file["hosts"][base_a.as_str()]["token"], "token-a", "{file}");
    assert!(
        home.read_cli_text().contains("\"schemaVersion\":1"),
        "{}",
        home.read_cli_text()
    );
    let _ = stub_a.finish();

    let stub_b = StubApi::scripted(Vec::new());
    let base_b = stub_b.base_url();
    stub_b.push(Response::json(200, device_start(&base_b, 1)));
    stub_b.push(Response::json(200, poll_authorized("token-b")));
    let login_b = run(&home, &["auth", "login", "--server", &base_b]);
    assert_eq!(exit_code(&login_b), Some(0), "{}", stderr_text(&login_b));
    let _ = stub_b.finish();

    let file = home.read_cli_value();
    assert_eq!(file["current"], base_b.as_str(), "{file}");
    let hosts = file["hosts"].as_object().expect("hosts map");
    assert_eq!(hosts.len(), 2, "{file}");
    assert_eq!(file["hosts"][base_a.as_str()]["token"], "token-a", "{file}");
    assert_eq!(file["hosts"][base_b.as_str()]["token"], "token-b", "{file}");
    assert_eq!(
        file["hosts"][base_b.as_str()]["user"]["email"],
        EMAIL,
        "{file}"
    );
}

#[cfg(unix)]
#[test]
fn token_file_is_owner_only_and_broad_mode_is_refused() {
    use std::os::unix::fs::PermissionsExt;

    let home = TempHome::new();
    let login_stub = StubApi::scripted(Vec::new());
    let base = login_stub.base_url();
    login_stub.push(Response::json(200, device_start(&base, 1)));
    login_stub.push(Response::json(200, poll_authorized("session-token")));
    let login = run(&home, &["auth", "login", "--server", &base]);
    assert_eq!(exit_code(&login), Some(0), "{}", stderr_text(&login));
    let mode = std::fs::metadata(home.cli_json())
        .expect("cli.json exists")
        .permissions()
        .mode()
        & 0o777;
    assert_eq!(mode, 0o600, "token file mode");
    let _ = login_stub.finish();

    std::fs::set_permissions(home.cli_json(), std::fs::Permissions::from_mode(0o644))
        .expect("widen the token file mode");
    let stub = StubApi::scripted(Vec::new());
    let other = stub.base_url();
    let output = intentra(&home)
        .args(["whoami", "--output", "plain"])
        .env("INTENTRA_SERVER", &other)
        .output()
        .expect("run whoami against a broad token file");
    assert_eq!(exit_code(&output), Some(3), "{}", stderr_text(&output));
    let stderr = stderr_text(&output);
    assert!(stderr.contains("token file"), "{stderr}");
    assert!(stderr.contains("expected mode 0600"), "{stderr}");
    assert_eq!(stub.finish().len(), 0);
}

#[cfg(windows)]
#[test]
fn windows_acl_grants_only_the_current_user() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    stub.push(Response::json(200, device_start(&base, 1)));
    stub.push(Response::json(200, poll_authorized("session-token")));
    let login = run(&home, &["auth", "login", "--server", &base]);
    assert_eq!(exit_code(&login), Some(0), "{}", stderr_text(&login));
    let output = std::process::Command::new("icacls")
        .arg(home.cli_json())
        .output()
        .expect("run icacls");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let acl = format!("{}{}", stdout_text(&output), stderr_text(&output));
    let user = std::env::var("USERNAME").expect("USERNAME is set");
    assert!(
        acl.to_ascii_lowercase()
            .contains(&user.to_ascii_lowercase()),
        "the current user owns the token file: {acl}"
    );
    assert!(acl.contains("(F)"), "the current user owns it fully: {acl}");
    assert!(!acl.contains("BUILTIN\\Users"), "no group access: {acl}");
    assert!(!acl.contains("Everyone"), "no world access: {acl}");
}

#[test]
fn token_env_overrides_the_stored_token() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(
        Some(base.as_str()),
        &[(base.as_str(), "file-token")],
    ));
    let before = home.read_cli_bytes();
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let output = intentra(&home)
        .args(["whoami"])
        .env("INTENTRA_TOKEN", "env-token")
        .output()
        .expect("run whoami with INTENTRA_TOKEN");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let requests = stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].header("authorization"),
        Some("Bearer env-token"),
        "{requests:?}"
    );
    assert_eq!(home.read_cli_bytes(), before);
}

#[test]
fn token_never_appears_in_output() {
    let home = TempHome::new();
    let stub = StubApi::scripted(vec![Response::json(
        401,
        r#"{"code":"UNAUTHORIZED","message":"token rejected"}"#,
    )]);
    let base = stub.base_url();
    let output = intentra(&home)
        .args(["whoami", "--verbose", "--output", "plain"])
        .env("INTENTRA_SERVER", &base)
        .env("INTENTRA_TOKEN", "secret-token")
        .output()
        .expect("run whoami --verbose");
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    let stdout = stdout_text(&output);
    let stderr = stderr_text(&output);
    assert!(!stderr.is_empty(), "the failure is reported");
    assert!(!stdout.contains("secret-token"), "{stdout}");
    assert!(!stderr.contains("secret-token"), "{stderr}");
    let requests = stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
}

#[test]
fn server_control_characters_are_escaped_in_text_output() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    let escape = "\u{1b}[31m";
    stub.push(Response::json(
        200,
        me_body(EMAIL, &format!("Ada{escape}"), None),
    ));
    stub.push(Response::json(
        200,
        me_body(&format!("ada{escape}@example.com"), "Ada", None),
    ));
    stub.push(Response::json(
        404,
        json!({"code": "NOT_FOUND", "message": format!("no such{escape}\nproject")}).to_string(),
    ));
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let table = run(&home, &["whoami", "--output", "table"]);
    assert_eq!(exit_code(&table), Some(0), "{}", stderr_text(&table));
    let table_out = stdout_text(&table);
    assert!(!table_out.contains('\u{1b}'), "raw escape: {table_out:?}");
    assert!(table_out.contains("\\u{1b}[31m"), "{table_out:?}");

    let plain = run(&home, &["whoami", "--output", "plain"]);
    assert_eq!(exit_code(&plain), Some(0), "{}", stderr_text(&plain));
    let plain_out = stdout_text(&plain);
    assert!(!plain_out.contains('\u{1b}'), "raw escape: {plain_out:?}");
    assert!(plain_out.contains("\\u{1b}[31m"), "{plain_out:?}");

    let error = run(&home, &["whoami", "--output", "plain"]);
    assert_eq!(exit_code(&error), Some(6), "{}", stderr_text(&error));
    let stderr = stderr_text(&error);
    assert!(!stderr.contains('\u{1b}'), "raw escape: {stderr:?}");
    assert_eq!(stderr.trim().lines().count(), 1, "{stderr:?}");
    assert!(stderr.contains("\\u{1b}[31m"), "{stderr:?}");
    assert!(stderr.contains("\\nproject"), "{stderr:?}");
    assert_eq!(stub.finish().len(), 3);
}

#[test]
fn a_missing_home_directory_refuses_the_token_store() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    let output = intentra(&home)
        .args(["auth", "login", "--server", &base])
        .env_remove("HOME")
        .env_remove("USERPROFILE")
        .current_dir(home.path())
        .output()
        .expect("run auth login without HOME");
    assert_eq!(exit_code(&output), Some(3), "{}", stderr_text(&output));
    let stderr = stderr_text(&output);
    assert!(stderr.contains("home directory"), "{stderr}");
    assert!(stderr.contains("HOME or USERPROFILE"), "{stderr}");
    assert!(
        !home.path().join(".intentra").exists(),
        "no relative token file is created"
    );
    assert_eq!(stub.finish().len(), 0);
}

#[test]
fn unusable_cli_json_exits_3() {
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    for case in ["directory", "invalid-json", "bad-schema"] {
        let home = TempHome::new();
        std::fs::create_dir_all(home.intentra_dir()).expect("create the CLI directory");
        match case {
            "directory" => {
                std::fs::create_dir_all(home.cli_json()).expect("cli.json is a directory")
            }
            "invalid-json" => write_private(&home.cli_json(), b"{"),
            _ => write_private(&home.cli_json(), br#"{"schemaVersion":2}"#),
        }
        let output = intentra(&home)
            .args(["whoami", "--output", "plain"])
            .env("INTENTRA_SERVER", &base)
            .output()
            .expect("run whoami with a broken cli.json");
        assert_eq!(
            exit_code(&output),
            Some(3),
            "case {case}: {}",
            stderr_text(&output)
        );
        let stderr = stderr_text(&output);
        assert!(stderr.contains("cli.json"), "case {case}: {stderr}");
        assert!(stderr.contains("fix or delete"), "case {case}: {stderr}");
    }
    assert_eq!(stub.finish().len(), 0);
}

#[test]
fn auth_login_polls_and_writes_token() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    stub.push(Response::json(200, device_start(&base, 1)));
    stub.push(Response::json(200, poll_pending(1)));
    stub.push(Response::json(200, poll_slow_down(1)));
    stub.push(Response::json(200, poll_authorized("session-token")));
    let output = run(&home, &["auth", "login", "--server", &base]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let stderr = stderr_text(&output);
    assert!(stderr.contains("ABCD-EFGH"), "{stderr}");
    assert!(stderr.contains(&format!("{base}/verify")), "{stderr}");
    assert!(stderr.contains("?user_code=ABCD-EFGH"), "{stderr}");
    assert!(
        stdout_text(&output).contains("\"email\":\"ada@example.com\""),
        "{}",
        stdout_text(&output)
    );
    let requests = stub.finish();
    assert_eq!(
        requests
            .iter()
            .filter(|request| request.path() == "/api/auth/device/poll")
            .count(),
        3,
        "{requests:?}"
    );
    assert_eq!(
        home.read_cli_value()["hosts"][base.as_str()]["token"],
        "session-token"
    );
}

#[test]
fn terminal_device_states_exit_4() {
    for (status, message) in [("denied", "login denied"), ("expired", "login expired")] {
        let home = TempHome::new();
        let stub = StubApi::scripted(Vec::new());
        let base = stub.base_url();
        stub.push(Response::json(200, device_start(&base, 1)));
        stub.push(Response::json(200, json!({"status": status}).to_string()));
        let output = run(&home, &["auth", "login", "--server", &base]);
        assert_eq!(
            exit_code(&output),
            Some(4),
            "{status}: {}",
            stderr_text(&output)
        );
        assert!(
            stderr_text(&output).contains(message),
            "{status}: {}",
            stderr_text(&output)
        );
        assert!(!home.has_cli_json(), "{status} must not write a token");
        let _ = stub.finish();
    }
}

#[test]
fn use_sets_and_context_reads_the_active_project() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", Some("demo"))));
    stub.push(Response::json(
        200,
        context_body(Some("demo-ws"), Some("demo")),
    ));
    stub.push(Response::json(200, context_body(Some("demo-ws"), None)));

    let use_output = run(&home, &["use", "demo"]);
    assert_eq!(
        exit_code(&use_output),
        Some(0),
        "{}",
        stderr_text(&use_output)
    );
    let requests = stub.requests();
    assert_eq!(requests[0].method, "PATCH", "{requests:?}");
    assert_eq!(requests[0].path(), "/api/auth/me");
    assert_eq!(requests[0].body, r#"{"activeProject":"demo"}"#);
    assert_eq!(requests[0].header("authorization"), Some("Bearer token-a"));
    assert_eq!(
        json_out(&stdout_text(&use_output))["project"],
        "demo",
        "{}",
        stdout_text(&use_output)
    );

    let context_output = run(&home, &["context"]);
    assert_eq!(
        exit_code(&context_output),
        Some(0),
        "{}",
        stderr_text(&context_output)
    );
    let context_value = json_out(&stdout_text(&context_output));
    assert_eq!(context_value["project"], "demo", "{context_value}");
    assert_eq!(context_value["workspace"], "demo-ws", "{context_value}");
    assert_eq!(
        context_value["workspaces"][0]["key"], "demo-ws",
        "{context_value}"
    );

    let none_output = run(&home, &["context"]);
    assert_eq!(
        exit_code(&none_output),
        Some(0),
        "{}",
        stderr_text(&none_output)
    );
    assert_eq!(
        json_out(&stdout_text(&none_output))["project"],
        Value::Null,
        "{}",
        stdout_text(&none_output)
    );
    assert_eq!(stub.finish().len(), 3);
}

#[test]
fn logout_revokes_and_removes_only_the_selected_host() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(
        Some(&base),
        &[(base.as_str(), "token-a"), ("https://b.example", "token-b")],
    ));
    stub.push(Response::json(200, "{}"));
    let output = run(&home, &["auth", "logout", "--server", &base]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let requests = stub.requests();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(requests[0].method, "POST");
    assert_eq!(requests[0].path(), "/api/auth/logout");
    assert_eq!(requests[0].header("authorization"), Some("Bearer token-a"));
    let file = home.read_cli_value();
    let hosts = file["hosts"].as_object().expect("hosts map");
    assert!(!hosts.contains_key(base.as_str()), "{file}");
    assert_eq!(file["hosts"]["https://b.example"]["token"], "token-b");
    let _ = stub.finish();

    let env_stub = StubApi::scripted(Vec::new());
    let env_base = env_stub.base_url();
    let env_home = TempHome::new();
    env_home.write_cli_value(&cli_config(
        Some(&env_base),
        &[(env_base.as_str(), "token-a")],
    ));
    let before = env_home.read_cli_bytes();
    env_stub.push(Response::json(200, "{}"));
    let output = intentra(&env_home)
        .args(["auth", "logout", "--server", &env_base])
        .env("INTENTRA_TOKEN", "env-token")
        .output()
        .expect("run logout with INTENTRA_TOKEN");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let requests = env_stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].header("authorization"),
        Some("Bearer env-token"),
        "{requests:?}"
    );
    assert_eq!(env_home.read_cli_bytes(), before);
}

#[cfg(target_os = "linux")]
#[test]
fn relogin_on_tty_after_401() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(401, unauthorized()));
    stub.push(Response::json(200, device_start(&base, 1)));
    stub.push(Response::json(200, poll_authorized("token-b")));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let output = run_tty(&home, binary(), &["whoami", "--server", &base]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let requests = stub.finish();
    assert_eq!(
        requests
            .iter()
            .filter(|request| request.path() == "/api/auth/device/start")
            .count(),
        1,
        "{requests:?}"
    );
    let stdout = strip_carriage_returns(&stdout_text(&output));
    assert!(stdout.contains(EMAIL), "{stdout}");
    assert_eq!(
        home.read_cli_value()["hosts"][base.as_str()]["token"],
        "token-b"
    );

    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(401, unauthorized()));
    stub.push(Response::json(200, device_start(&base, 1)));
    stub.push(Response::json(200, poll_authorized("token-b")));
    stub.push(Response::json(401, unauthorized()));
    let output = run_tty(&home, binary(), &["whoami", "--server", &base]);
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    let requests = stub.finish();
    assert_eq!(
        requests
            .iter()
            .filter(|request| request.path() == "/api/auth/me")
            .count(),
        2,
        "{requests:?}"
    );
}

#[test]
fn piped_401_exits_4() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(401, unauthorized()));
    let output = run(&home, &["whoami", "--output", "plain"]);
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    assert!(
        stderr_text(&output).contains("intentra auth login"),
        "{}",
        stderr_text(&output)
    );
    let requests = stub.finish();
    assert_eq!(
        requests
            .iter()
            .filter(|request| request.path() == "/api/auth/device/start")
            .count(),
        0,
        "{requests:?}"
    );
    assert_eq!(requests.len(), 1, "{requests:?}");
}

#[test]
fn api_errors_map_to_exit_codes() {
    let cases = [
        (401, 4),
        (403, 4),
        (404, 6),
        (409, 7),
        (410, 7),
        (400, 8),
        (422, 8),
        (429, 1),
        (500, 1),
        (503, 1),
    ];
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    for (status, _) in cases {
        stub.push(Response::json(
            status,
            json!({"code": "CODE", "message": format!("status {status}")}).to_string(),
        ));
    }
    for (status, expected) in cases {
        let output = run(&home, &["whoami"]);
        assert_eq!(
            exit_code(&output),
            Some(expected),
            "status {status}: {}",
            stderr_text(&output)
        );
        assert!(
            stdout_text(&output).is_empty(),
            "status {status} wrote stdout: {}",
            stdout_text(&output)
        );
    }
    let _ = stub.finish();

    let unreachable = unbound_url();
    let output = intentra(&home)
        .args(["whoami"])
        .env("INTENTRA_SERVER", &unreachable)
        .env("INTENTRA_TOKEN", "token-a")
        .output()
        .expect("run whoami against a closed port");
    assert_eq!(exit_code(&output), Some(1), "{}", stderr_text(&output));
    assert!(stdout_text(&output).is_empty(), "{}", stdout_text(&output));

    let stub = StubApi::scripted(vec![Response::json(
        404,
        r#"{"code":"NOT_FOUND","message":"device login is disabled"}"#,
    )]);
    let base = stub.base_url();
    let output = run(&home, &["auth", "login", "--server", &base]);
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
}

#[test]
fn client_sends_contract_headers_and_forwards_pagination() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let output = run(&home, &["whoami"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));

    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .expect("build the tokio runtime");
    runtime.block_on(async {
        let client = intentra_runner::cli::client::Client::new(&base, Some("token-a".to_string()))
            .expect("build the client");
        let value = client
            .get_with_query("/api/auth/me", &[("limit", "2"), ("cursor", "abc")])
            .await
            .expect("paginated request");
        assert_eq!(value["email"], EMAIL, "{value}");
    });
    assert_eq!(
        intentra_runner::cli::client::REQUEST_TIMEOUT,
        Duration::from_secs(30)
    );

    let requests = stub.finish();
    assert_eq!(requests.len(), 2, "{requests:?}");
    assert_eq!(
        requests[0].header("user-agent"),
        Some(concat!("intentra/", env!("CARGO_PKG_VERSION"))),
        "{requests:?}"
    );
    assert_eq!(
        requests[0].header("authorization"),
        Some("Bearer token-a"),
        "{requests:?}"
    );
    assert!(
        requests[1].target.contains("limit=2&cursor=abc"),
        "{}",
        requests[1].target
    );
}

#[test]
fn json_errors_go_to_stderr() {
    let home = TempHome::new();
    let stub = StubApi::scripted(vec![Response::json(
        404,
        r#"{"code":"NOT_FOUND","message":"no such project"}"#,
    )]);
    let base = stub.base_url();
    let output = intentra(&home)
        .args(["whoami", "--output", "json"])
        .env("INTENTRA_SERVER", &base)
        .env("INTENTRA_TOKEN", "token-a")
        .output()
        .expect("run whoami --output json");
    assert_eq!(exit_code(&output), Some(6), "{}", stderr_text(&output));
    assert!(stdout_text(&output).is_empty(), "{}", stdout_text(&output));
    let stderr = stderr_text(&output);
    assert_eq!(stderr.trim().lines().count(), 1, "{stderr}");
    let value: Value = serde_json::from_str(stderr.trim()).expect("stderr is one JSON line");
    assert_eq!(
        value,
        json!({"error": {"code": "NOT_FOUND", "message": "no such project"}})
    );
}

#[test]
fn whoami_is_json_when_piped() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    for _ in 0..3 {
        stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    }
    let auto = run(&home, &["whoami", "--output", "auto"]);
    let json_mode = run(&home, &["whoami", "--output", "json"]);
    let json_flag = run(&home, &["whoami", "--json"]);
    for output in [&auto, &json_mode, &json_flag] {
        assert_eq!(exit_code(output), Some(0), "{}", stderr_text(output));
        assert!(
            !stdout_text(output).contains("\u{1b}["),
            "piped output has no ANSI escape: {}",
            stdout_text(output)
        );
    }
    let value = json_out(&stdout_text(&auto));
    let mut keys: Vec<&str> = value
        .as_object()
        .expect("whoami object")
        .keys()
        .map(String::as_str)
        .collect();
    keys.sort_unstable();
    assert_eq!(
        keys,
        [
            "activeProject",
            "avatarUrl",
            "email",
            "id",
            "isAdmin",
            "locale",
            "name",
            "theme",
            "timezone",
        ],
        "{value}"
    );
    assert!(
        stdout_text(&auto).contains("\"email\":\"ada@example.com\""),
        "{}",
        stdout_text(&auto)
    );
    assert_eq!(stdout_text(&json_flag), stdout_text(&json_mode));
    let _ = stub.finish();
}

#[cfg(target_os = "linux")]
#[test]
fn tables_on_a_pseudo_tty_and_no_color() {
    let home = TempHome::new();
    let dir = tempfile::tempdir().expect("temp daemon dir");
    let config = daemon_config(dir.path(), "wss://intentra.example/api/runner");
    let config = config.to_str().expect("config path is UTF-8");
    let status = run_tty(&home, binary(), &["daemon", "status", "--config", config]);
    assert_eq!(exit_code(&status), Some(5), "{}", stderr_text(&status));
    let raw = strip_carriage_returns(&stdout_text(&status));
    assert!(raw.contains("\u{1b}[31mfalse"), "{raw}");
    let stripped = strip_ansi(&raw);
    assert!(stripped.contains("running  false"), "{stripped}");

    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let doctor = run_tty(&home, binary(), &["doctor"]);
    assert_eq!(exit_code(&doctor), Some(0), "{}", stderr_text(&doctor));
    let doctor_text = strip_ansi(&strip_carriage_returns(&stdout_text(&doctor)));
    assert!(doctor_text.contains("NAME  OK  DETAIL"), "{doctor_text}");
    assert!(
        doctor_text
            .lines()
            .any(|line| line.starts_with("server_url  true")),
        "{doctor_text}"
    );
    let _ = stub.finish();

    let no_color = tty(&home, binary(), &["daemon", "status", "--config", config])
        .env("NO_COLOR", "1")
        .output()
        .expect("run daemon status with NO_COLOR");
    assert!(
        !stdout_text(&no_color).contains("\u{1b}["),
        "{}",
        stdout_text(&no_color)
    );
    let no_color_flag = run_tty(
        &home,
        binary(),
        &["--no-color", "daemon", "status", "--config", config],
    );
    assert!(
        !stdout_text(&no_color_flag).contains("\u{1b}["),
        "{}",
        stdout_text(&no_color_flag)
    );
}

#[test]
fn ndjson_and_plain_render_one_value_per_line() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    for _ in 0..3 {
        stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    }
    let ndjson = run(&home, &["doctor", "--output", "ndjson"]);
    assert_eq!(exit_code(&ndjson), Some(0), "{}", stderr_text(&ndjson));
    let ndjson_text = stdout_text(&ndjson);
    let lines: Vec<&str> = ndjson_text.trim().lines().map(str::trim).collect();
    for line in &lines {
        serde_json::from_str::<Value>(line)
            .unwrap_or_else(|error| panic!("ndjson line is not JSON: {error}: {line}"));
    }

    let plain = run(&home, &["doctor", "--output", "plain"]);
    assert_eq!(exit_code(&plain), Some(0), "{}", stderr_text(&plain));
    let plain_text = stdout_text(&plain);
    let plain_lines: Vec<&str> = plain_text.trim().lines().collect();
    assert_eq!(plain_lines.first().copied(), Some("server_url"));
    assert!(!plain_text.contains('{'), "{plain_text}");

    let report = run(&home, &["doctor", "--output", "json"]);
    assert_eq!(exit_code(&report), Some(0), "{}", stderr_text(&report));
    let checks = json_out(&stdout_text(&report))["checks"]
        .as_array()
        .expect("checks array")
        .len();
    assert_eq!(lines.len(), checks, "{lines:?}");
    assert_eq!(plain_lines.len(), checks, "{plain_lines:?}");
    let _ = stub.finish();
}

#[test]
fn help_catalogue_is_complete() {
    let home = TempHome::new();
    let help = run(&home, &["help", "--json"]);
    let schema = run(&home, &["schema"]);
    for output in [&help, &schema] {
        assert_eq!(exit_code(output), Some(0), "{}", stderr_text(output));
    }
    assert_eq!(help.stdout, schema.stdout, "help --json and schema");
    let text = stdout_text(&help);
    assert!(text.contains("\"schemaVersion\":1"), "{text}");
    let value = json_out(&text);
    assert_eq!(value["schemaVersion"], json!(1), "{value}");
    let commands = value["commands"].as_array().expect("commands array");
    let paths: Vec<&str> = commands
        .iter()
        .map(|command| command["path"].as_str().expect("command path"))
        .collect();
    assert_eq!(
        paths,
        [
            "auth login",
            "auth logout",
            "auth status",
            "whoami",
            "config show",
            "doctor",
            "use",
            "context",
            "daemon register",
            "daemon start",
            "daemon status",
            "daemon doctor",
            "daemon mcp",
            "daemon update",
            "help",
            "schema",
            "agent-guide",
            "completions",
            "man",
            "shell",
            "project list",
            "project show",
            "project create",
            "project update",
            "project archive",
            "project members list",
            "project members add",
            "project members remove",
            "intent list",
            "intent show",
            "intent create",
            "intent messages",
            "intent message",
            "intent answer",
            "intent answers",
            "intent update",
            "intent start",
            "intent pause",
            "intent continue",
            "intent drop",
            "intent resume-stage",
            "intent runner-groups show",
            "intent runner-groups set",
            "intent runner-groups continue-on-auto",
            "intent memory",
            "intent spec",
            "intent spec-accept",
            "intent spec-versions",
            "intent findings",
            "intent plan",
            "intent jobs",
            "intent evidence",
            "intent overview",
            "intent accept",
            "intent rework",
            "intent cancel",
            "intent retry",
            "intent wait",
            "intent watch",
            "runner list",
            "runner show",
            "runner registration-token",
            "runner rotate-token",
            "runner update",
            "runner update-policy",
            "runner batch-pause",
            "runner delete",
            "today",
            "search",
            "notifications list",
            "notifications unread-count",
            "notifications read",
            "notifications read-all",
            "notifications active",
            "memory search",
            "memory graph",
            "memory bundle",
            "memory health",
            "workspace list",
            "workspace create",
            "workspace show",
            "workspace update",
            "workspace use",
            "workspace accept",
            "workspace members list",
            "workspace members add",
            "workspace members role",
            "workspace members remove",
            "workspace invitations list",
            "workspace invitations create",
            "workspace invitations revoke",
            "queue",
            "work",
            "workflow list",
        ]
    );
    for command in commands {
        let path = command["path"].as_str().expect("command path");
        for field in ["summary", "description", "output"] {
            assert!(
                !command[field].as_str().unwrap_or_default().is_empty(),
                "{path}: {field} is empty"
            );
        }
        assert!(
            command["examples"]
                .as_array()
                .is_some_and(|examples| !examples.is_empty()),
            "{path}: examples are empty"
        );
        let arguments: Vec<&str> = command["arguments"]
            .as_array()
            .expect("arguments array")
            .iter()
            .filter_map(Value::as_str)
            .collect();
        assert!(
            arguments.contains(&"--server <URL>"),
            "{path}: {arguments:?}"
        );
        assert!(
            arguments.contains(&"--output <MODE>"),
            "{path}: {arguments:?}"
        );
        assert_eq!(command["defaults"]["--output"], "auto", "{path}");
        let codes: Vec<i64> = command["exitCodes"]
            .as_array()
            .expect("exitCodes array")
            .iter()
            .filter_map(Value::as_i64)
            .collect();
        assert_eq!(codes.first().copied(), Some(0), "{path}: {codes:?}");
        assert!(
            command["relatedTopics"]
                .as_array()
                .is_some_and(|topics| !topics.is_empty()),
            "{path}: relatedTopics are empty"
        );
    }
    let whoami = commands
        .iter()
        .find(|command| command["path"] == "whoami")
        .expect("whoami command");
    assert_eq!(whoami["exitCodes"], json!([0, 1, 2, 3, 4, 6, 7, 8]));
    let update = commands
        .iter()
        .find(|command| command["path"] == "daemon update")
        .expect("daemon update command");
    assert_eq!(update["exitCodes"], json!([0, 1, 2, 3, 4]));
    assert!(!text.contains("archive carries it"), "{text}");
    assert!(!text.contains("refused self-update"), "{text}");
}

#[test]
fn schema_tree_groups_the_shipped_commands() {
    let home = TempHome::new();
    let catalogue = run(&home, &["help", "--json"]);
    let tree = run(&home, &["schema", "--tree"]);
    assert_eq!(
        exit_code(&catalogue),
        Some(0),
        "{}",
        stderr_text(&catalogue)
    );
    assert_eq!(exit_code(&tree), Some(0), "{}", stderr_text(&tree));
    let catalogue = json_out(&stdout_text(&catalogue));
    let tree = json_out(&stdout_text(&tree));
    assert_eq!(tree["schemaVersion"], json!(1), "{tree}");

    let expected: Vec<&str> = catalogue["commands"]
        .as_array()
        .expect("commands array")
        .iter()
        .map(|command| command["path"].as_str().expect("command path"))
        .collect();
    let groups = tree["groups"].as_array().expect("groups array");
    let names: Vec<&str> = groups
        .iter()
        .map(|group| group["name"].as_str().expect("group name"))
        .collect();
    assert_eq!(names.first().copied(), Some("general"), "{names:?}");
    let mut paths = Vec::new();
    for group in groups {
        let name = group["name"].as_str().expect("group name");
        let commands = group["commands"].as_array().expect("group commands");
        assert!(!commands.is_empty(), "{name}: empty group");
        for command in commands {
            let path = command["path"].as_str().expect("command path");
            let expected_group = path.split_once(' ').map_or("general", |(first, _)| first);
            assert_eq!(name, expected_group, "{path} is in group {name}");
            assert!(
                command["summary"]
                    .as_str()
                    .is_some_and(|summary| !summary.is_empty()),
                "{path}: summary is empty"
            );
            paths.push(path);
        }
    }
    let mut listed = paths;
    listed.sort_unstable();
    let mut expected = expected;
    expected.sort_unstable();
    assert_eq!(listed, expected, "the tree lists a different command set");
    for name in [
        "project",
        "runner",
        "intent",
        "workspace",
        "workflow",
        "notifications",
        "memory",
        "auth",
        "daemon",
    ] {
        assert!(names.contains(&name), "{name} group is missing: {names:?}");
    }
    for old in ["projects", "runners", "intents"] {
        assert!(
            !names.contains(&old),
            "the tree lists the old group {old}: {names:?}"
        );
    }
}

#[test]
fn help_topics_and_command_help() {
    let home = TempHome::new();
    for topic in [
        "auth",
        "project",
        "intent",
        "runner",
        "read-models",
        "daemon",
        "output",
        "exit-codes",
        "scripting",
        "agent",
        "repl",
    ] {
        let output = run(&home, &["help", topic]);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "topic {topic}: {}",
            stderr_text(&output)
        );
        assert!(
            !stdout_text(&output).trim().is_empty(),
            "topic {topic} is empty"
        );
    }
    let auth = run(&home, &["help", "auth"]);
    assert!(
        stdout_text(&auth).contains("# Authentication"),
        "{}",
        stdout_text(&auth)
    );

    let literals = [
        "Print the signed-in user from GET /api/auth/me.",
        "intentra whoami",
        "Exit codes: 0, 1, 2, 3, 4, 6, 7, 8",
        "related: auth",
    ];
    let topic_help = run(&home, &["help", "whoami"]);
    let clap_help = run(&home, &["whoami", "--help"]);
    for output in [&topic_help, &clap_help] {
        assert_eq!(exit_code(output), Some(0), "{}", stderr_text(output));
        let text = stdout_text(output);
        for literal in literals {
            assert!(text.contains(literal), "missing {literal:?}: {text}");
        }
    }

    for args in [
        vec!["help", "nope"],
        vec!["nope"],
        vec!["--nope"],
        vec!["help", "projects"],
        vec!["help", "runners"],
        vec!["help", "intents"],
        vec!["projects", "list"],
        vec!["runners", "list"],
        vec!["intents", "list"],
    ] {
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(2),
            "{args:?}: {}",
            stderr_text(&output)
        );
        assert!(
            stderr_text(&output).contains("Usage"),
            "{args:?}: {}",
            stderr_text(&output)
        );
    }
}

#[test]
fn agent_guide_has_every_section() {
    let home = TempHome::new();
    let output = run(&home, &["agent-guide"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    for heading in [
        "# Intentra agent guide",
        "## Authenticate",
        "## Choose a project",
        "## Create an intent",
        "## Answer questions",
        "## Follow a stage",
        "## Inspect evidence",
        "## Accept or rework",
    ] {
        assert!(text.contains(heading), "missing {heading}: {text}");
    }
}

#[test]
fn completions_cover_five_shells() {
    let home = TempHome::new();
    for (shell, marker) in [
        ("bash", "complete"),
        ("zsh", "#compdef"),
        ("fish", "complete -c intentra"),
        ("powershell", "Register-ArgumentCompleter"),
        ("elvish", "complete"),
    ] {
        let output = run(&home, &["completions", shell]);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{shell}: {}",
            stderr_text(&output)
        );
        let text = stdout_text(&output);
        assert!(!text.trim().is_empty(), "{shell} script is empty");
        assert!(text.contains("intentra"), "{shell} script names intentra");
        assert!(text.contains("daemon"), "{shell} script names daemon");
        for group in ["workspace", "queue", "workflow"] {
            assert!(text.contains(group), "{shell} script names {group}");
        }
        assert!(text.contains(marker), "{shell} script contains {marker}");
    }
}

#[test]
fn man_writes_one_page_per_command() {
    let home = TempHome::new();
    let dir = tempfile::tempdir().expect("temp man directory");
    let output = intentra(&home)
        .arg("man")
        .current_dir(dir.path())
        .output()
        .expect("run intentra man");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let man = dir.path().join("man");
    for page in [
        "intentra.1",
        "intentra-auth-login.1",
        "intentra-daemon-status.1",
    ] {
        let path = man.join(page);
        let body =
            std::fs::read_to_string(&path).unwrap_or_else(|error| panic!("{page} exists: {error}"));
        assert!(body.contains(".TH"), "{page} contains .TH");
    }
    let pages = std::fs::read_dir(&man)
        .expect("man directory")
        .filter_map(|entry| entry.ok())
        .filter(|entry| entry.path().extension().and_then(|value| value.to_str()) == Some("1"))
        .count();
    let expected = intentra_runner::cli::catalog::commands().count() + 1;
    assert_eq!(
        pages, expected,
        "one page per command path and the root page"
    );

    let other = intentra(&home)
        .args(["man", "--output", "other"])
        .current_dir(dir.path())
        .output()
        .expect("run intentra man --output other");
    assert_eq!(exit_code(&other), Some(0), "{}", stderr_text(&other));
    assert!(dir.path().join("other").join("intentra.1").exists());
}

#[test]
fn repl_runs_commands_from_stdin() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let input = "help\nnope\nwhoami\nclear\nwhoami\nexit\n";
    let output = run_shell(&home, &["shell"], input);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let stdout = stdout_text(&output);
    let stderr = stderr_text(&output);
    assert!(
        stdout.contains("Intentra is a command-line client"),
        "{stdout}"
    );
    assert!(stdout.contains("Usage"), "{stdout}");
    assert!(stderr.contains("nope"), "{stderr}");
    assert_eq!(
        stdout.matches("\"email\":\"ada@example.com\"").count(),
        2,
        "{stdout}"
    );
    assert!(!stdout.contains("clear"), "clear prints nothing: {stdout}");
    let _ = stub.finish();

    let clear_home = TempHome::new();
    let output = run_shell(&clear_home, &["shell"], "clear\nexit\n");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert!(
        stdout_text(&output).is_empty(),
        "clear prints nothing: {}",
        stdout_text(&output)
    );
}

#[test]
fn shell_applies_its_global_options_to_each_line() {
    let home = TempHome::new();
    let stub_a = StubApi::scripted(Vec::new());
    let stub_b = StubApi::scripted(Vec::new());
    let base_a = stub_a.base_url();
    let base_b = stub_b.base_url();
    home.write_cli_value(&cli_config(
        Some(&base_a),
        &[(base_a.as_str(), "token-a"), (base_b.as_str(), "token-b")],
    ));
    stub_b.push(Response::json(200, me_body("bob@example.com", "Bob", None)));
    let output = run_shell(
        &home,
        &["shell", "--server", &base_b, "--output", "plain"],
        "whoami\n",
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert_eq!(
        stdout_text(&output).trim(),
        "bob@example.com",
        "{}",
        stdout_text(&output)
    );
    assert_eq!(stub_b.finish().len(), 1, "the line used the shell --server");
    assert_eq!(stub_a.finish().len(), 0);

    let json_home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    json_home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let output = run_shell(
        &json_home,
        &["shell", "--output", "plain", "--json"],
        "whoami\n",
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert!(
        stdout_text(&output).contains("\"email\":\"ada@example.com\""),
        "{}",
        stdout_text(&output)
    );
    let _ = stub.finish();
}

fn run_shell(home: &TempHome, args: &[&str], input: &str) -> std::process::Output {
    let mut child = intentra(home)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn intentra shell");
    child
        .stdin
        .take()
        .expect("shell stdin")
        .write_all(input.as_bytes())
        .expect("write the REPL input");
    child.wait_with_output().expect("collect the REPL output")
}

#[cfg(target_os = "linux")]
#[test]
fn repl_history_and_completion_on_a_tty() {
    let home = TempHome::new();
    let output = run_tty_with_input(&home, binary(), &["shell"], "help\nexit\n");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let captured = strip_ansi(&strip_carriage_returns(&stdout_text(&output)));
    assert!(
        captured
            .lines()
            .any(|line| line.trim_start().starts_with("intentra")),
        "the prompt starts with intentra: {captured}"
    );
    let auth = intentra_runner::cli::commands::shell::complete("au");
    assert!(
        auth.iter().any(|candidate| candidate.contains("auth")),
        "{auth:?}"
    );
    let daemon = intentra_runner::cli::commands::shell::complete("daemon st");
    assert!(
        daemon.iter().any(|candidate| candidate.contains("status")),
        "{daemon:?}"
    );
    let path = home.history();
    let history = std::fs::read_to_string(&path)
        .unwrap_or_else(|error| panic!("repl history at {}: {error}", path.display()));
    assert!(history.contains("help"), "history: {history}");
}

#[test]
fn destructive_commands_require_confirmation() {
    let home = TempHome::new();
    let piped = run(&home, &["daemon", "update", "--apply"]);
    assert_eq!(exit_code(&piped), Some(2), "{}", stderr_text(&piped));
    assert!(
        stderr_text(&piped).contains("--yes"),
        "{}",
        stderr_text(&piped)
    );
    assert!(
        !stderr_text(&piped).contains("Continue?"),
        "no prompt without a terminal: {}",
        stderr_text(&piped)
    );

    let authorized = run_legacy(&home, &["update", "--apply", "--yes"]);
    assert_eq!(
        exit_code(&authorized),
        Some(3),
        "{}",
        stderr_text(&authorized)
    );
    assert!(
        !stdout_text(&authorized).contains("Continue?"),
        "{}",
        stdout_text(&authorized)
    );
    assert!(
        !stderr_text(&authorized).contains("Continue?"),
        "{}",
        stderr_text(&authorized)
    );

    #[cfg(target_os = "linux")]
    {
        let declined = run_tty_with_input(&home, binary(), &["daemon", "update", "--apply"], "n\n");
        assert_eq!(exit_code(&declined), Some(1), "{}", stderr_text(&declined));
        let captured = strip_ansi(&strip_carriage_returns(&stdout_text(&declined)));
        assert!(captured.contains("Continue? [y/N]"), "{captured}");
    }
}

#[test]
fn sibling_command_modules_are_wired() {
    let root = intentra_runner::cli::args::command();
    for group in ["project", "intent", "runner"] {
        assert!(
            root.find_subcommand(group).is_some(),
            "{group} is missing from the command tree"
        );
    }
    for group in ["projects", "intents", "runners"] {
        assert!(
            root.find_subcommand(group).is_none(),
            "{group} is an alias of a renamed group"
        );
    }
    assert_eq!(
        intentra_runner::cli::commands::intents::HELP_TOPICS.to_vec(),
        ["project", "intent"]
    );
    assert_eq!(
        intentra_runner::cli::commands::platform::HELP_TOPICS.to_vec(),
        ["runner", "read-models"]
    );
}

#[test]
fn invalid_server_is_usage() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    let flag = intentra(&home)
        .args(["whoami", "--output", "plain", "--server", "not-a-url"])
        .env("INTENTRA_SERVER", &base)
        .output()
        .expect("run whoami --server not-a-url");
    assert_eq!(exit_code(&flag), Some(2), "{}", stderr_text(&flag));
    assert_eq!(
        stderr_text(&flag).trim(),
        "error: invalid --server: not an absolute http(s) URL: not-a-url"
    );

    let env = intentra(&home)
        .args(["whoami", "--output", "plain"])
        .env("INTENTRA_SERVER", "ftp://example.test")
        .output()
        .expect("run whoami with a bad INTENTRA_SERVER");
    assert_eq!(exit_code(&env), Some(2), "{}", stderr_text(&env));
    assert_eq!(
        stderr_text(&env).trim(),
        "error: invalid INTENTRA_SERVER: not an absolute http(s) URL: ftp://example.test"
    );
    assert_eq!(stub.finish().len(), 0);
}

#[test]
fn unknown_server_exits_4() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let before = home.read_cli_bytes();
    let output = run(
        &home,
        &[
            "whoami",
            "--server",
            "https://other.example",
            "--output",
            "plain",
        ],
    );
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    assert_eq!(
        stderr_text(&output).trim(),
        "error: no stored token for https://other.example; run intentra auth login --server https://other.example"
    );
    assert_eq!(home.read_cli_bytes(), before);
    assert_eq!(stub.finish().len(), 0);
}

#[test]
fn missing_token_exits_4() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    let output = intentra(&home)
        .args(["whoami", "--output", "plain"])
        .env("INTENTRA_SERVER", &base)
        .output()
        .expect("run whoami without a token");
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    assert_eq!(
        stderr_text(&output).trim(),
        "error: not signed in; run intentra auth login"
    );
    assert!(!home.has_cli_json(), "no cli.json is created");
    assert_eq!(stub.finish().len(), 0);
}

#[test]
fn doctor_reports_local_and_session_checks() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    let output = run(&home, &["doctor"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let report = json_out(&stdout_text(&output));
    let mut report_keys: Vec<&str> = report
        .as_object()
        .expect("doctor report")
        .keys()
        .map(String::as_str)
        .collect();
    report_keys.sort_unstable();
    assert_eq!(report_keys, ["checks", "ok"], "{report}");
    assert_eq!(report["ok"], json!(true), "{report}");
    let checks = report["checks"].as_array().expect("checks array");
    let names: Vec<&str> = checks
        .iter()
        .map(|check| check["name"].as_str().expect("check name"))
        .collect();
    assert_eq!(names, ["server_url", "token", "session"], "{report}");
    assert_eq!(checks[1]["detail"], "file", "{report}");
    assert_eq!(checks[2]["detail"], EMAIL, "{report}");
    assert!(!names.contains(&"daemon"), "{report}");
    let requests = stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].header("authorization"),
        Some("Bearer token-a"),
        "{requests:?}"
    );
    let combined = format!("{}{}", stdout_text(&output), stderr_text(&output));
    assert!(!combined.contains("token-a"), "{combined}");

    let expired_stub = StubApi::scripted(vec![Response::json(401, unauthorized())]);
    let expired_base = expired_stub.base_url();
    let expired_home = TempHome::new();
    expired_home.write_cli_value(&cli_config(
        Some(&expired_base),
        &[(expired_base.as_str(), "token-a")],
    ));
    let output = run(&expired_home, &["doctor"]);
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    let report = json_out(&stdout_text(&output));
    let session = report["checks"]
        .as_array()
        .expect("checks array")
        .iter()
        .find(|check| check["name"] == "session")
        .expect("session check");
    assert_eq!(session["ok"], json!(false), "{report}");
    assert_eq!(session["detail"], "Session expired", "{report}");
    let _ = expired_stub.finish();

    let closed_home = TempHome::new();
    let unreachable = unbound_url();
    let output = intentra(&closed_home)
        .args(["doctor"])
        .env("INTENTRA_SERVER", &unreachable)
        .env("INTENTRA_TOKEN", "token-a")
        .output()
        .expect("run doctor against a closed port");
    assert_eq!(exit_code(&output), Some(1), "{}", stderr_text(&output));
    let report = json_out(&stdout_text(&output));
    assert_eq!(report["ok"], json!(false), "{report}");

    let empty_stub = StubApi::scripted(Vec::new());
    let empty_base = empty_stub.base_url();
    let empty_home = TempHome::new();
    let output = intentra(&empty_home)
        .args(["doctor"])
        .env("INTENTRA_SERVER", &empty_base)
        .output()
        .expect("run doctor with an empty HOME");
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    let report = json_out(&stdout_text(&output));
    let token = report["checks"]
        .as_array()
        .expect("checks array")
        .iter()
        .find(|check| check["name"] == "token")
        .expect("token check");
    assert_eq!(
        token["detail"], "not signed in; run intentra auth login",
        "{report}"
    );
    assert_eq!(empty_stub.finish().len(), 0);
}

#[test]
fn auth_status_reads_me_from_the_selected_host() {
    let home = TempHome::new();
    let stub_a = StubApi::scripted(Vec::new());
    let stub_b = StubApi::scripted(Vec::new());
    let base_a = stub_a.base_url();
    let base_b = stub_b.base_url();
    home.write_cli_value(&cli_config(
        Some(&base_a),
        &[(base_a.as_str(), "token-a"), (base_b.as_str(), "token-b")],
    ));
    stub_a.push(Response::json(200, me_body(EMAIL, "Ada", None)));
    stub_b.push(Response::json(200, me_body("bob@example.com", "Bob", None)));

    let output = run(&home, &["auth", "status"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    assert!(text.contains(&format!("\"server\":\"{base_a}\"")), "{text}");
    assert!(text.contains("\"email\":\"ada@example.com\""), "{text}");
    assert!(text.contains("\"name\":\"Ada\""), "{text}");
    assert!(
        text.contains("\"expiresAt\":\"2026-12-17T00:00:00.000Z\""),
        "{text}"
    );
    let requests = stub_a.finish();
    let me_requests = requests
        .iter()
        .filter(|request| request.path() == "/api/auth/me")
        .collect::<Vec<_>>();
    assert_eq!(me_requests.len(), 1, "{requests:?}");
    assert_eq!(
        me_requests[0].header("authorization"),
        Some("Bearer token-a"),
        "{requests:?}"
    );

    let output = run(&home, &["auth", "status", "--server", &base_b]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    assert!(text.contains(&format!("\"server\":\"{base_b}\"")), "{text}");
    let requests = stub_b.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(
        requests[0].header("authorization"),
        Some("Bearer token-b"),
        "{requests:?}"
    );

    let empty_home = TempHome::new();
    let output = intentra(&empty_home)
        .args(["auth", "status", "--output", "plain"])
        .env("INTENTRA_SERVER", "http://127.0.0.1:1")
        .output()
        .expect("run auth status with an empty HOME");
    assert_eq!(exit_code(&output), Some(4), "{}", stderr_text(&output));
    assert_eq!(
        stderr_text(&output).trim(),
        "error: not signed in; run intentra auth login"
    );
}
