//! Reads the saved still pictures of the real game with Windows OCR and looks
//! every bubble up in the real script. The pictures, the script and the
//! expected answers are personal data, so this is ignored by default. It
//! prints file names, counts and sentence ids only.
#![cfg(windows)]

use blue_codex_core::ocr::{OcrEngine, Picture, WindowsOcr};
use blue_codex_core::play::{Answer, Bubble, Finder, Script, group};
use std::collections::BTreeMap;
use std::path::Path;
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat, BitmapTransform};
use windows::Graphics::Imaging::{ColorManagementMode, ExifOrientationMode};
use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

fn open(path: &Path) -> Picture {
    let decode = || -> windows::core::Result<(u32, u32, Vec<u8>)> {
        let stream = InMemoryRandomAccessStream::new()?;
        let writer = DataWriter::CreateDataWriter(&stream)?;
        writer.WriteBytes(&std::fs::read(path).unwrap())?;
        writer.StoreAsync()?.join()?;
        stream.Seek(0)?;
        let decoder = BitmapDecoder::CreateAsync(&stream)?.join()?;
        let pixels = decoder
            .GetPixelDataTransformedAsync(
                BitmapPixelFormat::Rgba8,
                BitmapAlphaMode::Ignore,
                &BitmapTransform::new()?,
                ExifOrientationMode::IgnoreExifOrientation,
                ColorManagementMode::DoNotColorManage,
            )?
            .join()?
            .DetachPixelData()?;
        Ok((decoder.PixelWidth()?, decoder.PixelHeight()?, pixels.to_vec()))
    };
    let (width, height, rgba) = decode().unwrap();
    // The same sum as toGrey() in the window.
    let grey = rgba.as_chunks::<4>().0.iter().map(|p| ((p[0] as u32 * 77 + p[1] as u32 * 150 + p[2] as u32 * 29) >> 8) as u8);
    Picture::new(width, height, grey.collect()).unwrap()
}

#[test]
#[ignore = "needs the personal pictures and script in data/"]
fn saved_pictures() {
    let data = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../data");
    let pictures = data.join("mockups/play-frames");
    let expected = std::fs::read_to_string(pictures.join("expected.json")).unwrap();
    let expected: BTreeMap<String, Vec<Vec<String>>> = serde_json::from_str(&expected).unwrap();
    let script = Script::load(&data.join("games/fft")).unwrap();
    let finder = Finder::new(&script);
    let mut ocr = WindowsOcr::new().unwrap();

    let (mut right, mut all, mut wrong) = (0, 0, 0);
    for (file, bubbles) in &expected {
        let picture = open(&pictures.join(file));
        let lines = ocr.read(&picture).unwrap();
        let seen = group(&picture, lines);
        let mut found = Vec::new();
        for b in &seen {
            let bubble = Bubble { text: &b.text, speaker: b.speaker.as_deref(), last_line: None };
            let ids = match finder.find(&bubble) {
                Answer::Found(m) => script.lines[m.line].sentences[m.sentences].iter().map(|s| s.id.clone()).collect(),
                _ => vec![],
            };
            println!(
                "{file}: on paper {}, speaker {}, letters {}, found {ids:?}",
                b.on_paper, b.speaker.is_some(), b.text.len()
            );
            if !ids.is_empty() {
                assert!(b.on_paper && b.speaker.is_some(), "{file}: a line without its paper or speaker");
                found.push(ids);
            }
        }
        all += bubbles.len();
        right += bubbles.iter().filter(|b| found.contains(b)).count();
        wrong += found.iter().filter(|f| !bubbles.contains(f)).count();
    }
    println!("right {right} of {all}, wrong {wrong}");
    assert_eq!((right, wrong), (all, 0));
}
