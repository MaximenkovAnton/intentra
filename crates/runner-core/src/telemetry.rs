use std::sync::{Mutex, OnceLock};

use sysinfo::System;

use crate::protocol::Heartbeat;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct Telemetry {
    pub cpu_load_percent: Option<u8>,
    pub memory_used_bytes: Option<u64>,
    pub memory_total_bytes: Option<u64>,
}

fn system() -> Option<&'static Mutex<System>> {
    static SYSTEM: OnceLock<Option<Mutex<System>>> = OnceLock::new();
    SYSTEM
        .get_or_init(|| System::new().ok().map(Mutex::new))
        .as_ref()
}

pub fn percent(value: f32) -> Option<u8> {
    if !value.is_finite() {
        return None;
    }
    Some(value.clamp(0.0, 100.0).round() as u8)
}

pub fn cpu_cores() -> u32 {
    std::thread::available_parallelism().map_or(1, |value| value.get() as u32)
}

pub fn read() -> Option<Telemetry> {
    let mut system = system()?.lock().ok()?;
    system.refresh_cpu_usage();
    system.refresh_memory();
    let total = system.total_memory();
    if total == 0 {
        return None;
    }
    Some(Telemetry {
        cpu_load_percent: percent(system.global_cpu_usage()),
        memory_used_bytes: Some(system.used_memory()),
        memory_total_bytes: Some(total),
    })
}

pub fn attach(telemetry_value: Option<Telemetry>, heartbeat: &mut Heartbeat) {
    heartbeat.cpu_load_percent = telemetry_value.and_then(|value| value.cpu_load_percent);
    heartbeat.memory_used_bytes = telemetry_value.and_then(|value| value.memory_used_bytes);
    heartbeat.memory_total_bytes = telemetry_value.and_then(|value| value.memory_total_bytes);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::RunnerMessage;

    #[test]
    fn clamps_cpu_usage_to_the_percent_range() {
        assert_eq!(percent(-1.0), Some(0));
        assert_eq!(percent(120.0), Some(100));
        assert_eq!(percent(41.6), Some(42));
    }

    #[test]
    fn reads_memory_and_cpu_on_this_host() {
        let telemetry = read().expect("the host probe answers");
        let total = telemetry.memory_total_bytes.unwrap_or(0);
        let used = telemetry.memory_used_bytes.unwrap_or(0);
        assert!(total > 0);
        assert!(used <= total);
        assert!(telemetry.cpu_load_percent.unwrap_or(101) <= 100);
    }

    #[test]
    fn unavailable_telemetry_is_omitted_from_the_wire() {
        let mut heartbeat = Heartbeat {
            active_jobs: 0,
            last_seen_at: "2026-11-26T10:00:00.000Z".to_string(),
            cpu_load_percent: None,
            memory_used_bytes: None,
            memory_total_bytes: None,
        };
        attach(None, &mut heartbeat);
        let wire = serde_json::to_value(RunnerMessage::Heartbeat(heartbeat)).unwrap();
        assert!(wire.get("cpuLoadPercent").is_none());
        assert!(wire.get("memoryUsedBytes").is_none());
        assert!(wire.get("memoryTotalBytes").is_none());
        assert_eq!(wire["type"], "heartbeat");
        assert_eq!(wire["activeJobs"], serde_json::json!(0));
    }
}
