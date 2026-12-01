// Pre-computes the 3D engine's translations of the pond (rules, offline) and saves them as
// translation records. Later players load these instead of re-interpreting.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isCoreNoun } from '@continuum/world';
import { ruleInterpreter, translateWorld } from '../src/interpret.js';

const pond = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/world/fixtures/pond.world.json', import.meta.url)), 'utf8'));
const { made } = await translateWorld(pond, { knows: isCoreNoun, interpreter: ruleInterpreter(), engine: 'portals-3d', author: '0xccgg' });
for (const r of made) r.published = '2026-12-01T08:00:00.000Z';
writeFileSync(fileURLToPath(new URL('../public/translations/portals-3d.the-pond.json', import.meta.url)), JSON.stringify(made, null, 2) + '\n');
for (const r of made) console.log(`${r.body.of.is} (${r.body.derive.thing}) -> ${r.body.piece}${r.body.tint ? ' ' + r.body.tint : ''}${r.body.float ? ' floating' : ''}  [${r.body.note}]`);
