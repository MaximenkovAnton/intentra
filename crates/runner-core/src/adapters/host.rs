use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};
use tokio::sync::oneshot;

use crate::adapter::{AdapterFuture, AdapterHost, AgentEvent};
use crate::daemon::Registry;
use crate::protocol::{JobEvent, JobQuestion, RunnerMessage};

pub const QUESTION_TIMEOUT: Duration = Duration::from_secs(31 * 60);

const SCOPE_QUESTION: &str = "Какие проекты затронуть?";

struct PendingQuestion {
    id: String,
    options: HashMap<String, String>,
}

struct PendingBatch {
    job_id: String,
    questions: Vec<PendingQuestion>,
    sender: oneshot::Sender<Value>,
}

pub struct RunnerHost {
    registry: Arc<Registry>,
    pending: Mutex<HashMap<String, PendingBatch>>,
    start_nonce: u128,
    batch_counter: AtomicU64,
}

impl RunnerHost {
    pub fn new(registry: Arc<Registry>) -> Arc<RunnerHost> {
        let start_nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|elapsed| elapsed.as_nanos())
            .unwrap_or_default();
        Arc::new(RunnerHost {
            registry,
            pending: Mutex::new(HashMap::new()),
            start_nonce,
            batch_counter: AtomicU64::new(1),
        })
    }

    pub fn answer(&self, job_id: &str, answer: Value) -> bool {
        if let Some(batch_id) = answer.get("batchId").and_then(Value::as_str) {
            return self.answer_batch(batch_id, &answer);
        }
        if answer.get("cancelled").is_some() {
            let mut reached = false;
            for batch in self.take_all(job_id) {
                reached |= batch.sender.send(json!({"cancelled": true})).is_ok();
            }
            return reached;
        }
        false
    }

    pub fn forget(&self, job_id: &str) {
        self.pending
            .lock()
            .expect("host lock")
            .retain(|_, batch| batch.job_id != job_id);
    }

    fn next_batch_id(&self, job_id: &str) -> String {
        let n = self.batch_counter.fetch_add(1, Ordering::Relaxed);
        format!("{job_id}:{}:{n}", self.start_nonce)
    }

    fn answer_batch(&self, batch_id: &str, answer: &Value) -> bool {
        let Some(batch) = self.pending.lock().expect("host lock").remove(batch_id) else {
            return false;
        };
        if answer.get("cancelled").is_some() {
            return batch.sender.send(json!({"cancelled": true})).is_ok();
        }
        let Some(answers) = answer.get("answers").and_then(Value::as_array) else {
            return false;
        };
        let payload = batch_result(&batch.questions, answers);
        batch.sender.send(payload).is_ok()
    }

    fn take_all(&self, job_id: &str) -> Vec<PendingBatch> {
        let mut pending = self.pending.lock().expect("host lock");
        let batch_ids: Vec<String> = pending
            .iter()
            .filter(|(_, batch)| batch.job_id == job_id)
            .map(|(batch_id, _)| batch_id.clone())
            .collect();
        batch_ids
            .into_iter()
            .filter_map(|batch_id| pending.remove(&batch_id))
            .collect()
    }
}

fn batch_result(questions: &[PendingQuestion], answers: &[Value]) -> Value {
    if questions.len() != answers.len() {
        return json!({"cancelled": true});
    }
    let mut resolved = Vec::with_capacity(questions.len());
    for (question, answer) in questions.iter().zip(answers) {
        let label = answer
            .get("label")
            .and_then(Value::as_str)
            .map(str::to_string)
            .or_else(|| {
                answer
                    .get("optionId")
                    .and_then(Value::as_str)
                    .and_then(|option_id| question.options.get(option_id).cloned())
            });
        let Some(label) = label else {
            return json!({"cancelled": true});
        };
        resolved.push(json!({"id": question.id.clone(), "selected": [label]}));
    }
    json!({"answers": resolved})
}

fn center_event(event: AgentEvent) -> Option<Value> {
    match event {
        AgentEvent::Tool { name, status, .. } => {
            let status = match status.as_str() {
                "started" => "started",
                "finished" => "finished",
                _ => return None,
            };
            Some(json!({"type": "tool", "name": name, "status": status}))
        }
        AgentEvent::Usage {
            input_tokens,
            output_tokens,
            ..
        } => Some(json!({
            "type": "usage",
            "inputTokens": input_tokens,
            "outputTokens": output_tokens,
        })),
        AgentEvent::Status { .. } | AgentEvent::Question { .. } | AgentEvent::Log { .. } => None,
    }
}

