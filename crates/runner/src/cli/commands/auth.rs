use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::args::AuthCommand;
use crate::cli::auth::{self, Session, TokenSource};
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::Renderer;
use crate::cli::store::{self, CliConfig};

pub async fn run(options: &Options, renderer: &Renderer, command: AuthCommand) -> i32 {
    match command {
        AuthCommand::Login => finish(login(options).await, renderer, "auth login"),
        AuthCommand::Logout => finish(logout(options).await, renderer, "auth logout"),
        AuthCommand::Status => finish(status(options).await, renderer, "auth status"),
    }
}

pub async fn whoami(options: &Options, renderer: &Renderer) -> i32 {
    finish(whoami_inner(options).await, renderer, "whoami")
}

fn finish(result: Result<Value, CliError>, renderer: &Renderer, path: &str) -> i32 {
    match result {
        Ok(value) => {
            renderer.emit_object(path, &value);
            EXIT_OK
        }
        Err(error) => renderer.emit_error(&error),
    }
}

async fn login(options: &Options) -> Result<Value, CliError> {
    let target = auth::resolve_target(options.server.as_deref())?;
    let login = auth::device_login(&target.url, options.project.as_deref()).await?;
    Ok(json!({
        "server": target.url,
        "email": login.user.email,
        "expiresAt": login.expires_at,
    }))
}

async fn logout(options: &Options) -> Result<Value, CliError> {
    let session = Session::open(options.server.as_deref())?;
    session.client.logout().await?;
    if session.token_source == TokenSource::File {
        let mut config = store::load()?.unwrap_or_else(CliConfig::empty);
        config.hosts.remove(&session.server);
        if config.current.as_deref() == Some(session.server.as_str()) {
            config.current = config.hosts.keys().next().cloned();
        }
        store::save(&config)?;
    }
    Ok(json!({"server": session.server, "loggedOut": true}))
}

async fn status(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let me = session.me().await?;
    let expires_at = session
        .stored
        .as_ref()
        .and_then(|host| host.expires_at.clone());
    Ok(json!({
        "server": session.server,
        "email": me.email,
        "name": me.name,
        "expiresAt": expires_at,
    }))
}

async fn whoami_inner(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let me = session.me().await?;
    serde_json::to_value(me).map_err(|error| CliError::Failure(error.to_string()))
}
