//! Opens a picture file as the grey picture that the window would send.

use blue_codex_core::ocr::Picture;
use std::path::Path;
use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat, BitmapTransform};
use windows::Graphics::Imaging::{ColorManagementMode, ExifOrientationMode};
use windows::Storage::Streams::{DataWriter, InMemoryRandomAccessStream};

pub fn open(path: &Path) -> Picture {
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
