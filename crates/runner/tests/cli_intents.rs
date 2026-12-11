mod support;

use std::io::Write;
use std::process::Stdio;

use serde_json::{Value, json};
use support::*;

const INTENT: &str = "3d0f1d10-0000-4000-8000-000000000001";
const ESCALATION: &str = "3d0f1d10-0000-4000-8000-000000000002";
const USER: &str = "3d0f1d10-0000-4000-8000-000000000003";
const AT: &str = "2026-12-03T00:00:00.000Z";

type ExpectedRequest = (&'static str, String, Option<Value>);
type ProjectCommandCase = (Vec<&'static str>, Vec<ExpectedRequest>);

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

fn intent(status: &str) -> String {
    json!({
        "id": INTENT,
        "projectId": "p1",
        "title": "Add search",
        "statement": "A search box",
        "status": status,
        "createdBy": "u1",
        "createdAt": AT,
        "acceptedAt": null,
    })
    .to_string()
}

fn overview(status: &str, stages: Value) -> String {
    json!({
        "intent": {
            "id": INTENT,
            "projectId": "p1",
            "title": "Add search",
            "statement": "A search box",
            "status": status,
            "createdBy": "u1",
            "createdAt": AT,
            "acceptedAt": null,
        },
        "project": {"key": "demo", "name": "Demo"},
        "stages": stages,
        "activeJob": null,
        "lastEvent": null,
        "next": null,
    })
    .to_string()
}

fn detail() -> String {
    json!({
        "intent": serde_json::from_str::<Value>(&intent("clarifying")).expect("intent JSON"),
        "card": null,
        "participants": [],
        "openEscalations": [{
            "id": ESCALATION,
            "intentId": INTENT,
            "stage": "intake",
            "question": "Which store?",
            "context": "Both are available",
            "options": [
                {"id": "a", "label": "Postgres"},
                {"id": "b", "label": "SQLite"}
            ],
            "recommendation": null,
            "defaultOption": "a",
            "expiresAt": null,
            "status": "open",
            "answerOption": null,
            "answerNote": null,
            "answeredBy": null,
            "answeredAt": null,
            "decisionId": null
        }],
    })
    .to_string()
}

fn message() -> String {
    json!({
        "id": "m1",
        "intentId": INTENT,
        "role": "user",
        "body": "Keep the API stable",
        "author": {"userId": "u1", "name": "Ada", "avatarUrl": null},
        "createdAt": AT,
    })
    .to_string()
}

fn answer_result() -> String {
    json!({
        "escalation": serde_json::from_str::<Value>(&detail()).expect("detail JSON")["openEscalations"][0],
        "decision": {"id": "d1"},
    })
    .to_string()
}

fn list(values: Value) -> String {
    json!({"items": values, "nextCursor": null}).to_string()
}

fn api(request: &RecordedRequest) -> Response {
    let path = request.path();
    match (request.method.as_str(), path) {
        ("GET", "/api/auth/me") => Response::json(200, me_body(Some("demo"))),
        ("GET", "/api/projects") => Response::json(200, list(json!([]))),
        ("GET", "/api/projects/demo") => Response::json(
            200,
            json!({
                "id": "p1",
                "key": "demo",
                "name": "Demo",
                "description": null,
                "repoUrl": null,
                "defaultBranch": "main",
                "workspaceId": "w1",
                "workspaceKey": "demo-ws",
                "createdBy": "u1",
                "createdAt": AT,
                "archivedAt": null,
            })
            .to_string(),
        ),
        ("GET", "/api/intents") => Response::json(200, list(json!([]))),
        ("GET", p) if p.ends_with("/spec/versions") => Response::json(200, list(json!([]))),
        ("GET", p)
            if p.ends_with("/messages")
                || p.ends_with("/findings")
                || p.ends_with("/jobs")
                || p.ends_with("/members") =>
        {
            Response::json(200, list(json!([])))
        }
        ("GET", p) if p.ends_with("/spec") => Response::json(
            200,
            json!({
                "spec": {
                    "id": "s1",
                    "intentId": INTENT,
                    "version": 1,
                    "bodyMd": "# Spec",
                    "status": "approved",
                    "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
                    "createdAt": AT,
                },
                "requirements": [],
                "dodRows": [],
            })
            .to_string(),
        ),
        ("GET", p) if p.ends_with("/plan") => Response::json(
            200,
            json!({
                "tasks": [{
                    "id": "t1",
                    "title": "Task",
                    "spec": "Do it",
                    "dependsOn": [],
                    "paths": [],
                    "acceptance": ["it works"],
                    "reviewLens": "code",
                }]
            })
            .to_string(),
        ),
        ("GET", p) if p.ends_with("/evidence") => Response::json(
            200,
            json!({
                "decisions": [],
                "findings": [],
                "verdicts": [],
                "stages": [],
                "jobs": [],
                "gates": [],
                "metrics": {
                    "durationMs": null,
                    "humanWaitMs": 0,
                    "attempts": 0,
                    "inputTokens": 0,
                    "outputTokens": 0,
                    "findingsByClass": {},
                    "gates": {"pass": 0, "fail": 0, "skipped": 0},
                },
                "acceptance": null,
            })
            .to_string(),
        ),
        ("GET", p) if p.ends_with("/overview") => {
            Response::json(200, overview("clarifying", json!([])))
        }
        ("GET", p) if p.starts_with("/api/intents/") => Response::json(200, detail()),
        ("POST", p) if p.ends_with("/messages") => Response::json(201, message()),
        ("POST", p) if p.ends_with("/answer") => Response::json(200, answer_result()),
        ("POST", _) => Response::json(200, intent("accepted")),
        ("DELETE", _) => Response::new(204, "application/json", Vec::new()),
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

#[test]
fn projects_commands_send_the_documented_requests() {
    let cases: Vec<ProjectCommandCase> = vec![
        (
            vec!["projects", "list", "--output", "json"],
            vec![("GET", "/api/projects".to_string(), None)],
        ),
        (
            vec!["projects", "show", "--project", "demo", "--output", "json"],
            vec![("GET", "/api/projects/demo".to_string(), None)],
        ),
        (
            vec![
                "projects",
                "create",
                "--key",
                "demo",
                "--name",
                "Demo",
                "--description",
                "A demo",
                "--repo-url",
                "https://git.example/demo",
                "--default-branch",
                "trunk",
            ],
            vec![(
                "POST",
                "/api/projects".to_string(),
                Some(json!({
                    "key": "demo",
                    "name": "Demo",
                    "description": "A demo",
                    "repoUrl": "https://git.example/demo",
                    "defaultBranch": "trunk",
                })),
            )],
        ),
        (
            vec![
                "projects",
                "update",
                "--project",
                "demo",
                "--name",
                "Renamed",
                "--default-branch",
                "main",
            ],
            vec![(
                "PATCH",
                "/api/projects/demo".to_string(),
                Some(json!({"name": "Renamed", "defaultBranch": "main"})),
            )],
        ),
        (
            vec!["projects", "archive", "--project", "demo", "--yes"],
            vec![("DELETE", "/api/projects/demo".to_string(), None)],
        ),
        (
            vec!["projects", "members", "list", "--project", "demo"],
            vec![
                ("GET", "/api/projects/demo".to_string(), None),
                ("GET", "/api/workspaces/demo-ws/members".to_string(), None),
            ],
        ),
        (
            vec![
                "projects",
                "members",
                "add",
                "--project",
                "demo",
                "--email",
                "ada@example.com",
                "--role",
                "editor",
            ],
            vec![
                ("GET", "/api/projects/demo".to_string(), None),
                (
                    "POST",
                    "/api/workspaces/demo-ws/members".to_string(),
                    Some(json!({"email": "ada@example.com", "role": "editor"})),
                ),
            ],
        ),
        (
            vec![
                "projects",
                "members",
                "remove",
                "--project",
                "demo",
                USER,
                "--yes",
            ],
            vec![
                ("GET", "/api/projects/demo".to_string(), None),
                (
                    "DELETE",
                    format!("/api/workspaces/demo-ws/members/{USER}"),
                    None,
                ),
            ],
        ),
    ];
    for (args, requests) in cases {
        let (home, stub) = setup();
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{args:?}: {}",
            stderr_text(&output)
        );
        for (method, path, body) in requests {
            let request = find(&stub, method, &path);
            assert_eq!(
                request.header("authorization"),
                Some("Bearer token-a"),
                "{args:?} {method} {path}"
            );
            if let Some(expected) = body {
                assert_eq!(request_body(&request), expected, "{args:?}");
            }
        }
        assert!(
            stub.requests_to("/api/projects/demo/members").is_empty(),
            "{args:?} sent a project-member request: {:?}",
            stub.requests()
        );
        let _ = stub.finish();
    }
}

#[test]
fn intents_commands_send_the_documented_requests() {
    let cases: Vec<(Vec<&str>, &str, String, Option<Value>)> = vec![
        (
            vec!["intents", "list", "--project", "demo", "--output", "json"],
            "GET",
            "/api/intents".to_string(),
            None,
        ),
        (
            vec!["intents", "show", INTENT, "--output", "json"],
            "GET",
            format!("/api/intents/{INTENT}"),
            None,
        ),
        (
            vec![
                "intents",
                "create",
                "--project",
                "demo",
                "--title",
                "Add search",
                "--statement",
                "A search box",
            ],
            "POST",
            "/api/projects/demo/intents".to_string(),
            Some(json!({"title": "Add search", "statement": "A search box"})),
        ),
        (
            vec!["intents", "messages", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/messages"),
            None,
        ),
        (
            vec![
                "intents",
                "message",
                INTENT,
                "--body",
                "Keep the API stable",
            ],
            "POST",
            format!("/api/intents/{INTENT}/messages"),
            Some(json!({"body": "Keep the API stable"})),
        ),
        (
            vec![
                "intents",
                "answer",
                INTENT,
                "--escalation",
                ESCALATION,
                "--option",
                "a",
            ],
            "POST",
            format!("/api/intents/{INTENT}/answer"),
            Some(json!({"escalationId": ESCALATION, "optionId": "a"})),
        ),
        (
            vec![
                "intents",
                "answer",
                INTENT,
                "--escalation",
                ESCALATION,
                "--text",
                "Use Postgres",
            ],
            "POST",
            format!("/api/intents/{INTENT}/answer"),
            Some(json!({"escalationId": ESCALATION, "customAnswer": "Use Postgres"})),
        ),
        (
            vec!["intents", "spec", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/spec"),
            None,
        ),
        (
            vec!["intents", "spec-accept", INTENT],
            "POST",
            format!("/api/intents/{INTENT}/spec/accept"),
            None,
        ),
        (
            vec!["intents", "spec-versions", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/spec/versions"),
            None,
        ),
        (
            vec!["intents", "findings", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/findings"),
            None,
        ),
        (
            vec!["intents", "plan", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/plan"),
            None,
        ),
        (
            vec!["intents", "jobs", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/jobs"),
            None,
        ),
        (
            vec!["intents", "evidence", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/evidence"),
            None,
        ),
        (
            vec!["intents", "overview", INTENT],
            "GET",
            format!("/api/intents/{INTENT}/overview"),
            None,
        ),
        (
            vec!["intents", "accept", INTENT, "--yes"],
            "POST",
            format!("/api/intents/{INTENT}/accept"),
            None,
        ),
        (
            vec![
                "intents",
                "rework",
                INTENT,
                "--reason",
                "Cover the empty input",
                "--target",
                "plan",
            ],
            "POST",
            format!("/api/intents/{INTENT}/rework"),
            Some(json!({"reason": "Cover the empty input", "target": "plan"})),
        ),
        (
            vec!["intents", "cancel", INTENT, "--yes"],
            "POST",
            format!("/api/intents/{INTENT}/cancel"),
            None,
        ),
        (
            vec!["intents", "retry", INTENT],
            "POST",
            format!("/api/intents/{INTENT}/retry"),
            None,
        ),
        (
            vec!["intents", "resume", INTENT],
            "POST",
            format!("/api/intents/{INTENT}/stages/resume"),
            None,
        ),
    ];
    for (args, method, path, body) in cases {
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
        if let Some(expected) = body {
            assert_eq!(request_body(&request), expected, "{args:?}");
        }
        let _ = stub.finish();
    }

    let (home, stub) = setup();
    let output = run(
        &home,
        &["intents", "list", "--project", "demo", "--output", "json"],
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let request = find(&stub, "GET", "/api/intents");
    assert_eq!(request.query(), "project=demo", "{request:?}");
    let _ = stub.finish();
}

#[test]
fn active_project_is_the_default_target() {
    let (home, stub) = setup();
    let output = run(&home, &["projects", "show", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    find(&stub, "GET", "/api/auth/me");
    find(&stub, "GET", "/api/projects/demo");
    let _ = stub.finish();

    let (home, stub) = setup();
    let output = run(&home, &["intents", "list", "--output", "json"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    find(&stub, "GET", "/api/auth/me");
    let request = find(&stub, "GET", "/api/intents");
    assert_eq!(request.query(), "project=demo", "{request:?}");
    let _ = stub.finish();
}

#[test]
fn create_answer_spec_accept_sequence() {
    let home = TempHome::new();
    let stub = StubApi::scripted(vec![
        Response::json(201, intent("draft")),
        Response::json(200, answer_result()),
        Response::json(
            200,
            json!({
                "spec": {
                    "id": "s1",
                    "intentId": INTENT,
                    "version": 1,
                    "bodyMd": "# Spec",
                    "status": "approved",
                    "sha256": "0000000000000000000000000000000000000000000000000000000000000000",
                    "createdAt": AT,
                },
                "requirements": [],
                "dodRows": [],
            })
            .to_string(),
        ),
        Response::json(200, intent("accepted")),
    ]);
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let created = run(
        &home,
        &[
            "intents",
            "create",
            "--project",
            "demo",
            "--title",
            "Add search",
            "--statement",
            "A search box",
        ],
    );
    assert_eq!(exit_code(&created), Some(0), "{}", stderr_text(&created));

    let answered = run(
        &home,
        &[
            "intents",
            "answer",
            INTENT,
            "--escalation",
            ESCALATION,
            "--option",
            "a",
        ],
    );
    assert_eq!(exit_code(&answered), Some(0), "{}", stderr_text(&answered));

    let spec = run(&home, &["intents", "spec", INTENT]);
    assert_eq!(exit_code(&spec), Some(0), "{}", stderr_text(&spec));

    let accepted = run(&home, &["intents", "spec-accept", INTENT]);
    assert_eq!(exit_code(&accepted), Some(0), "{}", stderr_text(&accepted));

    let requests = stub.finish();
    assert_eq!(requests.len(), 4, "{requests:?}");
    assert_eq!(
        (requests[0].method.as_str(), requests[0].path()),
        ("POST", "/api/projects/demo/intents")
    );
    assert_eq!(
        (requests[1].method.as_str(), requests[1].path()),
        ("POST", &format!("/api/intents/{INTENT}/answer")[..])
    );
    assert_eq!(
        (requests[2].method.as_str(), requests[2].path()),
        ("GET", &format!("/api/intents/{INTENT}/spec")[..])
    );
    assert_eq!(
        (requests[3].method.as_str(), requests[3].path()),
        ("POST", &format!("/api/intents/{INTENT}/spec/accept")[..])
    );
}

#[test]
fn create_reads_the_statement_from_stdin() {
    let (home, stub) = setup();
    let mut child = intentra(&home)
        .args([
            "intents",
            "create",
            "--project",
            "demo",
            "--title",
            "Add search",
            "--file",
            "-",
        ])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("spawn intentra");
    child
        .stdin
        .take()
        .expect("stdin")
        .write_all(b"A search box\n")
        .expect("write the statement");
    let output = child.wait_with_output().expect("wait for intentra");
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let request_file = find(&stub, "POST", "/api/projects/demo/intents");
    assert_eq!(
        request_body(&request_file),
        json!({"title": "Add search", "statement": "A search box\n"})
    );
    let _ = stub.finish();

    let (home, stub) = setup();
    let statement = home.path().join("statement.md");
    std::fs::write(&statement, "A statement from a file").expect("write the statement file");
    let path = statement.to_str().expect("the statement path is UTF-8");
    let output = run(
        &home,
        &[
            "intents",
            "create",
            "--project",
            "demo",
            "--title",
            "Add search",
            "--file",
            path,
        ],
    );
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let request_file = find(&stub, "POST", "/api/projects/demo/intents");
    assert_eq!(
        request_body(&request_file),
        json!({"title": "Add search", "statement": "A statement from a file"})
    );
    let _ = stub.finish();
}

#[test]
fn json_output_is_stable() {
    let home = TempHome::new();
    let stub = StubApi::handler(|request: &RecordedRequest| match request.path() {
        "/api/intents" => Response::json(
            200,
            json!({
                "items": [{
                    "id": INTENT,
                    "project": {"key": "demo", "name": "Demo"},
                    "title": "Add search",
                    "status": "building",
                    "stage": {"kind": "build", "status": "running"},
                    "runner": null,
                    "activeSince": AT,
                    "elapsedMs": 10,
                    "findings": {"open": 0, "blocking": 0},
                    "diff": {"files": 0, "additions": 0, "deletions": 0},
                    "branch": null,
                    "commit": null,
                    "prUrl": null,
                    "createdAt": AT,
                    "acceptedAt": null
                }],
                "nextCursor": null,
            })
            .to_string(),
        ),
        _ => api(request),
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let list = run(
        &home,
        &["intents", "list", "--project", "demo", "--output", "json"],
    );
    assert_eq!(exit_code(&list), Some(0), "{}", stderr_text(&list));
    let rows = json_out(&stdout_text(&list));
    assert_eq!(rows[0]["id"], json!(INTENT), "{rows}");
    assert_eq!(rows[0]["status"], json!("building"), "{rows}");
    assert_eq!(rows[0]["stage"], json!("build"), "{rows}");
    assert_eq!(rows[0]["title"], json!("Add search"), "{rows}");
    assert_eq!(rows[0]["updated"], json!(AT), "{rows}");

    let table = run(
        &home,
        &["intents", "list", "--project", "demo", "--output", "table"],
    );
    assert_eq!(exit_code(&table), Some(0), "{}", stderr_text(&table));
    let table_text = stdout_text(&table);
    assert!(
        table_text.starts_with("ID  STATUS  STAGE  TITLE  UPDATED"),
        "{table_text}"
    );
    for expected in [INTENT, "building", "build", "Add search", AT] {
        assert!(table_text.contains(expected), "{expected}: {table_text}");
    }

    let show = run(&home, &["intents", "show", INTENT, "--output", "json"]);
    assert_eq!(exit_code(&show), Some(0), "{}", stderr_text(&show));
    let detail = json_out(&stdout_text(&show));
    assert_eq!(
        detail["openEscalations"][0]["options"][0]["id"],
        json!("a"),
        "{detail}"
    );

    let plain = run(&home, &["intents", "show", INTENT, "--output", "plain"]);
    assert_eq!(exit_code(&plain), Some(0), "{}", stderr_text(&plain));
    assert_eq!(
        stdout_text(&plain).trim(),
        INTENT,
        "{}",
        stdout_text(&plain)
    );

    let table_show = run(&home, &["intents", "show", INTENT, "--output", "table"]);
    assert_eq!(
        exit_code(&table_show),
        Some(0),
        "{}",
        stderr_text(&table_show)
    );
    let table_show_text = stdout_text(&table_show);
    for expected in [ESCALATION, "\"id\":\"a\"", "\"id\":\"b\""] {
        assert!(
            table_show_text.contains(expected),
            "{expected}: {table_show_text}"
        );
    }
    let _ = stub.finish();
}

#[test]
fn api_errors_map_to_exit_codes() {
    let cases = [(404, 6), (409, 7), (400, 8), (401, 4), (500, 1)];
    for (status, expected) in cases {
        let home = TempHome::new();
        let stub = StubApi::scripted(vec![Response::json(
            status,
            json!({"code": "TEST", "message": "request rejected"}).to_string(),
        )]);
        let base = stub.base_url();
        home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
        let output = run(&home, &["intents", "findings", INTENT, "--json"]);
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
fn destructive_commands_need_yes_without_a_terminal() {
    for args in [
        vec!["projects", "archive", "--project", "demo"],
        vec!["projects", "members", "remove", "--project", "demo", USER],
        vec!["intents", "accept", INTENT],
        vec!["intents", "cancel", INTENT],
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
fn usage_errors_send_no_request() {
    for args in [
        vec!["projects", "update", "--project", "demo"],
        vec!["intents", "create", "--project", "demo", "--title", "T"],
        vec![
            "intents",
            "create",
            "--project",
            "demo",
            "--title",
            "T",
            "--statement",
            "S",
            "--file",
            "x",
        ],
        vec!["intents", "answer", INTENT, "--escalation", ESCALATION],
        vec![
            "intents",
            "answer",
            INTENT,
            "--escalation",
            ESCALATION,
            "--option",
            "a",
            "--text",
            "text",
        ],
        vec!["intents", "wait", INTENT],
        vec!["intents", "show", "not a segment"],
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

    let home = TempHome::new();
    let stub = StubApi::handler(|request: &RecordedRequest| match request.path() {
        "/api/auth/me" => Response::json(200, me_body(None)),
        _ => api(request),
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let output = run(&home, &["intents", "list"]);
    assert_eq!(exit_code(&output), Some(2), "{}", stderr_text(&output));
    assert!(
        stderr_text(&output).contains("no active project"),
        "{}",
        stderr_text(&output)
    );
    assert!(
        stub.requests()
            .iter()
            .all(|request| request.path() == "/api/auth/me"),
        "{:?}",
        stub.requests()
    );
    let _ = stub.finish();
}

#[test]
fn wait_returns_the_matching_overview() {
    let home = TempHome::new();
    let stub = StubApi::handler(|_| {
        Response::json(
            200,
            overview(
                "accepted",
                json!([{"kind": "accept", "status": "succeeded"}]),
            ),
        )
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let status = run(
        &home,
        &[
            "intents",
            "wait",
            INTENT,
            "--status",
            "accepted",
            "--timeout",
            "5",
            "--json",
        ],
    );
    assert_eq!(exit_code(&status), Some(0), "{}", stderr_text(&status));
    assert_eq!(
        json_out(&stdout_text(&status))["intent"]["status"],
        json!("accepted")
    );
    assert_eq!(stub.count(), 1);

    let stage = run(
        &home,
        &[
            "intents",
            "wait",
            INTENT,
            "--stage",
            "accept",
            "--timeout",
            "5",
            "--json",
        ],
    );
    assert_eq!(exit_code(&stage), Some(0), "{}", stderr_text(&stage));

    let terminal = run(
        &home,
        &["intents", "wait", INTENT, "--terminal", "--timeout", "5"],
    );
    assert_eq!(exit_code(&terminal), Some(0), "{}", stderr_text(&terminal));
}

#[test]
fn wait_accepts_dropped_and_the_new_stage_kinds() {
    let home = TempHome::new();
    let stub = StubApi::handler(|_| {
        Response::json(
            200,
            overview(
                "dropped",
                json!([{"kind": "research", "status": "succeeded"}]),
            ),
        )
    });
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    for args in [
        vec![
            "intents",
            "wait",
            INTENT,
            "--status",
            "dropped",
            "--timeout",
            "5",
            "--json",
        ],
        vec![
            "intents",
            "wait",
            INTENT,
            "--stage",
            "research",
            "--timeout",
            "5",
            "--json",
        ],
        vec![
            "intents",
            "wait",
            INTENT,
            "--terminal",
            "--timeout",
            "5",
            "--json",
        ],
    ] {
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{args:?}: {}",
            stderr_text(&output)
        );
    }
    assert_eq!(stub.count(), 3);
}

#[test]
fn wait_times_out_with_exit_7() {
    let home = TempHome::new();
    let stub = StubApi::handler(|_| Response::json(200, overview("clarifying", json!([]))));
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    let output = run(
        &home,
        &[
            "intents",
            "wait",
            INTENT,
            "--status",
            "accepted",
            "--timeout",
            "1",
        ],
    );
    assert_eq!(exit_code(&output), Some(7), "{}", stderr_text(&output));
    assert!(
        stderr_text(&output).contains("timed out waiting for status accepted"),
        "{}",
        stderr_text(&output)
    );
    assert!(stub.count() >= 2, "the command polls more than once");
    let _ = stub.finish();
}

#[test]
fn watch_streams_events_as_ndjson() {
    let home = TempHome::new();
    let events = concat!(
        "id: 1\nevent: intent.updated\ndata: {\"id\":\"1\",\"type\":\"intent.updated\"}\n\n",
        "id: 2\nevent: stage.updated\ndata: {\"id\":\"2\",\"type\":\"stage.updated\"}\n\n",
    );
    let stub = StubApi::scripted(vec![Response::event_stream(events)]);
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let output = run(&home, &["intents", "watch", "--project", "demo"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    let lines: Vec<&str> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    assert_eq!(lines.len(), 2, "{lines:?}");
    for line in &lines {
        let event = json_out(line);
        assert!(event["id"].is_string(), "{line}");
        assert!(event["type"].is_string(), "{line}");
    }
    let requests = stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
    assert_eq!(requests[0].method, "GET");
    assert_eq!(requests[0].path(), "/api/events");
    assert_eq!(requests[0].query(), "project=demo");
    assert_eq!(requests[0].header("authorization"), Some("Bearer token-a"));
}

#[test]
fn watch_keeps_a_multibyte_character_split_across_chunks() {
    let home = TempHome::new();
    let event = "id: 1\nevent: intent.updated\ndata: {\"id\":\"1\",\"title\":\"Д\"}\n\n";
    let split_at = event.find('Д').expect("the event has a Cyrillic title") + 1;
    let stub = StubApi::scripted(vec![Response::event_stream_split(event, split_at)]);
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));

    let output = run(&home, &["intents", "watch", "--project", "demo"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    assert_eq!(json_out(&text)["title"], json!("Д"), "{text}");
    let requests = stub.finish();
    assert_eq!(requests.len(), 1, "{requests:?}");
}

#[cfg(target_os = "linux")]
#[test]
fn watch_relogins_on_a_terminal_after_401() {
    let home = TempHome::new();
    let stub = StubApi::scripted(Vec::new());
    let base = stub.base_url();
    home.write_cli_value(&cli_config(Some(&base), &[(base.as_str(), "token-a")]));
    stub.push(Response::json(
        401,
        json!({"code": "UNAUTHORIZED", "message": "session expired"}).to_string(),
    ));
    stub.push(Response::json(
        200,
        json!({
            "flowId": "flow-1",
            "userCode": "ABCD-EFGH",
            "verificationUri": format!("{base}/verify"),
            "verificationUriComplete": format!("{base}/verify?user_code=ABCD-EFGH"),
            "expiresAt": "2026-12-17T00:00:00.000Z",
            "intervalSeconds": 1,
        })
        .to_string(),
    ));
    stub.push(Response::json(
        200,
        json!({
            "status": "authorized",
            "token": "token-b",
            "expiresAt": "2026-12-17T00:00:00.000Z",
            "user": {
                "id": "u1",
                "email": "ada@example.com",
                "name": "Ada",
                "avatarUrl": null,
                "locale": "en",
                "isAdmin": false,
                "theme": "dark",
                "timezone": null,
                "activeProject": "demo",
            },
        })
        .to_string(),
    ));
    stub.push(Response::event_stream(
        "id: 1\nevent: intent.updated\ndata: {\"id\":\"1\",\"type\":\"intent.updated\"}\n\n",
    ));

    let output = run_tty(&home, binary(), &["intents", "watch", "--project", "demo"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    assert!(
        strip_carriage_returns(&stdout_text(&output)).contains("\"id\":\"1\""),
        "{}",
        stdout_text(&output)
    );
    let requests = stub.finish();
    let events = requests
        .iter()
        .filter(|request| request.path() == "/api/events")
        .collect::<Vec<_>>();
    assert_eq!(events.len(), 2, "{requests:?}");
    assert_eq!(
        events[1].header("authorization"),
        Some("Bearer token-b"),
        "{requests:?}"
    );
    assert_eq!(
        home.read_cli_value()["hosts"][base.as_str()]["token"],
        "token-b"
    );
}
