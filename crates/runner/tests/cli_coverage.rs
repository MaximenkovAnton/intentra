use std::collections::BTreeSet;

use serde_json::Value;

use intentra_runner::cli::catalog;
use intentra_runner::cli::catalog::CommandDoc;
use intentra_runner::cli::coverage::{COVERAGE, EXCLUDED};

const METHODS: [&str; 5] = ["get", "post", "put", "patch", "delete"];

fn openapi() -> Value {
    let path = concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/contracts/openapi.json"
    );
    let text = std::fs::read_to_string(path).expect("read packages/contracts/openapi.json");
    serde_json::from_str(&text).expect("parse packages/contracts/openapi.json")
}

fn session_operations(document: &Value) -> BTreeSet<String> {
    let mut operations = BTreeSet::new();
    let paths = document["paths"].as_object().expect("the paths object");
    for (path, item) in paths {
        for method in METHODS {
            let Some(operation) = item.get(method) else {
                continue;
            };
            let authenticated = operation["security"]
                .as_array()
                .is_some_and(|requirements| {
                    requirements
                        .iter()
                        .any(|requirement| requirement.get("session").is_some())
                });
            if authenticated {
                operations.insert(format!("{} {path}", method.to_ascii_uppercase()));
            }
        }
    }
    operations
}

fn shape(path: &str) -> Vec<&str> {
    path.split('/')
        .map(|segment| {
            let parameter = matches!(
                (segment.chars().next(), segment.chars().last()),
                (Some('{'), Some('}')) | (Some('<'), Some('>'))
            );
            if parameter { "{}" } else { segment }
        })
        .collect()
}

fn word(token: &str) -> &str {
    token.trim_matches(|value: char| {
        !value.is_ascii_alphanumeric()
            && !matches!(value, '/' | '<' | '>' | '{' | '}' | '-' | '_' | '?' | '=')
    })
}

fn operation_exists(document: &Value, operation: &str) -> bool {
    let Some((method, path)) = operation.split_once(' ') else {
        return false;
    };
    let expected = shape(path);
    document["paths"].as_object().is_some_and(|paths| {
        paths.iter().any(|(candidate, item)| {
            shape(candidate) == expected && item.get(method.to_ascii_lowercase().as_str()).is_some()
        })
    })
}

fn cited_operations(doc: &CommandDoc) -> Vec<String> {
    let mut operations = Vec::new();
    let mut previous = "";
    for token in doc.description.split_whitespace() {
        let current = word(token);
        if METHODS
            .iter()
            .any(|method| previous.eq_ignore_ascii_case(method))
            && current.starts_with("/api/")
        {
            let path = current.split_once('?').map_or(current, |(path, _)| path);
            operations.push(format!("{} {path}", previous.to_ascii_uppercase()));
        }
        previous = current;
    }
    operations
}

#[test]
fn covers_or_excludes_every_session_authenticated_api_operation() {
    let document = openapi();
    let audited = session_operations(&document);

    let mapped: BTreeSet<&str> = COVERAGE.iter().map(|(operation, _)| *operation).collect();
    assert_eq!(
        mapped.len(),
        COVERAGE.len(),
        "COVERAGE repeats an operation"
    );
    let excluded: BTreeSet<&str> = EXCLUDED.iter().map(|(operation, _)| *operation).collect();
    assert_eq!(
        excluded.len(),
        EXCLUDED.len(),
        "EXCLUDED repeats an operation"
    );
    let both: Vec<&&str> = mapped.intersection(&excluded).collect();
    assert!(
        both.is_empty(),
        "operations both mapped and excluded: {both:?}"
    );

    let uncovered: Vec<&String> = audited
        .iter()
        .filter(|operation| {
            !mapped.contains(operation.as_str()) && !excluded.contains(operation.as_str())
        })
        .collect();
    assert!(
        uncovered.is_empty(),
        "session-authenticated operations neither mapped nor excluded: {uncovered:#?}"
    );
    assert_eq!(
        audited.len(),
        102,
        "the session-authenticated operation count changed; map the new operation in COVERAGE or EXCLUDED"
    );
    assert_eq!(COVERAGE.len(), 78, "the user-contour mapping changed");
    assert_eq!(EXCLUDED.len(), 24, "the exclusion list changed");

    for (operation, commands) in COVERAGE {
        assert!(
            audited.contains(*operation),
            "COVERAGE names an operation outside the audited set: {operation}"
        );
        assert!(!commands.is_empty(), "{operation} maps no command");
        for path in *commands {
            assert!(
                catalog::command(path).is_some(),
                "{operation} maps an unknown command path: {path}"
            );
        }
    }

    for (operation, reason) in EXCLUDED {
        assert!(
            audited.contains(*operation),
            "EXCLUDED names an operation outside the audited set: {operation}"
        );
        assert!(!reason.trim().is_empty(), "{operation} has no reason");
    }

    for doc in catalog::commands() {
        for operation in cited_operations(doc) {
            assert!(
                operation_exists(&document, &operation),
                "{} cites an unknown operation: {operation}",
                doc.path
            );
        }
    }
}
