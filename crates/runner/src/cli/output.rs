use serde_json::Value;

use super::error::CliError;
use super::tty;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OutputMode {
    Auto,
    Json,
    Table,
    Plain,
    Ndjson,
}

impl OutputMode {
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "auto" => Some(OutputMode::Auto),
            "json" => Some(OutputMode::Json),
            "table" => Some(OutputMode::Table),
            "plain" => Some(OutputMode::Plain),
            "ndjson" => Some(OutputMode::Ndjson),
            _ => None,
        }
    }
}

pub struct Renderer {
    pub mode: OutputMode,
    pub color: bool,
}

impl Renderer {
    pub fn new(mode: OutputMode, no_color: bool) -> Self {
        let stdout_is_tty = tty::stdout_is_tty();
        let mode = match mode {
            OutputMode::Auto if stdout_is_tty => OutputMode::Table,
            OutputMode::Auto => OutputMode::Json,
            mode => mode,
        };
        let color = mode == OutputMode::Table
            && stdout_is_tty
            && !no_color
            && std::env::var_os("NO_COLOR").is_none();
        Renderer { mode, color }
    }

    pub fn is_json(&self) -> bool {
        self.mode == OutputMode::Json
    }

    pub fn emit_object(&self, path: &str, value: &Value) {
        match self.mode {
            OutputMode::Json | OutputMode::Ndjson => println!("{}", compact(value)),
            OutputMode::Plain => println!("{}", scalar(value.get(plain_key(path)))),
            OutputMode::Table | OutputMode::Auto => match value {
                Value::Object(map) => {
                    for (key, value) in map {
                        println!("{}  {}", escape_controls(key), self.cell(value));
                    }
                }
                other => println!("{}", compact(other)),
            },
        }
    }

    pub fn emit_list(&self, path: &str, rows: &[Value], columns: &[&str]) {
        match self.mode {
            OutputMode::Json => println!("{}", compact(&Value::Array(rows.to_vec()))),
            OutputMode::Ndjson => {
                for row in rows {
                    println!("{}", compact(row));
                }
            }
            OutputMode::Plain => {
                for row in rows {
                    println!("{}", scalar(row.get(plain_key(path))));
                }
            }
            OutputMode::Table | OutputMode::Auto => self.emit_table(rows, columns),
        }
    }

    pub fn emit_error(&self, error: &CliError) -> i32 {
        if self.is_json() {
            let value = serde_json::json!({
                "error": {"code": error.code(), "message": error.message()},
            });
            eprintln!("{}", compact(&value));
        } else {
            eprintln!("error: {}", escape_controls(error.message()));
        }
        error.exit_code()
    }

    fn emit_table(&self, rows: &[Value], columns: &[&str]) {
        println!(
            "{}",
            columns
                .iter()
                .map(|column| column.to_uppercase())
                .collect::<Vec<_>>()
                .join("  ")
        );
        let cells: Vec<Vec<String>> = rows
            .iter()
            .map(|row| {
                columns
                    .iter()
                    .map(|column| scalar(row.get(*column)))
                    .collect()
            })
            .collect();
        let widths: Vec<usize> = columns
            .iter()
            .enumerate()
            .map(|(index, _)| {
                cells
                    .iter()
                    .map(|row| row[index].chars().count())
                    .max()
                    .unwrap_or(0)
            })
            .collect();
        for row in &cells {
            let mut line = String::new();
            for (index, value) in row.iter().enumerate() {
                if index > 0 {
                    line.push_str("  ");
                }
                let colored = if self.color && status_column(columns[index]) {
                    match status_color(value) {
                        Some(color) => format!("\x1b[{color}m{value}\x1b[0m"),
                        None => value.clone(),
                    }
                } else {
                    value.clone()
                };
                line.push_str(&colored);
                line.push_str(&" ".repeat(widths[index].saturating_sub(value.chars().count())));
            }
            println!("{line}");
        }
    }

    fn cell(&self, value: &Value) -> String {
        let text = scalar(Some(value));
        if !self.color {
            return text;
        }
        match status_color(&text) {
            Some(color) => format!("\x1b[{color}m{text}\x1b[0m"),
            None => text,
        }
    }
}

fn plain_key(path: &str) -> &'static str {
    crate::cli::catalog::command(path)
        .map(|doc| doc.plain)
        .unwrap_or_default()
}

fn status_column(column: &str) -> bool {
    matches!(column, "ok" | "status" | "running")
}

fn status_color(value: &str) -> Option<u8> {
    match value {
        "ok" | "true" => Some(32),
        "FAIL" | "fail" | "false" => Some(31),
        _ => None,
    }
}

fn compact(value: &Value) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "null".to_string())
}

fn scalar(value: Option<&Value>) -> String {
    match value {
        None | Some(Value::Null) => String::new(),
        Some(Value::String(text)) => escape_controls(text),
        Some(Value::Bool(flag)) => flag.to_string(),
        Some(Value::Number(number)) => number.to_string(),
        Some(other) => compact(other),
    }
}

fn escape_controls(text: &str) -> String {
    let mut safe = String::with_capacity(text.len());
    for character in text.chars() {
        if character.is_control() {
            safe.extend(character.escape_default());
        } else {
            safe.push(character);
        }
    }
    safe
}
