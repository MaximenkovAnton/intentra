pub mod sse;

use std::time::Duration;

use serde::Deserialize;
use serde_json::Value;

use super::error::{CliError, code_for_status};

pub const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Me {
    pub id: String,
    pub email: String,
    pub name: String,
    pub avatar_url: Option<String>,
    pub locale: String,
    pub is_admin: bool,
    pub theme: String,
    pub timezone: Option<String>,
    pub active_project: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceStart {
    pub flow_id: String,
    pub user_code: String,
    pub verification_uri: String,
    pub verification_uri_complete: Option<String>,
    #[allow(dead_code)]
    pub expires_at: String,
    pub interval_seconds: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(tag = "status", rename_all = "snake_case")]
pub enum DevicePoll {
    #[serde(rename_all = "camelCase")]
    Pending {
        interval_seconds: u32,
    },
    #[serde(rename_all = "camelCase")]
    SlowDown {
        interval_seconds: u32,
    },
    Expired,
    Denied,
    #[serde(rename_all = "camelCase")]
    Authorized {
        token: String,
        expires_at: String,
        user: Box<Me>,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiError {
    pub code: String,
    pub message: String,
    #[serde(default)]
    #[allow(dead_code)]
    pub details: Option<Value>,
}

pub struct Client {
    http: reqwest::Client,
    base: String,
    token: Option<String>,
}

impl Client {
    pub fn new(base: &str, token: Option<String>) -> Result<Self, CliError> {
        let http = reqwest::Client::builder()
            .timeout(REQUEST_TIMEOUT)
            .user_agent(format!("intentra/{}", intentra_runner_core::version()))
            .build()
            .map_err(|error| CliError::Failure(format!("cannot build the HTTP client: {error}")))?;
        Ok(Client {
            http,
            base: base.trim_end_matches('/').to_string(),
            token,
        })
    }

    pub fn set_token(&mut self, token: String) {
        self.token = Some(token);
    }

    pub async fn request(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<Value, CliError> {
        let response = self.send(method, path, body).await?;
        response_json(response).await
    }

    pub async fn get(&self, path: &str) -> Result<Value, CliError> {
        self.request(reqwest::Method::GET, path, None).await
    }

    pub async fn stream(&self, path: &str) -> Result<reqwest::Response, CliError> {
        let http = reqwest::Client::builder()
            .connect_timeout(REQUEST_TIMEOUT)
            .user_agent(format!("intentra/{}", intentra_runner_core::version()))
            .build()
            .map_err(|error| CliError::Failure(format!("cannot build the HTTP client: {error}")))?;
        let response = send(self.authed(http.get(self.url(path)))).await?;
        if response.status().is_success() {
            return Ok(response);
        }
        let status = response.status().as_u16();
        let bytes = response
            .bytes()
            .await
            .map_err(|error| CliError::Failure(format!("cannot read the response: {error}")))?;
        Err(api_error(status, &bytes))
    }

    pub async fn get_with_query(
        &self,
        path: &str,
        query: &[(&str, &str)],
    ) -> Result<Value, CliError> {
        let mut request = self.authed(self.http.get(self.url(path)));
        if !query.is_empty() {
            request = request.query(query);
        }
        response_json(send(request).await?).await
    }

    pub async fn me(&self) -> Result<Me, CliError> {
        self.request(reqwest::Method::GET, "/api/auth/me", None)
            .await
            .and_then(|value| {
                serde_json::from_value(value).map_err(|error| {
                    CliError::Failure(format!("unexpected /api/auth/me response: {error}"))
                })
            })
    }

    pub async fn patch_me(&self, body: Value) -> Result<Me, CliError> {
        self.request(reqwest::Method::PATCH, "/api/auth/me", Some(body))
            .await
            .and_then(|value| {
                serde_json::from_value(value).map_err(|error| {
                    CliError::Failure(format!("unexpected /api/auth/me response: {error}"))
                })
            })
    }

    pub async fn logout(&self) -> Result<(), CliError> {
        self.request(
            reqwest::Method::POST,
            "/api/auth/logout",
            Some(serde_json::json!({})),
        )
        .await
        .map(|_| ())
    }

    pub async fn device_start(&self) -> Result<DeviceStart, CliError> {
        self.request(
            reqwest::Method::POST,
            "/api/auth/device/start",
            Some(serde_json::json!({})),
        )
        .await
        .and_then(|value| {
            serde_json::from_value(value).map_err(|error| {
                CliError::Failure(format!("unexpected device start response: {error}"))
            })
        })
    }

    pub async fn device_poll(&self, flow_id: &str) -> Result<DevicePoll, CliError> {
        let request = self
            .authed(self.http.post(self.url("/api/auth/device/poll")))
            .json(&serde_json::json!({"flowId": flow_id}));
        let response = send(request).await?;
        if response.status().as_u16() == 410 {
            let bytes = response.bytes().await.map_err(|error| {
                CliError::Failure(format!("cannot read the device poll response: {error}"))
            })?;
            return serde_json::from_slice::<DevicePoll>(&bytes).map_err(|error| {
                CliError::Failure(format!("unexpected device poll response: {error}"))
            });
        }
        response_json(response).await.and_then(|value| {
            serde_json::from_value(value).map_err(|error| {
                CliError::Failure(format!("unexpected device poll response: {error}"))
            })
        })
    }

    fn url(&self, path: &str) -> String {
        format!("{}{}", self.base, path)
    }

    fn authed(&self, request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        match &self.token {
            Some(token) => request.header("authorization", format!("Bearer {token}")),
            None => request,
        }
    }

    async fn send(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<Value>,
    ) -> Result<reqwest::Response, CliError> {
        let mut request = self.authed(self.http.request(method, self.url(path)));
        if let Some(body) = body {
            request = request.json(&body);
        }
        send(request).await
    }
}

async fn send(request: reqwest::RequestBuilder) -> Result<reqwest::Response, CliError> {
    request
        .send()
        .await
        .map_err(|error| CliError::Failure(format!("request failed: {error}")))
}

async fn response_json(response: reqwest::Response) -> Result<Value, CliError> {
    let status = response.status();
    let bytes = response
        .bytes()
        .await
        .map_err(|error| CliError::Failure(format!("cannot read the response: {error}")))?;
    if status.is_success() {
        if status.as_u16() == 204 || bytes.is_empty() {
            return Ok(Value::Null);
        }
        return serde_json::from_slice(&bytes).map_err(|_| CliError::Api {
            status: status.as_u16(),
            code: "INTERNAL".to_string(),
            message: "unexpected response from the server".to_string(),
        });
    }
    Err(api_error(status.as_u16(), &bytes))
}

fn api_error(status: u16, bytes: &[u8]) -> CliError {
    match serde_json::from_slice::<ApiError>(bytes) {
        Ok(api) => CliError::Api {
            status,
            code: api.code,
            message: api.message,
        },
        Err(_) => CliError::Api {
            status,
            code: code_for_status(status).to_string(),
            message: "unexpected response from the server".to_string(),
        },
    }
}
