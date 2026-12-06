use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

use super::{ChatRequest, LlmError, LlmProvider, Message, Role};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AddressForm {
    pub to: String,
    pub vi_self: String,
    pub vi_other: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CharacterNote {
    pub name: String,
    pub description: String,
    pub addresses: Vec<AddressForm>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TermNote {
    pub en: String,
    pub vi: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Example {
    pub en: String,
    pub vi: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranslationContext {
    pub game_card: String,
    pub characters: Vec<CharacterNote>,
    pub terms: Vec<TermNote>,
    pub story_so_far: String,
    pub scene_summary: String,
    pub examples: Vec<Example>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineIn {
    pub id: String,
    pub speaker: Option<String>,
    pub text: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, JsonSchema)]
pub struct Gloss {
    pub id: String,
    pub speaker: Option<String>,
    pub vi: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum LineError {
    #[error("model returned no gloss for this line")]
    Missing,
    #[error("model output could not be parsed: {0}")]
    BadOutput(String),
}

#[derive(Debug, Deserialize, JsonSchema)]
struct GlossesOut {
    glosses: Vec<Gloss>,
}

fn system_prompt(target_lang: &str) -> String {
    format!(
        "You translate English video game dialogue (archaic English) into natural {target_lang} for a game player. Keep each character's forms of address as given. Use the given term renderings exactly. Keep names untranslated unless a term says otherwise. Return only JSON: {{\"glosses\":[{{\"id\",\"speaker\",\"vi\",\"notes\"}}]}}, one gloss per input line, same id."
    )
}

pub fn build_messages(ctx: &TranslationContext, lines: &[LineIn], target_lang: &str) -> Vec<Message> {
    let mut u = String::new();
    if !ctx.game_card.is_empty() {
        u.push_str(&format!("## Game
{}

", ctx.game_card));
    }
    if !ctx.characters.is_empty() {
        u.push_str("## Characters
");
        for c in &ctx.characters {
            u.push_str(&format!("- {}: {}
", c.name, c.description));
            for a in &c.addresses {
                u.push_str(&format!("  - to {}: self \"{}\", other \"{}\"
", a.to, a.vi_self, a.vi_other));
            }
        }
        u.push('\n');
    }
    let haystack: Vec<String> = lines.iter().map(|l| l.text.to_lowercase()).collect();
    let terms: Vec<&TermNote> = ctx
        .terms
        .iter()
        .filter(|t| {
            let en = t.en.to_lowercase();
            !en.is_empty() && haystack.iter().any(|h| h.contains(&en))
        })
        .collect();
    if !terms.is_empty() {
        u.push_str("## Terms
");
        for t in terms {
            u.push_str(&format!("- {} => {}
", t.en, t.vi));
        }
        u.push('\n');
    }
    if !ctx.story_so_far.is_empty() {
        u.push_str(&format!("## Story so far
{}

", ctx.story_so_far));
    }
    if !ctx.scene_summary.is_empty() {
        u.push_str(&format!("## Current scene
{}

", ctx.scene_summary));
    }
    if !ctx.examples.is_empty() {
        u.push_str("## Examples
");
        for e in &ctx.examples {
            u.push_str(&format!("EN: {}
VI: {}
", e.en, e.vi));
        }
        u.push('\n');
    }
    let lines_json = serde_json::to_string_pretty(lines).unwrap_or_else(|_| "[]".into());
    u.push_str(&format!("## Lines to translate
{lines_json}
"));
    vec![
        Message { role: Role::System, content: system_prompt(target_lang) },
        Message { role: Role::User, content: u },
    ]
}

/// Strip a leading `<think>…</think>` block and surrounding ``` fences.
fn clean_reply(raw: &str) -> &str {
    let mut s = raw.trim();
    if s.starts_with("<think>") {
        if let Some(i) = s.find("</think>") {
            s = s[i + "</think>".len()..].trim();
        }
    }
    if let Some(rest) = s.strip_prefix("```") {
        let rest = rest.split_once('\n').map_or(rest, |(_, r)| r);
        s = rest.trim_end().strip_suffix("```").unwrap_or(rest).trim();
    }
    s
}

fn parse_reply(raw: &str) -> Result<Vec<Gloss>, String> {
    serde_json::from_str::<GlossesOut>(clean_reply(raw)).map(|g| g.glosses).map_err(|e| e.to_string())
}

pub async fn translate_lines(
    p: &dyn LlmProvider,
    ctx: &TranslationContext,
    lines: &[LineIn],
) -> Result<Vec<Result<Gloss, LineError>>, LlmError> {
    let mut messages = build_messages(ctx, lines, "Vietnamese");
    let schema = serde_json::to_value(schemars::schema_for!(GlossesOut)).ok();
    let request = |messages: Vec<Message>| ChatRequest {
        messages,
        json_schema: schema.clone(),
        temperature: 0.3,
        max_tokens: 2048,
    };

    let reply = p.chat(request(messages.clone())).await?;
    let parsed = match parse_reply(&reply) {
        Ok(g) => Ok(g),
        Err(err) => {
            messages.push(Message { role: Role::Assistant, content: reply });
            messages.push(Message {
                role: Role::User,
                content: format!(
                    "Your reply could not be parsed: {err}. Reply again with only valid JSON of the form {{\"glosses\":[...]}}."
                ),
            });
            let second = p.chat(request(messages)).await?;
            parse_reply(&second)
        }
    };

    Ok(match parsed {
        Err(msg) => lines.iter().map(|_| Err(LineError::BadOutput(msg.clone()))).collect(),
        Ok(glosses) => lines
            .iter()
            .map(|l| {
                // One line in, one gloss out: it is that line's, whatever id the model wrote.
                let only = (lines.len() == 1 && glosses.len() == 1).then(|| &glosses[0]);
                only.or_else(|| glosses.iter().find(|g| g.id == l.id))
                    .map(|g| {
                        let mut g = g.clone();
                        g.id = l.id.clone();
                        if g.speaker.is_none() {
                            g.speaker = l.speaker.clone();
                        }
                        g
                    })
                    .ok_or(LineError::Missing)
            })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use async_trait::async_trait;
    use std::sync::Mutex;

    struct Fake {
        replies: Mutex<Vec<String>>,
        seen: Mutex<Vec<ChatRequest>>,
    }
    impl Fake {
        fn new(replies: &[&str]) -> Self {
            Self {
                replies: Mutex::new(replies.iter().rev().map(|s| s.to_string()).collect()),
                seen: Mutex::new(vec![]),
            }
        }
    }
    #[async_trait]
    impl LlmProvider for Fake {
        async fn chat(&self, req: ChatRequest) -> Result<String, LlmError> {
            self.seen.lock().unwrap().push(req);
            Ok(self.replies.lock().unwrap().pop().expect("no more replies"))
        }
    }

    fn line(id: &str, text: &str) -> LineIn {
        LineIn { id: id.into(), speaker: Some("Ramza".into()), text: text.into() }
    }

    fn ctx() -> TranslationContext {
        TranslationContext {
            game_card: "GAMECARD".into(),
            characters: vec![CharacterNote {
                name: "CHARNAME".into(),
                description: "a squire".into(),
                addresses: vec![AddressForm { to: "Delita".into(), vi_self: "tôi".into(), vi_other: "cậu".into() }],
            }],
            terms: vec![
                TermNote { en: "Zodiac Stone".into(), vi: "Đá Hoàng Đạo".into() },
                TermNote { en: "Unrelated".into(), vi: "KHONGLIENQUAN".into() },
            ],
            story_so_far: "STORYSOFAR".into(),
            scene_summary: "SCENESUMMARY".into(),
            examples: vec![Example { en: "You fool.".into(), vi: "Cậu ngốc thật đấy".into() }],
        }
    }

    fn glosses(ids: &[&str]) -> String {
        let g: Vec<_> = ids
            .iter()
            .map(|i| serde_json::json!({"id": i, "speaker": null, "vi": format!("vi-{i}"), "notes": null}))
            .collect();
        serde_json::json!({ "glosses": g }).to_string()
    }

    #[test]
    fn build_messages_orders_context_layers() {
        let msgs = build_messages(&ctx(), &[line("l1", "Behold the Zodiac Stone!")], "Vietnamese");
        assert_eq!(msgs[0].role, Role::System);
        let user = &msgs.last().unwrap().content;
        let pos = |s: &str| user.find(s).unwrap_or_else(|| panic!("missing {s}"));
        let order = ["GAMECARD", "CHARNAME", "Đá Hoàng Đạo", "STORYSOFAR", "SCENESUMMARY", "Cậu ngốc thật đấy", "Behold the Zodiac Stone!"];
        for w in order.windows(2) {
            assert!(pos(w[0]) < pos(w[1]), "{} should precede {}", w[0], w[1]);
        }
        assert!(!user.contains("KHONGLIENQUAN"));
    }

    #[tokio::test]
    async fn translate_returns_one_gloss_per_line_in_order() {
        let fake = Fake::new(&[&glosses(&["l2", "l1"])]);
        let lines = [line("l1", "a"), line("l2", "b")];
        let out = translate_lines(&fake, &ctx(), &lines).await.unwrap();
        assert_eq!(out.len(), 2);
        let g1 = out[0].as_ref().unwrap();
        assert_eq!((g1.id.as_str(), g1.vi.as_str()), ("l1", "vi-l1"));
        assert_eq!(g1.speaker.as_deref(), Some("Ramza"));
        assert_eq!(out[1].as_ref().unwrap().id, "l2");
        let seen = fake.seen.lock().unwrap();
        assert!(seen[0].json_schema.is_some());
        assert_eq!(seen[0].max_tokens, 2048);
    }

    #[tokio::test]
    async fn translate_retries_once_on_bad_json_with_error_fed_back() {
        let fake = Fake::new(&["not json", &glosses(&["l1"])]);
        let out = translate_lines(&fake, &ctx(), &[line("l1", "a")]).await.unwrap();
        assert!(out[0].is_ok());
        let seen = fake.seen.lock().unwrap();
        assert_eq!(seen.len(), 2);
        let m = &seen[1].messages;
        let n = m.len();
        assert_eq!(m[n - 2], Message { role: Role::Assistant, content: "not json".into() });
        assert_eq!(m[n - 1].role, Role::User);
        assert!(m[n - 1].content.contains("expected ident at line 1 column 2"), "{}", m[n - 1].content);
    }

    #[tokio::test]
    async fn translate_marks_bad_output_per_line_after_failed_retry() {
        let fake = Fake::new(&["nope", "still nope"]);
        let out = translate_lines(&fake, &ctx(), &[line("l1", "a"), line("l2", "b")]).await.unwrap();
        assert!(out.iter().all(|r| matches!(r, Err(LineError::BadOutput(_)))));
    }

    #[tokio::test]
    async fn translate_strips_think_block_and_fences() {
        let reply = format!("<think>hmm</think>\n```json\n{}\n```", glosses(&["l1"]));
        let fake = Fake::new(&[&reply]);
        let out = translate_lines(&fake, &ctx(), &[line("l1", "a")]).await.unwrap();
        assert!(out[0].is_ok());
    }

    #[tokio::test]
    async fn translate_marks_missing_or_unknown_ids_as_line_errors() {
        let fake = Fake::new(&[&glosses(&["l1", "l3", "zzz", "l1"])]);
        let lines = [line("l1", "a"), line("l2", "b"), line("l3", "c")];
        let out = translate_lines(&fake, &ctx(), &lines).await.unwrap();
        assert!(out[0].is_ok());
        assert_eq!(out[1], Err(LineError::Missing));
        assert!(out[2].is_ok());
        assert_eq!(out.len(), 3);
    }

    #[tokio::test]
    async fn one_line_one_gloss_with_another_id_is_that_lines_gloss() {
        let fake = Fake::new(&[&glosses(&["1"])]);
        let out = translate_lines(&fake, &ctx(), &[line("fft-007", "a")]).await.unwrap();
        let g = out[0].as_ref().unwrap();
        assert_eq!((g.id.as_str(), g.vi.as_str()), ("fft-007", "vi-1"));
        assert_eq!(g.speaker.as_deref(), Some("Ramza"));

        // Two glosses for one line stay ambiguous.
        let fake = Fake::new(&[&glosses(&["x", "y"])]);
        let out = translate_lines(&fake, &ctx(), &[line("fft-007", "a")]).await.unwrap();
        assert_eq!(out[0], Err(LineError::Missing));
    }
}
