mod support;

use serde_json::{Value, json};
use support::*;

const AT: &str = "2026-12-13T00:00:00.000Z";
const USER: &str = "3d0f1d10-0000-4000-8000-000000000001";
const INVITATION: &str = "3d0f1d10-0000-4000-8000-000000000002";
const NOTIFICATION: &str = "3d0f1d10-0000-4000-8000-000000000003";

fn workspace_ref(key: &str) -> Value {
    json!({"key": key, "name": "Demo", "role": "owner", "projectCount": 1})
}

fn workspace_detail(key: &str) -> Value {
    json!({
        "id": "w1",
        "key": key,
        "name": "Demo",
        "reservedInteractiveShare": 10,
        "createdAt": AT,
        "role": "owner",
        "counts": {"projects": 1, "members": 2},
    })
}

fn member() -> Value {
    json!({"userId": USER, "email": "ada@example.com", "name": "Ada", "role": "editor", "createdAt": AT})
}

fn invitation() -> Value {
    json!({
        "id": INVITATION,
        "email": null,
        "role": "editor",
        "status": "pending",
        "createdAt": AT,
        "expiresAt": "2026-12-20T00:00:00.000Z",
        "acceptedAt": null,
        "revokedAt": null,
    })
}

fn queue_view(workspace_key: &str) -> Value {
    json!({
        "workspaceKey": workspace_key,
        "generatedAt": AT,
        "totals": {"queued": 1, "active": 0, "capacity": 2, "free": 2, "reserved": 1},
        "projects": [{
            "projectKey": "demo",
            "projectName": "Demo",
            "queued": 1,
            "active": 0,
            "items": [],
        }],
        "runners": [],
    })
}

fn work_view(workspace_key: &str) -> Value {
    json!({
        "workspace": {
            "key": workspace_key,
            "name": "Demo",
            "role": "owner",
            "projectCount": 1,
            "reservedInteractiveShare": 10,
        },
        "projects": [],
        "attention": [],
        "segments": {"all": 0, "mine": 0, "active": 0, "queued": 0, "done": 0},
        "intents": {"items": [], "nextCursor": null},
        "queue": queue_view(workspace_key),
        "health": {
            "results": [],
            "checks": {"windowMs": 86400000, "passed": 0, "failed": 0},
            "runners": [],
        },
        "generatedAt": AT,
    })
}

fn notifications_view() -> Value {
    json!({
        "items": [{
            "id": "n1",
            "kind": "question",
            "title": "Answer the question",
            "intentId": null,
            "questionId": null,
            "questionCount": 0,
            "taskId": null,
            "runnerId": null,
            "projectKeys": ["demo"],
            "createdAt": AT,
            "ageMs": 1000,
            "notificationIds": [NOTIFICATION],
        }],
        "total": 1,
        "generatedAt": AT,
    })
}

fn context_body(active_workspace: Option<&str>, active_project: Option<&str>) -> String {
    let user = json!({
        "id": "u1",
        "email": "ada@example.com",
        "name": "Ada",
        "avatarUrl": null,
        "locale": "en",
        "isAdmin": false,
        "theme": "dark",
        "timezone": null,
        "activeProject": active_project,
        "activeWorkspace": active_workspace,
    });
    let active_workspace = active_workspace.map(workspace_ref).unwrap_or(Value::Null);
    let active_project = active_project
        .map(|key| json!({"id": "p1", "key": key, "name": "Demo", "role": "owner"}))
        .unwrap_or(Value::Null);
    json!({
        "user": user,
        "workspaces": [workspace_ref("demo-ws"), workspace_ref("other")],
        "activeWorkspace": active_workspace,
        "activeProject": active_project,
        "projects": [],
    })
    .to_string()
}

