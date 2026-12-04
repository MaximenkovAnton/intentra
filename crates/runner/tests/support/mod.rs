#![allow(dead_code)]

use std::collections::{BTreeMap, VecDeque};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Output, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::Duration;

use serde_json::Value;
use tempfile::TempDir;

pub fn binary() -> &'static str {
    env!("CARGO_BIN_EXE_intentra")
}

pub fn legacy_binary() -> &'static str {
    env!("CARGO_BIN_EXE_intentra-runner")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordedRequest {
    pub method: String,
    pub target: String,
    pub headers: BTreeMap<String, String>,
    pub body: String,
}

impl RecordedRequest {
    pub fn path(&self) -> &str {
        self.target.split('?').next().unwrap_or(&self.target)
    }

    pub fn query(&self) -> &str {
        self.target
            .split_once('?')
            .map(|(_, query)| query)
            .unwrap_or("")
    }

    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .get(&name.to_ascii_lowercase())
            .map(String::as_str)
    }
}

#[derive(Debug, Clone)]
pub struct Response {
    status: u16,
    content_type: String,
    body: Vec<u8>,
    split_at: Option<usize>,
}

impl Response {
    pub fn new(status: u16, content_type: &str, body: impl Into<Vec<u8>>) -> Response {
        Response {
            status,
            content_type: content_type.to_string(),
            body: body.into(),
            split_at: None,
        }
    }

    pub fn json(status: u16, body: impl Into<String>) -> Response {
        Response::new(status, "application/json", body.into().into_bytes())
    }

    pub fn text(status: u16, body: impl Into<String>) -> Response {
        Response::new(status, "text/plain", body.into().into_bytes())
    }

    pub fn event_stream(body: impl Into<String>) -> Response {
        Response::new(200, "text/event-stream", body.into().into_bytes())
    }

    pub fn event_stream_split(body: impl Into<String>, split_at: usize) -> Response {
        let body = body.into().into_bytes();
        assert!(split_at < body.len(), "split_at outside the body");
        let mut response = Response::new(200, "text/event-stream", body);
        response.split_at = Some(split_at);
        response
    }
}

type Handler = Box<dyn FnMut(&RecordedRequest) -> Response + Send>;

struct StubState {
    requests: Mutex<Vec<RecordedRequest>>,
    queue: Mutex<VecDeque<Response>>,
    handler: Mutex<Option<Handler>>,
}

pub struct StubApi {
    port: u16,
    state: Arc<StubState>,
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl StubApi {
    pub fn scripted(responses: Vec<Response>) -> StubApi {
        StubApi::spawn(VecDeque::from(responses), None)
    }

    pub fn handler(handler: impl FnMut(&RecordedRequest) -> Response + Send + 'static) -> StubApi {
        StubApi::spawn(VecDeque::new(), Some(Box::new(handler)))
    }

    fn spawn(queue: VecDeque<Response>, handler: Option<Handler>) -> StubApi {
        let listener = TcpListener::bind(("127.0.0.1", 0)).expect("bind the stub listener");
        listener
            .set_nonblocking(true)
            .expect("make the stub listener nonblocking");
        let port = listener.local_addr().expect("stub listener address").port();
        let state = Arc::new(StubState {
            requests: Mutex::new(Vec::new()),
            queue: Mutex::new(queue),
            handler: Mutex::new(handler),
        });
        let stop = Arc::new(AtomicBool::new(false));
        let thread_state = Arc::clone(&state);
        let thread_stop = Arc::clone(&stop);
        let thread = thread::spawn(move || {
            while !thread_stop.load(Ordering::SeqCst) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let _ = stream.set_nonblocking(false);
                        serve(stream, &thread_state);
                    }
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(2));
                    }
                    Err(_) => break,
                }
            }
        });
        StubApi {
            port,
            state,
            stop,
            thread: Some(thread),
        }
    }

    pub fn base_url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub fn push(&self, response: Response) {
        self.state
            .queue
            .lock()
            .expect("stub queue")
            .push_back(response);
    }

    pub fn requests(&self) -> Vec<RecordedRequest> {
        self.state.requests.lock().expect("stub requests").clone()
    }

    pub fn requests_to(&self, path: &str) -> Vec<RecordedRequest> {
        self.requests()
            .into_iter()
            .filter(|request| request.path() == path)
            .collect()
    }

    pub fn count(&self) -> usize {
        self.requests().len()
    }

    pub fn finish(mut self) -> Vec<RecordedRequest> {
        self.shutdown();
        self.requests()
    }

    fn shutdown(&mut self) {
        self.stop.store(true, Ordering::SeqCst);
        if let Some(thread) = self.thread.take() {
            let _ = thread.join();
        }
    }
}

impl Drop for StubApi {
    fn drop(&mut self) {
        self.shutdown();
    }
}

