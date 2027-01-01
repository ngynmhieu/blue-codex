/**
 * "Open", the Library's way to the game's page, drawn in the page's own dots: night
 * letters on a gold plate whose lower edge falls into shade. Lit, the shade goes and a
 * gold edge of dots comes up around it; pressed, the plate goes down by one cell.
 * OpenButton.svelte draws it with DitherIcon.
 */
import type { Picture } from '$lib/shared/ui/buttons';

/** Cells around the plate on every side, for the gold edge and the press. */
export const ROOM = 4;

type Size = { w: number; h: number };

/** The plate in cells, for a cell of `cell` CSS pixels. It never gets too small for the word. */
export function plateSize(cell: number, small: boolean): Size {
  return { w: Math.max(45, Math.round((small ? 116 : 180) / cell)), h: Math.max(19, Math.round((small ? 46 : 76) / cell)) };
}

/** The letters of "Open", each with how many rows below the top of the "O" it starts. */
const LETTERS: [rows: string[], drop: number][] = [
  [['..####..', '.##..##.', '##....##', '##....##', '##....##', '##....##', '##....##', '##....##', '##....##', '.##..##.', '..####..'], 0],
  [['##.###..', '.###.##.', '.##..##.', '.##..##.', '.##..##.', '.###.##.', '.##.##..', '.##.....', '.##.....', '####....'], 4],
  [['.####.', '##..##', '##..##', '######', '##....', '##...#', '.####.'], 4],
  [['##.###..', '.###.##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '####.###'], 4],
];

/** The word on its own grid, one cell between letters: the cells that are inked. */
const WORD = { w: LETTERS.reduce((w, [rows]) => w + rows[0].length + 1, -1), h: 16 };
const INK = new Set<number>();
let left = 0;
for (const [rows, drop] of LETTERS) {
  rows.forEach((row, j) => [...row].forEach((mark, i) => mark === '#' && INK.add((drop + j) * WORD.w + left + i)));
  left += rows[0].length + 1;
}

/** The plate of `size` cells, on a drawing that has ROOM cells around it. */
export function openPlate({ w, h }: Size, down: boolean): Picture {
  const word = { x: Math.round((w - WORD.w) / 2), y: Math.round((h - WORD.h) / 2) };
  return (x, y, lit) => {
    // The cell as the plate sees it.
    const px = x - ROOM;
    const py = y - ROOM - (down ? 1 : 0);
    // How far outside the plate's rounded outline it is.
    const qx = Math.max(0, Math.abs(px - (w - 1) / 2) - ((w - 1) / 2 - 2));
    const qy = Math.max(0, Math.abs(py - (h - 1) / 2) - ((h - 1) / 2 - 2));
    const out = Math.hypot(qx, qy) - 2.3;
    if (out > 0) {
      // The edge: every other dot close by, then fewer further out. Counted on the
      // plate, so the dots go down with it.
      const dot = (px + py) % 2 === 0;
      return dot && ((lit > 0.3 && out <= 1.2) || (lit > 0.7 && out <= 2.4 && py % 2 === 0)) ? 1.2 : null;
    }
    const lx = px - word.x;
    const ly = py - word.y;
    if (lx >= 0 && lx < WORD.w && INK.has(ly * WORD.w + lx)) return 0;
    // The shade: the last row, and every other cell of the one above.
    const low = h - 1 - py;
    return lit < 0.5 && (low === 0 || (low === 1 && px % 2 !== 0)) ? 0.5 : 1.2;
  };
}
