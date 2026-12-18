import { test } from 'node:test';
import assert from 'node:assert/strict';
import { creditedName } from '../src/index.ts';

const parent = 'walrus:WDVKtfrM7nuUQyeaH6jbetdSNVmsTXvtZrKSLV3peJk';
const rec = { origin: { author: 'RosaBun', parent, credit: [{ name: 'Someone else', link: 'https://example.com' }, { name: 'Kevin Ngo', role: 'art and the original run', link: parent }] } };

test('creditedName: the credit entry linked to a ref names its maker', () => {
  assert.equal(creditedName(rec, parent), 'Kevin Ngo');
  assert.equal(creditedName(rec, 'walrus:other'), null);
  assert.equal(creditedName({ origin: {} }, parent), null);
  assert.equal(creditedName({ origin: { credit: [{ link: parent, name: '  ' }] } }, parent), null);
  assert.equal(creditedName(null, parent), null);
});
