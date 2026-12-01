import vocab0 from '../vocab/continuum.vocab.0.json' with { type: 'json' };

export const VOCAB = vocab0;
export const VOCAB_VERSION = vocab0.vocab;

const NOUNS = new Set<string>([...vocab0.structural, ...vocab0.nouns]);
const VERBS = new Set<string>(vocab0.verbs);
const COMPONENTS = new Set<string>(vocab0.components);

export const WORD_RE = /^([a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9-]{0,63}$/;

export type WordKind = 'core' | 'extension' | 'unknown-core' | 'malformed';

/** Classify a noun. Unknown words are never an error: 'unknown-core' means "bare word not in the version we know". */
export function nounKind(word: string): WordKind {
  if (typeof word !== 'string' || !WORD_RE.test(word)) return 'malformed';
  if (word.includes('/')) return 'extension';
  return NOUNS.has(word) ? 'core' : 'unknown-core';
}

export function verbKind(word: string): WordKind {
  if (typeof word !== 'string' || !WORD_RE.test(word)) return 'malformed';
  if (word.includes('/')) return 'extension';
  return VERBS.has(word) ? 'core' : 'unknown-core';
}

export function isCoreNoun(word: string): boolean {
  return nounKind(word) === 'core';
}

export function isCoreVerb(word: string): boolean {
  return verbKind(word) === 'core';
}

/** Classify a component name: shared (bare, in the vocabulary) or a game's own (namespace/name). */
export function componentKind(word: string): WordKind {
  if (typeof word !== 'string' || !WORD_RE.test(word)) return 'malformed';
  if (word.includes('/')) return 'extension';
  return COMPONENTS.has(word) ? 'core' : 'unknown-core';
}
