//! TranslateGemma through Ollama on this PC. One small request over a plain
//! connection, so that it can be cut off at any moment: closing it ends the
//! work in Ollama too (ADR-0044).

use super::Translator;
use serde::Deserialize;
use std::io::{ErrorKind, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::time::{Duration, Instant};

pub const MODEL: &str = "translategemma:4b";
/// The model's name for the player.
pub const MODEL_NAME: &str = "TranslateGemma 4B, by Google";

const NOT_RUNNING: &str = "The translator is not running. Start Ollama (ollama.com), then drag again.";
const NO_MODEL: &str = "The translation model is not on this PC yet. In a terminal, run \"ollama pull translategemma:4b\" (3.3 GB), then drag again.";
const TOO_SLOW: &str = "The translator did not answer in time. Drag again to retry.";

/// Loading the model took 78 s the first time after its download.
const LIMIT: Duration = Duration::from_secs(90);
const CONNECT: Duration = Duration::from_secs(2);
/// Whether the model is there is said at once, without loading it.
const CHECK: Duration = Duration::from_secs(3);
/// How often a waiting request looks whether it is still wanted.
const LOOK_UP: Duration = Duration::from_millis(50);

pub struct Ollama {
    at: SocketAddr,
    limit: Duration,
}

/// What Ollama says. An error has only `error`.
#[derive(Deserialize)]
struct Reply {
    #[serde(default)]
    response: String,
    #[serde(default)]
    done_reason: Option<String>,
    #[serde(default)]
    error: Option<String>,
}

impl Default for Ollama {
    fn default() -> Ollama {
        Ollama { at: SocketAddr::from(([127, 0, 0, 1], 11434)), limit: LIMIT }
    }
}

impl Translator for Ollama {
    fn model(&self) -> &str {
        MODEL
    }

    fn translate(&mut self, en: &str, told: &[(String, String)], wanted: &dyn Fn() -> bool) -> Result<String, String> {
        let body = serde_json::json!({
            "model": MODEL,
            "prompt": prompt(en, told),
            "stream": false,
            "keep_alive": "5m",
            "options": { "temperature": 0, "num_ctx": 4096, "num_predict": 1024 },
        });
        let (status, text) = self.post("/api/generate", &body.to_string(), wanted)?;
        if status == 404 {
            return Err(NO_MODEL.into());
        }
        let reply: Reply = serde_json::from_str(&text).map_err(|_| broken(&format!("status {status}")))?;
        if let Some(error) = reply.error {
            return Err(broken(&error));
        }
        if reply.done_reason.as_deref() == Some("length") {
            return Err(broken("the answer had no end"));
        }
        match clean(&reply.response, en) {
            "" => Err(broken("the answer was empty")),
            vi => Ok(vi.into()),
        }
    }
}

impl Ollama {
    /// Whether it could translate now; an error is a sentence for the screen.
    /// Does not load the model.
    pub fn check() -> Result<(), String> {
        Ollama { limit: CHECK, ..Ollama::default() }.has_model()
    }

    fn has_model(&self) -> Result<(), String> {
        let body = serde_json::json!({ "model": MODEL }).to_string();
        match self.post("/api/show", &body, &|| true)?.0 {
            200 => Ok(()),
            404 => Err(NO_MODEL.into()),
            status => Err(broken(&format!("status {status}"))),
        }
    }

    /// The status and the body of the answer. HTTP/1.0, so the answer comes in
    /// one piece and ends with the connection.
    fn post(&self, path: &str, body: &str, wanted: &dyn Fn() -> bool) -> Result<(u16, String), String> {
        let began = Instant::now();
        let mut stream = TcpStream::connect_timeout(&self.at, CONNECT).map_err(|_| NOT_RUNNING)?;
        let failed = |e: std::io::Error| broken(&e.to_string());
        let request = format!(
            "POST {path} HTTP/1.0\r\nHost: {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
            self.at,
            body.len()
        );
        stream.set_read_timeout(Some(LOOK_UP)).and_then(|()| stream.write_all(request.as_bytes())).map_err(failed)?;
        let mut answer = Vec::new();
        let mut part = [0; 4096];
        loop {
            match stream.read(&mut part) {
                Ok(0) => break,
                Ok(n) => answer.extend_from_slice(&part[..n]),
                Err(e) if matches!(e.kind(), ErrorKind::WouldBlock | ErrorKind::TimedOut | ErrorKind::Interrupted) => {}
                Err(e) => return Err(failed(e)),
            }
            // Leaving here closes the connection.
            if !wanted() {
                return Err("No longer wanted.".into());
            }
            if began.elapsed() > self.limit {
                return Err(TOO_SLOW.into());
            }
        }
        let answer = String::from_utf8_lossy(&answer);
        let (head, text) = answer.split_once("\r\n\r\n").ok_or_else(|| broken("the answer was cut off"))?;
        let status = head.split(' ').nth(1).and_then(|s| s.parse().ok()).ok_or_else(|| broken("the answer made no sense"))?;
        Ok((status, text.into()))
    }
}

fn broken(why: &str) -> String {
    format!("The translator did not work: {why}")
}

/// TranslateGemma's own prompt, plus what the text is and the game's words.
fn prompt(en: &str, told: &[(String, String)]) -> String {
    let words = match told {
        [] => String::new(),
        _ => format!(" Use these words: {}.", super::told_line(told)),
    };
    format!(
        "You are a professional English (en) to Vietnamese (vi) translator. Your goal is to accurately convey the meaning \
         and nuances of the original English text while adhering to Vietnamese grammar, vocabulary, and cultural sensitivities.\n\
         The text is from a menu of a fantasy game: names of skills, items and jobs, and their descriptions. Keep the names of people and places as they are.{words}\n\
         Produce only the Vietnamese translation, without any additional explanations or commentary. Please translate the \
         following English text into Vietnamese:\n\n\n{en}"
    )
}

/// Without the quotes that the model sometimes puts around its answer.
fn clean<'a>(vi: &'a str, en: &str) -> &'a str {
    let vi = vi.trim();
    let inside = [('"', '"'), ('“', '”')].iter().find_map(|&(a, b)| vi.strip_prefix(a)?.strip_suffix(b));
    match inside {
        Some(inside) if !en.contains(['"', '“']) => inside.trim(),
        _ => vi,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
    use std::sync::mpsc::{Receiver, channel};
    use std::thread;

    const YES: &dyn Fn() -> bool = &|| true;

    /// Answers one request with `reply` after `wait`. Gives what it was sent,
    /// and then whether the other side had hung up before the answer.
    fn server(reply: String, wait: Duration) -> (Ollama, Receiver<String>, Receiver<bool>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let at = listener.local_addr().unwrap();
        let (sent, got) = channel();
        let (left, gone) = channel();
        thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut all = Vec::new();
            let mut part = [0; 4096];
            let length = |text: &str| -> Option<usize> {
                let (head, _) = text.split_once("\r\n\r\n")?;
                let length = head.lines().find_map(|l| l.strip_prefix("Content-Length: "))?;
                Some(head.len() + 4 + length.parse::<usize>().ok()?)
            };
            while length(&String::from_utf8_lossy(&all)).is_none_or(|n| all.len() < n) {
                let n = stream.read(&mut part).unwrap();
                all.extend_from_slice(&part[..n]);
            }
            let _ = sent.send(String::from_utf8(all).unwrap());
            stream.set_read_timeout(Some(wait.max(Duration::from_millis(1)))).unwrap();
            let hung_up = matches!(stream.read(&mut part), Ok(0)) || matches!(stream.read(&mut part), Err(e) if e.kind() == ErrorKind::ConnectionReset);
            let _ = left.send(hung_up);
            let _ = stream.write_all(reply.as_bytes());
        });
        (Ollama { at, limit: Duration::from_millis(300) }, got, gone)
    }

    fn ok(body: serde_json::Value) -> String {
        format!("HTTP/1.0 200 OK\r\nContent-Type: application/json\r\n\r\n{body}")
    }

    #[test]
    fn asks_and_gives_the_answer() {
        let (mut ollama, sent, _) = server(ok(serde_json::json!({ "response": " \"Hồi máu\"\n", "done_reason": "stop" })), Duration::ZERO);
        let told = [("job".to_string(), "nghề".to_string())];
        assert_eq!(ollama.translate("Heal", &told, YES).unwrap(), "Hồi máu");
        let sent = sent.recv().unwrap();
        let body: serde_json::Value = serde_json::from_str(sent.split_once("\r\n\r\n").unwrap().1).unwrap();
        assert_eq!((body["model"].as_str(), body["stream"].as_bool()), (Some(MODEL), Some(false)));
        let prompt = body["prompt"].as_str().unwrap();
        assert!(prompt.contains("Use these words: job = nghề.") && prompt.ends_with("into Vietnamese:\n\n\nHeal"), "{prompt}");
    }

    #[test]
    fn says_what_is_wrong() {
        let missing = "HTTP/1.0 404 Not Found\r\n\r\n{\"error\":\"model not found\"}".to_string();
        let cases = [
            (missing, NO_MODEL),
            (ok(serde_json::json!({ "error": "out of memory" })), "out of memory"),
            (ok(serde_json::json!({ "response": "Hồi hồi hồi", "done_reason": "length" })), "no end"),
            (ok(serde_json::json!({ "response": "  " })), "empty"),
            ("HTTP/1.0 200 OK\r\n\r\nhello".into(), "status 200"),
            ("hello".into(), "cut off"),
        ];
        for (reply, sentence) in cases {
            let (mut ollama, ..) = server(reply, Duration::ZERO);
            let problem = ollama.translate("Heal", &[], YES).unwrap_err();
            assert!(problem.contains(sentence), "{problem}");
        }
        let closed = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap();
        let problem = Ollama { at: closed, limit: LIMIT }.translate("Heal", &[], YES).unwrap_err();
        assert_eq!(problem, NOT_RUNNING);
    }

    #[test]
    fn says_whether_the_model_is_there() {
        let (ollama, sent, _) = server(ok(serde_json::json!({ "details": {} })), Duration::ZERO);
        assert_eq!(ollama.has_model(), Ok(()));
        let sent = sent.recv().unwrap();
        assert!(sent.starts_with("POST /api/show ") && sent.contains(MODEL), "{sent}");
        let (ollama, ..) = server("HTTP/1.0 404 Not Found\r\n\r\n{}".into(), Duration::ZERO);
        assert_eq!(ollama.has_model(), Err(NO_MODEL.into()));
    }

    #[test]
    fn a_late_answer_is_not_waited_for() {
        let (mut ollama, _, gone) = server(String::new(), Duration::from_secs(5));
        assert_eq!(ollama.translate("Heal", &[], YES).unwrap_err(), TOO_SLOW);
        assert!(gone.recv().unwrap(), "the connection was closed");
    }

    #[test]
    fn what_is_not_wanted_is_cut_off() {
        let (mut ollama, _, gone) = server(String::new(), Duration::from_secs(5));
        ollama.limit = LIMIT;
        let began = Instant::now();
        let wanted = move || began.elapsed() < Duration::from_millis(100);
        assert!(ollama.translate("Heal", &[], &wanted).is_err());
        assert!(gone.recv().unwrap() && began.elapsed() < Duration::from_secs(2));
    }

    #[test]
    fn quotes_stay_when_the_english_has_them() {
        assert_eq!(clean("“Đi!”", "Go!"), "Đi!");
        assert_eq!(clean("\"Đi!\"", "\"Go!\""), "\"Đi!\"");
        assert_eq!(clean("\"Đi\" rồi", "Gone"), "\"Đi\" rồi");
    }
}
