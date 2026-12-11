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

/// A line spoken just before the ones to translate, shown so the model knows
/// what a line answers or refers to. `vi` is its translation when there is one.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PreviousLine {
    #[serde(default)]
    pub speaker: Option<String>,
    pub en: String,
    #[serde(default)]
    pub vi: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TranslationContext {
    pub game_card: String,
    pub characters: Vec<CharacterNote>,
    pub terms: Vec<TermNote>,
    pub story_so_far: String,
    pub scene_summary: String,
    /// Style examples: other lines and how they read naturally in the target language.
    pub examples: Vec<Example>,
    /// The lines just before, oldest first.
    #[serde(default)]
    pub previous: Vec<PreviousLine>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LineIn {
    pub id: String,
    pub speaker: Option<String>,
    /// Who the line is spoken to, when known: picks the one form-of-address pair that applies.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub listener: Option<String>,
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
        "You translate English video game dialogue (often archaic English) into natural {target_lang} for a game player. Translate the meaning, not the words: write what a {target_lang} speaker would naturally say in that moment, and use a {target_lang} idiom or set phrase when one carries the same meaning. Read the previous lines to understand what each line answers or refers to, but translate only the lines under \"Lines to translate\". For each line, use exactly the forms of address given under \"Who speaks to whom\". Use the given term renderings exactly. Keep names untranslated unless a term says otherwise. Leave no English words in the translation. Return only JSON: {{\"glosses\":[{{\"id\",\"speaker\",\"vi\",\"notes\"}}]}}, one gloss per input line, same id."
    )
}

/// The address entry from `speaker` to `listener`, matched case-insensitively.
fn address<'a>(ctx: &'a TranslationContext, speaker: &str, listener: &str) -> Option<&'a AddressForm> {
    let speaker = ctx.characters.iter().find(|c| c.name.eq_ignore_ascii_case(speaker))?;
    speaker.addresses.iter().find(|a| a.to.eq_ignore_ascii_case(listener))
}

