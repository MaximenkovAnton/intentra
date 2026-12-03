use std::time::Duration;

use serde_json::{Value, json};

use super::client::{Client, DevicePoll, Me};
use super::config;
use super::error::CliError;
use super::store::{self, CliConfig, HostEntry, StoredUser};
use super::tty;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum TokenSource {
    Env,
    File,
}

pub struct Session {
    pub server: String,
    pub client: Client,
    pub token_source: TokenSource,
    pub stored: Option<HostEntry>,
}

pub struct Login {
    pub token: String,
    pub expires_at: String,
    pub user: Me,
}

impl Session {
    pub fn open(server_flag: Option<&str>) -> Result<Session, CliError> {
        let config = store::load()?;
        let resolved = config::resolve_server(
            server_flag,
            config.as_ref(),
            config::load_daemon_config().as_ref(),
        )?;
        let host = config
            .as_ref()
            .and_then(|config| config.hosts.get(&resolved.url))
            .cloned();
        let env_token = std::env::var("INTENTRA_TOKEN")
            .ok()
            .filter(|token| !token.is_empty());
        let (token, token_source) = if let Some(token) = env_token {
            (token, TokenSource::Env)
        } else if let Some(host) = &host {
            (host.token.clone(), TokenSource::File)
        } else if server_flag.is_some() {
            return Err(CliError::Auth(format!(
                "no stored token for {}; run intentra auth login --server {}",
                resolved.url, resolved.url
            )));
        } else {
            return Err(CliError::Auth(
                "not signed in; run intentra auth login".to_string(),
            ));
        };
        Ok(Session {
            client: Client::new(&resolved.url, Some(token))?,
            server: resolved.url,
            token_source,
            stored: host,
        })
    }

    fn can_relogin(&self) -> bool {
        tty::interactive() && self.token_source == TokenSource::File
    }

    pub async fn call(
        &mut self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, CliError> {
        match self
            .client
            .request(method.clone(), path, body.clone())
            .await
        {
            Err(CliError::Api { status: 401, .. }) => {
                if !self.can_relogin() {
                    return Err(CliError::Auth(
                        "session expired or invalid; run intentra auth login".to_string(),
                    ));
                }
                let login = device_login(&self.server, None).await?;
                self.client.set_token(login.token);
                self.token_source = TokenSource::File;
                match self.client.request(method, path, body).await {
                    Err(CliError::Api { status: 401, .. }) => Err(CliError::Auth(
                        "session expired or invalid; run intentra auth login".to_string(),
                    )),
                    other => other,
                }
            }
            Err(CliError::Api { status: 403, .. }) => {
                Err(CliError::Auth("permission denied".to_string()))
            }
            other => other,
        }
    }

    pub async fn me(&mut self) -> Result<Me, CliError> {
        let value = self
            .call(reqwest::Method::GET, "/api/auth/me", None)
            .await?;
        serde_json::from_value(value).map_err(|error| {
            CliError::Failure(format!("unexpected /api/auth/me response: {error}"))
        })
    }
}

pub fn resolve_target(server_flag: Option<&str>) -> Result<config::ResolvedServer, CliError> {
    let config = store::load()?;
    config::resolve_server(
        server_flag,
        config.as_ref(),
        config::load_daemon_config().as_ref(),
    )
}

pub async fn device_login(server: &str, project: Option<&str>) -> Result<Login, CliError> {
    let client = Client::new(server, None)?;
    let start = client.device_start().await.map_err(login_error)?;
    eprintln!(
        "Open {} and enter the code {}",
        start.verification_uri, start.user_code
    );
    if let Some(complete) = &start.verification_uri_complete {
        eprintln!("Or open {complete}");
    }
    // shortcut: the poll loop sleeps the server interval; tests use one second instead of a clock seam.
    let mut interval = start.interval_seconds.max(1);
    loop {
        tokio::time::sleep(Duration::from_secs(u64::from(interval))).await;
        let poll = client
            .device_poll(&start.flow_id)
            .await
            .map_err(login_error)?;
        match poll {
            DevicePoll::Pending { interval_seconds } => interval = interval_seconds.max(1),
            DevicePoll::SlowDown { interval_seconds } => interval = interval_seconds.max(1),
            DevicePoll::Expired => return Err(CliError::Auth("login expired".to_string())),
            DevicePoll::Denied => return Err(CliError::Auth("login denied".to_string())),
            DevicePoll::Authorized {
                token,
                expires_at,
                user,
            } => {
                if let Some(project) = project {
                    let authed = Client::new(server, Some(token.clone()))?;
                    authed
                        .patch_me(json!({ "activeProject": project }))
                        .await
                        .map_err(login_error)?;
                }
                let mut config = store::load()?.unwrap_or_else(CliConfig::empty);
                config.current = Some(server.to_string());
                config.hosts.insert(
                    server.to_string(),
                    HostEntry {
                        token: token.clone(),
                        expires_at: Some(expires_at.clone()),
                        user: Some(StoredUser {
                            id: user.id.clone(),
                            email: user.email.clone(),
                            name: user.name.clone(),
                            is_admin: user.is_admin,
                        }),
                    },
                );
                store::save(&config)?;
                return Ok(Login {
                    token,
                    expires_at,
                    user: *user,
                });
            }
        }
    }
}

fn login_error(error: CliError) -> CliError {
    match error {
        CliError::Api { message, .. } => CliError::Auth(message),
        other => other,
    }
}
