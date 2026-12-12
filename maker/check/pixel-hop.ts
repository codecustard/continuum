// Pixel Hop's check for a world config (its manifest's check.command): the world must validate, and every
// place should say what it is (meaning() not "unknown"), so the backdrop is right.
//   node maker/check/pixel-hop.ts <world.json>  ->  {ok, problems: [{path, why}], metrics}
import { readFileSync } from 'node:fs';
import { validateWorld, meaning } from '../../packages/world/src/index.ts';
const w = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const v = validateWorld(w);
const places = w?.body?.places ?? [];
const unknown = places.filter((p: any) => meaning(p, w).setting === 'unknown');
const problems = [...v.errors.map((e) => ({ path: e.path, why: e.message })), ...unknown.map((p: any) => ({ path: `$.body.places[${places.indexOf(p)}]`, why: `"${String(p.name).slice(0, 40)}": no setting in its words or like; add a like (0012)` }))];
console.log(JSON.stringify({ ok: v.ok && !unknown.length, problems, metrics: { places: places.length, things: places.reduce((n: number, p: any) => n + (p.things ?? []).length, 0), unknown_settings: unknown.length, warnings: v.warnings.length } }));
