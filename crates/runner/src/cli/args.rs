use std::path::PathBuf;

use clap::{CommandFactory, FromArgMatches, Parser, Subcommand};
use clap_complete::Shell as CompletionShell;

use crate::cli::Options;
use crate::cli::catalog;
use crate::cli::commands::help;
use crate::cli::commands::intents::IntentsCommand;
use crate::cli::commands::platform::{MemoryCommand, NotificationsCommand, RunnersCommand};
use crate::cli::commands::projects::ProjectsCommand;
use crate::cli::commands::workspace::{WORK_SEGMENTS, WorkflowCommand, WorkspaceCommand};

pub const ROOT_ABOUT: &str = "Intentra is a command-line client for the control plane";

const FIRST_STEPS: &str =
    "First steps:\n  intentra auth login\n  intentra use <project-key>\n  intentra whoami";

#[derive(Parser, Debug)]
#[command(
    name = "intentra",
    disable_version_flag = true,
    disable_help_subcommand = true,
    about = ROOT_ABOUT,
    after_help = FIRST_STEPS,
    subcommand_required = true,
    arg_required_else_help = true
)]
pub struct Cli {
    #[arg(
        long,
        global = true,
        value_name = "URL",
        help = "API server URL for this command"
    )]
    pub server: Option<String>,
    #[arg(long, global = true, value_name = "KEY", help = "Active project key")]
    pub project: Option<String>,
    #[arg(
        long,
        global = true,
        value_name = "MODE",
        help = "Output mode: auto, json, table, plain or ndjson"
    )]
    pub output: Option<String>,
    #[arg(long, global = true, help = "Print JSON instead of a table")]
    pub json: bool,
    #[arg(long, global = true, help = "Answer yes to destructive prompts")]
    pub yes: bool,
    #[arg(
        long,
        global = true,
        help = "Enable debug logs for the daemon commands"
    )]
    pub verbose: bool,
    #[arg(long, global = true, help = "Never colorize output")]
    pub no_color: bool,
    #[command(subcommand)]
    pub command: Command,
}

impl Cli {
    pub fn options(&self) -> Options {
        Options {
            server: self.server.clone(),
            project: self.project.clone(),
            output: self.output.clone(),
            json: self.json,
            yes: self.yes,
            verbose: self.verbose,
            no_color: self.no_color,
        }
    }
}

#[derive(Subcommand, Debug)]
pub enum Command {
    /// Sign in, sign out and inspect the current session.
    Auth {
        #[command(subcommand)]
        command: AuthCommand,
    },
    /// Print the signed-in user from GET /api/auth/me.
    Whoami,
    /// Inspect the resolved CLI configuration.
    Config {
        #[command(subcommand)]
        command: ConfigCommand,
    },
    /// Check the local configuration, the token and the session.
    Doctor,
    /// Set the active project.
    Use {
        /// Project key.
        #[arg(value_name = "project-key")]
        project: String,
    },
    /// Print the active project.
    Context,
    /// List, create, update and switch workspaces, their members and their invitations.
    Workspace {
        #[command(subcommand)]
        command: WorkspaceCommand,
    },
    /// List, create, update and archive projects and their members.
    Project {
        #[command(subcommand)]
        command: ProjectsCommand,
    },
    /// Create and follow intents through their lifecycle.
    Intent {
        #[command(subcommand)]
        command: IntentsCommand,
    },
    /// List, show and manage runners.
    Runner {
        #[command(subcommand)]
        command: RunnersCommand,
    },
    /// Print the queue of the active workspace.
    Queue {
        /// Workspace key; defaults to the active workspace.
        #[arg(long, value_name = "KEY")]
        workspace: Option<String>,
    },
    /// Print the Work read model of the active workspace.
    Work {
        /// Workspace key; defaults to the active workspace.
        #[arg(long, value_name = "KEY")]
        workspace: Option<String>,
        /// Segment: all, mine, active, queued or done.
        #[arg(long, value_parser = clap::builder::PossibleValuesParser::new(WORK_SEGMENTS))]
        segment: Option<String>,
        #[arg(long, value_name = "CURSOR")]
        cursor: Option<String>,
        /// Maximum intents: 1 to 50.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u16).range(1..=50))]
        limit: Option<u16>,
    },
    /// List the workflow definitions.
    Workflow {
        #[command(subcommand)]
        command: WorkflowCommand,
    },
    /// Print the work that needs attention.
    Today,
    /// Search intents, projects, runners and memory.
    Search {
        /// Query text.
        #[arg(value_name = "QUERY")]
        query: String,
        /// Maximum hits: 1 to 50.
        #[arg(long, value_name = "N", value_parser = clap::value_parser!(u16).range(1..=50))]
        limit: Option<u16>,
    },
    /// Read notifications.
    Notifications {
        #[command(subcommand)]
        command: NotificationsCommand,
    },
    /// Read the memory of the active project.
    Memory {
        #[command(subcommand)]
        command: MemoryCommand,
    },
    /// Run the local runner daemon.
    Daemon {
        #[command(subcommand)]
        command: DaemonCommand,
    },
    /// Explain a command or a topic.
    Help {
        /// Command path or topic id.
        topic: Option<String>,
    },
    /// Print the machine-readable command catalogue.
    Schema {
        /// Print the command tree grouped by the first path token.
        #[arg(long)]
        tree: bool,
    },
    /// Print the markdown walkthrough for agents.
    AgentGuide,
    /// Print a completion script for a shell.
    Completions {
        /// Shell to generate the script for.
        #[arg(value_enum)]
        shell: CompletionShell,
    },
    /// Write one manual page per command into a directory.
    Man,
    /// Start an interactive shell for the client.
    Shell,
}

