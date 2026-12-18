// Outside items and cross-links (site/hub/src/outside-item.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanItem, related, kindOf, likeOf, closeness } from './src/outside-item.js';
const src = { id: 'x', link: 'https://example.org', item_link: 'https://example.org/i', live: { image_host: 'pics.example.org' } };
const ok = { id: 1, name: 'Empty Vial', what: 'Common item', image: 'https://pics.example.org/a.png' };
test('keeps name, description, picture from the source host, link back', () => {
  assert.deepEqual(cleanItem(ok, src), { id: 1, name: 'Empty Vial', what: 'Common item', image: 'https://pics.example.org/a.png', link: 'https://example.org/i', source: 'x' });
});
test('shows their names and descriptions as they are', () => {
  assert.equal(cleanItem({ ...ok, name: 'Snatched Wallet' }, src).name, 'Snatched Wallet');
  assert.equal(cleanItem({ ...ok, what: 'Fish Market stall' }, src).what, 'Fish Market stall');
});
test('drops a picture from any other host or over http', () => {
  assert.equal(cleanItem({ ...ok, image: 'https://evil.example.com/a.png' }, src).image, '');
  assert.equal(cleanItem({ ...ok, image: 'http://pics.example.org/a.png' }, src).image, '');
  assert.equal(cleanItem({ ...ok, image: 'javascript:alert(1)' }, src).image, '');
});
test('no name, no item', () => { assert.equal(cleanItem({ ...ok, name: '  ' }, src), null); });
test('related: every word of the shorter name is in the longer one', () => {
  assert.ok(related('Knight', "Knight's Torc"));
  assert.ok(related('Ninja', 'Ninja Hood'));
  assert.ok(related('Bomb', 'Big Iron Bomb'));
  assert.ok(related('Glider', 'Goblin Hang-glider'));
});
test('related: no partial words, no half matches, no blueprints, no tiny words', () => {
  assert.ok(!related('Tank', "O'Murphy's Tankard"));
  assert.ok(!related('Blood Hunter', "Hunter's Pack"));
  assert.ok(!related('Double Toads', "Marta's Double Bitters"));
  assert.ok(!related('Bomb', 'Schematic: Big Iron Bomb'));
  assert.ok(!related('Healer', "Healer's Manual: Level 2"));
  assert.ok(!related('Axe', 'Iron Axe'));
});
test('closeness: a match outside brackets comes first', () => {
  assert.ok(closeness('Ninja', 'Ninja Hood') < closeness('Ninja', 'Band of Accord (ninja purple kit)'));
});
test('kind: source kind, else the last word of the description', () => {
  assert.equal(kindOf({ what: 'Rare armour' }, src), 'armour');
  assert.equal(kindOf({ what: 'x' }, { ...src, kind: 'unit' }), 'unit');
  assert.equal(likeOf('unit'), 'npc'); assert.equal(likeOf('armour'), 'item');
});
