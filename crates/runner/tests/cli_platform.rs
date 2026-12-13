mod support;

use serde_json::{Value, json};
use support::*;

const RUNNER: &str = "3d0f1d10-0000-4000-8000-000000000010";
const NOTIFICATION: &str = "3d0f1d10-0000-4000-8000-000000000011";
const AT: &str = "2026-12-03T00:00:00.000Z";

fn me_body(active_project: Option<&str>) -> String {
    json!({
        "id": "u1",
        "email": "ada@example.com",
        "name": "Ada",
        "avatarUrl": null,
        "locale": "en",
        "isAdmin": false,
        "theme": "dark",
        "timezone": null,
        "activeProject": active_project,
    })
    .to_string()
}

fn runner_value() -> Value {
    json!({
        "id": RUNNER,
        "name": "build-01",
        "ownerUserId": "u1",
        "os": "linux",
        "arch": "x86_64",
        "version": "0.4.0",
        "capabilities": ["git"],
        "adapters": [{"id": "codex", "label": "Codex"}],
        "maxConcurrentJobs": 2,
        "cpuCores": 8,
        "cpuLoadPercent": 12,
        "memoryUsedBytes": 1024,
        "memoryTotalBytes": 4096,
        "status": "online",
        "lastSeenAt": AT,
        "batchPausedAt": null,
        "revokedAt": null,
        "pinnedVersion": null,
        "autoUpdate": true,
        "latestVersion": "0.4.0",
        "updateAvailable": false,
        "lastUpdate": null,
    })
}

fn runner_detail_body() -> String {
    json!({
        "runner": runner_value(),
        "ownerName": "Ada",
        "projectKeys": ["demo"],
        "activeJob": null,
        "lastJob": null,
        "heartbeat": {"lastSeenAt": AT, "ageMs": 12},
        "branch": "main",
        "commit": "abc123",
        "prUrl": null,
        "diff": {"files": 1, "additions": 2, "deletions": 3},
    })
    .to_string()
}

fn today_body() -> String {
    json!({
        "project": {"key": "demo", "name": "Demo", "role": "owner"},
        "requiresYou": {"escalations": [], "awaitingAcceptance": []},
        "inMotion": [],
        "runners": [],
        "week": {
            "days": [
                {"date": "2026-11-27", "accepted": 0},
                {"date": "2026-11-28", "accepted": 1},
                {"date": "2026-11-29", "accepted": 0},
                {"date": "2026-11-30", "accepted": 2},
                {"date": "2026-12-01", "accepted": 0},
                {"date": "2026-12-02", "accepted": 1},
                {"date": "2026-12-03", "accepted": 0},
            ],
            "total": 4,
        },
    })
    .to_string()
}

fn search_body() -> String {
    json!({
        "query": "add",
        "projects": [{
            "id": "p1",
            "kind": "project",
            "title": "Demo",
            "subtitle": null,
            "projectKey": "demo",
            "score": 0.9,
        }],
        "intents": [{
            "id": "i1",
            "kind": "intent",
            "title": "Add search",
            "subtitle": "building",
            "projectKey": "demo",
            "score": 0.8,
        }],
        "runners": [],
        "memory": [],
        "total": 2,
    })
    .to_string()
}

fn notifications_body() -> String {
    json!({
        "items": [
            {
                "id": NOTIFICATION,
                "kind": "escalation",
                "status": "unread",
                "title": "Answer the question",
                "project": {"key": "demo", "name": "Demo"},
                "intentId": "i1",
                "runnerId": null,
                "createdAt": AT,
                "readAt": null,
                "resolvedAt": null,
            },
            {
                "id": "3d0f1d10-0000-4000-8000-000000000012",
                "kind": "acceptance",
                "status": "read",
                "title": "Intent accepted",
                "project": null,
                "intentId": null,
                "runnerId": null,
                "createdAt": AT,
                "readAt": AT,
                "resolvedAt": null,
            },
        ],
        "nextCursor": null,
        "unreadCount": 2,
    })
    .to_string()
}

fn memory_search_body() -> String {
    json!({
        "items": [{
            "id": "m1",
            "kind": "trap",
            "text": "A stale lock blocks the deploy",
            "score": 0.75,
            "meta": {"path": "scripts/deploy.sh"},
        }],
        "degraded": false,
    })
    .to_string()
}

