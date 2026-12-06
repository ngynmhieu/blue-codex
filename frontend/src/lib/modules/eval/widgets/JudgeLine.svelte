<script lang="ts">
  import { onMount } from 'svelte';
  import { errorText } from '$lib/shared/api';
  import { saveRating, type JudgeItem, type Score } from '../api';

  let {
    runId,
    item,
    position,
    total,
    onnext,
    onprev,
  }: {
    runId: string;
    item: JudgeItem;
    /** 1-based place of this line in the run. */
    position: number;
    total: number;
    /** The rating is saved: show the next line. */
    onnext: () => void;
    onprev?: () => void;
  } = $props();

  const SCORES: Score[] = [0, 1, 2, 3];
  const meaning: Record<Score, string> = {
    0: 'Failed or missing',
    1: 'Wrong meaning',
    2: 'Understandable',
    3: 'Natural, right tone',
  };
  const kindName = { archaic: 'Archaic speech', address: 'Forms of address', term: 'Names and terms' } as const;

  // The parent keys this component by line, so the initial values are per line.
  // svelte-ignore state_referenced_locally
  const initial = item.rating;
  // svelte-ignore state_referenced_locally
  const failedAtStart = item.outputs.filter((o) => o.vi === null).map((o) => o.label);
  let scores = $state<Record<string, Score>>({
    ...Object.fromEntries(failedAtStart.map((l) => [l, 0 as Score])),
    ...(initial?.scores ?? {}),
  });
  let best = $state<string | null>(initial?.best ?? null);
  let saving = $state(false);
  let error = $state<string | null>(null);

  const ready = $derived(item.outputs.every((o) => scores[o.label] !== undefined));

  function score(label: string, value: Score) {
    scores[label] = value;
  }

  function toggleBest(label: string) {
    best = best === label ? null : label;
  }

  async function next() {
    if (!ready || saving) return;
    saving = true;
    error = null;
    try {
      await saveRating(runId, item.line_id, { ...scores }, best);
      onnext();
    } catch (e) {
      error = errorText(e);
    } finally {
      saving = false;
    }
  }

  let root: HTMLElement;
  // Each line mounts afresh (keyed by line): focus card A so judging goes on from the keyboard.
  onMount(() => root.querySelector<HTMLElement>('.card')?.focus());

  function cardKeys(e: KeyboardEvent, label: string, failed: boolean) {
    const target = e.target as HTMLElement;
    const card = e.currentTarget as HTMLElement;
    // Keys reach the card from the card itself or a button clicked inside it.
    if (!card.contains(target) || target.matches('input, textarea, select, [contenteditable]')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!failed && ['0', '1', '2', '3'].includes(e.key)) {
      e.preventDefault();
      score(label, Number(e.key) as Score);
    } else if (!failed && e.key.toLowerCase() === 's') {
      e.preventDefault();
      toggleBest(label);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      next();
    }
  }
</script>

