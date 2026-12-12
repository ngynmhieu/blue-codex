/**
 * Keeps a file dropped anywhere in the window from being opened by WebView2.
 *
 * The window has Tauri's own drop handling off (`dragDropEnabled: false` in
 * tauri.conf.json) so the page receives HTML5 drops (the cover editor needs them).
 * The price: a file dropped outside a drop box would make WebView2 navigate to the
 * file and replace the app. These window listeners run last (bubbling), after any
 * drop box has taken the file, and cancel the default for drags that carry files.
 * Returns the function that removes them.
 */
export function guardFileDrops(target: Window = window): () => void {
  const guard = (e: Event) => {
    const types = (e as DragEvent).dataTransfer?.types;
    if (types && Array.from(types).includes('Files')) e.preventDefault();
  };
  target.addEventListener('dragover', guard);
  target.addEventListener('drop', guard);
  return () => {
    target.removeEventListener('dragover', guard);
    target.removeEventListener('drop', guard);
  };
}
