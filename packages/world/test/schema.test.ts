// The JSON Schema and the validator must agree on structure. The validator adds graph checks
// (exits point at real places, tables exist, "like" required for non-core words) the schema can't express.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { load, list } from './helpers.ts';

const ajv = new (Ajv2020 as any)({ allErrors: true, strict: false });
(addFormats as any)(ajv);
const check = ajv.compile(load('schema/world.schema.json'));

const GRAPH_ONLY = new Set(['exit-to-nowhere', 'unknown-table', 'door-in-missing-place', 'extension-without-like', 'like-unknown-word', 'component-too-big']);

for (const f of ['fixtures/pond.world.json', 'fixtures/savanna.world.json', ...list('fixtures/valid')]) {
  test(`schema accepts ${f}`, () => assert.equal(check(load(f)), true, JSON.stringify(check.errors)));
}

for (const f of list('fixtures/invalid')) {
  const name = f.split('/').pop()!.replace('.world.json', '');
  test(`schema ${GRAPH_ONLY.has(name) ? 'accepts (graph check only)' : 'rejects'} ${f}`, () => {
    assert.equal(check(load(f)), GRAPH_ONLY.has(name));
  });
}
