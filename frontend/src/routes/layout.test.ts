import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ after: [] as (() => void)[] }));

vi.mock('$app/navigation', () => ({
  afterNavigate: (fn: () => void) => nav.after.push(fn),
  onNavigate: () => {},
}));
vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/') } }));
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    minimize: vi.fn(),
    toggleMaximize: vi.fn(),
    close: vi.fn(),
    isMaximized: () => Promise.resolve(false),
    onResized: () => Promise.resolve(() => {}),
  }),
}));

import Layout from './+layout.svelte';

describe('layout', () => {
  it('focuses the content box after a navigation, so the keyboard scrolls the page', () => {
    const children = createRawSnippet(() => ({ render: () => '<p>A page</p>' }));
    const { container } = render(Layout, { children });
    const content = container.querySelector('.content') as HTMLElement;
    expect(content).toHaveAttribute('tabindex', '-1');
    (document.activeElement as HTMLElement | null)?.blur();
    for (const fn of nav.after) fn();
    expect(document.activeElement).toBe(content);
  });
});
