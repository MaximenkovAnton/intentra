use clap_complete::Shell as CompletionShell;
use std::path::Path;

use crate::cli::args;
use crate::cli::catalog::{self, CommandDoc};
use crate::cli::error::{EXIT_FAILURE, EXIT_OK, EXIT_USAGE};

pub fn run(topic: Option<&str>, renderer: &crate::cli::output::Renderer, json: bool) -> i32 {
    match topic {
        None if json => {
            print_catalogue();
            EXIT_OK
        }
        None => {
            print!("{}", args::command().render_long_help());
            EXIT_OK
        }
        Some(name) => {
            if let Some(doc) = catalog::command(name) {
                println!("{}\n\n{}", doc.summary, doc.description);
                println!("{}", footer(doc));
                return EXIT_OK;
            }
            if let Some(topic) = catalog::topic(name) {
                print!("{}", topic.body);
                if !topic.body.ends_with('\n') {
                    println!();
                }
                return EXIT_OK;
            }
            let _ = renderer;
            eprintln!("error: unknown help topic: {name}\n\nUsage: intentra help [TOPIC]");
            EXIT_USAGE
        }
    }
}

pub fn command_footer(doc: &CommandDoc) -> String {
    footer(doc)
}

pub fn schema(tree: bool) -> i32 {
    if tree {
        return print_tree();
    }
    print_catalogue();
    EXIT_OK
}

pub fn agent_guide() -> i32 {
    print!("{}", catalog::AGENT_GUIDE);
    if !catalog::AGENT_GUIDE.ends_with('\n') {
        println!();
    }
    EXIT_OK
}

pub fn completions(shell: CompletionShell) -> i32 {
    let mut command = args::command();
    clap_complete::generate(shell, &mut command, "intentra", &mut std::io::stdout());
    EXIT_OK
}

pub fn man(output: Option<&str>) -> i32 {
    let directory = output.unwrap_or("man");
    if let Err(error) = std::fs::create_dir_all(directory) {
        eprintln!("error: cannot create {directory}: {error}");
        return EXIT_FAILURE;
    }
    let root = args::command();
    let mut pages = vec![("intentra.1".to_string(), root.clone())];
    for doc in catalog::commands() {
        let parts: Vec<&str> = doc.path.split(' ').collect();
        if let Some(command) = find(root.clone(), &parts) {
            pages.push((
                format!("intentra-{}.1", doc.path.replace(' ', "-")),
                command,
            ));
        }
    }
    for (file, command) in pages {
        let mut buffer = Vec::new();
        if let Err(error) = clap_mangen::Man::new(command).render(&mut buffer) {
            eprintln!("error: cannot render {file}: {error}");
            return EXIT_FAILURE;
        }
        if let Err(error) = std::fs::write(Path::new(directory).join(file), buffer) {
            eprintln!("error: cannot write the man page: {error}");
            return EXIT_FAILURE;
        }
    }
    EXIT_OK
}

fn print_catalogue() {
    match serde_json::to_string(&catalog::catalogue()) {
        Ok(text) => print!("{text}"),
        Err(error) => eprintln!("error: cannot serialize the command catalogue: {error}"),
    }
}

fn print_tree() -> i32 {
    match serde_json::to_string(&catalog::tree()) {
        Ok(text) => {
            println!("{text}");
            EXIT_OK
        }
        Err(error) => {
            eprintln!("error: cannot serialize the command tree: {error}");
            EXIT_FAILURE
        }
    }
}

fn footer(doc: &CommandDoc) -> String {
    let examples = doc
        .examples
        .iter()
        .map(|example| format!("  {example}"))
        .collect::<Vec<_>>()
        .join("\n");
    let codes = doc
        .exit_codes
        .iter()
        .map(i32::to_string)
        .collect::<Vec<_>>()
        .join(", ");
    format!(
        "Examples:\n{examples}\n\nExit codes: {codes}\n\nrelated: {}",
        doc.related_topics.join(", ")
    )
}

fn find(command: clap::Command, parts: &[&str]) -> Option<clap::Command> {
    let mut current = command;
    for part in parts {
        current = current.find_subcommand(*part)?.clone();
    }
    Some(current)
}
