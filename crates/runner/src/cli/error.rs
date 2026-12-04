use std::fmt;

pub const EXIT_OK: i32 = 0;
pub const EXIT_FAILURE: i32 = 1;
pub const EXIT_USAGE: i32 = 2;
pub const EXIT_CONFIG: i32 = 3;
pub const EXIT_AUTH: i32 = 4;
pub const EXIT_DAEMON_NOT_RUNNING: i32 = 5;
pub const EXIT_NOT_FOUND: i32 = 6;
pub const EXIT_CONFLICT: i32 = 7;
pub const EXIT_VALIDATION: i32 = 8;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CliError {
    Usage(String),
    Config(String),
    Auth(String),
    NotFound(String),
    Conflict(String),
    Validation(String),
    Failure(String),
    Api {
        status: u16,
        code: String,
        message: String,
    },
}

impl CliError {
    pub fn exit_code(&self) -> i32 {
        match self {
            CliError::Usage(_) => EXIT_USAGE,
            CliError::Config(_) => EXIT_CONFIG,
            CliError::Auth(_) => EXIT_AUTH,
            CliError::NotFound(_) => EXIT_NOT_FOUND,
            CliError::Conflict(_) => EXIT_CONFLICT,
            CliError::Validation(_) => EXIT_VALIDATION,
            CliError::Failure(_) => EXIT_FAILURE,
            CliError::Api { status, .. } => exit_code_for_status(*status),
        }
    }

    pub fn code(&self) -> &str {
        match self {
            CliError::Usage(_) => "USAGE",
            CliError::Config(_) => "CONFIG",
            CliError::Auth(_) => "UNAUTHORIZED",
            CliError::NotFound(_) => "NOT_FOUND",
            CliError::Conflict(_) => "CONFLICT",
            CliError::Validation(_) => "VALIDATION",
            CliError::Failure(_) => "FAILURE",
            CliError::Api { code, .. } => code,
        }
    }

    pub fn message(&self) -> &str {
        match self {
            CliError::Usage(message)
            | CliError::Config(message)
            | CliError::Auth(message)
            | CliError::NotFound(message)
            | CliError::Conflict(message)
            | CliError::Validation(message)
            | CliError::Failure(message) => message,
            CliError::Api { message, .. } => message,
        }
    }
}

impl fmt::Display for CliError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.message())
    }
}

impl std::error::Error for CliError {}

pub fn exit_code_for_status(status: u16) -> i32 {
    match status {
        401 | 403 => EXIT_AUTH,
        404 => EXIT_NOT_FOUND,
        409 | 410 => EXIT_CONFLICT,
        400 | 422 => EXIT_VALIDATION,
        _ => EXIT_FAILURE,
    }
}

pub fn code_for_status(status: u16) -> &'static str {
    match status {
        400 | 422 => "VALIDATION",
        401 => "UNAUTHORIZED",
        403 => "FORBIDDEN",
        404 => "NOT_FOUND",
        409 | 410 => "CONFLICT",
        429 => "RATE_LIMITED",
        500..=599 => "INTERNAL",
        _ => "INTERNAL",
    }
}
