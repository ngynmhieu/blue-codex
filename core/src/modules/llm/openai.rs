use std::time::Duration;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::{ChatRequest, LlmError, LlmProvider};

/// Client for llama-server's OpenAI-compatible `/v1/chat/completions`.
pub struct OpenAiCompatible {
    base_url: String,
    model: String,
    extra: Option<Value>,
    client: reqwest::Client,
}

impl OpenAiCompatible {
    pub fn new(base_url: String, model: String, extra: Option<Value>) -> Self {
        // Local or LAN servers only: a system proxy would swallow these requests.
        let client = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(120))
            .build()
            .expect("reqwest client");
        Self { base_url: base_url.trim_end_matches('/').to_string(), model, extra, client }
    }
}

#[async_trait]
impl LlmProvider for OpenAiCompatible {
    async fn chat(&self, req: ChatRequest) -> Result<String, LlmError> {
        let mut body = json!({
            "model": self.model,
            "messages": req.messages,
            "temperature": req.temperature,
            "max_tokens": req.max_tokens,
        });
        if let Some(schema) = req.json_schema {
            body["response_format"] = json!({
                "type": "json_schema",
                "json_schema": { "name": "glosses", "schema": schema, "strict": true },
            });
        }
        if let Some(Value::Object(extra)) = &self.extra {
            for (k, v) in extra {
                body[k.as_str()] = v.clone();
            }
        }

        let resp = self
            .client
            .post(format!("{}/v1/chat/completions", self.base_url))
            .json(&body)
            .send()
            .await
            .map_err(|e| LlmError::Unreachable(e.to_string()))?;
        let status = resp.status();
        let text = resp.text().await.map_err(|e| LlmError::Unreachable(e.to_string()))?;
        if !status.is_success() {
            let snippet: String = text.chars().take(300).collect();
            return Err(LlmError::Http(status.as_u16(), snippet));
        }
        let v: Value = serde_json::from_str(&text).map_err(|e| LlmError::BadResponse(e.to_string()))?;
        v["choices"][0]["message"]["content"]
            .as_str()
            .map(str::to_string)
            .ok_or(LlmError::NoContent)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::llm::{Message, Role};
    use wiremock::matchers::{method, path};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn req(schema: Option<Value>) -> ChatRequest {
        ChatRequest {
            messages: vec![Message { role: Role::User, content: "hi".into() }],
            json_schema: schema,
            temperature: 0.3,
            max_tokens: 64,
        }
    }

    #[tokio::test]
    async fn openai_sends_schema_and_extra_and_returns_content() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .and(path("/v1/chat/completions"))
            .respond_with(ResponseTemplate::new(200).set_body_json(
                json!({"choices":[{"message":{"content":"Cậu ngốc thật đấy"}}]}),
            ))
            .mount(&server)
            .await;
        let c = OpenAiCompatible::new(
            server.uri(),
            "m".into(),
            Some(json!({"chat_template_kwargs":{"enable_thinking":false}})),
        );
        let out = c.chat(req(Some(json!({"type":"object"})))).await.unwrap();
        assert_eq!(out, "Cậu ngốc thật đấy");

        let got: Value = serde_json::from_slice(&server.received_requests().await.unwrap()[0].body).unwrap();
        assert_eq!(got["response_format"]["json_schema"]["schema"], json!({"type":"object"}));
        assert_eq!(got["response_format"]["json_schema"]["name"], "glosses");
        assert_eq!(got["response_format"]["type"], "json_schema");
        assert_eq!(got["chat_template_kwargs"]["enable_thinking"], json!(false));
        assert_eq!(got["messages"][0]["role"], "user");
        assert_eq!(got["model"], "m");
    }

    #[tokio::test]
    async fn openai_maps_http_error_to_llm_error() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(500).set_body_string("boom"))
            .mount(&server)
            .await;
        let c = OpenAiCompatible::new(server.uri(), "m".into(), None);
        match c.chat(req(None)).await {
            Err(LlmError::Http(500, body)) => assert_eq!(body, "boom"),
            other => panic!("unexpected {other:?}"),
        }

        // Port 1 is never listening.
        let dead = OpenAiCompatible::new("http://127.0.0.1:1".into(), "m".into(), None);
        assert!(matches!(dead.chat(req(None)).await, Err(LlmError::Unreachable(_))));
    }

    #[tokio::test]
    async fn openai_missing_content_is_distinct_error() {
        let server = MockServer::start().await;
        Mock::given(method("POST"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({"choices":[]})))
            .mount(&server)
            .await;
        let c = OpenAiCompatible::new(server.uri(), "m".into(), None);
        assert!(matches!(c.chat(req(None)).await, Err(LlmError::NoContent)));
    }
}
