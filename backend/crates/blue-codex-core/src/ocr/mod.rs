//! Reads the words in a picture. `OcrEngine` is the swappable part
//! (ADR-0023); `WindowsOcr` is the engine used today.

use serde::Serialize;
use std::sync::Arc;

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

    /// The same picture at twice the size, smoothly.
    pub fn doubled(&self) -> Picture {
        let (width, height) = (self.width as usize, self.height as usize);
        let at = |x: usize, y: usize| self.grey[y.min(height - 1) * width + x.min(width - 1)] as u32;
        let mut grey = Vec::with_capacity(4 * self.grey.len());
        for y in 0..2 * height {
            for x in 0..2 * width {
                let (left, top) = (x / 2, y / 2);
                let (right, below) = (left + x % 2, top + y % 2);
                let sum = at(left, top) + at(right, top) + at(left, below) + at(right, below);
                grey.push((sum / 4) as u8);
            }
        }
        Picture { width: 2 * self.width, height: 2 * self.height, grey }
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

impl Area {
    /// The box around both.
    pub fn around(self, other: Area) -> Area {
        Area {
            left: self.left.min(other.left),
            top: self.top.min(other.top),
            right: self.right.max(other.right),
            bottom: self.bottom.max(other.bottom),
        }
    }

    /// The same box in a picture that is `k` times as large.
    pub fn times(self, k: f32) -> Area {
        Area { left: self.left * k, top: self.top * k, right: self.right * k, bottom: self.bottom * k }
    }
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

/// Makes a fresh engine. It is called on the thread that will use it.
pub type MakeEngine = Arc<dyn Fn() -> Result<Box<dyn OcrEngine>, String> + Send + Sync>;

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

    #[test]
    fn a_doubled_picture_is_smooth() {
        let double = Picture::new(2, 1, vec![0, 100]).unwrap().doubled();
        assert_eq!((double.width(), double.height()), (4, 2));
        assert_eq!(double.grey(), [0, 50, 100, 100, 0, 50, 100, 100]);
    }
}
