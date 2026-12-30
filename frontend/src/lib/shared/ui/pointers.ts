/**
 * The app's own mouse pointers, drawn in the dots of its art: an arrow, a sword for the one
 * main action, a hand, a quill for adding and a text beam. `usePointers` draws them and
 * puts each in a custom property (`--pointer-hand` and so on), which the styles use as
 * `cursor: var(--pointer-hand, pointer)`. Now and then a shine runs across them, and they
 * go down while a button is pressed.
 */
import { reducedMotion } from '$lib/shared/dither';

/** What a cell of a pointer is: ' ' nothing, 'o' its body, 'a' a gold part, 'X' a dark line. */
type Grid = (x: number, y: number) => string;

const SIZE = 14;
const drawn = (art: string[]): Grid => (x, y) => art[y]?.[x] ?? ' ';
const computed = (at: Grid): Grid => (x, y) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? ' ' : at(x, y));

const sword = computed((x, y) => {
  // Along the blade, and across it.
  const u = (x + y) / 2;
  const v = Math.abs(x - y);
  if (u >= 8.5 && u <= 9.5 && v <= 7) return 'a';
  if (u >= 13 && v <= 1) return 'a';
  if (u > 9.5 && v <= 1) return 'a';
  return u < 8.5 && v <= 1 ? 'o' : ' ';
});

const quill = computed((x, y) => {
  const u = (x + 13 - y) / 2;
  const v = Math.abs(x - 13 + y);
  if (u < 3.6) return v < 1 ? 'a' : ' ';
  if (v < 1 && u < 10.5) return 'X';
  return v <= 3.9 * Math.sin(Math.min(1, Math.max(0, (u - 3) / 10.6)) * Math.PI) ** 0.7 ? 'o' : ' ';
});

/** Each pointer: its cells, the cell it points with, and the system pointer it stands for. */
const POINTERS = {
  arrow: { at: drawn(['o', 'oo', 'ooo', 'oooo', 'ooooo', 'oooooo', 'ooooooo', 'oooooooo', 'ooooo', 'oo oo', 'o  oo', '    oo', '    oo']), hot: [0, 0], system: 'auto' },
  sword: { at: sword, hot: [0, 0], system: 'pointer' },
  hand: {
    at: drawn([
      '    oo', '    oo', '    oo', '    oo', '    ooXoo', '    ooXooXoo', '    ooXooXooX', 'oo  ooXooXooXo',
      'oooXoooooooooo', ' ooooooooooooo', '  oooooooooooo', '  ooooooooooo', '   oooooooooo', '   aaaaaaaaaa',
    ]),
    hot: [4.5, 0],
    system: 'pointer',
  },
  quill: { at: quill, hot: [0, 13], system: 'pointer' },
  beam: { at: drawn(['oo oo', '  o', '  o', '  o', '  o', '  o', '  o', '  o', '  o', '  o', '  o', '  o', 'oo oo']), hot: [2, 6], system: 'text' },
} as const;

type Kind = keyof typeof POINTERS;
const KINDS = Object.keys(POINTERS) as Kind[];

/** The 4×4 Bayer pattern, as thresholds. */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
/** Frames 0..13 are the shine going across; this one is the pointer pressed down. */
const PRESSED = 14;
/**
 * Browsers swap a pointer over 32 px for the system one where it would leave the window:
 * the large one is 51 px, and reaches up to 18 px left of where it points and 5 px above.
 */
const EDGE_PX = 51;
const LEFT_EDGE_PX = 18;
const TOP_EDGE_PX = 5;
const RELEASE_MS = 90;

type Colours = { night: string; ink: string; lapis: string; gold: string; goldBright: string };

