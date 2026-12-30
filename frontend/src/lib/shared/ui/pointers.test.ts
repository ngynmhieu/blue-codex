import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePointers } from './pointers';

const NAMES = ['arrow', 'sword', 'hand', 'quill', 'beam'];
const root = document.documentElement;
const pointer = (name: string) => root.style.getPropertyValue(`--pointer-${name}`);
const move = (clientX: number, clientY: number) => window.dispatchEvent(new MouseEvent('pointermove', { clientX, clientY }));

/** A canvas that says what was painted on it, in place of a picture. */
function fakeCanvas() {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const painted: string[] = [];
    this.toDataURL = () => `data:${this.width}|${painted.join(';')}`;
    const context = { fillStyle: '', fillRect: (x: number, y: number) => void painted.push(`${x},${y},${context.fillStyle}`) };
    return context as never;
  });
}
/** The canvas side of a pointer, in pixels. */
const side = (name: string) => Number(/data:(\d+)\|/.exec(pointer(name))![1]);

let stop = () => {};

beforeEach(() => {
  for (const [token, value] of [['night-000', '#080c1d'], ['ink', '#ece6d6'], ['lapis', '#7f8fd6'], ['gold', '#d9ae55'], ['gold-bright', '#f0c977']])
    root.style.setProperty(`--${token}`, value);
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('usePointers', () => {
  it('sets every pointer, with its pointing cell and the system one to fall back on', () => {
    fakeCanvas();
    stop = usePointers(root);
    for (const name of NAMES) expect(pointer(name), name).toMatch(/^url\("data:.*"\) \d+ \d+, (auto|pointer|text)$/);
    expect(pointer('arrow')).toMatch(/\) 5 5, auto$/);
    expect(pointer('hand')).toMatch(/\) 18 5, pointer$/);
    expect(pointer('quill')).toMatch(/\) 5 44, pointer$/);
    expect(pointer('beam')).toMatch(/, text$/);
    expect(side('arrow')).toBe(51);
  });

  it('takes them away when it stops', () => {
    fakeCanvas();
    usePointers(root)();
    for (const name of NAMES) expect(pointer(name)).toBe('');
    move(1, 1);
    vi.advanceTimersByTime(5000);
    expect(pointer('arrow')).toBe('');
  });

  it('sets nothing without a 2D context', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    stop = usePointers(root);
    for (const name of NAMES) expect(pointer(name)).toBe('');
  });

  it('is smaller near the edges, where large pointers are swapped for the system one', () => {
    fakeCanvas();
    stop = usePointers(root);
    move(window.innerWidth - 20, 100);
    expect(side('hand')).toBe(32);
    move(300, window.innerHeight - 20);
    expect(side('hand')).toBe(32);
    // The large hand reaches 18 px left of where it points, the arrow 5 px above.
    move(17, 100);
    expect(side('hand')).toBe(32);
    move(18, 100);
    expect(side('hand')).toBe(51);
    move(300, 4);
    expect(side('arrow')).toBe(32);
    move(300, 100);
    expect(side('hand')).toBe(51);
  });

  it('goes down while the button is pressed, and a moment longer', () => {
    fakeCanvas();
    // No shine in the way.
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    stop = usePointers(root);
    const up = pointer('arrow');
    window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 300, clientY: 100 }));
    expect(pointer('arrow')).not.toBe(up);
    for (const release of ['pointerup', 'pointercancel', 'blur']) {
      window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 300, clientY: 100 }));
      window.dispatchEvent(new Event(release));
      vi.advanceTimersByTime(89);
      expect(pointer('arrow'), release).not.toBe(up);
      vi.advanceTimersByTime(1);
      expect(pointer('arrow'), release).toBe(up);
    }
  });

  it('stays down when something on the page loses the focus', () => {
    fakeCanvas();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    stop = usePointers(root);
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    window.dispatchEvent(new MouseEvent('pointerdown', { clientX: 300, clientY: 100 }));
    const pressed = pointer('arrow');
    field.blur();
    vi.advanceTimersByTime(200);
    expect(pointer('arrow')).toBe(pressed);
    field.remove();
  });

  it('shines every few seconds, but not under reduced motion', () => {
    fakeCanvas();
    let at = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => at);
    stop = usePointers(root);
    const rest = pointer('sword');
    at = 90 * 6;
    vi.advanceTimersByTime(45);
    expect(pointer('sword')).not.toBe(rest);
    at = 90 * 20;
    vi.advanceTimersByTime(45);
    expect(pointer('sword')).toBe(rest);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    at = 90 * 46;
    vi.advanceTimersByTime(45);
    expect(pointer('sword')).toBe(rest);
  });
});
