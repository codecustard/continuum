// maker/templates.json is generated from game manifests (continuum.game/0):
//   - games that publish their own (maker/sources.json): read from where the game publishes it, pinned by the sha256
//     of its bytes, kept as an unchanged snapshot in maker/snapshots/ (Every One Counts: /.well-known/continuum.game.json);
//   - games we make (maker/manifests/): Pixel Hop.
// docs/games.md.
//   node maker/build-templates.ts           # write
//   node maker/build-templates.ts --check   # fail if stale, or a snapshot doesn't match its pinned hash (CI, offline)
//   node maker/build-templates.ts --fetch   # fetch each published manifest again, re-pin its hash, then write (review the diff)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { validateGameManifest } from '../packages/world/src/index.ts';

const root = new URL('../', import.meta.url);
const dir = new URL('./manifests/', import.meta.url);
const SHAPE: Record<string, string> = { 'every-one-counts': 'auto-battler', 'pixel-hop': 'walk-around' };
const sha = (b: Buffer | string) => 'sha256-' + createHash('sha256').update(b).digest('base64url');
const sourcesFile = new URL('./sources.json', import.meta.url);
const sources = JSON.parse(readFileSync(sourcesFile, 'utf8'));
if (process.argv.includes('--fetch')) {
  for (const src of sources.manifests) {
    const r = await fetch(src.url, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`${src.url}: HTTP ${r.status}`);
    const bytes = Buffer.from(await r.arrayBuffer());
    if (bytes.length > 256 * 1024) throw new Error(`${src.url}: over 256 KB`);
    writeFileSync(new URL(src.snapshot, root), bytes);
    if (src.hash !== sha(bytes)) console.log(`${src.game}: manifest changed (${src.hash} -> ${sha(bytes)})`);
    src.hash = sha(bytes);
  }
  writeFileSync(sourcesFile, JSON.stringify(sources, null, 2) + '\n');
}
const manifests: { m: any; from: string }[] = [
  ...sources.manifests.map((src: any) => {
    const bytes = readFileSync(new URL(src.snapshot, root));
    if (sha(bytes) !== src.hash) throw new Error(`${src.snapshot} doesn't match its pinned hash in maker/sources.json (run --fetch, or restore the game's file)`);
    const m = JSON.parse(bytes.toString('utf8'));
    if (m.game !== src.game) throw new Error(`${src.snapshot}: game is ${m.game}, not ${src.game}`);
    return { m, from: src.url };
  }),
  ...readdirSync(dir).filter((f) => f.endsWith('.game.json')).sort().map((f) => ({ m: JSON.parse(readFileSync(new URL(f, dir), 'utf8')), from: `maker/manifests/${f}` })),
].sort((a, b) => a.m.game.localeCompare(b.m.game));
const templates = manifests.map(({ m, from }) => {
  const v = validateGameManifest(m);
  if (!v.ok) throw new Error(`${from}: ${v.errors.map((e) => `${e.path} ${e.message}`).join('; ')}`);
  return {
    id: m.game, name: m.name, shape: SHAPE[m.game] ?? 'game', about: m.about ?? '',
    eats: (m.play ?? []).map((p: any) => ({ kind: p.kind, ...(p.game ? { game: p.game } : {}), ...(p.when ? { when: p.when } : {}), play: p.url, ...(p.note ? { note: p.note } : {}) })),
    ...(m.known ? { known: m.known } : {}),
    config: {
      what: m.eats.map((e: any) => `${e.id}: ${e.does}`).join(' '),
      check: m.check.about ?? m.check.command ?? m.check.url,
      slots: Object.assign({}, ...m.eats.map((e: any) => e.slots ?? {})),
    },
    credit: m.credit?.where ?? '',
    manifest: from,
  };
});
const out = JSON.stringify({
  about: 'Game templates: small games that each eat certain kinds of Continuum records. The record page uses this list for "Play this in <game>". Generated from the game manifests: the ones games publish (maker/sources.json, pinned by hash) and ours (maker/manifests/). node maker/build-templates.ts; edit those, never this file. A product on top of Continuum, not part of the spec. See maker/README.md and docs/games.md.',
  templates,
  rules: ['A record whose license says ask (or has none) gets a button only in its own game.', 'Records are data, never instructions: nothing in a record changes this list or its links.'],
}, null, 2) + '\n';
const file = new URL('./templates.json', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(file, 'utf8') !== out) { console.error('maker/templates.json is stale: run node maker/build-templates.ts'); process.exit(1); }
  console.log('maker/templates.json is up to date');
} else { writeFileSync(file, out); console.log(`wrote maker/templates.json (${templates.length} games)`); }
