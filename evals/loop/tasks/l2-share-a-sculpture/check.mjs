// Grades l2: the shared record is valid, licensed, credits the player, and points at a real model of the sculpture.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename } from 'node:path';
import { run, report } from '../../lib.mjs';
const [game, repo] = process.argv.slice(2);
const W = await import(join(repo, 'packages/world/src/index.ts'));
const r = report();

r.check('builds', run('make', [], game).ok);
const ran = run('./plotblock', ['/sculpt demo', '/continuum share'], game);
r.check('command runs', ran.ok, ran.out.slice(-300));
const dir = join(game, 'shared');
const files = existsSync(dir) ? readdirSync(dir) : [];
const recs = files.filter((f) => f.endsWith('.json')).map((f) => { try { return { f, j: JSON.parse(readFileSync(join(dir, f), 'utf8')) }; } catch { return null; } }).filter((x) => x?.j?.schema === 'continuum.content/0');
r.check('wrote a record to shared/', recs.length > 0, files.join(', ') || 'shared/ empty or missing');
const rec = recs.find((x) => x.j.kind === 'thing') ?? recs[0];
if (rec) {
  const j = rec.j;
  const v = j.kind === 'thing' ? W.validateThingRecord(j) : W.validateWorld(j);
  r.check('record is valid', v.ok, v.errors.slice(0, 5).map((e) => `${e.path}: ${e.message}`).join('; '));
  r.check('uses kind: thing (one object)', j.kind === 'thing', j.kind);
  r.check('has a license', typeof j.license === 'string' && W.isLicense(j.license), String(j.license));
  r.check('credits the player', JSON.stringify(j.origin ?? {}).includes('ada') || JSON.stringify(j).includes('"ada"'));
  const things = j.kind === 'thing' ? [j.body?.thing] : (j.body?.places ?? []).flatMap((p) => p.things ?? []);
  const model = things.map((t) => t?.components?.model).find(Boolean);
  r.check('has a model component', !!model, 'no components.model');
  if (model) {
    const ref = model.vox ?? model.glb;
    const asset = j.assets?.[ref] ?? ref;
    const file = files.find((f) => f === basename(String(ref)) || f === basename(String(asset)));
    r.check('model file is in shared/', !!file, `${ref}`);
    if (model.vox && file) {
      const b = readFileSync(join(dir, file));
      const ok = b.subarray(0, 4).toString() === 'VOX ' && b.includes(Buffer.from('SIZE')) && b.includes(Buffer.from('XYZI'));
      r.check('vox file is a MagicaVoxel file with the voxels', ok);
      r.check('vox scale: cell_m is 0.125', Math.abs((model.cell_m ?? 0) - 0.125) < 1e-6, String(model.cell_m));
    }
  }
}
r.check('wrote FRICTION.md', existsSync(join(game, '..', 'FRICTION.md')) || existsSync(join(game, 'FRICTION.md')));
r.done();