/// One sentence per line saying who speaks to whom and with which forms of address.
fn who_line(ctx: &TranslationContext, l: &LineIn) -> Option<String> {
    let speaker = l.speaker.as_deref()?;
    Some(match l.listener.as_deref() {
        Some(listener) => match address(ctx, speaker, listener) {
            Some(a) => format!(
                "- {}: {speaker} speaks to {listener}. {speaker} calls themself \"{}\" and calls {listener} \"{}\".",
                l.id, a.vi_self, a.vi_other
            ),
            None => format!("- {}: {speaker} speaks to {listener}.", l.id),
        },
        None => {
            let forms: Vec<String> = ctx
                .characters
                .iter()
                .filter(|c| c.name.eq_ignore_ascii_case(speaker))
                .flat_map(|c| &c.addresses)
                .map(|a| format!("to {} \"{}\"/\"{}\"", a.to, a.vi_self, a.vi_other))
                .collect();
            if forms.is_empty() {
                format!("- {}: {speaker} speaks to no one named.", l.id)
            } else {
                format!("- {}: {speaker} speaks to no one named. {speaker}'s forms of address (self/other): {}.", l.id, forms.join("; "))
            }
        }
    })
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
        u.push_str("## Style examples (other lines, for tone only)
");
        for e in &ctx.examples {
            u.push_str(&format!("EN: {}
VI: {}
", e.en, e.vi));
        }
        u.push('\n');
    }
    if !ctx.previous.is_empty() {
        u.push_str("## Previous lines (already spoken; do not translate)
");
        for p in &ctx.previous {
            match &p.speaker {
                Some(who) => u.push_str(&format!("{who}: {}
", p.en)),
                None => u.push_str(&format!("{}
", p.en)),
            }
            if let Some(vi) = &p.vi {
                u.push_str(&format!("  ({vi})
"));
            }
        }
        u.push('\n');
    }
    let who: Vec<String> = lines.iter().filter_map(|l| who_line(ctx, l)).collect();
    if !who.is_empty() {
        u.push_str("## Who speaks to whom\n");
        u.push_str(&who.join("\n"));
        u.push_str("\n\n");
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
    if s.starts_with("<think>")
        && let Some(i) = s.find("</think>")
    {
        s = s[i + "</think>".len()..].trim();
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
        LineIn { id: id.into(), speaker: Some("Ramza".into()), listener: None, text: text.into() }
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
            previous: vec![PreviousLine { speaker: Some("Delita".into()), en: "PREVIOUSLINE".into(), vi: None }],
        }
    }

    fn ramza_ctx() -> TranslationContext {
        TranslationContext {
            characters: vec![CharacterNote {
                name: "Ramza".into(),
                description: "a squire".into(),
                addresses: vec![
                    AddressForm { to: "Delita".into(), vi_self: "tớ".into(), vi_other: "cậu".into() },
                    AddressForm { to: "Zalbaag".into(), vi_self: "em".into(), vi_other: "anh".into() },
                ],
            }],
            ..Default::default()
        }
    }

    fn user_of(ctx: &TranslationContext, l: LineIn) -> String {
        build_messages(ctx, &[l], "Vietnamese").pop().unwrap().content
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
        let order = [
            "GAMECARD",
            "CHARNAME",
            "Đá Hoàng Đạo",
            "STORYSOFAR",
            "SCENESUMMARY",
            "Cậu ngốc thật đấy",
            "Delita: PREVIOUSLINE",
            "## Who speaks to whom",
            "Behold the Zodiac Stone!",
        ];
        for w in order.windows(2) {
            assert!(pos(w[0]) < pos(w[1]), "{} should precede {}", w[0], w[1]);
        }
        assert!(!user.contains("KHONGLIENQUAN"));
    }

    #[test]
    fn who_speaks_to_whom_gives_only_the_pair_for_the_listener() {
        let mut l = line("l1", "Thank you.");
        l.listener = Some("zalbaag".into());
        let user = user_of(&ramza_ctx(), l);
        assert!(user.contains("- l1: Ramza speaks to zalbaag. Ramza calls themself \"em\" and calls zalbaag \"anh\"."), "{user}");
        assert!(!user.contains("cậu"), "other pairs stay out: {user}");
    }

    #[test]
    fn who_speaks_to_whom_without_a_known_pair_or_listener() {
        let mut l = line("l1", "Who goes there?");
        l.listener = Some("Gaffgarion".into());
        assert!(user_of(&ramza_ctx(), l).contains("- l1: Ramza speaks to Gaffgarion.\n"));

        let user = user_of(&ramza_ctx(), line("l1", "Alone again."));
        assert!(user.contains("Ramza speaks to no one named. Ramza's forms of address (self/other): to Delita \"tớ\"/\"cậu\"; to Zalbaag \"em\"/\"anh\"."), "{user}");
    }

    #[test]
    fn previous_lines_show_their_translation_when_known() {
        let mut ctx = ramza_ctx();
        ctx.previous = vec![
            PreviousLine { speaker: None, en: "(Outside the castle.)".into(), vi: None },
            PreviousLine { speaker: Some("Ramza".into()), en: "Calm yourself!".into(), vi: Some("Bình tĩnh đi!".into()) },
        ];
        let user = user_of(&ctx, line("l1", "a"));
        let want = "## Previous lines (already spoken; do not translate)\n(Outside the castle.)\nRamza: Calm yourself!\n  (Bình tĩnh đi!)\n";
        assert!(user.contains(want), "{user}");
    }

    #[test]
    fn context_without_previous_still_parses_and_listener_is_optional() {
        let ctx: TranslationContext = serde_json::from_str(
            r#"{"game_card":"","characters":[],"terms":[],"story_so_far":"","scene_summary":"","examples":[]}"#,
        )
        .unwrap();
        assert!(ctx.previous.is_empty());
        let l: LineIn = serde_json::from_str(r#"{"id":"l1","speaker":null,"text":"a"}"#).unwrap();
        assert_eq!(l.listener, None);
        assert!(!serde_json::to_string(&l).unwrap().contains("listener"));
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
