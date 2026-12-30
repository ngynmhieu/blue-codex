/** Names under the stamps: one line each, cut with "…" (the whole name is on the game's page). */

/** Cuts `text` so that `measure` says it is at most `width` wide. */
export function cut(text: string, width: number, measure: (text: string) => number): string {
  if (measure(text) <= width) return text;
  let [fits, not] = [0, text.length];
  while (not - fits > 1) {
    const n = (fits + not) >> 1;
    if (measure(`${text.slice(0, n).trimEnd()}…`) <= width) fits = n;
    else not = n;
  }
  return `${text.slice(0, fits).trimEnd()}…`;
}

/** The names as they stand on the paper. Where two would be cut to the same words, what follows the colon stands there. */
export function shortNames(titles: string[], width: number, measure: (text: string) => number): string[] {
  const short = titles.map((t) => cut(t, width, measure));
  const times = new Map<string, number>();
  for (const s of short) times.set(s, (times.get(s) ?? 0) + 1);
  return short.map((s, i) => {
    const after = titles[i].split(/:\s*/).slice(1).join(': ');
    return s !== titles[i] && times.get(s)! > 1 && after ? cut(after, width, measure) : s;
  });
}
