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
