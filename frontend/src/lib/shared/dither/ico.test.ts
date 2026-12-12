import { describe, expect, it } from 'vitest';
import { encodeIco } from './ico';

describe('encodeIco', () => {
  it('writes a valid header', () => {
    const a = new Uint8Array([1, 2, 3]);
    const b = new Uint8Array([4, 5, 6, 7, 8]);
    const out = encodeIco([
      { size: 16, png: a },
      { size: 256, png: b },
    ]);
    expect(Array.from(out.slice(0, 6))).toEqual([0, 0, 1, 0, 2, 0]);
    expect(out.length).toBe(6 + 32 + a.length + b.length);
    const dv = new DataView(out.buffer);
    expect(out[6]).toBe(16);
    expect(out[7]).toBe(16);
    expect(out[22]).toBe(0);
    expect(out[23]).toBe(0);
    expect(dv.getUint32(6 + 8, true)).toBe(a.length);
    expect(dv.getUint32(6 + 12, true)).toBe(38);
    expect(dv.getUint32(22 + 8, true)).toBe(b.length);
    expect(dv.getUint32(22 + 12, true)).toBe(38 + a.length);
    expect(Array.from(out.slice(38, 41))).toEqual([1, 2, 3]);
    expect(Array.from(out.slice(41))).toEqual([4, 5, 6, 7, 8]);
    for (const at of [6, 22]) {
      expect(dv.getUint16(at + 4, true)).toBe(1);
      expect(dv.getUint16(at + 6, true)).toBe(32);
    }
  });

  it('places the third entry after the first two', () => {
    const pngs = [new Uint8Array(3), new Uint8Array(5), new Uint8Array(7)];
    const out = encodeIco(pngs.map((png, i) => ({ size: 16 << i, png })));
    const dv = new DataView(out.buffer);
    expect(out.length).toBe(6 + 48 + 15);
    expect(dv.getUint32(38 + 12, true)).toBe(54 + 3 + 5);
    expect(dv.getUint16(38 + 4, true)).toBe(1);
    expect(dv.getUint16(38 + 6, true)).toBe(32);
  });
});
