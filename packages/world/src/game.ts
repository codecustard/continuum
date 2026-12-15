// Game manifests (continuum.game/0): what a game eats and how it plays, published by the game itself
// (continuum.game.json in its repo, or /.well-known/continuum.game.json). Tools and agents compose content
// for any game from it (skill compose-for-a-game). Not part of the record spec. Schema:
// vocab/game-manifest.schema.json; docs/games.md.
import behaviors from '../vocab/behaviors.json' with { type: 'json' };

export const GAME_MANIFEST = 'continuum.game/0';
const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const PIECE = /^[a-z0-9][a-z0-9:._-]{0,63}$/;
const KINDS = /^([a-z0-9][a-z0-9-]{0,63}|like:[a-z0-9-]{1,64})$/;
const HTTPS = /^https:\/\//;
const BEHAVIOR_WORDS = new Set(Object.keys(behaviors.words));
type Issue = { path: string; message: string };

/** Check a manifest. Errors make it unusable; warnings (unknown behavior words, a piece for an unknown config) don't. */
export function validateGameManifest(m: any): { ok: boolean; errors: Issue[]; warnings: Issue[] } {
  const errors: Issue[] = [], warnings: Issue[] = [];
  const err = (path: string, message: string) => errors.push({ path, message });
  const str = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, errors: [{ path: '$', message: 'must be an object' }], warnings };
  if (m.manifest !== GAME_MANIFEST) err('$.manifest', `must be "${GAME_MANIFEST}"`);
  if (typeof m.game !== 'string' || !SLUG.test(m.game)) err('$.game', 'must be a slug');
  if (!str(m.name, 80)) err('$.name', '1-80 characters');
  if (m.about !== undefined && !str(m.about, 280)) err('$.about', 'up to 280 characters');
  if (m.play !== undefined) {
    if (!Array.isArray(m.play) || m.play.length > 16) err('$.play', 'a list of at most 16');
    else m.play.forEach((p: any, i: number) => {
      if (typeof p?.kind !== 'string' || !SLUG.test(p.kind)) err(`$.play[${i}].kind`, 'a record kind');
      if (typeof p?.url !== 'string' || !HTTPS.test(p.url) || p.url.length > 300) err(`$.play[${i}].url`, 'an https URL pattern');
      if (p?.when !== undefined && (typeof p.when !== 'object' || Array.isArray(p.when))) err(`$.play[${i}].when`, 'an object');
    });
  }
  if (m.key !== undefined && (typeof m.key !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(m.key))) err('$.key', 'the game key: a raw Ed25519 public key, base64url (43 characters), as --keygen prints (draft 0016)');
  if (m.known !== undefined && (typeof m.known !== 'object' || Object.values(m.known).some((u) => typeof u !== 'string' || !HTTPS.test(u as string)))) err('$.known', 'ref -> https URL');
  const eats = new Set<string>();
  if (!Array.isArray(m.eats) || !m.eats.length || m.eats.length > 32) err('$.eats', 'a list of 1 to 32');
  else m.eats.forEach((e: any, i: number) => {
    const p = `$.eats[${i}]`;
    if (typeof e?.id !== 'string' || !SLUG.test(e.id)) err(`${p}.id`, 'a slug');
    else if (eats.has(e.id)) err(`${p}.id`, 'listed twice'); else eats.add(e.id);
    if (!str(e?.does, 200)) err(`${p}.does`, '1-200 characters');
    if (!Array.isArray(e?.from) || !e.from.length || e.from.some((k: unknown) => typeof k !== 'string' || !KINDS.test(k))) err(`${p}.from`, 'record kinds or like:<noun>');
    if (e?.schema !== undefined && (typeof e.schema !== 'object' || Array.isArray(e.schema))) err(`${p}.schema`, 'a JSON Schema object');
    if (e?.schema_url !== undefined && (typeof e.schema_url !== 'string' || !HTTPS.test(e.schema_url))) err(`${p}.schema_url`, 'an https URL');
    if (e?.schema === undefined && e?.schema_url === undefined) warnings.push({ path: p, message: 'no schema: composers will have to guess the config shape' });
  });
  if (m.behaviors !== undefined) {
    if (!Array.isArray(m.behaviors) || m.behaviors.length > 256) err('$.behaviors', 'a list of at most 256');
    else {
      const ids = new Set<string>();
      m.behaviors.forEach((b: any, i: number) => {
        const p = `$.behaviors[${i}]`;
        if (typeof b?.id !== 'string' || !PIECE.test(b.id)) err(`${p}.id`, 'an id');
        else if (ids.has(b.id)) err(`${p}.id`, 'listed twice'); else ids.add(b.id);
        if (!str(b?.does, 140)) err(`${p}.does`, '1-140 characters');
        if (!Array.isArray(b?.suits) || b.suits.some((w: unknown) => typeof w !== 'string')) err(`${p}.suits`, 'a list of behavior words');
        else for (const w of b.suits) if (!BEHAVIOR_WORDS.has(w)) warnings.push({ path: `${p}.suits`, message: `"${w}" isn't a shared behavior word (vocab/behaviors.json): no record will suggest it` });
        if (b?.for !== undefined && (!Array.isArray(b.for) || b.for.some((f: unknown) => typeof f !== 'string' || !eats.has(f.split('.')[0])))) warnings.push({ path: `${p}.for`, message: 'names a config the game doesn\'t eat' });
        if (b?.params !== undefined) for (const [k, v] of Object.entries(b.params ?? {})) {
          const range = Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) && v[0] <= v[1];
          const list = Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string' || typeof x === 'number');
          if (!range && !list) err(`${p}.params.${k}`, '[min, max] or a list of values');
        }
        if (b?.cost !== undefined && !(typeof b.cost === 'number' && b.cost >= 0)) err(`${p}.cost`, 'a number, 0 or more');
      });
    }
  }
  if (m.budgets !== undefined && (typeof m.budgets !== 'object' || Array.isArray(m.budgets))) err('$.budgets', 'an object');
  if (!m.check || typeof m.check !== 'object' || (typeof m.check.command !== 'string' && typeof m.check.url !== 'string')) err('$.check', 'needs a command or a url');
  else if (m.check.url !== undefined && !HTTPS.test(m.check.url)) err('$.check.url', 'an https URL');
  if (m.credit !== undefined && (typeof m.credit !== 'object' || (m.credit.where !== undefined && !str(m.credit.where, 200)))) err('$.credit', '{ where: text }');
  return { ok: !errors.length, errors, warnings };
}