<section class="judge" bind:this={root} aria-label="Line {position} of {total}">
  <div class="source">
    <div class="source__head">
      <span class="bc-label">
        {item.speaker}{#if item.listener}<span class="arrow" aria-hidden="true">→</span><span class="sr">to </span>{item.listener}{/if}
      </span>
      <span class="meta">{kindName[item.kind]} · {item.scene}</span>
    </div>
    <p class="en">{item.en}</p>
    <p class="scene">{item.scene_summary}</p>
  </div>

  <div class="outputs">
    {#each item.outputs as output (output.label)}
      {@const failed = output.vi === null}
      {@const value = scores[output.label]}
      <!-- The card is the keyboard target: Tab moves card to card, 0–3 scores it, S stars it. -->
      <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
      <article
        class="card"
        class:is-best={best === output.label}
        aria-label="Translation {output.label}"
        tabindex="0"
        onkeydown={(e) => cardKeys(e, output.label, failed)}
      >
        <header class="card__head">
          <span class="card__label">{output.label}</span>
          <button
            class="star"
            type="button"
            aria-pressed={best === output.label}
            aria-label="Best: {output.label}"
            title="Best translation (S)"
            tabindex="-1"
            disabled={failed}
            onclick={() => toggleBest(output.label)}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1.5l1.9 4.1 4.5.5-3.4 3 1 4.4L8 11.2l-4 2.3 1-4.4-3.4-3 4.5-.5z" />
            </svg>
          </button>
        </header>

        {#if failed}
          <p class="vi vi--failed">No translation. This model failed on the line.</p>
        {:else}
          <p class="vi" lang="vi">{output.vi}</p>
        {/if}

        <div class="score">
          <div class="scale" role="radiogroup" aria-label="Score for {output.label}">
            {#each SCORES as s (s)}
              <button
                class="scale__opt"
                type="button"
                role="radio"
                aria-checked={value === s}
                aria-label="{s}: {meaning[s]}"
                tabindex="-1"
                disabled={failed && s !== 0}
                onclick={() => score(output.label, s)}>{s}</button
              >
            {/each}
          </div>
          <span class="score__meaning">{value === undefined ? 'Not scored' : meaning[value]}</span>
        </div>
      </article>
    {/each}
  </div>

  <footer class="foot">
    <p class="keys">
      <kbd>0</kbd>–<kbd>3</kbd> score the focused card · <kbd>S</kbd> star it · <kbd>Tab</kbd> next card · <kbd>Enter</kbd> next line
    </p>
    <div class="actions">
      {#if error}<p class="error" role="alert">{error}</p>{/if}
      {#if onprev}
        <button class="bc-btn bc-btn--ghost" type="button" disabled={position === 1 || saving} onclick={onprev}>Back</button>
      {/if}
      <button class="bc-btn bc-btn--primary" type="button" disabled={!ready || saving} onclick={next}>
        {position === total ? 'See results' : 'Next'}
      </button>
    </div>
  </footer>
</section>

<style>
  .judge { display: flex; flex-direction: column; gap: var(--space-8); }

  .source {
    display: flex;
    flex-direction: column;
    gap: var(--space-3);
    padding: var(--space-6);
    background: var(--night-200);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
  }
  .source__head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: var(--space-2) var(--space-4); }
  .arrow { margin: 0 var(--space-2); color: var(--ink-faint); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .meta { font-size: 13px; color: var(--ink-faint); }
  .en { margin: 0; font-family: var(--font-read); font-style: italic; font-size: 20px; line-height: 1.5; color: var(--ink); max-width: 70ch; }
  .scene { margin: 0; font-size: 14px; color: var(--ink-muted); max-width: 80ch; }

  .outputs { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: var(--space-6); }
  .card {
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
    padding: var(--space-6);
    border: 1px solid var(--line);
    border-radius: var(--radius-sm);
    transition: border-color var(--dur-hover) var(--ease-out), background-color var(--dur-hover) var(--ease-out);
  }
  .card:hover { border-color: var(--line-strong); }
  .card:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  .card.is-best { border-color: var(--lapis); background: var(--night-200); }
  .card__head { display: flex; justify-content: space-between; align-items: center; }
  .card__label { font-family: var(--font-display); font-weight: 500; font-size: 32px; line-height: 1; color: var(--lapis); }

  .star {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-xs);
    background: transparent;
    color: var(--ink-faint);
    cursor: pointer;
    transition: color var(--dur-hover) var(--ease-out), border-color var(--dur-hover) var(--ease-out);
  }
  .star path { fill: none; stroke: currentColor; stroke-width: 1.2; stroke-linejoin: round; }
  .star:hover { color: var(--ink); border-color: var(--lapis); }
  .star[aria-pressed='true'] { color: var(--lapis); border-color: var(--lapis); }
  .star[aria-pressed='true'] path { fill: currentColor; }
  .star:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
  .star:disabled { opacity: 0.4; cursor: default; }

  .vi { flex: 1; margin: 0; font-family: var(--font-read); font-size: 18px; line-height: 1.55; color: var(--ink); }
  .vi--failed { font-size: 15px; font-style: italic; color: var(--ink-faint); }

  .score { display: flex; flex-direction: column; gap: var(--space-2); }
  .scale { display: inline-flex; align-self: flex-start; border: 1px solid var(--line-strong); border-radius: var(--radius-xs); overflow: hidden; }
  .scale__opt {
    appearance: none;
    min-width: 44px;
    min-height: 40px;
    border: 0;
    background: transparent;
    color: var(--ink-muted);
    font-family: var(--font-ui);
    font-stretch: 75%;
    font-weight: 500;
    font-size: 15px;
    cursor: pointer;
    transition: background-color var(--dur-hover) var(--ease-out), color var(--dur-hover) var(--ease-out);
  }
  .scale__opt + .scale__opt { border-left: 1px solid var(--line-strong); }
  .scale__opt:hover { color: var(--ink); }
  .scale__opt[aria-checked='true'] { background: var(--field-500); color: var(--ink); }
  .scale__opt:focus-visible { outline: 2px solid var(--gold); outline-offset: -2px; }
  .scale__opt:disabled { opacity: 0.4; cursor: default; }
  .score__meaning { font-size: 13px; color: var(--ink-faint); }

  .foot { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-4); padding-top: var(--space-6); border-top: 1px solid var(--line); }
  .keys { margin: 0; font-size: 13px; color: var(--ink-faint); }
  kbd {
    display: inline-block;
    min-width: 20px;
    padding: 0 var(--space-1);
    border: 1px solid var(--line-strong);
    border-radius: var(--radius-xs);
    font-family: var(--font-ui);
    font-size: 12px;
    text-align: center;
    color: var(--ink-muted);
  }
  .actions { display: flex; align-items: center; gap: var(--space-3); }
  .actions .bc-btn--primary { min-width: 140px; }
  .bc-btn:disabled { opacity: 0.5; cursor: default; pointer-events: none; }
  .error { margin: 0; font-size: 13px; color: var(--warn); }
</style>
