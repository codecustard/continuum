// The hub's filter for live outside text (site/hub/src/outside-words.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanItem } from './src/outside-words.js';
const src = { id: 'x', link: 'https://example.org', item_link: 'https://example.org/i', live: { image_host: 'pics.example.org' } };
const ok = { id: 1, name: 'Empty Vial', what: 'Common item', image: 'https://pics.example.org/a.png' };
test('keeps name, description, picture from the source host, link back', () => {
  assert.deepEqual(cleanItem(ok, src), { id: 1, name: 'Empty Vial', what: 'Common item', image: 'https://pics.example.org/a.png', link: 'https://example.org/i', source: 'x' });
});
test('drops an item whose name uses a banned word', () => {
  for (const name of ['Snatched Wallet', 'Fish Market', 'Mint condition', 'Rare NFT', 'Token of luck']) assert.equal(cleanItem({ ...ok, name }, src), null, name);
});
test('drops a description that uses a banned word, keeps the item', () => {
  assert.equal(cleanItem({ ...ok, what: 'Trade it for price' }, src).what, '');
});
test('drops a picture from any other host or over http', () => {
  assert.equal(cleanItem({ ...ok, image: 'https://evil.example.com/a.png' }, src).image, '');
  assert.equal(cleanItem({ ...ok, image: 'http://pics.example.org/a.png' }, src).image, '');
  assert.equal(cleanItem({ ...ok, image: 'javascript:alert(1)' }, src).image, '');
});
test('no name, no item', () => { assert.equal(cleanItem({ ...ok, name: '  ' }, src), null); });
