fn main() -> std::process::ExitCode {
    std::process::ExitCode::from(intentra_runner::run(std::env::args_os().collect()) as u8)
}
