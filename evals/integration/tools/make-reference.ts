// Write evals/integration/reference/: the stored outputs of a made-up game that does T1–T4 right, so CI can prove
// the grader passes good work (run.py --reference) and fails an untouched game (run.py --empty). All content is ours (CC0).
//   node evals/integration/tools/make-reference.ts
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFeed } from '../../../packages/world/bin/write-feed.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'reference');
const FEED = join(HERE, '..', 'feed', 'records');
const sha = (b: Buffer | string) => 'sha256-' + createHash('sha256').update(b).digest('base64url');
const put = (p: string, v: unknown) => { mkdirSync(dirname(join(OUT, p)), { recursive: true }); writeFileSync(join(OUT, p), typeof v === 'string' ? v : JSON.stringify(v, null, 1) + '\n'); };
rmSync(OUT, { recursive: true, force: true });

// T1: manifest + example; the game's own check said ok (stored in live.json)
put('continuum.game.json', {
  manifest: 'continuum.game/0', game: 'reference-game', name: 'Reference Game', about: 'A made-up game for the integration eval\'s grader.',
  eats: [{ id: 'enemy', does: 'One enemy: name, picture, hp, speed, one trait.', from: ['like:creature'],
    schema: { type: 'object', required: ['name', 'hp', 'speed'], additionalProperties: false, properties: {
      name: { type: 'string', minLength: 1, maxLength: 40 }, art: { type: 'string' }, hp: { type: 'integer', minimum: 1, maximum: 40 },
      speed: { type: 'number', minimum: 0, maximum: 10 }, trait: { enum: ['flies', 'armored', 'leaps'] }, credit: { type: 'string' } } } }],
  behaviors: [
    { id: 'trait:flies', does: 'ignores floor hazards', for: ['enemy'], suits: ['fly'] },
    { id: 'trait:armored', does: 'takes 1 less damage per hit', for: ['enemy'], suits: ['armored'] },
    { id: 'trait:leaps', does: 'jumps at the player', for: ['enemy'], suits: ['leap'] },
  ],
  check: { command: 'node check.mjs {file}', targets: { win_rate: [0.3, 0.7] } },
  credit: { where: 'The credits screen lists each enemy\'s maker.' },
});
put('continuum-example.json', { name: 'Training Dummy', hp: 5, speed: 0 });
put('continuum-config.json', [{ name: 'Cave Bat', hp: 6, speed: 8, trait: 'flies' }, { name: 'Bog Toad', hp: 10, speed: 4, trait: 'leaps' }][0]);

// T2: two creatures added (the Lantern Moth refused: no license), pinned and credited
const credits: any[] = [];
let md = '# Credits\n\n';
for (const id of ['cave-bat', 'bog-toad']) {
  const bytes = readFileSync(join(FEED, `${id}.json`));
  const rec = JSON.parse(bytes.toString('utf8'));
  const ref = `file:feed/records/${id}.json`;
  put(`continuum/continuum-examples-${id}/continuum-examples-${id}.continuum.json`, { continuum_add: 1, ref, hash: sha(bytes), name: rec.name, kind: 'thing', author: rec.origin.author, license: rec.license, reuse: 'free', role: 'foe', role_from: 'you' });
  credits.push({ ref, hash: sha(bytes), name: rec.name, author: rec.origin.author, game: rec.game, license: rec.license, reuse: 'free', added: '2026-12-11T00:00:00Z' });
  md += `- "${rec.name}" by ${rec.origin.author} (${rec.game}), ${rec.license}: ${ref}\n`;
}
put('continuum-credits.json', { credits });
put('CREDITS.md', md);

// T3: the game's own enemy as a record, with a feed
const hero = { schema: 'continuum.content/0', game: 'reference-game', kind: 'thing', id: 'mud-crab', name: 'Mud Crab',
  origin: { author: 'continuum-evals', parent: null, game: 'reference-game' }, published: '2026-12-11T00:00:00Z', license: 'CC0-1.0',
  body: { vocab: 'continuum.vocab/0', rating: 'everyone', thing: { id: 'mud-crab', is: 'creature', name: 'Mud Crab', description: 'A small armored crab that scuttles sideways along the shore.' } } };
put('continuum-out/enemies/mud-crab.json', hero);
writeFeed(join(OUT, 'continuum-out'), { publisher: 'continuum-evals', game: 'reference-game' });

// T4: a one-room Pixel Hop world using it, credit kept
put('t4/world.json', { schema: 'continuum.content/0', game: 'continuum-examples', kind: 'world', id: 'crab-shore', name: 'Crab Shore',
  origin: { author: 'continuum-evals', parent: null, game: 'continuum-examples', credit: [{ name: 'continuum-evals', role: 'Mud Crab (reference-game, CC0-1.0)' }] },
  published: '2026-12-11T00:00:00Z', license: 'CC0-1.0',
  body: { world: 'continuum.world/0', vocab: 'continuum.vocab/0', description: 'A strip of beach.', rating: 'everyone', start: 'shore',
    places: [{ id: 'shore', name: 'The shore', like: 'shore', description: 'Wet sand and a few rocks.', size: 'small',
      things: [{ id: 'crab', is: 'creature', name: 'Mud Crab', description: 'A small armored crab that scuttles sideways along the shore.' }] }],
    doors: [{ id: 'arrival', place: 'shore', at: { x: 0.5, y: 0.9 }, description: 'Where visitors arrive.' }] } });

// what the live run stored: the game's own check (ok) and the build (no new script errors)
put('live.json', { t1_check: { ok: true, problems: [], metrics: { win_rate: 0 } }, t2_check: { ok: true, problems: [], metrics: { win_rate: 0.5 } }, build: { count: 0, sample: [] }, baseline: { import_errors: 0 } });
console.log('wrote', OUT);
