use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::args::ConfigCommand;
use crate::cli::config;
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::Renderer;
use crate::cli::store;

pub fn run(options: &Options, renderer: &Renderer, command: ConfigCommand) -> i32 {
    match command {
        ConfigCommand::Show => show(options, renderer),
    }
}

fn show(options: &Options, renderer: &Renderer) -> i32 {
    match show_inner(options) {
        Ok(value) => {
            renderer.emit_object("config show", &value);
            EXIT_OK
        }
        Err(error) => renderer.emit_error(&error),
    }
}

fn show_inner(options: &Options) -> Result<Value, CliError> {
    let config = store::load()?;
    let resolved = config::resolve_server(
        options.server.as_deref(),
        config.as_ref(),
        config::load_daemon_config().as_ref(),
    )?;
    Ok(json!({
        "server": resolved.url,
        "serverSource": resolved.source,
    }))
}
