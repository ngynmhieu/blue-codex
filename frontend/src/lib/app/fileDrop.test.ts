import { afterEach, describe, expect, it } from 'vitest';
import { guardFileDrops } from './fileDrop';

/** A cancelable drag event whose dataTransfer carries the given types. */
const drag = (type: 'drop' | 'dragover', types: string[]) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(e, 'dataTransfer', { value: { types, files: [] } });
  return e;
};

let stop: () => void = () => {};
afterEach(() => stop());

describe('guardFileDrops', () => {
  it('stops a file dropped on the window from opening it', () => {
    stop = guardFileDrops(window);
    const drop = drag('drop', ['Files']);
    window.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(true);
    const over = drag('dragover', ['Files']);
    window.dispatchEvent(over);
    expect(over.defaultPrevented).toBe(true);
  });

  it('leaves drags without files alone', () => {
    stop = guardFileDrops(window);
    const drop = drag('drop', ['text/plain']);
    window.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(false);
  });

  it('removes its listeners when stopped', () => {
    guardFileDrops(window)();
    const drop = drag('drop', ['Files']);
    window.dispatchEvent(drop);
    expect(drop.defaultPrevented).toBe(false);
  });

  it('a drop box inside the page still gets the file first', () => {
    stop = guardFileDrops(window);
    const box = document.body.appendChild(document.createElement('div'));
    let got: unknown = null;
    box.addEventListener('drop', (e) => {
      got = (e as DragEvent).dataTransfer?.types;
      e.preventDefault();
    });
    const drop = drag('drop', ['Files']);
    box.dispatchEvent(drop);
    expect(got).toEqual(['Files']);
    expect(drop.defaultPrevented).toBe(true);
    box.remove();
  });
});
