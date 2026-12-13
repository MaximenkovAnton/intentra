use serde_json::{Value, json};

use crate::cli::Options;
use crate::cli::auth::Session;
use crate::cli::error::{CliError, EXIT_OK};
use crate::cli::output::Renderer;

pub async fn use_project(options: &Options, renderer: &Renderer, project: &str) -> i32 {
    finish(use_inner(options, project).await, renderer, "use")
}

pub async fn context(options: &Options, renderer: &Renderer) -> i32 {
    finish(context_inner(options).await, renderer, "context")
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

async fn use_inner(options: &Options, project: &str) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    session
        .call(
            reqwest::Method::PATCH,
            "/api/auth/me",
            Some(json!({ "activeProject": project })),
        )
        .await?;
    Ok(json!({"server": session.server, "project": project}))
}

async fn context_inner(options: &Options) -> Result<Value, CliError> {
    let mut session = Session::open(options.server.as_deref())?;
    let context = session
        .call(reqwest::Method::GET, "/api/me/context", None)
        .await?;
    let active = |path: &str| context.pointer(path).cloned().unwrap_or(Value::Null);
    Ok(json!({
        "server": session.server,
        "project": active("/activeProject/key"),
        "workspace": active("/activeWorkspace/key"),
        "workspaces": active("/workspaces"),
    }))
}
