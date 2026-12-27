import { render } from '@testing-library/svelte';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ after: [] as (() => void)[] }));

vi.mock('$app/navigation', () => ({
  afterNavigate: (fn: () => void) => nav.after.push(fn),
  onNavigate: () => {},
}));
const at = vi.hoisted(() => ({ page: { url: new URL('http://localhost/') } }));
vi.mock('$app/state', () => at);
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

  it('has a title bar everywhere but in the setup window', () => {
    const children = createRawSnippet(() => ({ render: () => '<p>A page</p>' }));
    const app = render(Layout, { children });
    expect(app.queryByRole('button', { name: 'Minimise' })).not.toBeNull();
    app.unmount();
    at.page.url = new URL('http://localhost/setup');
    expect(render(Layout, { children }).queryByRole('button', { name: 'Minimise' })).toBeNull();
  });
});
