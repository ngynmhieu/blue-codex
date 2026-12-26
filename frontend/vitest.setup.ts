import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/svelte';

afterEach(() => cleanup());

// jsdom has no canvas; DitherCanvas skips drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as never;

// Nor layout: nothing ever changes size.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

// jsdom has no media queries, and Svelte's motion asks for one: nothing matches.
window.matchMedia ??= ((media: string) =>
  Object.assign(new EventTarget(), { media, matches: false, onchange: null, addListener() {}, removeListener() {} })) as never;
