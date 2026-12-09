// Grades l2: the shared record is valid, licensed, credits the player, and points at a real model of the sculpture.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { run, report, listJson, checkReport } from '../../lib.mjs';
const [game, repo] = process.argv.slice(2);
const W = await import(join(repo, 'packages/world/src/index.ts'));
const r = report();

r.check('builds', run('make', [], game).ok);
const ran = run('./plotblock', ['/sculpt demo', '/continuum share'], game);
r.check('command runs', ran.ok, ran.out.slice(-300));
const dir = join(game, 'shared');
// Any layout under shared/: records are found by their schema field.
const recs = existsSync(dir) ? listJson(dir, (j) => j?.schema === 'continuum.content/0') : [];
r.check('wrote a record to shared/', recs.length > 0, 'no continuum.content/0 record under shared/');
const rec = recs.find((x) => x.j.kind === 'thing') ?? recs[0];
if (rec) {
  const j = rec.j;
  const v = j.kind === 'thing' ? W.validateThingRecord(j) : W.validateWorld(j);
  r.check('record is valid', v.ok, v.errors.slice(0, 5).map((e) => `${e.path}: ${e.message}`).join('; '));
  r.check('uses kind: thing (one object)', j.kind === 'thing', j.kind);
  // No license is allowed (docs/content.md: absent = ask the author); a present one must be valid.
  r.check('license absent or valid', j.license === undefined || W.isLicense(j.license), String(j.license));
  // Authors may be pseudonymous handles (docs/content.md#origin): require one, not the raw name.
  r.check('credits an author', typeof j.origin?.author === 'string' && j.origin.author.length > 0);
  const things = j.kind === 'thing' ? [j.body?.thing] : (j.body?.places ?? []).flatMap((p) => p.things ?? []);
  const model = things.map((t) => t?.components?.model).find(Boolean);
  r.check('has a model component', !!model, 'no components.model');
  if (model) {
    const ref = model.vox ?? model.glb;
    const asset = j.assets?.[ref] ?? ref;
    const near = readdirSync(dirname(rec.p));
    const file = near.find((f) => f === basename(String(ref)) || f === basename(String(asset)));
    r.check('model file is next to the record', !!file, `${ref}`);
    if (model.vox && file) {
      const b = readFileSync(join(dirname(rec.p), file));
      const ok = b.subarray(0, 4).toString() === 'VOX ' && b.includes(Buffer.from('SIZE')) && b.includes(Buffer.from('XYZI'));
      r.check('vox file is a MagicaVoxel file with the voxels', ok);
      r.check('vox scale: cell_m is 0.125', Math.abs((model.cell_m ?? 0) - 0.125) < 1e-6, String(model.cell_m));
    }
  }
}
checkReport(r, game, { verb: 'Made', name: rec?.j?.name ?? rec?.j?.body?.thing?.name ?? 'sculpture' });
r.check('wrote FRICTION.md', existsSync(join(game, '..', 'FRICTION.md')) || existsSync(join(game, 'FRICTION.md')));
r.done();
