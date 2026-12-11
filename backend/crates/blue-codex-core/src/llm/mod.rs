//! LLM access: an OpenAI-compatible chat client and context-aware translation.

pub mod openai;
pub mod translate;

use async_trait::async_trait;
use serde::{Deserialize, Serialize};

pub use openai::OpenAiCompatible;
pub use translate::{
    build_messages, translate_lines, AddressForm, CharacterNote, Example, Gloss, LineError, LineIn,
    PreviousLine,
    TermNote, TranslationContext,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Message {
    pub role: Role,
    pub content: String,
}

#[derive(Debug, Clone)]
pub struct ChatRequest {
    pub messages: Vec<Message>,
    pub json_schema: Option<serde_json::Value>,
    pub temperature: f32,
    pub max_tokens: u32,
}

#[derive(Debug, thiserror::Error)]
pub enum LlmError {
    #[error("LLM server unreachable: {0}")]
    Unreachable(String),
    #[error("LLM server returned HTTP {0}: {1}")]
    Http(u16, String),
    #[error("LLM response had no message content")]
    NoContent,
    #[error("LLM response was not valid JSON: {0}")]
    BadResponse(String),
}

#[async_trait]
pub trait LlmProvider: Send + Sync {
    async fn chat(&self, req: ChatRequest) -> Result<String, LlmError>;
}
