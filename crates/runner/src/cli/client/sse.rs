use std::io::BufRead;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct SseEvent {
    pub id: Option<String>,
    pub event: Option<String>,
    pub data: String,
}

pub struct SseReader<R> {
    reader: R,
}

impl<R: BufRead> SseReader<R> {
    pub fn new(reader: R) -> Self {
        SseReader { reader }
    }

    pub fn next_event(&mut self) -> std::io::Result<Option<SseEvent>> {
        let mut id = None;
        let mut event = None;
        let mut data: Vec<String> = Vec::new();
        loop {
            let mut line = String::new();
            if self.reader.read_line(&mut line)? == 0 {
                if id.is_none() && event.is_none() && data.is_empty() {
                    return Ok(None);
                }
                return Ok(Some(SseEvent {
                    id,
                    event,
                    data: data.join("\n"),
                }));
            }
            let line = line.trim_end_matches(['\r', '\n']);
            if line.is_empty() {
                if id.is_none() && event.is_none() && data.is_empty() {
                    continue;
                }
                return Ok(Some(SseEvent {
                    id,
                    event,
                    data: data.join("\n"),
                }));
            }
            if line.starts_with(':') {
                continue;
            }
            let (field, value) = match line.split_once(':') {
                Some((field, value)) => (field, value.strip_prefix(' ').unwrap_or(value)),
                None => (line, ""),
            };
            match field {
                "id" => id = Some(value.to_string()),
                "event" => event = Some(value.to_string()),
                "data" => data.push(value.to_string()),
                _ => {}
            }
        }
    }
}

impl<R: BufRead> Iterator for SseReader<R> {
    type Item = SseEvent;

    fn next(&mut self) -> Option<SseEvent> {
        self.next_event().ok().flatten()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Cursor;

    #[test]
    fn sse_reader_parses_frames() {
        let frames = "id: 7\nevent: intent.updated\ndata: {\"id\":\"7\"}\n\ndata: line-1\ndata: line-2\n\n: keep-alive\n\n";
        let events: Vec<SseEvent> = SseReader::new(Cursor::new(frames)).collect();
        assert_eq!(events.len(), 2, "{events:?}");
        assert_eq!(events[0].id.as_deref(), Some("7"));
        assert_eq!(events[0].event.as_deref(), Some("intent.updated"));
        assert_eq!(events[0].data, "{\"id\":\"7\"}");
        assert_eq!(events[1].id, None);
        assert_eq!(events[1].data, "line-1\nline-2");
    }
}
