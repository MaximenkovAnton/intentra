mod support;

use std::collections::BTreeSet;

use serde_json::Value;
use support::*;

const CLI_MD: &str = include_str!("../../../docs/development/cli.md");

const TOPICS: [&str; 11] = [
    "auth",
    "projects",
    "intents",
    "runners",
    "read-models",
    "daemon",
    "output",
    "exit-codes",
    "scripting",
    "agent",
    "repl",
];

fn catalogue(home: &TempHome) -> (Value, Vec<Value>) {
    let help = run(home, &["help", "--json"]);
    let schema = run(home, &["schema"]);
    for output in [&help, &schema] {
        assert_eq!(exit_code(output), Some(0), "{}", stderr_text(output));
    }
    assert_eq!(help.stdout, schema.stdout, "help --json and schema differ");
    let value: Value =
        serde_json::from_str(stdout_text(&help).trim()).expect("the catalogue is JSON");
    assert_eq!(value["schemaVersion"], 1, "{value}");
    let commands = value["commands"]
        .as_array()
        .expect("the catalogue has a commands array")
        .clone();
    (value, commands)
}

fn documented_paths() -> BTreeSet<String> {
    let reference = CLI_MD
        .split("## Command reference")
        .nth(1)
        .expect("docs/development/cli.md has a command reference");
    let reference = reference
        .split("## Output modes")
        .next()
        .expect("the command reference ends before the output modes");
    let mut paths = BTreeSet::new();
    for line in reference.lines() {
        let Some(cell) = line.strip_prefix("| `") else {
            continue;
        };
        let Some((cell, _)) = cell.split_once('|') else {
            continue;
        };
        let command = cell.trim().trim_end_matches('`');
        let mut words = Vec::new();
        for word in command.split_whitespace() {
            let placeholder = word.starts_with('[')
                || word.starts_with('<')
                || word.starts_with('-')
                || word
                    .chars()
                    .next()
                    .is_some_and(|first| first.is_ascii_uppercase());
            if placeholder {
                break;
            }
            words.push(word);
        }
        assert!(
            !words.is_empty(),
            "documented row without a command: {line}"
        );
        paths.insert(words.join(" "));
    }
    paths
}

fn collect_leaf_paths(command: &clap::Command, prefix: &str, leaves: &mut BTreeSet<String>) {
    let mut children = 0;
    for child in command.get_subcommands() {
        children += 1;
        let path = if prefix.is_empty() {
            child.get_name().to_string()
        } else {
            format!("{prefix} {}", child.get_name())
        };
        collect_leaf_paths(child, &path, leaves);
    }
    if children == 0 && !prefix.is_empty() {
        leaves.insert(prefix.to_string());
    }
}

fn resolve_command<'a>(command: &'a clap::Command, path: &str) -> Option<&'a clap::Command> {
    path.split(' ')
        .try_fold(command, |command, name| command.find_subcommand(name))
}

#[test]
fn help_catalogue_covers_every_command_in_the_tree() {
    let root = intentra_runner::cli::args::command();
    let mut leaves = BTreeSet::new();
    collect_leaf_paths(&root, "", &mut leaves);

    for doc in intentra_runner::cli::catalog::commands() {
        assert!(
            resolve_command(&root, doc.path).is_some(),
            "catalogue path {:?} does not resolve to a command in the CLI tree",
            doc.path
        );
    }
    let missing: Vec<&String> = leaves
        .iter()
        .filter(|path| intentra_runner::cli::catalog::command(path).is_none())
        .collect();
    assert!(
        missing.is_empty(),
        "commands in the CLI tree with no catalogue entry: {missing:?}"
    );
}

