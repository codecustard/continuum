import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reuseWords, REUSE_WORDS } from '../src/index.ts';

// Plain words on the record page come from the same reading as reuseOf() (conformance section "license").
test('reuseWords: plain words for each reuse level, never a licence id', () => {
  assert.equal(reuseWords('CC0-1.0'), 'free to reuse');
  assert.equal(reuseWords('MIT'), 'free to reuse, credit the maker');
  assert.equal(reuseWords('CC-BY-SA-4.0'), 'free to reuse, credit the maker and keep the same terms');
  assert.equal(reuseWords('CC-BY-NC-4.0'), 'check the licence before reusing');
  assert.equal(reuseWords(undefined), 'check the licence before reusing');
  for (const w of Object.values(REUSE_WORDS)) assert.doesNotMatch(w, /CC|MIT|SPDX|-\d/);
});