#[derive(Subcommand, Debug)]
pub enum AuthCommand {
    /// Sign in through the Pocket ID device code.
    Login,
    /// Revoke the session and remove the stored token.
    Logout,
    /// Show the signed-in user for the selected host.
    Status,
}

#[derive(Subcommand, Debug)]
pub enum ConfigCommand {
    /// Show the resolved server and where it came from.
    Show,
}

#[derive(Subcommand, Debug)]
pub enum DaemonCommand {
    /// Register this machine with the control plane and store the runner token.
    Register {
        /// Control-plane URL (https:// or wss://).
        #[arg(long)]
        server: String,
        /// One-time registration token issued by the control plane.
        #[arg(long)]
        token: String,
        /// Runner display name.
        #[arg(long)]
        name: String,
        /// Config file used to locate the token path.
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Connect to the control plane and accept jobs.
    Start {
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Report whether the daemon is running from its state file.
    Status {
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Check config, token permissions, git and workspaces.
    Doctor {
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Serve the Intentra MCP tools for one job over stdio.
    Mcp {
        #[arg(long)]
        job: String,
        /// Loopback address of the runner daemon MCP listener.
        #[arg(long)]
        socket: String,
    },
    /// Check the center for a newer runner release, or install it.
    Update {
        /// Install the release instead of only reporting it.
        #[arg(long)]
        apply: bool,
        #[arg(long)]
        config: Option<PathBuf>,
    },
}

pub fn command() -> clap::Command {
    let mut command = Cli::command();
    decorate(&mut command, "");
    command
}

pub fn parse_line(line: &str) -> Result<Cli, clap::Error> {
    let argv =
        std::iter::once("intentra".to_string()).chain(line.split_whitespace().map(str::to_string));
    let matches = command().try_get_matches_from(argv)?;
    Cli::from_arg_matches(&matches)
}

fn decorate(command: &mut clap::Command, prefix: &str) {
    let names: Vec<String> = command
        .get_subcommands()
        .map(|subcommand| subcommand.get_name().to_string())
        .collect();
    for name in names {
        let path = if prefix.is_empty() {
            name.clone()
        } else {
            format!("{prefix} {name}")
        };
        let Some(subcommand) = command.find_subcommand_mut(&name) else {
            continue;
        };
        if let Some(doc) = catalog::command(&path) {
            let mut decorated = subcommand.clone();
            decorated = decorated
                .about(doc.summary)
                .long_about(format!("{}\n\n{}", doc.summary, doc.description))
                .after_help(help::command_footer(doc));
            *subcommand = decorated;
        }
        if path == "daemon" {
            let mut decorated = subcommand.clone();
            decorated = decorated.after_help(
                "The daemon commands read server_url from the daemon config; --server applies to the API client only.",
            );
            *subcommand = decorated;
        }
        decorate(subcommand, &path);
    }
}
