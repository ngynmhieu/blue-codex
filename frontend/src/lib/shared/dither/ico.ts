/**
 * Packs PNG images into one Windows .ico file. Each entry keeps its PNG bytes as they
 * are (ICO has allowed PNG-compressed entries since Vista). Pure bytes, no DOM, so it
 * is unit-tested. Used by the dev-only icon route (routes/dev/icons).
 */

/** One image of the icon: its pixel size (1..256) and its PNG file bytes. */
export interface IcoImage {
  size: number;
  png: Uint8Array;
}

/**
 * Layout: a 6-byte header (reserved 0, type 1, count), then one 16-byte entry per image
 * (width, height, colours 0, reserved 0, planes 1, bits 32, byte length, offset), then
 * the PNG data back to back. A width or height of 256 is stored as the byte 0.
 */
export function encodeIco(images: IcoImage[]): Uint8Array {
  const dirEnd = 6 + 16 * images.length;
  const total = images.reduce((sum, i) => sum + i.png.length, dirEnd);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint16(2, 1, true);
  dv.setUint16(4, images.length, true);
  let offset = dirEnd;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    const dim = size >= 256 ? 0 : size;
    out[at] = dim;
    out[at + 1] = dim;
    dv.setUint16(at + 4, 1, true);
    dv.setUint16(at + 6, 32, true);
    dv.setUint32(at + 8, png.length, true);
    dv.setUint32(at + 12, offset, true);
    out.set(png, offset);
    offset += png.length;
  });
  return out;
}
