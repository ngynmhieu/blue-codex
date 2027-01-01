<script lang="ts">
  /** A few names to pick one from; a gold diamond slides to the picked one. */
  let { label, options, picked, onpick }: {
    label: string;
    options: { id: string; name: string }[];
    /** The id of the picked one. */
    picked: string | null;
    onpick: (id: string) => void;
  } = $props();

  const group = $props.id();
  const row = $derived(options.findIndex((o) => o.id === picked));
</script>

<fieldset>
  <legend>{label}</legend>
  <div class="rows">
    <svg viewBox="0 0 10 10" aria-hidden="true" style:display={row < 0 ? 'none' : null} style:translate="0 {Math.max(0, row) * 36}px"><path d="M4 0h2v2h2v2h2v2h-2v2h-2v2h-2v-2h-2v-2h-2v-2h2v-2h2z" /></svg>
    {#each options as option (option.id)}
      <label title={option.name}>
        <input type="radio" name={group} value={option.id} checked={option.id === picked} onchange={() => onpick(option.id)} />{option.name}
      </label>
    {/each}
  </div>
</fieldset>

<style>
  fieldset { min-width: 0; margin: 0 0 24px; padding: 0; border: 0; }
  legend { padding: 0; color: var(--lapis); }
  .rows { position: relative; }
  svg { position: absolute; left: 0; top: 13px; width: 10px; height: 10px; fill: var(--gold); shape-rendering: crispEdges; transition: translate 380ms cubic-bezier(0.3, 1.35, 0.5, 1); }
  label { display: block; height: 36px; padding-left: 24px; overflow: hidden; line-height: 36px; text-overflow: ellipsis; white-space: nowrap; color: var(--ink-faint); cursor: var(--pointer-hand, pointer); transition: color var(--dur-hover) var(--ease-out), translate var(--dur-hover) var(--ease-out); }
  label:hover { color: var(--ink-muted); translate: 4px 0; }
  label:has(:checked) { color: var(--ink); translate: none; }
  label:has(:focus-visible) { outline: 2px solid var(--gold); outline-offset: -2px; }
  input { position: absolute; opacity: 0; pointer-events: none; }
  @media (prefers-reduced-motion: reduce) { svg, label { transition: none; } }
</style>
