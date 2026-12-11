// Feeds (catalog layer, not the record spec): one JSON file a publisher hosts anywhere (an https site,
// GitHub Pages or raw, or a Walrus blob) that lists their records. Registered once in catalog/feeds.json;
// the catalog then pulls it on a schedule. docs/catalog.md#get-listed.
//   { "feed": "continuum.feed/0", "publisher": "Tonto (Hiili)", "game": "hiili",
//     "records": [ { "url": "mob-addax/record.json", "hash": "sha256-…" }, { "walrus": "<blobId>" }, { "ref": "sui:0x…" } ] }
// `url` may be relative to the feed (records next to it) or https. `hash` (optional): sha256 of the record's exact
// bytes, base64url, so a reader can tell when a record behind a URL changed. Writing one: packages/world/bin/write-feed.ts.

export const FEED_SCHEMA = 'continuum.feed/0';
export const FEED_LIMITS = { records: 500, feedBytes: 1024 * 1024, publisher: 120 };
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BLOB = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^sha256-[A-Za-z0-9_-]{43}$/;
const REF = /^(walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/;

export interface FeedEntry { url?: string; walrus?: string; ref?: string; hash?: string }
export interface Feed { feed: string; publisher: string; game: string; records: FeedEntry[] }
/** Where one entry's record is: an absolute https (or, for local tests, file: / http://localhost) URL, or a walrus:/sui: ref. */
export interface FeedSource { source: string; url?: string; ref?: string; hash?: string }

/** Check a feed and resolve its entries against the feed's own URL. Bad entries are listed, not fatal. */
export function checkFeed(feed: any, feedUrl: string, opts: { allowLocal?: boolean } = {}): { ok: boolean; errors: string[]; sources: FeedSource[]; skipped: { entry: number; why: string }[] } {
  const errors: string[] = [];
  if (feed?.feed !== FEED_SCHEMA) errors.push(`feed must be "${FEED_SCHEMA}"`);
  if (typeof feed?.publisher !== 'string' || !feed.publisher || feed.publisher.length > FEED_LIMITS.publisher) errors.push('publisher must be a name (1-120 characters)');
  if (typeof feed?.game !== 'string' || !SLUG.test(feed.game)) errors.push('game must be a slug');
  if (!Array.isArray(feed?.records)) errors.push('records must be a list');
  else if (feed.records.length > FEED_LIMITS.records) errors.push(`more than ${FEED_LIMITS.records} records`);
  const sources: FeedSource[] = [];
  const skipped: { entry: number; why: string }[] = [];
  if (errors.length) return { ok: false, errors, sources, skipped };
  const seen = new Set<string>();
  feed.records.forEach((e: any, i: number) => {
    const keys = ['url', 'walrus', 'ref'].filter((k) => typeof e?.[k] === 'string');
    if (keys.length !== 1) return skipped.push({ entry: i, why: 'needs exactly one of url, walrus, ref' });
    if (e.hash !== undefined && (typeof e.hash !== 'string' || !HASH.test(e.hash))) return skipped.push({ entry: i, why: 'hash must be sha256-<base64url>' });
    let s: FeedSource;
    if (keys[0] === 'walrus') {
      if (!BLOB.test(e.walrus)) return skipped.push({ entry: i, why: 'not a Walrus blob id' });
      s = { source: `walrus:${e.walrus}`, ref: `walrus:${e.walrus}` };
    } else if (keys[0] === 'ref') {
      if (!REF.test(e.ref)) return skipped.push({ entry: i, why: 'ref must be walrus:<blob> or sui:0x…' });
      s = { source: e.ref, ref: e.ref };
    } else {
      let u: URL;
      try { u = new URL(e.url, feedUrl); } catch { return skipped.push({ entry: i, why: 'not a URL' }); }
      const local = u.protocol === 'file:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname));
      if (u.protocol !== 'https:' && !(local && opts.allowLocal)) return skipped.push({ entry: i, why: 'url must be https' });
      if (u.username || u.password) return skipped.push({ entry: i, why: 'no credentials in URLs' });
      s = { source: u.href, url: u.href };
    }
    if (seen.has(s.source)) return skipped.push({ entry: i, why: 'listed twice' });
    seen.add(s.source);
    if (e.hash) s.hash = e.hash;
    sources.push(s);
  });
  return { ok: true, errors, sources, skipped };
}