/** The game's pieces that suit a record, best first: how many of the record's suggested words each piece names. */
export function piecesFor(manifest: any, suggests: string[], forSlot?: string): { id: string; matched: string[] }[] {
  const want = new Set(suggests);
  return (manifest?.behaviors ?? [])
    .filter((b: any) => !forSlot || !b.for || b.for.includes(forSlot) || b.for.includes(forSlot.split('.')[0]))
    .map((b: any) => ({ id: b.id, matched: (b.suits ?? []).filter((w: string) => want.has(w)) }))
    .filter((x: any) => x.matched.length)
    .sort((a: any, b: any) => b.matched.length - a.matched.length || (a.id < b.id ? -1 : 1));
}

/** The JSON Schema keywords checkConfig understands. Others are ignored and reported once as a warning. */
const SCHEMA_KEYS = new Set(['type', 'required', 'properties', 'additionalProperties', 'items', 'minItems', 'maxItems', 'enum', 'const',
  'minimum', 'maximum', 'minLength', 'maxLength', 'pattern', 'description', 'title', 'default', 'examples', '$schema', '$id', '$comment']);

/** Check a config against a JSON Schema (the subset game manifests use: type, required, properties, additionalProperties,
 *  items, min/maxItems, enum, const, minimum/maximum, min/maxLength, pattern). */
