pub mod auth;
pub mod config;
pub mod context;
pub mod daemon;
pub mod doctor;
pub mod help;
pub mod intents;
pub mod platform;
pub mod projects;
pub mod shell;
pub mod workspace;

use crate::cli::Options;
use crate::cli::args::{self, Command};
use crate::cli::output::Renderer;

pub async fn dispatch(
    command: Command,
    options: Options,
    renderer: Renderer,
    cli_mode: bool,
) -> i32 {
    match command {
        Command::Auth { command } => auth::run(&options, &renderer, command).await,
        Command::Whoami => auth::whoami(&options, &renderer).await,
        Command::Config { command } => config::run(&options, &renderer, command),
        Command::Doctor => doctor::run(&options, &renderer).await,
        Command::Use { project } => context::use_project(&options, &renderer, &project).await,
        Command::Context => context::context(&options, &renderer).await,
        Command::Workspace { command } => workspace::run(&options, &renderer, command).await,
        Command::Project { command } => projects::run(&options, &renderer, command).await,
        Command::Intent { command } => intents::run(&options, &renderer, command).await,
        Command::Runner { command } => platform::run_runners(&options, &renderer, command).await,
        Command::Queue { workspace } => workspace::run_queue(&options, &renderer, workspace).await,
        Command::Work {
            workspace,
            segment,
            cursor,
            limit,
        } => workspace::run_work(&options, &renderer, workspace, segment, cursor, limit).await,
        Command::Workflow { command } => {
            workspace::run_workflow(&options, &renderer, command).await
        }
        Command::Today => platform::run_today(&options, &renderer).await,
        Command::Search { query, limit } => {
            platform::run_search(&options, &renderer, query, limit).await
        }
        Command::Notifications { command } => {
            platform::run_notifications(&options, &renderer, command).await
        }
        Command::Memory { command } => platform::run_memory(&options, &renderer, command).await,
        Command::Daemon { command } => daemon::run(&options, &renderer, command, cli_mode).await,
        Command::Help { topic } => help::run(topic.as_deref(), &renderer, options.json),
        Command::Schema { tree } => help::schema(tree),
        Command::AgentGuide => help::agent_guide(),
        Command::Completions { shell } => help::completions(shell),
        Command::Man => help::man(options.output.as_deref()),
        Command::Shell => Box::pin(shell::run(&options, &renderer)).await,
    }
}

pub fn confirm(action: &str, yes: bool) -> Result<bool, crate::cli::error::CliError> {
    use crate::cli::error::CliError;
    if yes {
        return Ok(true);
    }
    if !crate::cli::tty::interactive() {
        return Err(CliError::Usage(format!(
            "refusing {action} without a terminal; pass --yes"
        )));
    }
    eprintln!("Continue? [y/N]");
    let mut answer = String::new();
    std::io::stdin()
        .read_line(&mut answer)
        .map_err(|error| CliError::Failure(format!("cannot read the answer: {error}")))?;
    Ok(matches!(
        answer.trim().to_ascii_lowercase().as_str(),
        "y" | "yes"
    ))
}

pub use args::{AuthCommand, ConfigCommand, DaemonCommand};