fn serve(mut stream: TcpStream, state: &StubState) {
    let Some(request) = read_request(&mut stream) else {
        return;
    };
    state
        .requests
        .lock()
        .expect("stub requests")
        .push(request.clone());
    let queued = state.queue.lock().expect("stub queue").pop_front();
    let response = match queued {
        Some(response) => response,
        None => {
            let mut handler = state.handler.lock().expect("stub handler");
            match handler.as_mut() {
                Some(handler) => handler(&request),
                None => Response::text(500, "no scripted response"),
            }
        }
    };
    write_response(&mut stream, &response);
}

fn read_request(stream: &mut TcpStream) -> Option<RecordedRequest> {
    let mut buffer = Vec::new();
    let mut chunk = [0u8; 8192];
    let header_end = loop {
        if let Some(position) = find_header_end(&buffer) {
            break position;
        }
        let read = stream.read(&mut chunk).ok()?;
        if read == 0 {
            return None;
        }
        buffer.extend_from_slice(&chunk[..read]);
    };
    let head = String::from_utf8_lossy(&buffer[..header_end]).to_string();
    let mut lines = head.split("\r\n");
    let request_line = lines.next().unwrap_or_default();
    let mut parts = request_line.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next().unwrap_or("/").to_string();
    let mut headers = BTreeMap::new();
    for line in lines {
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }
    let content_length = headers
        .get("content-length")
        .and_then(|value| value.parse::<usize>().ok())
        .unwrap_or(0);
    let mut body = buffer[header_end..].to_vec();
    while body.len() < content_length {
        let read = stream.read(&mut chunk).ok()?;
        if read == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..read]);
    }
    if body.len() > content_length {
        body.truncate(content_length);
    }
    Some(RecordedRequest {
        method,
        target,
        headers,
        body: String::from_utf8_lossy(&body).to_string(),
    })
}

fn find_header_end(buffer: &[u8]) -> Option<usize> {
    buffer
        .windows(4)
        .position(|window| window == b"\r\n\r\n")
        .map(|index| index + 4)
}

fn write_response(stream: &mut TcpStream, response: &Response) {
    let reason = match response.status {
        200 => "OK",
        201 => "Created",
        204 => "No Content",
        400 => "Bad Request",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        409 => "Conflict",
        410 => "Gone",
        422 => "Unprocessable Entity",
        429 => "Too Many Requests",
        500 => "Internal Server Error",
        502 => "Bad Gateway",
        503 => "Service Unavailable",
        _ => "Status",
    };
    let head = format!(
        "HTTP/1.1 {} {}\r\ncontent-type: {}\r\ncontent-length: {}\r\nconnection: close\r\n\r\n",
        response.status,
        reason,
        response.content_type,
        response.body.len()
    );
    let _ = stream.write_all(head.as_bytes());
    match response.split_at {
        Some(split_at) => {
            let _ = stream.write_all(&response.body[..split_at]);
            let _ = stream.flush();
            thread::sleep(Duration::from_millis(50));
            let _ = stream.write_all(&response.body[split_at..]);
        }
        None => {
            let _ = stream.write_all(&response.body);
        }
    }
    let _ = stream.flush();
}

pub struct TempHome {
    dir: TempDir,
}

impl TempHome {
    pub fn new() -> TempHome {
        TempHome {
            dir: tempfile::tempdir().expect("create the temp home"),
        }
    }

    pub fn path(&self) -> &Path {
        self.dir.path()
    }

    pub fn intentra_dir(&self) -> PathBuf {
        self.path().join(".intentra")
    }

    pub fn cli_json(&self) -> PathBuf {
        self.intentra_dir().join("cli.json")
    }

    pub fn history(&self) -> PathBuf {
        self.intentra_dir().join("repl_history")
    }

    pub fn has_cli_json(&self) -> bool {
        self.cli_json().exists()
    }

    pub fn write_cli_json(&self, text: &str) -> PathBuf {
        write_private(&self.cli_json(), text.as_bytes());
        self.cli_json()
    }

    pub fn write_cli_value(&self, value: &Value) -> PathBuf {
        self.write_cli_json(&serde_json::to_string(value).expect("serialize cli.json"))
    }

    pub fn read_cli_bytes(&self) -> Vec<u8> {
        std::fs::read(self.cli_json()).expect("read cli.json")
    }

    pub fn read_cli_value(&self) -> Value {
        serde_json::from_slice(&self.read_cli_bytes()).expect("cli.json is valid JSON")
    }

    pub fn read_cli_text(&self) -> String {
        String::from_utf8(self.read_cli_bytes()).expect("cli.json is UTF-8")
    }
}

pub fn cli_config(current: Option<&str>, hosts: &[(&str, &str)]) -> Value {
    let mut entries = serde_json::Map::new();
    for (server, token) in hosts {
        entries.insert(
            (*server).to_string(),
            serde_json::json!({
                "token": token,
                "expiresAt": "2026-12-17T00:00:00.000Z",
                "user": {
                    "id": "u1",
                    "email": "ada@example.com",
                    "name": "Ada",
                    "isAdmin": false,
                },
            }),
        );
    }
    serde_json::json!({
        "schemaVersion": 1,
        "current": current,
        "hosts": entries,
    })
}

