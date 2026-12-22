//! Reads the words in a picture. `OcrEngine` is the swappable part
//! (ADR-0023); `WindowsOcr` is the engine used today.

use serde::Serialize;

#[cfg(windows)]
mod windows;
#[cfg(windows)]
pub use windows::{NO_ENGLISH, WindowsOcr};

/// A grey picture, one byte per pixel, row by row.
pub struct Picture {
    width: u32,
    height: u32,
    grey: Vec<u8>,
}

impl Picture {
    pub fn new(width: u32, height: u32, grey: Vec<u8>) -> Result<Picture, String> {
        if width == 0 || height == 0 || width as u64 * height as u64 != grey.len() as u64 {
            return Err(format!("A picture of {width} by {height} cannot have {} bytes.", grey.len()));
        }
        Ok(Picture { width, height, grey })
    }

    pub fn width(&self) -> u32 {
        self.width
    }

    pub fn height(&self) -> u32 {
        self.height
    }

    pub fn grey(&self) -> &[u8] {
        &self.grey
    }
}

/// A box in picture pixels, from the top-left corner.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Area {
    pub left: f32,
    pub top: f32,
    pub right: f32,
    pub bottom: f32,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Word {
    pub text: String,
    pub area: Area,
}

/// Words the engine saw next to each other. They may belong to two bubbles.
#[derive(Debug, Clone, PartialEq)]
pub struct TextLine {
    pub words: Vec<Word>,
}

/// Reads the words in a picture. An error means this engine should be replaced
/// by a fresh one.
pub trait OcrEngine {
    fn read(&mut self, picture: &Picture) -> Result<Vec<TextLine>, String>;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_needs_one_byte_per_pixel() {
        assert!(Picture::new(4, 2, vec![0; 8]).is_ok());
        assert!(Picture::new(4, 2, vec![0; 7]).is_err());
        assert!(Picture::new(0, 0, vec![]).is_err());
        assert!(Picture::new(u32::MAX, u32::MAX, vec![]).is_err());
    }
}
