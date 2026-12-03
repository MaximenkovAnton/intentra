use std::io::BufRead;
use std::path::PathBuf;

use intentra_runner_core::util;
use rustyline::completion::{Completer, Pair};
use rustyline::error::ReadlineError;
use rustyline::highlight::Highlighter;
use rustyline::hint::Hinter;
use rustyline::history::DefaultHistory;
use rustyline::validate::Validator;
use rustyline::{Context, Editor, Helper};

use crate::cli::Options;
use crate::cli::args;
use crate::cli::commands;
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::Renderer;
use crate::cli::tty;

pub fn history_path() -> PathBuf {
    util::home_dir().join(".intentra").join("repl_history")
}

pub fn complete(prefix: &str) -> Vec<String> {
    let words: Vec<&str> = prefix.split_whitespace().collect();
    let (path, word) = match words.split_last() {
        Some((word, path)) => (path, *word),
        None => (&[][..], ""),
    };
    command_names(path)
        .into_iter()
        .filter(|name| name.starts_with(word))
        .collect()
}

fn command_names(path: &[&str]) -> Vec<String> {
    let mut command = args::command();
    for part in path {
        command = match command.find_subcommand(*part) {
            Some(command) => command.clone(),
            None => return Vec::new(),
        };
    }
    command
        .get_subcommands()
        .map(|command| command.get_name().to_string())
        .collect()
}

pub async fn run(options: &Options, renderer: &Renderer) -> i32 {
    if tty::interactive() {
        interactive(options, renderer).await
    } else {
        piped(options, renderer).await
    }
}

async fn piped(options: &Options, renderer: &Renderer) -> i32 {
    let stdin = std::io::stdin();
    for line in stdin.lock().lines() {
        let Ok(line) = line else {
            break;
        };
        match line.trim() {
            "" => continue,
            "help" | "?" => print!("{}", args::command().render_long_help()),
            "clear" => {}
            "exit" | "quit" => break,
            other => run_line(other, options, renderer).await,
        }
    }
    EXIT_OK
}

async fn interactive(options: &Options, renderer: &Renderer) -> i32 {
    let Ok(mut editor) =
        Editor::<CatalogueCompleter, DefaultHistory>::with_helper(CatalogueCompleter)
    else {
        return EXIT_OK;
    };
    let path = history_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = editor.load_history(&path);
    loop {
        match editor.readline("intentra> ") {
            Ok(line) => {
                let _ = editor.add_history_entry(line.as_str());
                let trimmed = line.trim();
                if trimmed == "exit" || trimmed == "quit" {
                    break;
                }
                if trimmed == "clear" {
                    let _ = editor.clear_screen();
                    continue;
                }
                if trimmed.is_empty() {
                    continue;
                }
                run_line(trimmed, options, renderer).await;
            }
            Err(ReadlineError::Interrupted) => continue,
            Err(_) => break,
        }
    }
    let _ = editor.save_history(&path);
    EXIT_OK
}

// shortcut: the REPL splits a line on whitespace; quoted arguments arrive when a sibling needs them.
async fn run_line(line: &str, options: &Options, renderer: &Renderer) {
    match args::parse_line(line) {
        Ok(cli) => {
            let mut inner = cli.options();
            apply_globals(&mut inner, options);
            let renderer = inner.renderer();
            commands::dispatch(cli.command, inner, renderer, false).await;
        }
        Err(error) => {
            if renderer.is_json() {
                let _ = renderer.emit_error(&CliError::Usage(error.to_string()));
            } else {
                let _ = error.print();
            }
        }
    }
}

fn apply_globals(inner: &mut Options, outer: &Options) {
    if inner.server.is_none() {
        inner.server = outer.server.clone();
    }
    if inner.project.is_none() {
        inner.project = outer.project.clone();
    }
    if inner.output.is_none() {
        inner.output = outer.output.clone();
    }
    inner.json |= outer.json;
    inner.yes |= outer.yes;
    inner.verbose |= outer.verbose;
    inner.no_color |= outer.no_color;
}

struct CatalogueCompleter;

impl Completer for CatalogueCompleter {
    type Candidate = Pair;

    fn complete(
        &self,
        line: &str,
        pos: usize,
        _context: &Context<'_>,
    ) -> rustyline::Result<(usize, Vec<Pair>)> {
        let prefix = &line[..pos];
        let start = prefix.rfind(' ').map(|index| index + 1).unwrap_or(0);
        let word = &prefix[start..];
        let candidates = complete(prefix)
            .into_iter()
            .filter(|candidate| candidate.starts_with(word))
            .map(|candidate| Pair {
                display: candidate.clone(),
                replacement: candidate,
            })
            .collect();
        Ok((start, candidates))
    }
}

impl Hinter for CatalogueCompleter {
    type Hint = String;
}

impl Highlighter for CatalogueCompleter {}

impl Validator for CatalogueCompleter {}

impl Helper for CatalogueCompleter {}