#[test]
fn help_catalogue_covers_every_documented_command() {
    let home = TempHome::new();
    let (value, commands) = catalogue(&home);

    let mut paths = BTreeSet::new();
    for command in &commands {
        let path = command["path"].as_str().expect("a command path");
        assert!(
            paths.insert(path.to_string()),
            "duplicate catalogue entry: {path}"
        );
        for field in ["summary", "description", "output", "plain"] {
            assert!(
                !command[field].as_str().unwrap_or_default().is_empty(),
                "{path}: {field} is empty"
            );
        }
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
        assert!(
            command["examples"]
                .as_array()
                .is_some_and(|examples| !examples.is_empty()),
            "{path}: examples are empty"
        );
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

    let documented = documented_paths();
    let missing: Vec<&String> = documented
        .iter()
        .filter(|path| !paths.contains(*path))
        .collect();
    assert!(
        missing.is_empty(),
        "documented commands with no catalogue entry: {missing:?}"
    );
    let undocumented: Vec<&String> = paths
        .iter()
        .filter(|path| !documented.contains(*path))
        .collect();
    assert!(
        undocumented.is_empty(),
        "catalogue commands missing from cli.md: {undocumented:?}"
    );

    let topics = value["topics"].as_array().expect("topics array");
    let ids: Vec<&str> = topics
        .iter()
        .filter_map(|topic| topic["id"].as_str())
        .collect();
    assert_eq!(ids, TOPICS, "the help topics changed");
    for topic in topics {
        let id = topic["id"].as_str().expect("topic id");
        assert!(
            !topic["title"].as_str().unwrap_or_default().is_empty(),
            "{id}: title"
        );
        assert!(
            !topic["body"].as_str().unwrap_or_default().is_empty(),
            "{id}: body"
        );
    }
}

#[test]
fn help_catalogue_entries_drive_command_help() {
    let home = TempHome::new();
    let (_, commands) = catalogue(&home);
    for command in &commands {
        let path = command["path"].as_str().expect("a command path");
        let summary = command["summary"].as_str().expect("a summary");
        let codes: Vec<String> = command["exitCodes"]
            .as_array()
            .expect("exitCodes array")
            .iter()
            .map(|code| code.to_string())
            .collect();
        let mut args: Vec<&str> = path.split(' ').collect();
        args.push("--help");
        let output = run(&home, &args);
        assert_eq!(
            exit_code(&output),
            Some(0),
            "{path} --help: {}",
            stderr_text(&output)
        );
        let text = stdout_text(&output);
        assert!(
            text.contains("Usage:"),
            "{path} --help has no usage line: {text}"
        );
        assert!(
            text.contains(summary),
            "{path} --help does not print the summary {summary:?}"
        );
        assert!(
            text.contains(&format!("Exit codes: {}", codes.join(", "))),
            "{path} --help does not print its exit codes: {text}"
        );
    }

    let representative = run(
        &home,
        &[
            "config",
            "show",
            "--server",
            "http://127.0.0.1:9",
            "--output",
            "json",
        ],
    );
    assert_eq!(
        exit_code(&representative),
        Some(0),
        "{}",
        stderr_text(&representative)
    );
    let body: Value =
        serde_json::from_str(stdout_text(&representative).trim()).expect("config show JSON");
    assert_eq!(body["server"], "http://127.0.0.1:9", "{body}");
    assert_eq!(body["serverSource"], "flag", "{body}");
}

#[test]
fn agent_guide_walkthrough_names_every_step() {
    let home = TempHome::new();
    let output = run(&home, &["agent-guide"]);
    assert_eq!(exit_code(&output), Some(0), "{}", stderr_text(&output));
    let text = stdout_text(&output);
    for literal in [
        "## Authenticate",
        "intentra auth login",
        "intentra whoami",
        "## Choose a project",
        "intentra use <project-key>",
        "intentra context",
        "## Create an intent",
        "intentra intents create",
        "## Answer questions",
        "intentra intents answer",
        "## Follow a stage",
        "intentra intents watch",
        "## Inspect evidence",
        "intentra intents evidence",
        "## Accept or rework",
        "intentra intents accept",
        "intentra intents rework",
        "JSON",
        "Exit `0`",
        "Exit `7`",
    ] {
        assert!(text.contains(literal), "agent-guide is missing {literal:?}");
    }
}
