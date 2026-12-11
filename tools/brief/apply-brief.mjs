// Fills the translator-test fixture's context from a game's Brief.
//
//   node tools/brief/apply-brief.mjs <brief-dir> <fixture-in.jsonl> <fixture-out.jsonl>
//
// <brief-dir> holds game.json and knowledge/{characters,terms,summaries}.json,
// plus an optional knowledge/examples.json (see tools/brief/README.md). For each
// fixture line it writes the context the translator would get at that point of
// the story: the game card, the speaker and listener (and anyone named in the
// line) with their forms of address as of that scene, every glossary term, the
// story so far, the scene, the style examples, and the lines spoken just before
// it, taken from the script named by game.json's source_document. Everything
// else in the line (id, scene, speaker, listener, en, kind) is kept as is.
// Reads and writes local files only.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [briefDir, fixtureIn, fixtureOut] = process.argv.slice(2);
if (!briefDir || !fixtureIn || !fixtureOut) {
  console.error('usage: node tools/brief/apply-brief.mjs <brief-dir> <fixture-in.jsonl> <fixture-out.jsonl>');
  process.exit(2);
}

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const game = readJson(join(briefDir, 'game.json'));
const { characters } = readJson(join(briefDir, 'knowledge', 'characters.json'));
const { terms } = readJson(join(briefDir, 'knowledge', 'terms.json'));
const { chapters } = readJson(join(briefDir, 'knowledge', 'summaries.json'));
const examplesFile = join(briefDir, 'knowledge', 'examples.json');
const examples = existsSync(examplesFile) ? readJson(examplesFile).examples : [];

// How many earlier script lines each test line gets.
const PREVIOUS = 5;

// The script, as a list of { speaker, en } (speaker null for a stage direction)
// and section headings ({ heading: true }), which end a scene.
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const script = readFileSync(resolve(repoRoot, game.source_document), 'utf8')
  .split(/\r?\n/)
  .map((raw) => {
    const clean = (t) => t
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
      .replace(/'{2,}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^=+.*=+\s*$/.test(raw)) return { heading: true };
    const said = raw.match(/^'''(.+?)''':\s*(.*)$/);
    if (said) return { speaker: clean(said[1]), en: clean(said[2]) };
    const text = clean(raw);
    return text ? { speaker: null, en: text } : null;
  })
  .filter(Boolean);

/** The script lines just before the one whose text is `en`, within its scene. */
function previousLines(id, en) {
  const at = script.findIndex((l) => !l.heading && l.en.includes(en.slice(0, 40)));
  if (at < 0) throw new Error(`${id}: line not found in ${game.source_document}`);
  const out = [];
  for (let i = at - 1; i >= 0 && out.length < PREVIOUS; i--) {
    if (script[i].heading) break;
    out.unshift({ speaker: script[i].speaker, en: script[i].en, vi: null });
  }
  return out;
}

// Story order of every scene, and where each one sits.
const order = new Map();
const where = new Map();
chapters.forEach((ch) => ch.scenes.forEach((s, i) => {
  order.set(s.id, order.size);
  where.set(s.id, { chapter: ch, index: i });
}));
const reached = (since, scene) => !since || order.get(since) <= order.get(scene);

const byName = new Map();
for (const c of characters) for (const n of [c.name, ...(c.aliases ?? [])]) byName.set(n.toLowerCase(), c);
const find = (name) => (name ? byName.get(name.toLowerCase()) : undefined);

/** The latest address entry from `c` to `to` that applies at `scene`. */
function addressTo(c, to, scene) {
  let found;
  for (const a of c.addresses ?? []) if (a.to === to && reached(a.since, scene)) found = a;
  return found && { to: found.to, vi_self: found.vi_self, vi_other: found.vi_other };
}

function noteFor(c, present, scene) {
  const arc = (c.arc ?? []).filter((a) => reached(a.since, scene)).map((a) => a.note);
  const addresses = present
    .filter((o) => o !== c)
    .map((o) => addressTo(c, o.name, scene))
    .filter(Boolean);
  return { name: c.name, description: [c.description, ...arc].join(' '), addresses };
}

const lines = readFileSync(fixtureIn, 'utf8').split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
const out = lines.map((line) => {
  const scene = line.scene;
  if (!order.has(scene)) throw new Error(`${line.id}: scene ${scene} is not in summaries.json`);
  const { chapter, index } = where.get(scene);

  const present = [];
  const add = (c) => c && !present.includes(c) && present.push(c);
  add(find(line.speaker));
  add(find(line.listener));
  const text = line.en.toLowerCase();
  for (const [n, c] of byName) if (n.length > 3 && text.includes(n)) add(c);

  const before = chapter.scenes.slice(0, index).map((s) => s.summary);
  const current = chapter.scenes[index];
  const who = line.listener ? `This line: ${line.speaker} speaks to ${line.listener}.` : `This line: ${line.speaker} speaks (to no one in particular).`;

  return {
    ...line,
    context: {
      game_card: `${game.card}\n\n${game.register}`,
      characters: present.map((c) => noteFor(c, present, scene)),
      terms: terms.map((t) => ({ en: t.en, vi: t.vi })),
      story_so_far: [chapter.story_so_far, ...before].join(' '),
      scene_summary: `${chapter.title}, ${current.title}. ${current.summary} ${who}`,
      examples: examples
        .filter((e) => e.en !== line.en)
        .map((e) => ({ en: e.en, vi: e.vi })),
      previous: previousLines(line.id, line.en),
    },
  };
});

writeFileSync(fixtureOut, out.map((l) => JSON.stringify(l)).join('\n') + '\n');
console.log(`wrote ${out.length} lines to ${fixtureOut}`);