fn memory_graph_body() -> String {
    json!({
        "nodes": [{"id": "n1", "kind": "intent", "label": "Add search", "meta": {"status": "building"}}],
        "edges": [{"from": "n1", "to": "n1", "kind": "relates_to"}],
        "updatedAt": AT,
        "degraded": false,
    })
    .to_string()
}

fn memory_health_body() -> String {
    json!({
        "degraded": false,
        "services": [
            {"service": "falkordb", "ok": true, "since": AT, "error": null},
            {"service": "qdrant", "ok": true, "since": AT, "error": null},
            {"service": "ollama", "ok": true, "since": AT, "error": null},
        ],
    })
    .to_string()
}

fn memory_bundle_body() -> String {
    json!({
        "claims": [{
            "id": "c1",
            "key": "deploy-probe",
            "statement": "The deploy probe passes",
            "status": "fresh",
            "verifiedAt": AT,
        }],
        "decisions": [{"id": "d1"}],
    })
    .to_string()
}

fn api(request: &RecordedRequest) -> Response {
    match (request.method.as_str(), request.path()) {
        ("GET", "/api/auth/me") => Response::json(200, me_body(Some("demo"))),
        ("GET", "/api/runners") => Response::json(
            200,
            json!({"items": [runner_value()], "nextCursor": null}).to_string(),
        ),
        ("GET", "/api/projects/demo/runners") => Response::json(
            200,
            json!({"items": [runner_value()], "nextCursor": null}).to_string(),
        ),
        ("GET", "/api/projects/other/runners") => {
            Response::json(200, json!({"items": [], "nextCursor": null}).to_string())
        }
        ("GET", path) if path.starts_with("/api/runners/") => {
            Response::json(200, runner_detail_body())
        }
        ("POST", "/api/projects/demo/runners/registration-token") => Response::json(
            201,
            json!({"token": "reg-secret", "expiresAt": AT}).to_string(),
        ),
        ("POST", path) if path.ends_with("/rotate-token") => {
            Response::json(200, json!({"token": "runner-secret-2"}).to_string())
        }
        ("PATCH", path) if path.starts_with("/api/runners/") => {
            let mut runner = runner_value();
            runner["name"] = json!("build-02");
            Response::json(200, runner.to_string())
        }
        ("PUT", path) if path.ends_with("/batch-pause") => {
            let mut runner = runner_value();
            runner["batchPausedAt"] = json!(AT);
            Response::json(200, runner.to_string())
        }
        ("PUT", path) if path.ends_with("/update-policy") => {
            Response::new(204, "application/json", Vec::new())
        }
        ("DELETE", path) if path.starts_with("/api/runners/") => {
            Response::new(204, "application/json", Vec::new())
        }
        ("GET", "/api/today") => Response::json(200, today_body()),
        ("GET", "/api/search") => Response::json(200, search_body()),
        ("GET", "/api/notifications") => Response::json(200, notifications_body()),
        ("GET", "/api/notifications/unread-count") => {
            Response::json(200, json!({"count": 2}).to_string())
        }
        ("PATCH", path) if path.starts_with("/api/notifications/") => Response::json(
            200,
            json!({"id": NOTIFICATION, "status": "read", "readAt": AT, "unreadCount": 1})
                .to_string(),
        ),
        ("POST", "/api/notifications/read-all") => {
            Response::json(200, json!({"updated": 2, "unreadCount": 0}).to_string())
        }
        ("GET", "/api/projects/demo/memory/search") => Response::json(200, memory_search_body()),
        ("GET", "/api/projects/other/memory/search") => {
            Response::json(200, json!({"items": [], "degraded": false}).to_string())
        }
        ("GET", "/api/projects/demo/memory/graph") => Response::json(200, memory_graph_body()),
        ("GET", "/api/projects/demo/memory/bundle") => Response::json(200, memory_bundle_body()),
        ("GET", "/api/memory/health") => Response::json(200, memory_health_body()),
        _ => Response::json(200, "{}"),
    }
}

fn setup() -> (TempHome, StubApi) {
    let home = TempHome::new();
    let stub = StubApi::handler(api);
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    (home, stub)
}

fn find(stub: &StubApi, method: &str, path: &str) -> RecordedRequest {
    stub.requests()
        .into_iter()
        .find(|request| request.method == method && request.path() == path)
        .unwrap_or_else(|| panic!("missing {method} {path}; got {:?}", stub.requests()))
}

fn json_out(text: &str) -> Value {
    serde_json::from_str(text.trim())
        .unwrap_or_else(|error| panic!("expected JSON, got {error}: {text:?}"))
}