struct BatchCard {
    payload: Value,
    id: String,
    options: HashMap<String, String>,
}

fn option_map(options: &[Value]) -> HashMap<String, String> {
    options
        .iter()
        .filter_map(|option| {
            let id = option.get("id").and_then(Value::as_str)?;
            let label = option.get("label").and_then(Value::as_str)?;
            Some((id.to_string(), label.to_string()))
        })
        .collect()
}

fn valid_kind(kind: Option<&str>) -> Option<&'static str> {
    match kind {
        Some("scope") => Some("scope"),
        Some("decision") => Some("decision"),
        _ => None,
    }
}

fn question_kind(question: &Value, params: &Value, text: &str) -> &'static str {
    valid_kind(question.get("kind").and_then(Value::as_str))
        .or_else(|| valid_kind(params.get("kind").and_then(Value::as_str)))
        .unwrap_or(if text == SCOPE_QUESTION {
            "scope"
        } else {
            "decision"
        })
}

fn scope_options_carry_keys(options: &[Value]) -> bool {
    options.iter().all(|option| {
        option
            .get("projectKeys")
            .and_then(Value::as_array)
            .is_some_and(|keys| !keys.is_empty())
    })
}

fn options_from_dsh(question: &Value) -> Option<Vec<Value>> {
    let options = question.get("options")?.as_array()?;
    if options.len() < 2 || options.len() > 4 {
        return None;
    }
    let mut mapped = Vec::with_capacity(options.len());
    for option in options.iter().take(4) {
        let label = option.get("label").and_then(Value::as_str)?;
        let mut card = json!({
            "id": format!("o{}", mapped.len() + 1),
            "label": label,
            "reversible": true,
        });
        if let Some(project_keys) = option.get("projectKeys") {
            card["projectKeys"] = project_keys.clone();
        }
        mapped.push(card);
    }
    Some(mapped)
}

fn card_from_user_question(params: &Value, question: &Value) -> Option<BatchCard> {
    let object = question.as_object()?;
    let stage = params.get("stage").and_then(Value::as_str)?;
    let id = object.get("id").and_then(Value::as_str)?;
    let text = object.get("question").and_then(Value::as_str)?;
    let options = options_from_dsh(question)?;
    let kind = question_kind(question, params, text);
    if kind == "scope" && !scope_options_carry_keys(&options) {
        return None;
    }
    let context = object.get("detail").and_then(Value::as_str).unwrap_or(text);
    let payload = json!({
        "id": id,
        "stage": stage,
        "kind": kind,
        "question": text,
        "context": context,
        "trigger": "E5",
        "options": options,
        "defaultOption": "o1",
    });
    Some(BatchCard {
        payload,
        id: id.to_string(),
        options: option_map(&options),
    })
}

fn card_from_escalation(question: &Value) -> Option<BatchCard> {
    let object = question.as_object()?;
    let text = object.get("question").and_then(Value::as_str)?;
    let stage = object.get("stage").and_then(Value::as_str)?;
    let context = object.get("context").and_then(Value::as_str)?;
    let trigger = object.get("trigger").and_then(Value::as_str)?;
    let default_option = object.get("defaultOption").and_then(Value::as_str)?;
    let options = object.get("options")?.as_array()?;
    let kind = if text == SCOPE_QUESTION {
        "scope"
    } else {
        "decision"
    };
    if kind == "scope" && !scope_options_carry_keys(options) {
        return None;
    }
    let id = object
        .get("id")
        .and_then(Value::as_str)
        .unwrap_or("question");
    let mut payload = json!({
        "id": id,
        "stage": stage,
        "kind": kind,
        "question": text,
        "context": context,
        "trigger": trigger,
        "options": options,
        "defaultOption": default_option,
    });
    if let Some(recommendation) = object.get("recommendation") {
        payload["recommendation"] = recommendation.clone();
    }
    Some(BatchCard {
        payload,
        id: id.to_string(),
        options: option_map(options),
    })
}