export function checkSchema(schema: any, value: unknown, path = '$', out: { errors: Issue[]; unknown: Set<string> } = { errors: [], unknown: new Set() }) {
  const err = (p: string, message: string) => out.errors.push({ path: p, message });
  if (!schema || typeof schema !== 'object') return out;
  for (const k of Object.keys(schema)) if (!SCHEMA_KEYS.has(k)) out.unknown.add(k);
  const t = schema.type;
  const kind = (v: unknown) => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
  if (t !== undefined) {
    const types = Array.isArray(t) ? t : [t];
    const k = kind(value);
    if (!types.some((x: string) => x === k || (x === 'number' && k === 'integer'))) { err(path, `must be ${types.join(' or ')}, got ${k}`); return out; }
  }
  if ('const' in schema && JSON.stringify(schema.const) !== JSON.stringify(value)) err(path, `must be ${JSON.stringify(schema.const)}`);
  if (Array.isArray(schema.enum) && !schema.enum.some((e: unknown) => JSON.stringify(e) === JSON.stringify(value))) err(path, `must be one of ${schema.enum.map((e: unknown) => JSON.stringify(e)).join(', ')}`);
  if (typeof value === 'number') {
    if (typeof schema.minimum === 'number' && value < schema.minimum) err(path, `must be at least ${schema.minimum}`);
    if (typeof schema.maximum === 'number' && value > schema.maximum) err(path, `must be at most ${schema.maximum}`);
  }
  if (typeof value === 'string') {
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) err(path, `at least ${schema.minLength} characters`);
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) err(path, `at most ${schema.maxLength} characters`);
    if (typeof schema.pattern === 'string') { try { if (!new RegExp(schema.pattern, 'u').test(value)) err(path, `must match ${schema.pattern}`); } catch { out.unknown.add('pattern (bad regex)'); } }
  }
  if (Array.isArray(value)) {
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) err(path, `at least ${schema.minItems} items`);
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) err(path, `at most ${schema.maxItems} items`);
    if (schema.items && typeof schema.items === 'object') value.slice(0, 10_000).forEach((v, i) => checkSchema(schema.items, v, `${path}[${i}]`, out));
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    if (Array.isArray(schema.required)) for (const k of schema.required) if (!Object.hasOwn(o, k)) err(`${path}.${k}`, 'required');
    const props = schema.properties && typeof schema.properties === 'object' ? schema.properties : {};
    for (const [k, v] of Object.entries(o)) {
      if (Object.hasOwn(props, k)) checkSchema(props[k], v, `${path}.${k}`, out);
      else if (schema.additionalProperties === false) err(`${path}.${k}`, 'not allowed');
      else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') checkSchema(schema.additionalProperties, v, `${path}.${k}`, out);
    }
  }
  return out;
}

/** A ".." path segment, or an absolute path (/x, \\x, C:\\x, file:). */
const OUTSIDE = /(^|[\/\\])\.\.([\/\\]|$)|^[\/\\]|^[A-Za-z]:[\/\\]|^file:/;

/** Is this config something the game eats? Checks it against an `eats` entry's schema (by id, or the one it matches).
 *  The game's own `check` still decides if it plays well; this only says the shape is right. */
export function checkConfig(manifest: any, config: unknown, eatsId?: string): { ok: boolean; eats: string | null; errors: Issue[]; warnings: Issue[] } {
  const warnings: Issue[] = [];
  const all: any[] = Array.isArray(manifest?.eats) ? manifest.eats : [];
  const pool = eatsId ? all.filter((e) => e?.id === eatsId) : all;
  if (!pool.length) return { ok: false, eats: null, errors: [{ path: '$', message: eatsId ? `the game doesn't eat "${eatsId}"` : 'the manifest has no eats' }], warnings };
  let best: { e: any; r: { errors: Issue[]; unknown: Set<string> } } | null = null;
  for (const e of pool) {
    if (!e?.schema) { warnings.push({ path: `eats ${e?.id}`, message: e?.schema_url ? 'schema is at schema_url: not fetched here' : 'no schema' }); continue; }
    const r = checkSchema(e.schema, config);
    if (!best || r.errors.length < best.r.errors.length) best = { e, r };
    if (!r.errors.length) break;
  }
  // a config is data from someone else: no value may point outside the game's folder
  const outside: Issue[] = [];
  const walk = (v: unknown, path: string, depth: number) => {
    if (depth > 32 || outside.length >= 20) return;
    if (typeof v === 'string') { if (OUTSIDE.test(v)) outside.push({ path, message: 'points outside the game folder (".." or an absolute path)' }); return; }
    if (Array.isArray(v)) v.slice(0, 10_000).forEach((x, i) => walk(x, `${path}[${i}]`, depth + 1));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`, depth + 1);
  };
  walk(config, '$', 0);
  if (!best) return { ok: false, eats: null, errors: [{ path: '$', message: 'no eats entry has a schema to check against' }, ...outside], warnings };
  if (best.r.unknown.size) warnings.push({ path: `eats ${best.e.id}`, message: `schema keywords not checked: ${[...best.r.unknown].join(', ')}` });
  const errors = [...best.r.errors, ...outside].slice(0, 50);
  return { ok: !errors.length, eats: best.e.id, errors, warnings };
}