type RequestCase = (
    Vec<&'static str>,
    &'static str,
    String,
    Option<&'static str>,
    Option<Value>,
);

fn request_body(request: &RecordedRequest) -> Value {
    serde_json::from_str(&request.body)
        .unwrap_or_else(|error| panic!("expected a JSON body, got {error}: {:?}", request.body))
}

#[test]
fn platform_commands_send_the_documented_requests() {
    let cases: Vec<RequestCase> = vec![
        (
            vec!["runner", "list", "--project", "demo", "--output", "json"],
            "GET",
            "/api/projects/demo/runners".to_string(),
            None,
            None,
        ),
        (
            vec![
                "runner",
                "list",
                "--project",
                "demo",
                "--cursor",
                "abc",
                "--limit",
                "10",
                "--output",
                "json",
            ],
            "GET",
            "/api/projects/demo/runners".to_string(),
            Some("cursor=abc&limit=10"),
            None,
        ),
        (
            vec![
                "runner", "list", "--all", "--limit", "10", "--output", "json",
            ],
            "GET",
            "/api/runners".to_string(),
            Some("limit=10"),
            None,
        ),
        (
            vec!["runner", "show", RUNNER, "--output", "json"],
            "GET",
            format!("/api/runners/{RUNNER}"),
            None,
            None,
        ),
        (
            vec!["runner", "registration-token", "--project", "demo", "--yes"],
            "POST",
            "/api/projects/demo/runners/registration-token".to_string(),
            None,
            None,
        ),
        (
            vec!["runner", "rotate-token", RUNNER, "--yes"],
            "POST",
            format!("/api/runners/{RUNNER}/rotate-token"),
            None,
            None,
        ),
        (
            vec!["runner", "update", RUNNER, "--name", "build-02"],
            "PATCH",
            format!("/api/runners/{RUNNER}"),
            None,
            Some(json!({"name": "build-02"})),
        ),
        (
            vec!["runner", "batch-pause", RUNNER, "--paused", "true"],
            "PUT",
            format!("/api/runners/{RUNNER}/batch-pause"),
            None,
            Some(json!({"paused": true})),
        ),
        (
            vec!["runner", "batch-pause", RUNNER, "--paused", "false"],
            "PUT",
            format!("/api/runners/{RUNNER}/batch-pause"),
            None,
            Some(json!({"paused": false})),
        ),
        (
            vec![
                "runner",
                "update-policy",
                RUNNER,
                "--pinned-version",
                "0.4.0",
                "--auto-update",
            ],
            "PUT",
            format!("/api/runners/{RUNNER}/update-policy"),
            None,
            Some(json!({"pinnedVersion": "0.4.0", "autoUpdate": true})),
        ),
        (
            vec!["runner", "update-policy", RUNNER],
            "PUT",
            format!("/api/runners/{RUNNER}/update-policy"),
            None,
            Some(json!({"pinnedVersion": null, "autoUpdate": false})),
        ),
        (
            vec!["runner", "delete", RUNNER, "--yes"],
            "DELETE",
            format!("/api/runners/{RUNNER}"),
            None,
            None,
        ),
        (
            vec!["today", "--project", "demo", "--output", "json"],
            "GET",
            "/api/today".to_string(),
            Some("project=demo"),
            None,
        ),
        (
            vec!["search", "add search", "--limit", "10", "--output", "json"],
            "GET",
            "/api/search".to_string(),
            Some("q=add%20search&limit=10"),
            None,
        ),
        (
            vec!["search", "deploy", "--output", "json"],
            "GET",
            "/api/search".to_string(),
            Some("q=deploy"),
            None,
        ),
        (
            vec!["notifications", "list", "--output", "json"],
            "GET",
            "/api/notifications".to_string(),
            Some("sort=newest"),
            None,
        ),
        (
            vec![
                "notifications",
                "list",
                "--cursor",
                "abc",
                "--limit",
                "5",
                "--output",
                "json",
            ],
            "GET",
            "/api/notifications".to_string(),
            Some("cursor=abc&limit=5&sort=newest"),
            None,
        ),
        (
            vec![
                "notifications",
                "list",
                "--limit",
                "5",
                "--unread",
                "--sort",
                "unread_first",
                "--output",
                "json",
            ],
            "GET",
            "/api/notifications".to_string(),
            Some("limit=5&unread=true&sort=unread_first"),
            None,
        ),
        (
            vec!["notifications", "unread-count", "--output", "json"],
            "GET",
            "/api/notifications/unread-count".to_string(),
            None,
            None,
        ),
        (
            vec!["notifications", "read", NOTIFICATION, "--output", "json"],
            "PATCH",
            format!("/api/notifications/{NOTIFICATION}/read"),
            None,
            None,
        ),
        (
            vec!["notifications", "read-all", "--output", "json"],
            "POST",
            "/api/notifications/read-all".to_string(),
            None,
            None,
        ),
        (
            vec![
                "memory",
                "search",
                "root cause",
                "--project",
                "demo",
                "--kind",
                "trap",
                "--limit",
                "5",
                "--output",
                "json",
            ],
            "GET",
            "/api/projects/demo/memory/search".to_string(),
            Some("q=root%20cause&kind=trap&limit=5"),
            None,
        ),
        (
            vec!["memory", "graph", "--project", "demo", "--output", "json"],
            "GET",
            "/api/projects/demo/memory/graph".to_string(),
            None,
            None,
        ),
        (
            vec!["memory", "bundle", "--project", "demo", "--output", "json"],
            "GET",
            "/api/projects/demo/memory/bundle".to_string(),
            None,
            None,
        ),
        (
            vec!["memory", "health", "--output", "json"],
            "GET",
            "/api/memory/health".to_string(),
            None,
            None,
        ),
    ];
    for (args, method, path, query, body) in cases {
        let (home, stub) = setup();
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{args:?}: {}",
            stderr_text(&output)
        );
        let request = find(&stub, method, &path);
        assert_eq!(
            request.header("authorization"),
            Some("Bearer token-a"),
            "{args:?}"
        );
        assert_eq!(request.query(), query.unwrap_or(""), "{args:?}");
        if let Some(expected) = body {
            assert_eq!(request_body(&request), expected, "{args:?}");
        }
        let _ = stub.finish();
    }
}

