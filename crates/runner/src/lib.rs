pub mod cli;

use std::ffi::OsString;
use std::thread;

/// The CLI builds the complete clap command tree before it reads an argument.
/// In a debug build the derive-generated builders for the large command enums
/// take almost a megabyte of stack, while Windows gives the main thread only
/// one megabyte. Run the CLI on a thread with its own stack so the ceiling does
/// not depend on the platform default.
const CLI_STACK_SIZE: usize = 8 * 1024 * 1024;

pub fn run(args: Vec<OsString>) -> i32 {
    match thread::Builder::new()
        .name("intentra".to_string())
        .stack_size(CLI_STACK_SIZE)
        .spawn(move || cli::run(args))
    {
        Ok(handle) => match handle.join() {
            Ok(code) => code,
            Err(_) => cli::error::EXIT_FAILURE,
        },
        Err(error) => {
            eprintln!("error: cannot start the CLI thread: {error}");
            cli::error::EXIT_FAILURE
        }
    }
}
