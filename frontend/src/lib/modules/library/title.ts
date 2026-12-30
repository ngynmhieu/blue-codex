/** "Lanterns: Hollow Bay" → the name, and its second half, which a page sets in smaller letters. */
export function splitTitle(title: string): { name: string; rest: string | null } {
  const [, name, rest] = /^(.+?)(?::| [-–—]) +(.+)$/.exec(title) ?? [];
  return name ? { name, rest } : { name: title, rest: null };
}
