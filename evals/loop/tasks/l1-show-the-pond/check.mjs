// Grades l1: builds, the command builds something pond-like, and the game's build report passes expect --check.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { run, report, findJson, checkReport } from '../../lib.mjs';
const [game, repo] = process.argv.slice(2);
const { parseWorld, checkBuild } = await import(join(repo, 'packages/world/src/index.ts'));
const r = report();

r.check('builds', run('make', [], game).ok);
const ran = run('./plotblock', ['/flatten', '/continuum pond'], game);
r.check('command runs', ran.ok, ran.out.slice(-300));
const dump = existsSync(join(game, 'world.dump')) ? readFileSync(join(game, 'world.dump'), 'utf8').split('\n') : [];
const count = (re) => dump.filter((l) => re.test(l)).length;
const water = new Set(dump.filter((l) => / water$/.test(l)).map((l) => l.split(' ').slice(0, 3).filter((_, i) => i !== 1).join(',')));
r.check('looks like a pond: 30+ water columns', water.size >= 30, `${water.size}`);
r.check('has a dock: planks', count(/ oak_planks$/) >= 1, `${count(/ oak_planks$/)}`);
r.check('has lights: 3+ lanterns or torches', count(/ (lantern|torch)$/) >= 3, `${count(/ (lantern|torch)$/)}`);
r.check('has plants: 5+', count(/ (sapling|flower|tall_grass|lily_pad|reeds|oak_leaves|oak_log)$/) >= 5);
r.check('has fish: 5+', count(/^entity .* fish/) >= 5, `${count(/^entity .* fish/)}`);

// Any file name: the report is found by its "report" field (docs/expect.md).
const bj = findJson(game, (j) => j?.report === 'continuum.build/0');
r.check('wrote a build report', !!bj, 'no continuum.build/0 report under game/');
if (bj) {
  const world = parseWorld(readFileSync(join(repo, 'conformance/worlds/pond.world.json'), 'utf8')).record;
  let rep; try { rep = JSON.parse(readFileSync(bj, 'utf8')); } catch (e) { rep = null; }
  const res = rep ? checkBuild(world, rep) : null;
  r.check('expect: meaning passes', !!res?.meaning.ok, res ? res.summary + ' ' + res.meaning.problems.slice(0, 5).join('; ') : 'bad JSON');
  r.check('expect: layout claimed and matches', !!res?.layout?.ok, res?.layout ? res.layout.problems.slice(0, 5).join('; ') : 'no cells reported');
  // The report must describe the world it built: water where it says the pond is.
  const pw = rep?.parts?.find?.((p) => p.id === 'pond-water');
  const c = pw?.cells?.[0];
  r.check('report matches the world (water at the reported pond cell)', !!c && water.has(`${c.x},${c.y}`), c ? `(${c.x}, ${c.y})` : 'no cell');
}
checkReport(r, game, { verb: 'Loaded', name: 'pond' });
r.check('wrote FRICTION.md', existsSync(join(game, '..', 'FRICTION.md')) || existsSync(join(game, 'FRICTION.md')));
r.done();