pub fn write_private(path: &Path, bytes: &[u8]) {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent).expect("create the private file directory");
    }
    std::fs::write(path, bytes).expect("write the private file");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))
            .expect("set mode 0600");
    }
    #[cfg(windows)]
    restrict_to_owner(path);
}

/// The CLI refuses a token file whose DACL inherits from the parent directory.
/// Give the fixture the same protected, owner-only DACL the CLI writes itself.
#[cfg(windows)]
fn restrict_to_owner(path: &Path) {
    let user = std::env::var("USERNAME").expect("USERNAME is set on Windows");
    let status = std::process::Command::new("icacls")
        .arg(path)
        .args(["/inheritance:r", "/grant:r"])
        .arg(format!("{user}:F"))
        .status()
        .expect("run icacls to protect the token file");
    assert!(status.success(), "icacls must protect {}", path.display());
}

pub fn write_runner_token(path: &Path) {
    write_private(path, br#"{"runnerId":"runner-1","token":"runner-secret"}"#);
}

fn toml_path(path: &Path) -> String {
    path.display().to_string().replace('\\', "/")
}

pub fn daemon_config(dir: &Path, server_url: &str) -> PathBuf {
    let token_path = dir.join("token");
    let body = format!(
        "server_url = \"{server_url}\"\ntoken_path = \"{}\"\nlog_level = \"info\"\nmax_concurrent_jobs = 1\n",
        toml_path(&token_path)
    );
    let path = dir.join("config.toml");
    std::fs::write(&path, body).expect("write the daemon config");
    path
}

fn configure(command: &mut Command, home: &TempHome) {
    command
        .env("HOME", home.path())
        .env("USERPROFILE", home.path())
        .env_remove("INTENTRA_SERVER")
        .env_remove("INTENTRA_TOKEN")
        .env_remove("NO_COLOR")
        .env(
            "INTENTRA_CONFIG",
            home.path().join("absent-daemon-config.toml"),
        )
        .stdin(Stdio::null());
}

pub fn intentra(home: &TempHome) -> Command {
    let mut command = Command::new(binary());
    configure(&mut command, home);
    command
}

pub fn intentra_runner(home: &TempHome) -> Command {
    let mut command = Command::new(legacy_binary());
    configure(&mut command, home);
    command
}

pub fn run(home: &TempHome, args: &[&str]) -> Output {
    intentra(home)
        .args(args)
        .output()
        .expect("run the intentra binary")
}

pub fn run_legacy(home: &TempHome, args: &[&str]) -> Output {
    intentra_runner(home)
        .args(args)
        .output()
        .expect("run the intentra-runner binary")
}

pub fn stdout_text(output: &Output) -> String {
    String::from_utf8_lossy(&output.stdout).into_owned()
}

pub fn stderr_text(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

pub fn exit_code(output: &Output) -> Option<i32> {
    output.status.code()
}

pub fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

pub fn tty(home: &TempHome, program: &str, args: &[&str]) -> Command {
    let mut line = shell_quote(program);
    for arg in args {
        line.push(' ');
        line.push_str(&shell_quote(arg));
    }
    let mut command = Command::new("script");
    command.arg("-qec").arg(line).arg("/dev/null");
    configure(&mut command, home);
    command
}

pub fn run_tty(home: &TempHome, program: &str, args: &[&str]) -> Output {
    tty(home, program, args)
        .output()
        .expect("run the binary under a pseudo-tty")
}

pub fn run_tty_with_input(home: &TempHome, program: &str, args: &[&str], input: &str) -> Output {
    let mut command = tty(home, program, args);
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = command.spawn().expect("spawn under a pseudo-tty");
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(input.as_bytes())
            .expect("write to the pseudo-tty stdin");
    }
    child
        .wait_with_output()
        .expect("collect the pseudo-tty output")
}

pub fn strip_carriage_returns(text: &str) -> String {
    text.replace('\r', "")
}

pub fn strip_ansi(text: &str) -> String {
    let mut stripped = String::with_capacity(text.len());
    let mut chars = text.chars();
    while let Some(character) = chars.next() {
        if character == '\x1b' {
            if chars.next() == Some('[') {
                for next in chars.by_ref() {
                    if ('@'..='~').contains(&next) {
                        break;
                    }
                }
            }
            continue;
        }
        stripped.push(character);
    }
    stripped
}

pub fn unbound_url() -> String {
    let listener = TcpListener::bind(("127.0.0.1", 0)).expect("bind an ephemeral port");
    let port = listener.local_addr().expect("ephemeral address").port();
    drop(listener);
    format!("http://127.0.0.1:{port}")
}
