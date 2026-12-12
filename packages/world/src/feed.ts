// Feeds (catalog layer, not the record spec): one JSON file a publisher hosts anywhere (an https site,
// GitHub Pages or raw, or a Walrus blob) that lists their records. Registered once in catalog/feeds.json;
// the catalog then pulls it on a schedule. docs/catalog.md#get-listed.
//   { "feed": "continuum.feed/0", "publisher": "Tonto (Hiili)", "game": "hiili",
//     "records": [ { "url": "mob-addax/record.json", "hash": "sha256-…" }, { "walrus": "<blobId>" }, { "ref": "sui:0x…" } ] }
// `url` may be relative to the feed (records next to it) or https. `hash`: sha256 of the record's exact bytes,
// base64url. Required on every `url` entry (what is behind a URL can change; the hash pins the version listed);
// optional on walrus/sui entries, whose bytes can't change. Writing one: packages/world/bin/write-feed.ts.

export const FEED_SCHEMA = 'continuum.feed/0';
export const FEED_LIMITS = { records: 500, feedBytes: 1024 * 1024, publisher: 120 };
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const BLOB = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^sha256-[A-Za-z0-9_-]{43}$/;
const REF = /^(walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/;
/**
 * The characters a ref or URL from a catalog, a feed or a tool may use (content.md#refs-and-urls): letters, digits
 * and - . _ ~ : / #. No spaces, quotes, $, %, ?, &, ;, | or backticks, so a ref can never become a shell command.
 */
export const SAFE_REF = /^[A-Za-z0-9._~:/#-]{1,2048}$/;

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
      if (!SAFE_REF.test(e.url)) return skipped.push({ entry: i, why: 'url has characters refs may not use (content.md#refs-and-urls)' });
      let u: URL;
      try { u = new URL(e.url, feedUrl); } catch { return skipped.push({ entry: i, why: 'not a URL' }); }
      const local = u.protocol === 'file:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname));
      if (u.protocol !== 'https:' && !(local && opts.allowLocal)) return skipped.push({ entry: i, why: 'url must be https' });
      if (u.username || u.password) return skipped.push({ entry: i, why: 'no credentials in URLs' });
      if (u.protocol !== 'file:' && !SAFE_REF.test(u.href)) return skipped.push({ entry: i, why: 'url has characters refs may not use (content.md#refs-and-urls)' });
      if (e.hash === undefined) return skipped.push({ entry: i, why: 'a url entry needs its hash (sha256 of the record\'s bytes; write-feed adds it)' });
      s = { source: u.href, url: u.href };
    }
    if (seen.has(s.source)) return skipped.push({ entry: i, why: 'listed twice' });
    seen.add(s.source);
    if (e.hash) s.hash = e.hash;
    sources.push(s);
  });
  return { ok: true, errors, sources, skipped };
}

export interface FeedRegistration { id: string; url: string; publisher: string; game: string }
/** catalog/publishers.json: who we know publishes for each game. */
export interface Publishers { games: Record<string, { publisher: string; sui?: string[]; authors?: string[] }> }
/**
 * A line of catalog/feeds.json: is it well formed? (Its URL uses only safe characters, docs/catalog.md#get-listed.)
 * With `publishers`, the feed must also name a game listed there, with that game's publisher: one publisher list,
 * so a feed can't carry a name publishers.json doesn't know.
 */
export function checkRegistration(reg: any, publishers?: Publishers): string[] {
  const errors: string[] = [];
  if (typeof reg?.id !== 'string' || !SLUG.test(reg.id)) errors.push('id must be a slug');
  if (typeof reg?.game !== 'string' || !SLUG.test(reg.game)) errors.push('game must be a slug');
  if (typeof reg?.publisher !== 'string' || !reg.publisher || reg.publisher.length > FEED_LIMITS.publisher) errors.push('publisher must be a name (1-120 characters)');
  if (typeof reg?.url !== 'string' || !SAFE_REF.test(reg.url) || !(/^https:\/\//.test(reg.url) || /^walrus:[A-Za-z0-9_-]{43}$/.test(reg.url))) errors.push('url must be https:// or walrus:<blob>, using only safe characters (content.md#refs-and-urls)');
  if (publishers && !errors.length) errors.push(...checkPublisher(reg, publishers));
  return errors;
}
/** The publisher half of checkRegistration: the feed's game is in publishers.json, with this publisher. */
export function checkPublisher(reg: { game?: unknown; publisher?: unknown }, publishers: Publishers): string[] {
  const games = publishers?.games ?? {};
  const known = typeof reg?.game === 'string' && Object.hasOwn(games, reg.game) ? games[reg.game] : undefined;
  if (!known) return [`game "${String(reg?.game)}" isn't in catalog/publishers.json: add it there first (docs/catalog.md#publishers)`];
  if (known.publisher !== reg.publisher) return [`publisher "${String(reg.publisher)}" isn't the one catalog/publishers.json lists for "${reg.game}" ("${known.publisher}")`];
  return [];
}
