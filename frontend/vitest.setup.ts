import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/svelte';

afterEach(() => cleanup());

// jsdom has no canvas; DitherCanvas skips drawing when there is no 2D context.
HTMLCanvasElement.prototype.getContext = (() => null) as never;
