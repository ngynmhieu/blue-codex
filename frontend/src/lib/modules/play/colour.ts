// The colour of a text in the picture, for its Vietnamese on the darkened picture.

type Rgb = [number, number, number];

/** Nearer than this to what is behind it, a text has no colour of its own. */
const CLEAR = 60;
/** The brightness the words need on the darkened picture, 0 to 255. */
const READABLE = 140;
/** Parts less far apart are a grey. */
const GREY = 40;
/** A dark colour first gets stronger, up to this for its strongest part, and only then paler. */
const STRONG = 240;
/** About so many pixels are enough to find the letters' colour. */
const SAMPLES = 20_000;
/** How much of the picture around the text comes with it, in pixels: what is behind the letters. */
export const RIM = 3;

const brightness = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

/** `data` is the RGBA of the text's box with a `RIM` around it, `width` pixels wide. Null when it cannot be told, or is a dark grey or brown. */
export function textColour(data: Uint8ClampedArray, width: number): string | null {
  const behind = mostCommonInRim(data, width);
  if (!behind) return null;
  const light = letters(data, behind, true);
  const dark = letters(data, behind, false);
  // Light letters often have a dark outline, which is as far from what is behind them.
  const found = light.far >= 0.6 * dark.far ? light : dark;
  return found.far < CLEAR ? null : readable(found.colour);
}

/** The middle of the colours that occur most: what is behind the letters. */
function mostCommonInRim(data: Uint8ClampedArray, width: number): Rgb | null {
  const height = data.length / 4 / width;
  const bins = new Map<number, number[]>();
  let most: number[] | null = null;
  for (let n = 0; n < width * height; n++) {
    const [x, y] = [n % width, Math.floor(n / width)];
    if (x >= RIM && x < width - RIM && y >= RIM && y < height - RIM) continue;
    const i = n * 4;
    const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
    let bin = bins.get(key);
    if (!bin) bins.set(key, (bin = [0, 0, 0, 0]));
    bin[0]++;
    for (const part of [0, 1, 2]) bin[part + 1] += data[i + part];
    if (!most || bin[0] > most[0]) most = bin;
  }
  return most && [most[1] / most[0], most[2] / most[0], most[3] / most[0]];
}

/** The colour of the pixels furthest from `behind`, on its light or its dark side, and how far that is. */
function letters(data: Uint8ClampedArray, behind: Rgb, lighter: boolean): { far: number; colour: Rgb } {
  const level = brightness(behind);
  // An odd step does not line up with the columns of the box.
  const step = Math.floor(data.length / 4 / SAMPLES) | 1;
  const away: { far: number; at: number }[] = [];
  for (let i = 0; i < data.length; i += 4 * step) {
    const rgb: Rgb = [data[i], data[i + 1], data[i + 2]];
    if (brightness(rgb) > level === lighter) away.push({ far: Math.hypot(rgb[0] - behind[0], rgb[1] - behind[1], rgb[2] - behind[2]), at: i });
  }
  away.sort((a, b) => b.far - a.far);
  // Not the very furthest: a few pixels may be a spark of the picture.
  const far = away[Math.floor(data.length / 4 / step / 50)]?.far ?? 0;
  const core = away.filter((p) => p.far >= 0.85 * far);
  const middle = (n: number) => core.map((p) => data[p.at + n]).sort((a, b) => a - b)[core.length >> 1] ?? 0;
  return { far, colour: [middle(0), middle(1), middle(2)] };
}

/** Made stronger, and then mixed with white, until it can be read. */
function readable(colour: Rgb): string | null {
  const level = brightness(colour);
  const grey = Math.max(...colour) - Math.min(...colour) < GREY;
  if (grey && level < READABLE / 2) return null;
  const most = grey ? 1 : Math.max(1, STRONG / Math.max(...colour));
  const more = Math.min(most, Math.max(1, READABLE / (level || 1)));
  const strong = colour.map((c) => c * more) as Rgb;
  const white = Math.max(0, (READABLE - brightness(strong)) / (255 - brightness(strong) || 1));
  return `rgb(${strong.map((c) => Math.round(c + (255 - c) * white)).join(' ')})`;
}
