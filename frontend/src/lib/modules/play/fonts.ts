// The subtitle letters, Vietnamese ones included, must be there before the first line.
const FONTS = ['500 36px "Literata Variable"', '700 41px "Cormorant Garamond"'];
const LETTERS = 'ạếỗữ Ramza';
const LONGEST_WAIT_MS = 2000;

/** Never fails: after two seconds playing matters more. */
export async function subtitleFonts(): Promise<void> {
  const loaded = Promise.all(FONTS.map((font) => document.fonts?.load(font, LETTERS)));
  await Promise.race([loaded.catch(() => {}), new Promise((done) => setTimeout(done, LONGEST_WAIT_MS))]);
}
