pub mod cli;

pub fn run(args: Vec<std::ffi::OsString>) -> i32 {
    cli::run(args)
}
