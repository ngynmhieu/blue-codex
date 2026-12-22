//! Windows' own OCR (`Windows.Media.Ocr`).

use super::{Area, OcrEngine, Picture, TextLine, Word};
use windows::Globalization::Language;
use windows::Graphics::Imaging::{BitmapPixelFormat, SoftwareBitmap};
use windows::Media::Ocr::OcrEngine as Engine;
use windows::Storage::Streams::DataWriter;
use windows::core::h;

/// What to do about it, as the UI shows it.
pub const NO_ENGLISH: &str = "Windows cannot read English text yet. In Windows Settings, open Time & language, \
    Language & region, add English (United States), then try again.";

pub struct WindowsOcr {
    engine: Engine,
}

impl WindowsOcr {
    /// Fails with a sentence for the UI when Windows has no English OCR.
    pub fn new() -> Result<WindowsOcr, String> {
        let engine = Language::CreateLanguage(h!("en-US")).and_then(|english| Engine::TryCreateFromLanguage(&english));
        Ok(WindowsOcr { engine: engine.map_err(|_| NO_ENGLISH)? })
    }

    fn recognize(&self, picture: &Picture) -> windows::core::Result<Vec<TextLine>> {
        let (width, height) = (picture.width(), picture.height());
        let writer = DataWriter::new()?;
        writer.WriteBytes(picture.grey())?;
        let bitmap = SoftwareBitmap::CreateCopyFromBuffer(
            &writer.DetachBuffer()?,
            BitmapPixelFormat::Gray8,
            width as i32,
            height as i32,
        )?;
        let result = self.engine.RecognizeAsync(&bitmap)?.join()?;
        // No angle at all is how Windows says "level" or "nothing to tell by".
        let angle = result.TextAngle().and_then(|a| a.Value()).unwrap_or(0.0) as f32;
        let mut lines = Vec::new();
        for line in result.Lines()? {
            let mut words = Vec::new();
            for word in line.Words()? {
                let r = word.BoundingRect()?;
                let area = Area { left: r.X, top: r.Y, right: r.X + r.Width, bottom: r.Y + r.Height };
                let area = turn_back(area, angle, width as f32, height as f32);
                words.push(Word { text: word.Text()?.to_string(), area });
            }
            lines.push(TextLine { words });
        }
        Ok(lines)
    }
}

impl OcrEngine for WindowsOcr {
    fn read(&mut self, picture: &Picture) -> Result<Vec<TextLine>, String> {
        self.recognize(picture).map_err(|e| format!("Windows could not read the picture: {}", e.message()))
    }
}

/// Windows sometimes believes a level picture is tilted, and then gives every
/// place as if it had turned the picture level. The game's text never tilts,
/// so this turns the box back around the middle of the picture.
fn turn_back(area: Area, angle: f32, width: f32, height: f32) -> Area {
    if angle == 0.0 {
        return area;
    }
    let (sin, cos) = angle.to_radians().sin_cos();
    let x = (area.left + area.right - width) / 2.0;
    let y = (area.top + area.bottom - height) / 2.0;
    let (middle_x, middle_y) = (x * cos - y * sin + width / 2.0, x * sin + y * cos + height / 2.0);
    let wide = area.right - area.left;
    let tall = area.bottom - area.top;
    // A level word needs a taller box in the turned picture.
    let tall = (tall - sin.abs() * wide).max(tall / 2.0);
    Area {
        left: middle_x - wide / 2.0,
        top: middle_y - tall / 2.0,
        right: middle_x + wide / 2.0,
        bottom: middle_y + tall / 2.0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::play::key::key;

    #[test]
    fn a_wrong_tilt_is_turned_back() {
        let area = Area { left: 520.0, top: 111.0, right: 668.0, bottom: 157.0 };
        let back = turn_back(area, -4.3, 1920.0, 1080.0);
        let middle = ((back.left + back.right) / 2.0, (back.top + back.bottom) / 2.0);
        assert!((middle.0 - 564.6).abs() < 2.0 && (middle.1 - 162.6).abs() < 2.0, "{middle:?}");
        assert!(back.bottom - back.top < 46.0);
        assert_eq!(turn_back(area, 0.0, 1920.0, 1080.0), area);
    }

    #[test]
    fn reads_a_drawn_line() {
        // A 5 by 7 dot font, one row of dots per number.
        const H: [u8; 7] = [17, 17, 17, 31, 17, 17, 17];
        const E: [u8; 7] = [31, 16, 16, 30, 16, 16, 31];
        const L: [u8; 7] = [16, 16, 16, 16, 16, 16, 31];
        const O: [u8; 7] = [14, 17, 17, 17, 17, 17, 14];
        const DOT: usize = 8;
        let (width, height) = (480, 200);
        let mut grey = vec![200; width * height];
        for (n, letter) in [H, E, L, L, O].iter().enumerate() {
            for y in 0..7 * DOT {
                for x in 0..5 * DOT {
                    if letter[y / DOT] >> (4 - x / DOT) & 1 == 1 {
                        grey[(70 + y) * width + 80 + n * 6 * DOT + x] = 0;
                    }
                }
            }
        }
        let picture = Picture::new(width as u32, height as u32, grey).unwrap();
        let lines = WindowsOcr::new().unwrap().read(&picture).unwrap();
        let text: String = lines.iter().flat_map(|l| &l.words).map(|w| w.text.as_str()).collect();
        assert_eq!(key(&text), key("HELLO"));
    }
}