/** One pointer as a `cursor` value, its cells `z` pixels a side. */
function draw(kind: Kind, z: number, f: number, colours: Colours): string {
  const { at, hot, system } = POINTERS[kind];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = (z > 2 ? 17 : 16) * z;
  const ctx = canvas.getContext('2d')!;
  const down = f === PRESSED;
  // Pressed, it goes down and right by one cell; the small one has no room for that.
  const shift = down && z > 2 ? 1 : 0;
  const filled = (x: number, y: number) => at(x, y) !== ' ';
  for (let y = -1; y <= SIZE; y++) {
    for (let x = -1; x <= SIZE; x++) {
      const cell = at(x, y);
      if (cell === ' ') {
        // The dark edge around it.
        let near = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near ||= filled(x + dx, y + dy);
        if (!near) continue;
      }
      if (cell === ' ' || cell === 'X') ctx.fillStyle = colours.night;
      else {
        const L = down ? 1 : 0.95 - 0.03 * (x + y) + Math.exp(-((x + y - f * 2.4 + 3) ** 2) / 9);
        const lit = L > BAYER4[(y & 3) * 4 + (x & 3)];
        if (cell === 'a') ctx.fillStyle = lit ? colours.goldBright : colours.gold;
        else ctx.fillStyle = lit ? colours.ink : colours.lapis;
      }
      ctx.fillRect((x + 1 + shift) * z, (y + 1 + shift) * z, z, z);
    }
  }
  const point = (v: number) => Math.round((v + 1.5) * z);
  return `url("${canvas.toDataURL()}") ${point(hot[0])} ${point(hot[1])}, ${system}`;
}

/** Gives the page under `root` the app's pointers. Returns how to stop. */
export function usePointers(root: HTMLElement): () => void {
  if (!document.createElement('canvas').getContext('2d')) return () => {};
  const style = getComputedStyle(root);
  const token = (name: string) => (style.getPropertyValue(name) || root.style.getPropertyValue(name)).trim();
  const colours: Colours = {
    night: token('--night-000'),
    ink: token('--ink'),
    lapis: token('--lapis'),
    gold: token('--gold'),
    goldBright: token('--gold-bright'),
  };

  const made = new Map<string, string>();
  let z = 3;
  let down = false;
  let shine = 0;
  let release: ReturnType<typeof setTimeout> | undefined;

  function apply() {
    const f = down ? PRESSED : shine;
    for (const kind of KINDS) {
      const key = `${kind} ${z} ${f}`;
      let value = made.get(key);
      if (!value) made.set(key, (value = draw(kind, z, f, colours)));
      root.style.setProperty(`--pointer-${kind}`, value);
    }
  }

  function size(e: PointerEvent) {
    const near =
      e.clientX > window.innerWidth - EDGE_PX || e.clientY > window.innerHeight - EDGE_PX || e.clientX < LEFT_EDGE_PX || e.clientY < TOP_EDGE_PX;
    const next = near ? 2 : 3;
    if (next === z) return;
    z = next;
    apply();
  }
  function press(e: PointerEvent) {
    size(e);
    clearTimeout(release);
    down = true;
    apply();
  }
  function lift() {
    clearTimeout(release);
    release = setTimeout(() => {
      down = false;
      apply();
    }, RELEASE_MS);
  }

  /** The window losing the focus ends a press; a button on the page losing it does not. */
  function blurred(e: Event) {
    // The window itself is no node.
    if (!(e.target instanceof Node)) lift();
  }

  const timer = setInterval(() => {
    if (document.hidden) return;
    const t = Math.floor(performance.now() / 90) % 40;
    const next = t < 14 && !reducedMotion() ? t : 0;
    if (next === shine) return;
    shine = next;
    if (!down) apply();
  }, 45);

  const listeners = { pointermove: size, pointerdown: press, pointerup: lift, pointercancel: lift, blur: blurred };
  // Capture: a widget that stops an event must not leave the pointer stuck.
  for (const [type, listen] of Object.entries(listeners)) window.addEventListener(type, listen as EventListener, true);
  apply();

  return () => {
    clearInterval(timer);
    clearTimeout(release);
    for (const [type, listen] of Object.entries(listeners)) window.removeEventListener(type, listen as EventListener, true);
    for (const kind of KINDS) root.style.removeProperty(`--pointer-${kind}`);
  };
}