fn cards_from_message(params: &Value) -> Option<Vec<BatchCard>> {
    if let Some(questions) = params.get("questions").and_then(Value::as_array) {
        if questions.is_empty() {
            return None;
        }
        return questions
            .iter()
            .map(|question| card_from_user_question(params, question))
            .collect();
    }
    card_from_escalation(params).map(|card| vec![card])
}

impl AdapterHost for RunnerHost {
    fn event(&self, job_id: &str, event: AgentEvent) {
        let Some(event) = center_event(event) else {
            return;
        };
        self.registry.emit(RunnerMessage::JobEvent(JobEvent {
            job_id: job_id.to_string(),
            seq: None,
            event,
        }));
    }

    fn ask<'a>(&'a self, job_id: &'a str, question: Value) -> AdapterFuture<'a, Option<Value>> {
        Box::pin(async move {
            let cards = cards_from_message(&question)?;
            let batch_id = self.next_batch_id(job_id);
            let payload = json!({
                "batchId": batch_id,
                "questions": cards.iter().map(|card| card.payload.clone()).collect::<Vec<_>>(),
            });
            let questions = cards
                .into_iter()
                .map(|card| PendingQuestion {
                    id: card.id,
                    options: card.options,
                })
                .collect();
            let (sender, receiver) = oneshot::channel();
            self.pending.lock().expect("host lock").insert(
                batch_id.clone(),
                PendingBatch {
                    job_id: job_id.to_string(),
                    questions,
                    sender,
                },
            );
            self.registry.emit(RunnerMessage::JobQuestion(JobQuestion {
                job_id: job_id.to_string(),
                seq: None,
                question: payload,
            }));
            match tokio::time::timeout(QUESTION_TIMEOUT, receiver).await {
                Ok(Ok(answer)) => Some(answer),
                _ => {
                    self.pending.lock().expect("host lock").remove(&batch_id);
                    None
                }
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::RunnerMessage;
    use crate::util::now_iso;
    use serde_json::json;

    fn channel() -> (Arc<RunnerHost>, tokio::sync::mpsc::Receiver<RunnerMessage>) {
        let (sender, receiver) = tokio::sync::mpsc::channel(16);
        let registry = Registry::new();
        registry.set_outbox(sender);
        (RunnerHost::new(registry), receiver)
    }

    #[tokio::test]
    async fn events_are_numbered_per_job_and_forwarded_to_the_transport() {
        let (host, mut outbox) = channel();
        host.event(
            "job-1",
            AgentEvent::Tool {
                name: "read".to_string(),
                status: "started".to_string(),
                at: now_iso(),
            },
        );
        host.event(
            "job-1",
            AgentEvent::Tool {
                name: "read".to_string(),
                status: "finished".to_string(),
                at: now_iso(),
            },
        );
        let first = outbox.recv().await.unwrap();
        let second = outbox.recv().await.unwrap();
        let RunnerMessage::JobEvent(first) = first else {
            panic!("expected a job event");
        };
        let RunnerMessage::JobEvent(second) = second else {
            panic!("expected a job event");
        };
        assert_eq!((first.seq, second.seq), (Some(1), Some(2)));
        assert_eq!(first.job_id, "job-1");
        assert_eq!(first.event["type"], "tool");
        assert_eq!(first.event["status"], "started");
    }

    #[tokio::test]
    async fn a_question_waits_for_the_center_answer() {
        let (host, mut outbox) = channel();
        let asker = {
            let host = Arc::clone(&host);
            tokio::spawn(async move { host.ask("job-1", escalation()).await })
        };
        let RunnerMessage::JobQuestion(question) = outbox.recv().await.unwrap() else {
            panic!("expected a job question");
        };
        assert_eq!(question.job_id, "job-1");
        let batch_id = question.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        let questions = question.question["questions"]
            .as_array()
            .expect("the batch questions");
        assert_eq!(questions.len(), 1);
        assert_eq!(questions[0]["id"], "esc-1");
        assert_eq!(questions[0]["kind"], "decision");
        assert!(host.answer(
            "job-1",
            json!({"batchId": batch_id, "answers": [{"optionId": "a"}]})
        ));
        let answer = asker.await.unwrap().unwrap();
        assert_eq!(answer["answers"][0]["id"], "esc-1");
        assert_eq!(answer["answers"][0]["selected"][0], "A");
    }

    #[tokio::test]
    async fn a_dsh_question_becomes_an_escalation_and_the_center_answer_reaches_the_agent() {
        let (host, mut outbox) = channel();
        let asker = {
            let host = Arc::clone(&host);
            tokio::spawn(async move { host.ask("job-1", dsh_question()).await })
        };
        let RunnerMessage::JobQuestion(question) = outbox.recv().await.unwrap() else {
            panic!("expected a job question");
        };
        let batch_id = question.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        let questions = question.question["questions"]
            .as_array()
            .expect("the batch questions");
        assert_eq!(questions.len(), 1);
        assert_eq!(questions[0]["id"], "q1");
        assert_eq!(questions[0]["stage"], "build");
        assert_eq!(questions[0]["trigger"], "E5");
        assert_eq!(questions[0]["kind"], "decision");
        assert_eq!(questions[0]["options"][1]["label"], "SQLite");
        assert!(host.answer(
            "job-1",
            json!({"batchId": batch_id, "answers": [{"optionId": "o2"}]})
        ));
        let answer = asker.await.unwrap().unwrap();
        assert_eq!(answer["answers"][0]["id"], "q1");
        assert_eq!(answer["answers"][0]["selected"][0], "SQLite");
    }

    #[tokio::test]
    async fn a_question_waits_for_the_center() {
        let (host, _outbox) = channel();
        let expired =
            tokio::time::timeout(Duration::from_millis(50), host.ask("job-1", escalation())).await;
        assert!(expired.is_err(), "the host must wait for the center");
    }

    #[tokio::test]
    async fn a_batch_question_keeps_every_question_and_the_center_answer_reaches_all() {
        let (host, mut outbox) = channel();
        let first = {
            let host = Arc::clone(&host);
            tokio::spawn(async move { host.ask("job-1", batch_question()).await })
        };
        let RunnerMessage::JobQuestion(first_frame) = outbox.recv().await.unwrap() else {
            panic!("expected a job question");
        };
        assert_eq!(first_frame.job_id, "job-1");
        let first_batch = first_frame.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        assert!(!first_batch.is_empty());
        let questions = first_frame.question["questions"]
            .as_array()
            .expect("the batch questions");
        assert_eq!(questions.len(), 2);
        assert_eq!(questions[0]["id"], "q1");
        assert_eq!(questions[0]["kind"], "scope");
        assert_eq!(
            questions[0]["options"][0]["projectKeys"],
            json!(["api", "web"])
        );
        assert_eq!(questions[1]["id"], "q2");
        assert_eq!(questions[1]["kind"], "decision");

        let second = {
            let host = Arc::clone(&host);
            tokio::spawn(async move { host.ask("job-1", batch_question()).await })
        };
        let RunnerMessage::JobQuestion(second_frame) = outbox.recv().await.unwrap() else {
            panic!("expected a second job question");
        };
        let second_batch = second_frame.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        assert_ne!(second_batch, first_batch);

        assert!(!host.answer(
            "job-1",
            json!({"batchId": "unknown", "answers": [{"label": "Postgres"}]})
        ));
        assert!(
            !second.is_finished(),
            "another job's answer must not reach this batch"
        );

        assert!(host.answer(
            "job-other",
            json!({"batchId": first_batch, "answers": [{"optionId": "o2"}, {"label": "SQLite"}]})
        ));
        let answer = first.await.unwrap().unwrap();
        assert_eq!(answer["answers"][0]["id"], "q1");
        assert_eq!(answer["answers"][0]["selected"][0], "api");
        assert_eq!(answer["answers"][1]["id"], "q2");
        assert_eq!(answer["answers"][1]["selected"][0], "SQLite");

        assert!(host.answer(
            "job-1",
            json!({"batchId": second_batch, "answers": [{"optionId": "o1"}, {"label": "Postgres"}]})
        ));
        let answer = second.await.unwrap().unwrap();
        assert_eq!(answer["answers"][1]["selected"][0], "Postgres");
    }

    #[tokio::test]
    async fn a_legacy_answer_does_not_resolve_a_pending_batch() {
        let (host, mut outbox) = channel();
        let asker = {
            let host = Arc::clone(&host);
            tokio::spawn(async move { host.ask("job-1", batch_question()).await })
        };
        let RunnerMessage::JobQuestion(frame) = outbox.recv().await.unwrap() else {
            panic!("expected a job question");
        };
        let batch_id = frame.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        assert!(
            !host.answer(
                "job-1",
                json!({"escalationId": "esc-other", "optionId": "o1", "label": "api, web"})
            ),
            "a legacy frame for another escalation must not reach the batch"
        );
        assert!(
            !asker.is_finished(),
            "the pending batch must stay pending after a foreign legacy frame"
        );
        assert!(host.answer(
            "job-1",
            json!({"batchId": batch_id, "answers": [{"optionId": "o2"}, {"label": "SQLite"}]})
        ));
        let answer = asker.await.unwrap().unwrap();
        assert_eq!(answer["answers"].as_array().map(Vec::len), Some(2));
        assert_eq!(answer["answers"][0]["selected"][0], "api");
        assert_eq!(answer["answers"][1]["selected"][0], "SQLite");
    }

    #[tokio::test]
    async fn a_restarted_host_asks_a_new_batch_for_the_same_job() {
        let (first_host, mut first_outbox) = channel();
        let first = {
            let host = Arc::clone(&first_host);
            tokio::spawn(async move { host.ask("job-1", batch_question()).await })
        };
        let RunnerMessage::JobQuestion(first_frame) = first_outbox.recv().await.unwrap() else {
            panic!("expected a job question");
        };
        let first_batch = first_frame.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        first_host.forget("job-1");
        assert!(first.await.unwrap().is_none());

        let (second_host, mut second_outbox) = channel();
        let second = {
            let host = Arc::clone(&second_host);
            tokio::spawn(async move { host.ask("job-1", batch_question()).await })
        };
        let RunnerMessage::JobQuestion(second_frame) = second_outbox.recv().await.unwrap() else {
            panic!("expected a second job question");
        };
        let second_batch = second_frame.question["batchId"]
            .as_str()
            .expect("a batch id")
            .to_string();
        second_host.forget("job-1");
        assert!(second.await.unwrap().is_none());

        assert!(!first_batch.is_empty());
        assert!(!second_batch.is_empty());
        assert_ne!(first_batch, second_batch);
    }

    #[tokio::test]
    async fn a_scope_option_without_project_keys_cancels_the_ask() {
        let (host, mut outbox) = channel();
        let question = json!({
            "stage": "build",
            "questions": [{
                "id": "q1",
                "kind": "scope",
                "question": SCOPE_QUESTION,
                "options": [
                    {"label": "api, web", "projectKeys": ["api", "web"]},
                    {"label": "no projects"}
                ]
            }]
        });
        assert!(host.ask("job-1", question).await.is_none());
        assert!(
            outbox.try_recv().is_err(),
            "a cancelled ask must emit no frame"
        );
    }

    #[test]
    fn the_question_timeout_is_thirty_one_minutes() {
        assert_eq!(QUESTION_TIMEOUT, Duration::from_secs(31 * 60));
    }

    fn escalation() -> Value {
        json!({
            "id": "esc-1",
            "stage": "build",
            "question": "Which?",
            "context": "Both fit",
            "trigger": "E2",
            "options": [{"id": "a", "label": "A"}, {"id": "b", "label": "B"}],
            "defaultOption": "a",
        })
    }

    fn dsh_question() -> Value {
        json!({
            "stage": "build",
            "questions": [{
                "id": "q1",
                "question": "Which store should back the queue?",
                "detail": "Both fit the budget.",
                "options": [{"label": "Postgres"}, {"label": "SQLite"}],
            }],
        })
    }

    fn batch_question() -> Value {
        json!({
            "stage": "build",
            "questions": [
                {
                    "id": "q1",
                    "kind": "scope",
                    "question": SCOPE_QUESTION,
                    "detail": "The workspace holds these projects.",
                    "options": [
                        {"label": "api, web", "projectKeys": ["api", "web"]},
                        {"label": "api", "projectKeys": ["api"]}
                    ]
                },
                {
                    "id": "q2",
                    "kind": "decision",
                    "question": "Which store should back the queue?",
                    "detail": "Both fit the budget.",
                    "options": [{"label": "Postgres"}, {"label": "SQLite"}]
                }
            ]
        })
    }
}