#[test]
fn active_project_is_the_default_target() {
    for (args, path) in [
        (
            vec!["runner", "list", "--output", "json"],
            "/api/projects/demo/runners",
        ),
        (
            vec!["memory", "search", "deploy", "--output", "json"],
            "/api/projects/demo/memory/search",
        ),
        (
            vec!["memory", "bundle", "--output", "json"],
            "/api/projects/demo/memory/bundle",
        ),
        (vec!["today", "--output", "json"], "/api/today"),
    ] {
        let (home, stub) = setup();
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{args:?}: {}",
            stderr_text(&output)
        );
        find(&stub, "GET", "/api/auth/me");
        let request = find(&stub, "GET", path);
        if path == "/api/today" {
            assert_eq!(request.query(), "project=demo", "{args:?}");
        }
        let _ = stub.finish();
    }

    let (home, stub) = setup();
    let output = run(
        &home,
        &[
            "memory",
            "search",
            "deploy",
            "--project",
            "other",
            "--output",
            "json",
        ],
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert!(
        stub.requests_to("/api/auth/me").is_empty(),
        "--project skips the active project lookup"
    );
    find(&stub, "GET", "/api/projects/other/memory/search");
    let _ = stub.finish();

    let home = TempHome::new();
    let stub = StubApi::handler(|request: &RecordedRequest| match request.path() {
        "/api/auth/me" => Response::json(200, me_body(None)),
        _ => api(request),
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let today = run(&home, &["today", "--output", "json"]);
    assert_eq!(exit_code(&today), Some(0), "{}", stderr_text(&today));
    let request = find(&stub, "GET", "/api/today");
    assert_eq!(
        request.query(),
        "",
        "no active project means a global today"
    );

    let missing = run(&home, &["memory", "search", "deploy", "--output", "json"]);
    assert_eq!(exit_code(&missing), Some(2), "{}", stderr_text(&missing));
    assert!(
        stderr_text(&missing).contains("no active project"),
        "{}",
        stderr_text(&missing)
    );
    let _ = stub.finish();
}

#[test]
fn json_and_table_output_are_stable() {
    let (home, stub) = setup();

    let list = run(
        &home,
        &["runner", "list", "--project", "demo", "--output", "json"],
    );
    assert_eq!(exit_code(&list), Some(0), "{}", stderr_text(&list));
    let runners = json_out(&stdout_text(&list));
    assert_eq!(runners[0]["id"], json!(RUNNER), "{runners}");
    assert_eq!(runners[0]["status"], json!("online"), "{runners}");

    let list_table = run(
        &home,
        &["runner", "list", "--project", "demo", "--output", "table"],
    );
    assert_eq!(
        exit_code(&list_table),
        Some(0),
        "{}",
        stderr_text(&list_table)
    );
    let table = stdout_text(&list_table);
    assert!(
        table.starts_with("ID  NAME  STATUS  OS  ARCH  VERSION  LASTSEENAT"),
        "{table}"
    );
    for expected in [RUNNER, "build-01", "online", "linux", "x86_64", "0.4.0"] {
        assert!(table.contains(expected), "{expected}: {table}");
    }

    let show = run(&home, &["runner", "show", RUNNER, "--output", "table"]);
    assert_eq!(exit_code(&show), Some(0), "{}", stderr_text(&show));
    let show_table = stdout_text(&show);
    for expected in ["ownerName", "Ada", "heartbeat", "abc123"] {
        assert!(show_table.contains(expected), "{expected}: {show_table}");
    }

    let token = run(
        &home,
        &[
            "runner",
            "registration-token",
            "--project",
            "demo",
            "--yes",
            "--output",
            "plain",
        ],
    );
    assert_eq!(exit_code(&token), Some(0), "{}", stderr_text(&token));
    assert_eq!(
        stdout_text(&token).trim(),
        "reg-secret",
        "{}",
        stdout_text(&token)
    );

    let token_json = run(
        &home,
        &[
            "runner",
            "registration-token",
            "--project",
            "demo",
            "--yes",
            "--output",
            "json",
        ],
    );
    assert_eq!(
        exit_code(&token_json),
        Some(0),
        "{}",
        stderr_text(&token_json)
    );
    let issued = json_out(&stdout_text(&token_json));
    assert_eq!(issued["token"], json!("reg-secret"), "{issued}");
    assert_eq!(issued["expiresAt"], json!(AT), "{issued}");

    let rotated = run(
        &home,
        &[
            "runner",
            "rotate-token",
            RUNNER,
            "--yes",
            "--output",
            "json",
        ],
    );
    assert_eq!(exit_code(&rotated), Some(0), "{}", stderr_text(&rotated));
    assert_eq!(
        json_out(&stdout_text(&rotated))["token"],
        json!("runner-secret-2")
    );

    let policy = run(
        &home,
        &[
            "runner",
            "update-policy",
            RUNNER,
            "--pinned-version",
            "0.4.0",
            "--auto-update",
            "--output",
            "json",
        ],
    );
    assert_eq!(exit_code(&policy), Some(0), "{}", stderr_text(&policy));
    let policy_json = json_out(&stdout_text(&policy));
    assert_eq!(policy_json["id"], json!(RUNNER), "{policy_json}");
    assert_eq!(
        policy_json["pinnedVersion"],
        json!("0.4.0"),
        "{policy_json}"
    );
    assert_eq!(policy_json["autoUpdate"], json!(true), "{policy_json}");

    let policy_table = run(
        &home,
        &["runner", "update-policy", RUNNER, "--output", "table"],
    );
    assert_eq!(
        exit_code(&policy_table),
        Some(0),
        "{}",
        stderr_text(&policy_table)
    );
    let table = stdout_text(&policy_table);
    for expected in ["id", RUNNER, "pinnedVersion", "autoUpdate", "false"] {
        assert!(table.contains(expected), "{expected}: {table}");
    }

    let renamed = run(
        &home,
        &[
            "runner", "update", RUNNER, "--name", "build-02", "--output", "json",
        ],
    );
    assert_eq!(exit_code(&renamed), Some(0), "{}", stderr_text(&renamed));
    let renamed_json = json_out(&stdout_text(&renamed));
    assert_eq!(renamed_json["name"], json!("build-02"), "{renamed_json}");

    let paused = run(
        &home,
        &[
            "runner",
            "batch-pause",
            RUNNER,
            "--paused",
            "true",
            "--output",
            "json",
        ],
    );
    assert_eq!(exit_code(&paused), Some(0), "{}", stderr_text(&paused));
    let paused_json = json_out(&stdout_text(&paused));
    assert_eq!(paused_json["batchPausedAt"], json!(AT), "{paused_json}");

    let bundle = run(
        &home,
        &["memory", "bundle", "--project", "demo", "--output", "json"],
    );
    assert_eq!(exit_code(&bundle), Some(0), "{}", stderr_text(&bundle));
    let bundle_json = json_out(&stdout_text(&bundle));
    assert_eq!(bundle_json["claims"][0]["id"], json!("c1"), "{bundle_json}");
    let bundle_plain = run(
        &home,
        &["memory", "bundle", "--project", "demo", "--output", "plain"],
    );
    assert_eq!(
        exit_code(&bundle_plain),
        Some(0),
        "{}",
        stderr_text(&bundle_plain)
    );
    assert!(
        stdout_text(&bundle_plain).contains("c1"),
        "{}",
        stdout_text(&bundle_plain)
    );

    let deleted = run(
        &home,
        &["runner", "delete", RUNNER, "--yes", "--output", "json"],
    );
    assert_eq!(exit_code(&deleted), Some(0), "{}", stderr_text(&deleted));
    let deleted_json = json_out(&stdout_text(&deleted));
    assert_eq!(deleted_json["id"], json!(RUNNER), "{deleted_json}");
    assert_eq!(deleted_json["revoked"], json!(true), "{deleted_json}");

    let deleted_table = run(
        &home,
        &["runner", "delete", RUNNER, "--yes", "--output", "table"],
    );
    assert_eq!(
        exit_code(&deleted_table),
        Some(0),
        "{}",
        stderr_text(&deleted_table)
    );
    let table = stdout_text(&deleted_table);
    for expected in ["id", RUNNER, "revoked", "true"] {
        assert!(table.contains(expected), "{expected}: {table}");
    }

    let search = run(&home, &["search", "add", "--output", "table"]);
    assert_eq!(exit_code(&search), Some(0), "{}", stderr_text(&search));
    let search_table = stdout_text(&search);
    assert!(
        search_table.starts_with("KIND  TITLE  PROJECTKEY  SCORE"),
        "{search_table}"
    );
    for expected in ["project", "Demo", "intent", "Add search", "demo", "0.9"] {
        assert!(
            search_table.contains(expected),
            "{expected}: {search_table}"
        );
    }

    let search_json = run(&home, &["search", "add", "--output", "json"]);
    assert_eq!(
        exit_code(&search_json),
        Some(0),
        "{}",
        stderr_text(&search_json)
    );
    let hit = json_out(&stdout_text(&search_json));
    assert_eq!(hit["total"], json!(2), "{hit}");
    assert_eq!(hit["intents"][0]["title"], json!("Add search"), "{hit}");

    let notifications = run(&home, &["notifications", "list", "--output", "json"]);
    assert_eq!(
        exit_code(&notifications),
        Some(0),
        "{}",
        stderr_text(&notifications)
    );
    let items = json_out(&stdout_text(&notifications));
    assert_eq!(items[0]["id"], json!(NOTIFICATION), "{items}");
    assert_eq!(items[0]["status"], json!("unread"), "{items}");

    let notifications_table = run(&home, &["notifications", "list", "--output", "table"]);
    assert_eq!(
        exit_code(&notifications_table),
        Some(0),
        "{}",
        stderr_text(&notifications_table)
    );
    let table = stdout_text(&notifications_table);
    assert!(
        table.starts_with("ID  STATUS  KIND  TITLE  CREATEDAT"),
        "{table}"
    );
    assert!(table.contains("Answer the question"), "{table}");

    let unread = run(
        &home,
        &["notifications", "unread-count", "--output", "json"],
    );
    assert_eq!(exit_code(&unread), Some(0), "{}", stderr_text(&unread));
    assert_eq!(json_out(&stdout_text(&unread))["count"], json!(2));

    let memory = run(
        &home,
        &[
            "memory",
            "search",
            "deploy",
            "--project",
            "demo",
            "--output",
            "table",
        ],
    );
    assert_eq!(exit_code(&memory), Some(0), "{}", stderr_text(&memory));
    let memory_table = stdout_text(&memory);
    assert!(
        memory_table.starts_with("ID  KIND  SCORE  TEXT"),
        "{memory_table}"
    );
    assert!(memory_table.contains("trap"), "{memory_table}");
    assert!(
        memory_table.contains("A stale lock blocks the deploy"),
        "{memory_table}"
    );

    let graph = run(
        &home,
        &["memory", "graph", "--project", "demo", "--output", "json"],
    );
    assert_eq!(exit_code(&graph), Some(0), "{}", stderr_text(&graph));
    assert_eq!(
        json_out(&stdout_text(&graph))["nodes"][0]["id"],
        json!("n1")
    );

    let health = run(&home, &["memory", "health", "--output", "json"]);
    assert_eq!(exit_code(&health), Some(0), "{}", stderr_text(&health));
    assert_eq!(json_out(&stdout_text(&health))["degraded"], json!(false));

    let today = run(&home, &["today", "--project", "demo", "--output", "json"]);
    assert_eq!(exit_code(&today), Some(0), "{}", stderr_text(&today));
    assert_eq!(
        json_out(&stdout_text(&today))["project"]["key"],
        json!("demo")
    );
    let _ = stub.finish();
}

#[test]
fn destructive_and_token_commands_need_yes_without_a_terminal() {
    for args in [
        vec!["runner", "delete", RUNNER],
        vec!["runner", "rotate-token", RUNNER],
        vec!["runner", "registration-token", "--project", "demo"],
    ] {
        let (home, stub) = setup();
        let output = run(&home, &args);
        assert_eq!(exit_code(&output), Some(2), "{args:?}");
        assert!(
            stderr_text(&output).contains("--yes"),
            "{args:?}: {}",
            stderr_text(&output)
        );
        assert_eq!(stub.count(), 0, "{args:?} sends no request");
    }
}

#[test]
fn api_errors_map_to_exit_codes() {
    let cases = [
        (404, 6, vec!["runner", "show", RUNNER, "--output", "json"]),
        (
            409,
            7,
            vec![
                "runner",
                "rotate-token",
                RUNNER,
                "--yes",
                "--output",
                "json",
            ],
        ),
        (
            400,
            8,
            vec!["runner", "update-policy", RUNNER, "--output", "json"],
        ),
        (500, 1, vec!["memory", "health", "--output", "json"]),
    ];
    for (status, expected, args) in cases {
        let home = TempHome::new();
        let stub = StubApi::scripted(vec![Response::json(
            status,
            json!({"code": "TEST", "message": "request rejected"}).to_string(),
        )]);
        let base = stub.base_url();
        home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(expected),
            "status {status}: {}",
            stderr_text(&output)
        );
        assert!(
            !stdout_text(&output).contains("request rejected"),
            "status {status}: stdout stays empty: {}",
            stdout_text(&output)
        );
        let _ = stub.finish();
    }
}

#[test]
fn search_encodes_the_query_text() {
    let (home, stub) = setup();
    let output = run(&home, &["search", "café & bar", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let request = find(&stub, "GET", "/api/search");
    assert_eq!(request.query(), "q=caf%C3%A9%20%26%20bar", "{request:?}");
    let _ = stub.finish();
}

#[test]
fn usage_errors_send_no_request() {
    for args in [
        vec!["runner", "show", "not a segment"],
        vec!["runner", "update", RUNNER],
        vec!["runner", "batch-pause", RUNNER],
        vec!["runner", "batch-pause", RUNNER, "--paused", "maybe"],
        vec!["runner", "list", "--project", "demo", "--limit", "0"],
        vec!["runner", "list", "--project", "demo", "--limit", "51"],
        vec!["memory", "search", "x", "--kind", "nope"],
        vec!["notifications", "list", "--sort", "oldest"],
    ] {
        let (home, stub) = setup();
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(2),
            "{args:?}: {}",
            stderr_text(&output)
        );
        assert_eq!(stub.count(), 0, "{args:?} sends no request");
    }
}

#[test]
fn help_topics_describe_the_platform_commands() {
    let home = TempHome::new();
    for (topic, expected) in [
        ("runner", "registration-token"),
        ("runner", "rotate-token"),
        ("read-models", "notifications"),
        ("read-models", "memory"),
        ("runner update-policy", "--pinned-version"),
        ("runner delete", "bindings stay"),
    ] {
        let output = run(&home, &["help", topic]);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "help {topic}: {}",
            stderr_text(&output)
        );
        assert!(
            stdout_text(&output).contains(expected),
            "help {topic} contains {expected}: {}",
            stdout_text(&output)
        );
    }
    let help = run(&home, &["help", "--json"]);
    assert_eq!(exit_code(&help), Some(0), "{}", stderr_text(&help));
    let text = stdout_text(&help);
    for path in [
        "runner registration-token",
        "today",
        "search",
        "notifications unread-count",
        "memory health",
    ] {
        assert!(text.contains(path), "catalogue lists {path}: {text}");
    }
}
