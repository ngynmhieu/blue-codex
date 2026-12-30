<script lang="ts">
  /**
   * One page of paper. Its words, links and buttons are ordinary elements; it also hands
   * out a picture of itself (`onpaint`), again whenever something on it changes. Art lies
   * on it as `PaperArt`. See frontend/docs/paper_guidelines.md.
   */
  import { onMount, type Snippet } from 'svelte';
  import { setPaper } from './context';
  import { cellsOf, createPainter, readLines, soon, type Box, type DrawArt, type Line, type PagePicture, type Painter } from './paint';

  let {
    width,
    height,
    cell,
    onpaint,
    children,
  }: {
    /** In CSS pixels. */
    width: number;
    height: number;
    /** The size of a dither cell in CSS pixels. */
    cell: number;
    /** `part` is what changed since the last time; without it, all of it. */
    onpaint: (picture: PagePicture, part?: Box) => void;
    children: Snippet;
  } = $props();

  let page: HTMLDivElement;
  let painter: Painter | null = null;
  const arts = new Set<{ el: HTMLElement; draw: DrawArt }>();
  /** What waits to be painted: everything, or only these pieces of art. */
  let waiting: 'all' | Set<HTMLElement> | null = null;
  /** The lines as they stood when all of it was painted; whatever moves one paints all of it. */
  let lines: Line[] = [];
  let gone = false;

  function ask(what: 'all' | HTMLElement) {
    const idle = waiting === null;
    if (what === 'all' || waiting === 'all') waiting = 'all';
    else waiting = new Set(waiting).add(what);
    if (!idle) return;
    if (what === 'all') void fonts().then(() => soon(paint));
    else soon(paint);
  }

  /** The fonts of the words must be there first; without them the browser would take another. */
  async function fonts() {
    if (!document.fonts || !page) return;
    const needed = new Set(readLines(page).map((line) => line.font));
    await Promise.allSettled([...needed].map((font) => document.fonts.load(font, page.textContent ?? '')));
  }

  function paint() {
    const what = waiting;
    waiting = null;
    if (gone || !what || !width || !height) return;
    const fresh = !painter;
    painter ??= createPainter(Math.round(width / cell), Math.round(height / cell), cell);
    if (!painter) return;
    const all = what === 'all' || fresh;
    if (all) lines = readLines(page);
    const boxes = [...arts].map(({ el, draw }) => ({ el, draw, box: cellsOf(page, el, cell) }));
    if (all) {
      painter.paint(lines, boxes);
      onpaint(painter.picture);
      return;
    }
    for (const { el, box } of boxes)
      if (what.has(el)) onpaint(painter.picture, painter.paint(lines, boxes, box));
  }

  setPaper({
    add(art) {
      arts.add(art);
      ask('all');
      return {
        changed: () => ask(art.el),
        remove() {
          arts.delete(art);
          ask('all');
        },
      };
    },
  });

  $effect(() => {
    void [width, height, cell];
    painter = null;
    ask('all');
  });

  onMount(() => {
    const watch = new MutationObserver(() => ask('all'));
    watch.observe(page, { childList: true, characterData: true, attributes: true, subtree: true });
    // A font that arrives late moves the words.
    const moved = () => ask('all');
    document.fonts?.addEventListener('loadingdone', moved);
    return () => {
      gone = true;
      watch.disconnect();
      document.fonts?.removeEventListener('loadingdone', moved);
    };
  });
</script>

<div class="bc-paper" bind:this={page} style:width="{width}px" style:height="{height}px">{@render children()}</div>
