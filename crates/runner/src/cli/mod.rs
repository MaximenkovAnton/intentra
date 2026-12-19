pub mod args;
pub mod auth;
pub mod catalog;
pub mod client;
pub mod commands;
pub mod config;
pub mod coverage;
pub mod error;
pub mod output;
pub mod store;
#[cfg(windows)]
mod store_windows;
pub mod tty;

use std::ffi::OsString;
use std::path::Path;

use clap::FromArgMatches;
use clap::error::ErrorKind;

use error::{EXIT_FAILURE, EXIT_OK, EXIT_USAGE};
use output::{OutputMode, Renderer};

#[derive(Debug, Clone, Default)]
pub struct Options {
    pub server: Option<String>,
    pub project: Option<String>,
    pub output: Option<String>,
    pub json: bool,
    pub yes: bool,
    pub verbose: bool,
    pub no_color: bool,
}

impl Options {
    pub fn mode(&self) -> OutputMode {
        if self.json {
            return OutputMode::Json;
        }
        self.output
            .as_deref()
            .and_then(OutputMode::parse)
            .unwrap_or(OutputMode::Auto)
    }

    pub fn renderer(&self) -> Renderer {
        Renderer::new(self.mode(), self.no_color)
    }
}

pub fn run(args: Vec<OsString>) -> i32 {
    let program = args
        .first()
        .cloned()
        .unwrap_or_else(|| OsString::from("intentra"));
    let basename = Path::new(&program)
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("intentra")
        .strip_suffix(".exe")
        .unwrap_or_else(|| {
            Path::new(&program)
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("intentra")
        });
    let cli_mode = basename == "intentra";
    let mut argv = args;
    if cli_mode {
        if matches!(
            argv.get(1).and_then(|arg| arg.to_str()),
            Some("--version") | Some("-V")
        ) {
            println!("intentra {}", intentra_runner_core::version());
            return EXIT_OK;
        }
    } else {
        match argv.get(1).and_then(|arg| arg.to_str()) {
            Some("--version") | Some("-V") => {
                println!("{} {}", basename, intentra_runner_core::version());
                return EXIT_OK;
            }
            Some("--help") | Some("-h") => {
                let mut command = args::command();
                let Some(daemon) = command.find_subcommand_mut("daemon") else {
                    return EXIT_FAILURE;
                };
                print!("{}", daemon.render_long_help());
                return EXIT_OK;
            }
            _ => {}
        }
        argv.insert(1, OsString::from("daemon"));
    }
    let matches = match args::command().try_get_matches_from(&argv) {
        Ok(matches) => matches,
        Err(error) => {
            let kind = error.kind();
            let _ = error.print();
            return match kind {
                ErrorKind::DisplayHelp | ErrorKind::DisplayVersion => EXIT_OK,
                _ => EXIT_USAGE,
            };
        }
    };
    let cli = match args::Cli::from_arg_matches(&matches) {
        Ok(cli) => cli,
        Err(error) => {
            let _ = error.print();
            return EXIT_USAGE;
        }
    };
    dispatch(cli, cli_mode)
}

fn dispatch(cli: args::Cli, cli_mode: bool) -> i32 {
    if cli.verbose {
        init_tracing();
    }
    if !matches!(&cli.command, args::Command::Man)
        && let Some(value) = cli.output.as_deref()
        && OutputMode::parse(value).is_none()
    {
        eprintln!("error: invalid --output: {value}; expected auto, json, table, plain or ndjson");
        return EXIT_USAGE;
    }
    let options = cli.options();
    let renderer = options.renderer();
    let runtime = match tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
    {
        Ok(runtime) => runtime,
        Err(error) => {
            eprintln!("error: cannot start the runtime: {error}");
            return EXIT_FAILURE;
        }
    };
    runtime.block_on(commands::dispatch(cli.command, options, renderer, cli_mode))
}

fn init_tracing() {
    let filter = tracing_subscriber::EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| tracing_subscriber::EnvFilter::new("debug"));
    let _ = tracing_subscriber::fmt()
        .with_env_filter(filter)
        .with_target(false)
        .try_init();
}