fn api(request: &RecordedRequest) -> Response {
    match (request.method.as_str(), request.path()) {
        ("GET", "/api/me/context") => {
            Response::json(200, context_body(Some("demo-ws"), Some("demo")))
        }
        ("PATCH", "/api/me/context") => {
            Response::json(200, context_body(Some("demo-ws"), Some("demo")))
        }
        ("GET", "/api/workspaces") => Response::json(
            200,
            json!({"items": [workspace_ref("demo-ws"), workspace_ref("other")]}).to_string(),
        ),
        ("POST", "/api/workspaces") => {
            Response::json(201, workspace_detail("platform").to_string())
        }
        ("GET", "/api/workspaces/demo-ws") => {
            Response::json(200, workspace_detail("demo-ws").to_string())
        }
        ("GET", "/api/workspaces/other") => {
            Response::json(200, workspace_detail("other").to_string())
        }
        ("PATCH", "/api/workspaces/other") => {
            Response::json(200, workspace_detail("renamed-ws").to_string())
        }
        ("GET", "/api/workspaces/other/queue") => {
            Response::json(200, queue_view("other").to_string())
        }
        ("POST", "/api/invitations/accept") => {
            Response::json(200, workspace_ref("demo-ws").to_string())
        }
        ("GET", "/api/workspaces/demo-ws/members") => Response::json(
            200,
            json!({"items": [member()], "nextCursor": null}).to_string(),
        ),
        ("POST", "/api/workspaces/demo-ws/members") => Response::json(201, member().to_string()),
        ("PATCH", path) if path.starts_with("/api/workspaces/demo-ws/members/") => {
            Response::json(200, member().to_string())
        }
        ("DELETE", path) if path.starts_with("/api/workspaces/demo-ws/members/") => {
            Response::new(204, "application/json", Vec::new())
        }
        ("GET", "/api/workspaces/demo-ws/invitations") => {
            Response::json(200, json!({"items": [invitation()]}).to_string())
        }
        ("POST", "/api/workspaces/demo-ws/invitations") => Response::json(
            201,
            json!({
                "invitation": invitation(),
                "token": "invite-secret",
                "link": "https://intentra.example/invite/invite-secret",
                "emailSent": false,
            })
            .to_string(),
        ),
        ("DELETE", path) if path.starts_with("/api/workspaces/demo-ws/invitations/") => {
            Response::new(204, "application/json", Vec::new())
        }
        ("GET", "/api/workspaces/demo-ws/queue") => {
            Response::json(200, queue_view("demo-ws").to_string())
        }
        ("GET", "/api/workspaces/demo-ws/work") => {
            Response::json(200, work_view("demo-ws").to_string())
        }
        ("GET", "/api/workspaces/other/work") => {
            Response::json(200, work_view("other").to_string())
        }
        ("GET", "/api/workspaces/demo-ws/notifications/active") => {
            Response::json(200, notifications_view().to_string())
        }
        ("GET", "/api/workspaces/other/notifications/active") => {
            Response::json(200, notifications_view().to_string())
        }
        ("GET", "/api/workflows") => Response::json(
            200,
            json!({"items": [{
                "id": "intent",
                "title": "Intent",
                "scope": "intent",
                "stages": [{"id": "spec", "kind": "spec", "title": "Spec"}],
            }]})
            .to_string(),
        ),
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

fn request_body(request: &RecordedRequest) -> Value {
    serde_json::from_str(&request.body)
        .unwrap_or_else(|error| panic!("expected a JSON body, got {error}: {:?}", request.body))
}

type RequestCase = (
    Vec<&'static str>,
    &'static str,
    String,
    Option<&'static str>,
    Option<Value>,
);

#[test]
fn runs_workspace_queue_work_and_workflow_commands() {
    let cases: Vec<RequestCase> = vec![
        (
            vec!["workspace", "list", "--output", "json"],
            "GET",
            "/api/workspaces".to_string(),
            None,
            None,
        ),
        (
            vec![
                "workspace",
                "create",
                "--key",
                "platform",
                "--name",
                "Platform",
            ],
            "POST",
            "/api/workspaces".to_string(),
            None,
            Some(json!({"key": "platform", "name": "Platform"})),
        ),
        (
            vec!["workspace", "show"],
            "GET",
            "/api/workspaces/demo-ws".to_string(),
            None,
            None,
        ),
        (
            vec!["workspace", "show", "--workspace", "other"],
            "GET",
            "/api/workspaces/other".to_string(),
            None,
            None,
        ),
        (
            vec![
                "workspace",
                "update",
                "--workspace",
                "other",
                "--name",
                "Renamed",
                "--key",
                "renamed-ws",
                "--reserved-interactive-share",
                "20",
            ],
            "PATCH",
            "/api/workspaces/other".to_string(),
            None,
            Some(json!({
                "name": "Renamed",
                "key": "renamed-ws",
                "reservedInteractiveShare": 20,
            })),
        ),
        (
            vec!["workspace", "use", "demo-ws"],
            "PATCH",
            "/api/me/context".to_string(),
            None,
            Some(json!({"workspaceKey": "demo-ws"})),
        ),
        (
            vec!["workspace", "accept", "--token", "invite-secret"],
            "POST",
            "/api/invitations/accept".to_string(),
            None,
            Some(json!({"token": "invite-secret"})),
        ),
        (
            vec!["workspace", "members", "list"],
            "GET",
            "/api/workspaces/demo-ws/members".to_string(),
            None,
            None,
        ),
        (
            vec![
                "workspace",
                "members",
                "add",
                "--email",
                "ada@example.com",
                "--role",
                "editor",
            ],
            "POST",
            "/api/workspaces/demo-ws/members".to_string(),
            None,
            Some(json!({"email": "ada@example.com", "role": "editor"})),
        ),
        (
            vec!["workspace", "members", "role", USER, "--role", "owner"],
            "PATCH",
            format!("/api/workspaces/demo-ws/members/{USER}"),
            None,
            Some(json!({"role": "owner"})),
        ),
        (
            vec!["workspace", "members", "remove", USER, "--yes"],
            "DELETE",
            format!("/api/workspaces/demo-ws/members/{USER}"),
            None,
            None,
        ),
        (
            vec!["workspace", "invitations", "list"],
            "GET",
            "/api/workspaces/demo-ws/invitations".to_string(),
            None,
            None,
        ),
        (
            vec![
                "workspace",
                "invitations",
                "create",
                "--email",
                "ada@example.com",
                "--role",
                "editor",
            ],
            "POST",
            "/api/workspaces/demo-ws/invitations".to_string(),
            None,
            Some(json!({"role": "editor", "email": "ada@example.com"})),
        ),
        (
            vec!["workspace", "invitations", "create", "--role", "viewer"],
            "POST",
            "/api/workspaces/demo-ws/invitations".to_string(),
            None,
            Some(json!({"role": "viewer"})),
        ),
        (
            vec!["workspace", "invitations", "revoke", INVITATION, "--yes"],
            "DELETE",
            format!("/api/workspaces/demo-ws/invitations/{INVITATION}"),
            None,
            None,
        ),
        (
            vec!["queue"],
            "GET",
            "/api/workspaces/demo-ws/queue".to_string(),
            None,
            None,
        ),
        (
            vec!["queue", "--workspace", "other"],
            "GET",
            "/api/workspaces/other/queue".to_string(),
            None,
            None,
        ),
        (
            vec!["work"],
            "GET",
            "/api/workspaces/demo-ws/work".to_string(),
            None,
            None,
        ),
        (
            vec![
                "work",
                "--workspace",
                "other",
                "--project",
                "demo",
                "--segment",
                "active",
                "--cursor",
                "abc",
                "--limit",
                "10",
            ],
            "GET",
            "/api/workspaces/other/work".to_string(),
            Some("project=demo&segment=active&cursor=abc&limit=10"),
            None,
        ),
        (
            vec!["workflow", "list"],
            "GET",
            "/api/workflows".to_string(),
            None,
            None,
        ),
        (
            vec!["notifications", "active"],
            "GET",
            "/api/workspaces/demo-ws/notifications/active".to_string(),
            None,
            None,
        ),
        (
            vec!["notifications", "active", "--workspace", "other"],
            "GET",
            "/api/workspaces/other/notifications/active".to_string(),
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
fn workspace_defaults_to_the_active_workspace_or_uses_the_override() {
    let (home, stub) = setup();
    let output = run(&home, &["queue", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert_eq!(
        stub.requests_to("/api/me/context").len(),
        1,
        "the default workspace comes from GET /api/me/context"
    );
    find(&stub, "GET", "/api/workspaces/demo-ws/queue");
    let _ = stub.finish();

    let (home, stub) = setup();
    let output = run(
        &home,
        &["queue", "--workspace", "other", "--output", "json"],
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert!(
        stub.requests_to("/api/me/context").is_empty(),
        "--workspace skips the active workspace lookup"
    );
    find(&stub, "GET", "/api/workspaces/other/queue");
    let _ = stub.finish();

    let home = TempHome::new();
    let stub = StubApi::handler(|request: &RecordedRequest| match request.path() {
        "/api/me/context" => Response::json(200, context_body(None, None)),
        _ => api(request),
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let output = run(&home, &["work", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(2), "{}", stderr_text(&output));
    assert!(
        stderr_text(&output).contains("no active workspace"),
        "{}",
        stderr_text(&output)
    );
    assert_eq!(stub.count(), 1, "only the context lookup is sent");
    let _ = stub.finish();
}

#[test]
fn workspace_commands_render_plain_and_json() {
    let (home, stub) = setup();

    let list = run(&home, &["workspace", "list", "--output", "plain"]);
    assert_eq!(exit_code(&list), Some(0), "{}", stderr_text(&list));
    assert_eq!(
        stdout_text(&list),
        "demo-ws\nother\n",
        "{}",
        stdout_text(&list)
    );

    let list_json = run(&home, &["workspace", "list", "--output", "json"]);
    assert_eq!(
        exit_code(&list_json),
        Some(0),
        "{}",
        stderr_text(&list_json)
    );
    let rows = json_out(&stdout_text(&list_json));
    assert_eq!(rows[0]["key"], json!("demo-ws"), "{rows}");
    assert_eq!(rows[0]["role"], json!("owner"), "{rows}");

    for (args, expected) in [
        (vec!["workspace", "show"], "demo-ws"),
        (vec!["workspace", "use", "demo-ws"], "demo-ws"),
        (vec!["workspace", "members", "list"], "ada@example.com"),
        (vec!["workspace", "invitations", "list"], INVITATION),
        (vec!["queue"], "demo-ws"),
        (vec!["work"], AT),
        (vec!["workflow", "list"], "intent"),
        (vec!["notifications", "active"], "n1"),
    ] {
        let mut plain = args.clone();
        plain.extend(["--output", "plain"]);
        let output = run(&home, &plain);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{plain:?}: {}",
            stderr_text(&output)
        );
        assert_eq!(
            stdout_text(&output).trim(),
            expected,
            "{plain:?}: {}",
            stdout_text(&output)
        );
    }

    let accepted = run(
        &home,
        &[
            "workspace",
            "accept",
            "--token",
            "invite-secret",
            "--output",
            "json",
        ],
    );
    assert_eq!(exit_code(&accepted), Some(0), "{}", stderr_text(&accepted));
    assert_eq!(json_out(&stdout_text(&accepted))["key"], json!("demo-ws"));
    let combined = format!("{}{}", stdout_text(&accepted), stderr_text(&accepted));
    assert!(!combined.contains("invite-secret"), "{combined}");

    let created = run(
        &home,
        &[
            "workspace",
            "invitations",
            "create",
            "--role",
            "editor",
            "--output",
            "plain",
        ],
    );
    assert_eq!(exit_code(&created), Some(0), "{}", stderr_text(&created));
    assert_eq!(
        stdout_text(&created).trim(),
        "invite-secret",
        "{}",
        stdout_text(&created)
    );

    let _ = stub.finish();
}

#[test]
fn context_reads_the_workspace_read_model() {
    let (home, stub) = setup();
    let output = run(&home, &["context", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let context = json_out(&stdout_text(&output));
    assert_eq!(context["server"], json!(stub.base_url()), "{context}");
    assert_eq!(context["workspace"], json!("demo-ws"), "{context}");
    assert_eq!(context["project"], json!("demo"), "{context}");
    assert_eq!(
        context["workspaces"][0]["key"],
        json!("demo-ws"),
        "{context}"
    );
    assert_eq!(
        stub.requests_to("/api/me/context").len(),
        1,
        "context reads GET /api/me/context"
    );
    assert!(
        stub.requests_to("/api/auth/me").is_empty(),
        "context no longer reads GET /api/auth/me"
    );
    let _ = stub.finish();

    let home = TempHome::new();
    let stub = StubApi::handler(|request: &RecordedRequest| match request.path() {
        "/api/me/context" => Response::json(200, context_body(None, None)),
        _ => api(request),
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let output = run(&home, &["context", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let context = json_out(&stdout_text(&output));
    assert_eq!(context["workspace"], Value::Null, "{context}");
    assert_eq!(context["project"], Value::Null, "{context}");
    let _ = stub.finish();
}

#[test]
fn workspace_usage_errors_send_no_request() {
    for args in [
        vec!["workspace", "members", "remove", USER],
        vec!["workspace", "invitations", "revoke", INVITATION],
        vec!["workspace", "update"],
        vec![
            "workspace",
            "members",
            "role",
            "not a segment",
            "--role",
            "owner",
        ],
        vec!["queue", "--workspace", "not a segment"],
        vec!["work", "--segment", "nope"],
        vec!["work", "--limit", "0"],
        vec!["work", "--limit", "51"],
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
        let _ = stub.finish();
    }
}

#[test]
fn workspace_api_errors_map_to_exit_codes() {
    let cases = [
        (403, 4, vec!["workspace", "show"]),
        (
            409,
            7,
            vec!["workspace", "create", "--key", "demo", "--name", "Demo"],
        ),
        (
            422,
            8,
            vec!["workspace", "accept", "--token", "invite-secret"],
        ),
        (
            404,
            6,
            vec!["workspace", "invitations", "revoke", INVITATION, "--yes"],
        ),
    ];
    for (status, expected, args) in cases {
        let home = TempHome::new();
        let stub = StubApi::handler(move |request: &RecordedRequest| {
            match (request.method.as_str(), request.path()) {
                ("GET", "/api/me/context") => {
                    Response::json(200, context_body(Some("demo-ws"), Some("demo")))
                }
                _ => Response::json(
                    status,
                    json!({"code": "TEST", "message": "request rejected"}).to_string(),
                ),
            }
        });
        let base = stub.base_url();
        home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(expected),
            "status {status}: {}",
            stderr_text(&output)
        );
        let _ = stub.finish();
    }
}
