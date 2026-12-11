//! Tests that need the real GPU, the fetched llama-server and Qwen on disk.
//! All are `#[ignore]`; run one with
//! `cargo test --manifest-path backend/Cargo.toml --test real_gpu <name> -- --ignored --nocapture`.

use blue_codex_core::llm::{translate_lines, CharacterNote, LineIn, OpenAiCompatible, TranslationContext};
use blue_codex_core::models::{
    load_configs, resolve, ModelConfig, ModelRunner, SearchPaths, SidecarSpawner, DEFAULT_HEALTH_TIMEOUT,
};
use blue_codex_core::settings::Settings;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

/// Starts Qwen the way TranslateGemma is configured (no `--jinja`,
/// `--chat-template gemma`) and checks llama.cpp renders the built-in gemma
/// template and still honours the strict json_schema request:
/// `cargo test --manifest-path backend/Cargo.toml --test real_gpu real_builtin_gemma_template -- --ignored --nocapture`
#[tokio::test]
#[ignore]
async fn real_builtin_gemma_template() {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let bin = manifest.join("../blue-codex-app/binaries");
    let configs = load_configs(&manifest.join("../../../models")).unwrap();
    let gemma = configs.iter().find(|c| c.id == "translategemma-12b").unwrap();
    let qwen = configs.iter().find(|c| c.id == "qwen3.8-27b").unwrap();
    // Qwen's weights with TranslateGemma's template settings.
    let cfg = ModelConfig { jinja: gemma.jinja, extra_args: gemma.extra_args.clone(), request_extra: None, ..qwen.clone() };
    assert!(!cfg.jinja);
    let paths = SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
    let loc = resolve(qwen, &Settings::default(), &paths);
    let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
    let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
    let ep = runner.ensure(&cfg, &loc).await.unwrap_or_else(|e| panic!("{e}"));

    let rendered: serde_json::Value = reqwest::Client::new()
        .post(format!("{}/apply-template", ep.base_url))
        .json(&serde_json::json!({ "messages": [
            { "role": "system", "content": "SYSTEM-MARKER be brief" },
            { "role": "user", "content": "USER-MARKER hello" }
        ]}))
        .send()
        .await
        .unwrap()
        .json()
        .await
        .unwrap();
    let prompt = rendered["prompt"].as_str().unwrap_or_default().to_string();
    println!("rendered prompt: {prompt:?}");

    let llm = OpenAiCompatible::new(ep.base_url.clone(), cfg.id.clone(), None);
    let ctx = TranslationContext { scene_summary: "Two friends part at a gate.".into(), ..Default::default() };
    let lines = vec![LineIn { id: "t1".into(), speaker: Some("Ramza".into()), listener: None, text: "Farewell, my friend.".into() }];
    let started = Instant::now();
    let result = translate_lines(&llm, &ctx, &lines).await;
    println!("translate_lines in {:.1}s: {result:?}", started.elapsed().as_secs_f64());
    runner.stop().await;

    assert!(prompt.contains("<start_of_turn>user"), "{prompt}");
    assert!(prompt.contains("SYSTEM-MARKER") && prompt.contains("USER-MARKER"), "{prompt}");
    let glosses = result.unwrap_or_else(|e| panic!("{e}"));
    assert!(glosses[0].is_ok(), "{:?}", glosses[0]);
}

/// Loads Qwen on the real GPU and translates two lines through the strict
/// json_schema path:
/// `cargo test --manifest-path backend/Cargo.toml --test real_gpu real_translate_smoke -- --ignored --nocapture`
#[tokio::test]
#[ignore]
async fn real_translate_smoke() {
    let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let bin = manifest.join("../blue-codex-app/binaries");
    let configs = load_configs(&manifest.join("../../../models")).unwrap();
    let qwen = configs.into_iter().find(|c| c.id == "qwen3.8-27b").unwrap();
    let paths = SearchPaths::from_env(std::env::temp_dir().join("blue-codex-none"));
    let loc = resolve(&qwen, &Settings::default(), &paths);
    println!("location: {loc:?}");

    let spawner = SidecarSpawner::new(bin.join("llama-server-x86_64-pc-windows-msvc.exe"), bin);
    let runner = ModelRunner::new(Arc::new(spawner), DEFAULT_HEALTH_TIMEOUT);
    let started = Instant::now();
    let ep = runner.ensure(&qwen, &loc).await.unwrap_or_else(|e| panic!("{e}"));
    println!("healthy in {:.1}s at {}", started.elapsed().as_secs_f64(), ep.base_url);

    let ctx = TranslationContext {
        game_card: "A medieval war story. Two childhood friends drift apart.".into(),
        characters: vec![
            CharacterNote { name: "Delita".into(), description: "Ramza's childhood friend, a commoner.".into(), addresses: vec![] },
            CharacterNote { name: "Ramza".into(), description: "Youngest son of a noble house.".into(), addresses: vec![] },
        ],
        scene_summary: "Delita confronts Ramza after a tragedy.".into(),
        ..Default::default()
    };
    let lines = vec![
        LineIn { id: "l1".into(), speaker: Some("Delita".into()), listener: None, text: "Thou art a fool, Ramza.".into() },
        LineIn { id: "l2".into(), speaker: Some("Ramza".into()), listener: None, text: "Delita, wait!".into() },
    ];
    let llm = OpenAiCompatible::new(ep.base_url.clone(), qwen.id.clone(), qwen.request_extra.clone());
    let translating = Instant::now();
    let result = translate_lines(&llm, &ctx, &lines).await;
    println!("translated in {:.1}s", translating.elapsed().as_secs_f64());
    runner.stop().await;

    let glosses = result.unwrap_or_else(|e| panic!("{e}"));
    assert_eq!(glosses.len(), 2);
    let vietnamese = |s: &str| s.chars().any(|c| "ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ".contains(c.to_lowercase().next().unwrap()));
    for g in &glosses {
        let g = g.as_ref().unwrap_or_else(|e| panic!("{e}"));
        println!("{} [{}] {}", g.id, g.speaker.as_deref().unwrap_or("-"), g.vi);
        assert!(vietnamese(&g.vi), "not Vietnamese: {}", g.vi);
    }
}
