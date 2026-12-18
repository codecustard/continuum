// Licenses on records (docs/content.md "license"). Optional envelope field: an SPDX license
// identifier (https://spdx.org/licenses/) or a LicenseRef-… for anything else.
// reuseOf() says what another game or agent may do without asking.

export const LICENSE_RE = /^(LicenseRef-[A-Za-z0-9.-]{1,64}|(?!LicenseRef-)[A-Za-z0-9][A-Za-z0-9.+-]{0,63})$/;

/**
 * - free:        reuse and remix, credit welcome (public domain dedications)
 * - credit:      reuse and remix, keep the credit (origin.parent does this)
 * - share-alike: reuse and remix with credit, and remixes carry the same license
 * - ask:         no reuse without asking the author: no license, a non-commercial or
 *                no-derivatives license, or one this list doesn't know
 */
export type Reuse = 'free' | 'credit' | 'share-alike' | 'ask';

const FREE = new Set(['CC0-1.0', 'Unlicense', '0BSD']);
const CREDIT = new Set(['CC-BY-4.0', 'CC-BY-3.0', 'CC-BY-2.5', 'CC-BY-2.0', 'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib']);
const SHARE_ALIKE = new Set(['CC-BY-SA-4.0', 'CC-BY-SA-3.0', 'CC-BY-SA-2.5', 'CC-BY-SA-2.0']);

export function isLicense(v: unknown): v is string {
  return typeof v === 'string' && LICENSE_RE.test(v);
}

/** What a reader may do with a record under `license` (undefined = no license given = ask). */
export function reuseOf(license: unknown): Reuse {
  if (!isLicense(license)) return 'ask';
  if (FREE.has(license)) return 'free';
  if (CREDIT.has(license)) return 'credit';
  if (SHARE_ALIKE.has(license)) return 'share-alike';
  return 'ask';
}

/** Plain words for a reuse level, for pages people read (the record page). The licence id itself belongs in developer details. */
export const REUSE_WORDS: Record<Reuse, string> = {
  free: 'free to reuse',
  credit: 'free to reuse, credit the maker',
  'share-alike': 'free to reuse, credit the maker and keep the same terms',
  ask: 'check the licence before reusing',
};
/** reuseOf() in plain words. */
export const reuseWords = (license: unknown): string => REUSE_WORDS[reuseOf(license)];
