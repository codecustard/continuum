// Validator for world records (continuum.content/0, kind "world", continuum.world/0).
// Zero dependencies, runs in Node and browsers. Mirrors schema/world.schema.json and adds
// the graph checks a schema can't express. Unknown words are never errors (at most warnings).

import type { Issue, ValidationResult, WorldRecord } from './types.ts';
import { componentKind, isCorePlace, nounKind, verbKind } from './vocab.ts';
import { isLicense } from './license.ts';

// One caps table for every reader: docs/content.md#limits. Ports use the same numbers (conformance section `caps`).
export const LIMITS = {
  bytes: 512 * 1024,
  slug: 64,
  id: 128,
  author: 128,
  ref: 256,
  hintText: 200,
  palette: 16,
  assets: 64,
  assetName: 128,
  places: 256,
  thingsPerPlace: 256,
  exitsPerPlace: 32,
  doors: 64,
  entriesPerTable: 64,
  description: 2000,
  name: 120,
  components: 32,
  componentBytes: 4096,
};

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EXIT_TO = /^([a-z0-9][a-z0-9-]{0,63}:)?[a-z0-9][a-z0-9-]{0,63}$/;
const TAKEOUT_FROM = /^(table|thing):([a-z0-9][a-z0-9-]{0,63})$/;
export const WORLD_REF = /^([a-z0-9][a-z0-9-]{0,63}\/world:[a-z0-9][a-z0-9-]{0,127}|walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/;
const DIRS = new Set(['n', 'e', 's', 'w', 'up', 'down', 'in', 'out']);
const SIZES = new Set(['small', 'medium', 'large']);
const RATINGS = new Set(['everyone', 'teen', 'mature']);
const HEX = /^#[0-9a-fA-F]{6}$/;
// RFC 3339 date-time (docs/content.md#envelope): full date, time with seconds, and a zone
// assets: file names a body uses → where the file is (docs/content.md#assets)
const ASSET_NAME = /^(?!.*\.\.)[A-Za-z0-9._\/-]{1,128}$/;
// a blob id, an https URL, or (before upload) a local file name the publisher will replace
const ASSET_REF = /^((walrus:)?[A-Za-z0-9_-]{43}|https:\/\/\S{1,1024}|(?!.*\.\.)[A-Za-z0-9._\/-]{1,128})$/;
const RFC3339 = /^[0-9]{4}-[0-9]{2}-[0-9]{2}[Tt][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([Zz]|[+-][0-9]{2}:[0-9]{2})$/;

type Ctx = { errors: Issue[]; warnings: Issue[]; newerVocab?: boolean; assets?: Set<string> };

const isObj = (v: unknown): v is Record<string, any> => typeof v === 'object' && v !== null && !Array.isArray(v);

function err(c: Ctx, path: string, message: string) {
  c.errors.push({ path, message });
}
function warn(c: Ctx, path: string, message: string) {
  c.warnings.push({ path, message });
}

function str(c: Ctx, o: any, key: string, path: string, opts: { required?: boolean; max?: number; re?: RegExp } = {}) {
  const v = o?.[key];
  if (v === undefined) {
    if (opts.required) err(c, `${path}.${key}`, 'required');
    return undefined;
  }
  if (typeof v !== 'string' || v.length === 0) {
    err(c, `${path}.${key}`, 'must be a non-empty string');
    return undefined;
  }
  if (opts.max && v.length > opts.max) err(c, `${path}.${key}`, `longer than ${opts.max} characters`);
  if (opts.re && !opts.re.test(v)) err(c, `${path}.${key}`, `doesn't match ${opts.re}`);
  return v;
}

function description(c: Ctx, o: any, path: string) {
  return str(c, o, 'description', path, { required: true, max: LIMITS.description });
}

function pos(c: Ctx, v: any, path: string) {
  if (v === undefined) return;
  if (!isObj(v)) return err(c, path, 'must be an object {x, y}');
  for (const k of ['x', 'y', 'z']) {
    if (k === 'z' && v.z === undefined) continue;
    const n = v[k];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1) err(c, `${path}.${k}`, 'must be a number from 0 to 1');
  }
}

function hints(c: Ctx, v: any, path: string) {
  if (v === undefined) return;
  if (!isObj(v)) return err(c, path, 'must be an object');
  if (v.palette !== undefined) {
    if (!Array.isArray(v.palette) || v.palette.length > LIMITS.palette) err(c, `${path}.palette`, `must be a list of up to ${LIMITS.palette} colors`);
    else v.palette.forEach((p: any, i: number) => { if (typeof p !== 'string' || !HEX.test(p)) err(c, `${path}.palette[${i}]`, 'must be #rrggbb'); });
  }
  for (const k of ['mood', 'style']) if (v[k] !== undefined) str(c, v, k, path, { max: LIMITS.hintText });
  if (v.refs !== undefined && (!Array.isArray(v.refs) || v.refs.some((r: any) => typeof r !== 'string'))) err(c, `${path}.refs`, 'must be a list of strings');
}

function word(c: Ctx, v: any, path: string, kind: 'noun' | 'verb') {
  const k = kind === 'noun' ? nounKind(v) : verbKind(v);
  if (k === 'malformed') err(c, path, 'must be a word: "core" or "namespace/word" (a-z0-9-)');
  else if (k === 'unknown-core') warn(c, path, `"${v}" is not a core ${kind} in this vocabulary version (treated as unknown, not an error)`);
  return k;
}


// Components: data only, never behavior. Shared ones are bare words from the vocabulary;
// a game's own are namespaced. Engines read what they know and ignore the rest.
function components(c: Ctx, v: any, path: string) {
  if (v === undefined) return;
  if (!isObj(v)) return err(c, path, 'must be an object of component name -> data');
  const names = Object.keys(v);
  if (names.length > LIMITS.components) err(c, path, `more than ${LIMITS.components} components`);
  for (const name of names) {
    const p = `${path}["${name}"]`;
    const k = componentKind(name);
    if (k === 'malformed') { err(c, p, 'component name must be "shared" or "namespace/name" (a-z0-9-)'); continue; }
    if (k === 'unknown-core') {
      if (c.newerVocab) warn(c, p, `"${name}" is not a shared component in continuum.vocab/0 (treated as unknown, not an error)`);
      else err(c, p, `"${name}" is not a shared component; a game's own components must be namespaced, e.g. "mygame/${name}"`);
      continue;
    }
    const data = v[name];
    if (!isObj(data)) { err(c, p, 'must be an object (plain data)'); continue; }
    let bytes = 0;
    try { bytes = new TextEncoder().encode(JSON.stringify(data)).length; } catch { err(c, p, 'must be plain JSON data'); continue; }
    if (bytes > LIMITS.componentBytes) err(c, p, `component data is ${bytes} bytes, cap is ${LIMITS.componentBytes}`);
    if (k === 'core') {
      if (name === 'size' && (typeof data.value !== 'number' || !Number.isFinite(data.value) || typeof data.unit !== 'string' || !data.unit)) err(c, p, 'size must be {value: number, unit: string}');
      if (name === 'owner' && (typeof data.handle !== 'string' || !data.handle || data.handle.length > 128)) err(c, p, 'owner must be {handle: string}');
      if (name === 'model') modelComponent(c, data, p);
      if (name === 'picture') pictureComponent(c, data, p);
    }
  }
}

// model: the thing's own 3D model and/or voxels, as files in the record's `assets` (or walrus:/https: refs).
const MODEL_REF = /^(walrus:[A-Za-z0-9_-]{43}|https:\/\/\S{1,1024})$/;
function modelComponent(c: Ctx, d: any, p: string) {
  if (d.glb === undefined && d.vox === undefined) return err(c, p, 'model needs glb or vox (or both)');
  for (const f of ['glb', 'vox']) {
    if (d[f] === undefined) continue;
    if (typeof d[f] !== 'string' || !d[f] || d[f].length > 1024) { err(c, `${p}.${f}`, 'must be an asset name or a walrus:/https: reference'); continue; }
    if (!MODEL_REF.test(d[f]) && c.assets && !c.assets.has(d[f])) err(c, `${p}.${f}`, `"${d[f]}" is not in the record's assets`);
  }
  if (d.vox !== undefined && !(typeof d.cell_m === 'number' && d.cell_m > 0 && d.cell_m <= 10)) err(c, `${p}.cell_m`, 'required with vox: the size of one voxel in metres (0 < cell_m <= 10)');
  if (d.up !== undefined && d.up !== 'y' && d.up !== 'z') err(c, `${p}.up`, 'must be "y" or "z"');
}

// picture (draft 0009, not accepted): a 2D image of the thing (portrait, sprite, concept art), with alt text.
// A draft is never an error: problems are warnings, and a reader ignores a picture that has any.
function pictureComponent(c: Ctx, d: any, p: string) {
  if (typeof d.image !== 'string' || !d.image || d.image.length > 1024) warn(c, `${p}.image`, 'picture (draft 0009) ignored: image must be an asset name or a walrus:/https: reference (.png, .jpg or .webp)');
  else if (!MODEL_REF.test(d.image) && c.assets && !c.assets.has(d.image)) warn(c, `${p}.image`, `picture (draft 0009) ignored: "${d.image}" is not in the record's assets`);
  if (typeof d.alt !== 'string' || !d.alt.trim() || d.alt.length > 240) warn(c, `${p}.alt`, 'picture (draft 0009) ignored: alt must say what the picture shows (1 to 240 characters)');
}

// `is` (any word) and `like` (a core noun, required when `is` isn't one): shared by things and encounter creatures.
function isLike(c: Ctx, t: any, path: string) {
  const isKind = t.is === undefined ? (err(c, `${path}.is`, 'required'), 'malformed') : word(c, t.is, `${path}.is`, 'noun');
  if (t.like !== undefined) {
    const lk = word(c, t.like, `${path}.like`, 'noun');
    if (lk === 'extension' || (lk === 'unknown-core' && !c.newerVocab)) err(c, `${path}.like`, 'must be a core noun (it is the fallback for engines that don\'t know "is")');
  } else if (isKind === 'extension' || isKind === 'unknown-core') {
    err(c, `${path}.like`, `required when "is" (${t.is}) is not a core noun`);
  }
}

function thingBase(c: Ctx, t: any, path: string) {
  if (!isObj(t)) return err(c, path, 'must be an object');
  isLike(c, t, path);
  str(c, t, 'name', path, { max: LIMITS.name });
  description(c, t, path);
  if (t.verbs !== undefined) {
    if (!Array.isArray(t.verbs)) err(c, `${path}.verbs`, 'must be a list');
    else t.verbs.forEach((v: any, i: number) => word(c, v, `${path}.verbs[${i}]`, 'verb'));
  }
  hints(c, t.hints, `${path}.hints`);
  components(c, t.components, `${path}.components`);
}

/** Validate a thing (e.g. a take-out's thing) on its own: words, description, components. */
export function validateThing(input: unknown, path = '$'): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  thingBase(c, input, path);
  return { ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings };
}

/** 0011 (accepted Dec 12): `origin.credit`, a list of who or what to credit (shown, never proof). */
export const CREDIT_LIMITS = { entries: 16, name: 120, role: 40, link: 256 };
const CREDIT_LINK = /^(walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64}|https:\/\/\S+|[a-z0-9][a-z0-9-]{0,63}\/[a-z0-9][a-z0-9-]{0,63}:\S+)$/;
function creditList(c: Ctx, v: any) {
  if (!Array.isArray(v)) return err(c, '$.origin.credit', 'must be a list of {name, role?, link?, game?}');
  if (v.length > CREDIT_LIMITS.entries) err(c, '$.origin.credit', `more than ${CREDIT_LIMITS.entries} entries`);
  v.forEach((e, i) => {
    const p = `$.origin.credit[${i}]`;
    if (!isObj(e)) return err(c, p, 'must be an object {name, role?, link?, game?}');
    str(c, e, 'name', p, { required: true, max: CREDIT_LIMITS.name });
    str(c, e, 'role', p, { max: CREDIT_LIMITS.role });
    const link = str(c, e, 'link', p, { max: CREDIT_LIMITS.link });
    if (link && !CREDIT_LINK.test(link)) err(c, `${p}.link`, 'must be a record reference (walrus:, sui:, game/kind:id) or an https:// link');
    str(c, e, 'game', p, { re: SLUG });
  });
}

function envelope(c: Ctx, r: any, kind: string) {
  if (r.schema !== 'continuum.content/0') err(c, '$.schema', 'must be "continuum.content/0"');
  str(c, r, 'game', '$', { required: true, re: SLUG });
  if (r.kind !== kind) err(c, '$.kind', `must be "${kind}"`);
  str(c, r, 'id', '$', { required: true, max: LIMITS.id });
  str(c, r, 'name', '$', { required: true, max: LIMITS.name });
  str(c, r, 'published', '$', { required: true });
  if (r.license !== undefined && !isLicense(r.license)) err(c, '$.license', 'must be an SPDX license id (e.g. CC0-1.0, CC-BY-4.0) or LicenseRef-<name>');
  if (typeof r.published === 'string' && r.published && (!RFC3339.test(r.published) || Number.isNaN(Date.parse(r.published)))) err(c, '$.published', 'must be an RFC 3339 date-time, e.g. 2026-12-01T18:00:00Z');
  if (!isObj(r.origin)) err(c, '$.origin', 'required object {author, parent, game}');
  else {
    str(c, r.origin, 'author', '$.origin', { required: true, max: LIMITS.author });
    if (!('parent' in r.origin)) err(c, '$.origin.parent', 'required (string or null)');
    else if (r.origin.parent !== null && typeof r.origin.parent !== 'string') err(c, '$.origin.parent', 'must be a string or null');
    else if (typeof r.origin.parent === 'string' && (!r.origin.parent || r.origin.parent.length > LIMITS.ref)) err(c, '$.origin.parent', `must be a reference of 1 to ${LIMITS.ref} characters`);
    str(c, r.origin, 'game', '$.origin', { required: true, re: SLUG });
    // optional (draft 0011): people and sources to show as credit, beyond `author` and `parent`
    if (r.origin.credit !== undefined) creditList(c, r.origin.credit);
    // optional: the exact version this record replaces (docs/content.md#versions)
    if (r.origin.supersedes !== undefined) {
      if (typeof r.origin.supersedes !== 'string' || !r.origin.supersedes) err(c, '$.origin.supersedes', 'must be a reference string (the version this one replaces)');
      else if (r.origin.supersedes.length > LIMITS.ref) err(c, '$.origin.supersedes', `too long (max ${LIMITS.ref})`);
    }
  }

  if (r.assets !== undefined) {
    if (!isObj(r.assets) || Object.values(r.assets).some((v) => typeof v !== 'string')) err(c, '$.assets', 'must be an object of file name -> blob id or URL');
    else {
      c.assets = new Set(Object.keys(r.assets));
      if (c.assets.size > LIMITS.assets) err(c, '$.assets', `more than ${LIMITS.assets} files`);
      for (const [name, v] of Object.entries<string>(r.assets)) {
        if (!ASSET_NAME.test(name)) err(c, `$.assets["${name.slice(0, 40)}"]`, `file name must be 1 to ${LIMITS.assetName} characters of A-Za-z0-9._/- (no "..")`);
        else if (!ASSET_REF.test(v)) err(c, `$.assets["${name}"]`, 'must be a Walrus blob id (43 characters, optionally walrus:), an https:// URL, or before upload a local file name');
      }
    }
  }
}

/** Check only the envelope of any record (any kind, including a game's own): the part every reader needs. docs/content.md#envelope */
export function validateEnvelope(input: unknown): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  const done = (): ValidationResult => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });
  if (!isObj(input)) { err(c, '$', 'must be an object'); return done(); }
  const r = input as any;
  if (typeof r.kind !== 'string' || !SLUG.test(r.kind)) err(c, '$.kind', 'required: a-z0-9- (what it is, e.g. world, thing, run)');
  envelope(c, r, r.kind);
  if (r.body === undefined) err(c, '$.body', 'required');
  return done();
}

/** Encounter caps: separate from LIMITS (and the caps conformance section) while 0007 is a draft. */
export const ENCOUNTER_LIMITS = { waves: 64, creaturesPerWave: 32 };

/**
 * A record of kind "encounter" (draft proposal 0007): waves of creatures in order, in shared words, so any
 * game can play another game's encounter. A reader's minimum: spawn each wave's creatures (`like`, `count`)
 * in order; `boss: true` marks the ones to beat. Game-only data goes in namespaced `components`.
 */
export function validateEncounterRecord(input: unknown): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  const done = (): ValidationResult => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });
  if (!isObj(input)) { err(c, '$', 'must be an object'); return done(); }
  const r = input as any;
  envelope(c, r, 'encounter');
  const b = r.body;
  if (!isObj(b)) { err(c, '$.body', 'required object'); return done(); }
  if (typeof b.vocab !== 'string' || !/^continuum\.vocab\/[0-9]+$/.test(b.vocab)) err(c, '$.body.vocab', 'must be like "continuum.vocab/0"');
  else if (b.vocab !== 'continuum.vocab/0') (c.newerVocab = true), warn(c, '$.body.vocab', `written against ${b.vocab}; reading with continuum.vocab/0 (newer words are unknown words)`);
  if (!RATINGS.has(b.rating)) err(c, '$.body.rating', 'must be everyone, teen or mature');
  description(c, b, '$.body');
  components(c, b.components, '$.body.components');
  if (!Array.isArray(b.waves) || b.waves.length === 0) { err(c, '$.body.waves', 'required: a list of at least one wave, in order'); return done(); }
  if (b.waves.length > ENCOUNTER_LIMITS.waves) err(c, '$.body.waves', `more than ${ENCOUNTER_LIMITS.waves} waves`);
  b.waves.forEach((w: any, i: number) => {
    const p = `$.body.waves[${i}]`;
    if (!isObj(w)) return err(c, p, 'must be an object');
    str(c, w, 'name', p, { max: LIMITS.name });
    str(c, w, 'description', p, { max: LIMITS.description });
    if (!Array.isArray(w.creatures) || w.creatures.length === 0) return err(c, `${p}.creatures`, 'required: a list of at least one creature');
    if (w.creatures.length > ENCOUNTER_LIMITS.creaturesPerWave) err(c, `${p}.creatures`, `more than ${ENCOUNTER_LIMITS.creaturesPerWave} creatures`);
    w.creatures.forEach((t: any, j: number) => {
      const q = `${p}.creatures[${j}]`;
      if (!isObj(t)) return err(c, q, 'must be an object');
      isLike(c, t, q);
      str(c, t, 'name', q, { max: LIMITS.name });
      if (t.count !== undefined && (!Number.isInteger(t.count) || t.count < 1 || t.count > 1000)) err(c, `${q}.count`, 'must be an integer from 1 to 1000');
      if (t.boss !== undefined && typeof t.boss !== 'boolean') err(c, `${q}.boss`, 'must be true or false');
      components(c, t.components, `${q}.components`);
    });
  });
  return done();
}

/** A record of kind "thing": one object on its own (a sculpture, an item, a creature), for any game to show. docs/content.md#thing */
export function validateThingRecord(input: unknown): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  const done = (): ValidationResult => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });
  if (!isObj(input)) { err(c, '$', 'must be an object'); return done(); }
  const r = input as any;
  envelope(c, r, 'thing');
  const b = r.body;
  if (!isObj(b)) { err(c, '$.body', 'required object'); return done(); }
  if (typeof b.vocab !== 'string' || !/^continuum\.vocab\/[0-9]+$/.test(b.vocab)) err(c, '$.body.vocab', 'must be like "continuum.vocab/0"');
  else if (b.vocab !== 'continuum.vocab/0') (c.newerVocab = true), warn(c, '$.body.vocab', `written against ${b.vocab}; reading with continuum.vocab/0 (newer words are unknown words)`);
  if (!RATINGS.has(b.rating)) err(c, '$.body.rating', 'must be everyone, teen or mature');
  if (!isObj(b.thing)) err(c, '$.body.thing', 'required object (a thing, as in a world)');
  else {
    thingBase(c, b.thing, '$.body.thing');
    for (const k of ['at', 'table', 'count']) if (b.thing[k] !== undefined) err(c, `$.body.thing.${k}`, `not allowed on a thing record (it has no place)`);
  }
  return done();
}

export function validateWorld(input: unknown): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  const done = (): ValidationResult => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });

  if (!isObj(input)) {
    err(c, '$', 'must be an object');
    return done();
  }
  const r = input as any;

  envelope(c, r, 'world');

  // Body
  const b = r.body;
  if (!isObj(b)) {
    err(c, '$.body', 'required object');
    return done();
  }
  if (b.world !== 'continuum.world/0') err(c, '$.body.world', 'must be "continuum.world/0"');
  if (typeof b.vocab !== 'string' || !/^continuum\.vocab\/[0-9]+$/.test(b.vocab)) err(c, '$.body.vocab', 'must be like "continuum.vocab/0"');
  else if (b.vocab !== 'continuum.vocab/0') (c.newerVocab = true), warn(c, '$.body.vocab', `written against ${b.vocab}; reading with continuum.vocab/0 (newer words are unknown words)`);
  description(c, b, '$.body');
  if (!RATINGS.has(b.rating)) err(c, '$.body.rating', 'must be everyone, teen or mature');
  hints(c, b.hints, '$.body.hints');

  const placeIds = new Set<string>();
  const thingIds = new Set<string>();
  const usedTables: { table: string; path: string }[] = [];

  // Chunks first (exits may point into them)
  const chunkIds = new Set<string>();
  if (b.chunks !== undefined) {
    if (!Array.isArray(b.chunks)) err(c, '$.body.chunks', 'must be a list');
    else b.chunks.forEach((ch: any, i: number) => {
      const p = `$.body.chunks[${i}]`;
      if (!isObj(ch)) return err(c, p, 'must be an object');
      const id = str(c, ch, 'id', p, { required: true, re: SLUG });
      if (id) { if (chunkIds.has(id)) err(c, `${p}.id`, `duplicate chunk id "${id}"`); chunkIds.add(id); }
      str(c, ch, 'ref', p, { required: true, max: LIMITS.ref });
      description(c, ch, p);
    });
  }

  if (!Array.isArray(b.places) || b.places.length === 0) err(c, '$.body.places', 'must be a non-empty list');
  else {
    if (b.places.length > LIMITS.places) err(c, '$.body.places', `more than ${LIMITS.places} places`);
    b.places.forEach((pl: any, i: number) => {
      const p = `$.body.places[${i}]`;
      if (!isObj(pl)) return err(c, p, 'must be an object');
      const id = str(c, pl, 'id', p, { required: true, re: SLUG });
      if (id) { if (placeIds.has(id)) err(c, `${p}.id`, `duplicate place id "${id}"`); placeIds.add(id); }
      str(c, pl, 'name', p, { required: true, max: LIMITS.name });
      description(c, pl, p);
      if (!SIZES.has(pl.size)) err(c, `${p}.size`, 'must be small, medium or large');
      // optional (0012, accepted Dec 12): what kind of place, as a core place noun. Same rule as a thing's `like`:
      // an unknown word is an error, unless the record says it was written against a newer vocabulary (then ignored)
      if (pl.like !== undefined) {
        if (typeof pl.like !== 'string' || !SLUG.test(pl.like)) err(c, `${p}.like`, 'must be a core place noun (a bare word like tunnel, room, field)');
        else if (!isCorePlace(pl.like)) {
          if (c.newerVocab) warn(c, `${p}.like`, `"${pl.like}" is not a core place noun in this vocabulary version (ignored)`);
          else err(c, `${p}.like`, `"${pl.like}" is not a core place noun (field forest garden street square shore dock hill room hall shop stairs cave tunnel mine cellar underwater pond lake sea sky)`);
        }
      }
      hints(c, pl.hints, `${p}.hints`);
      if (pl.things !== undefined) {
        if (!Array.isArray(pl.things)) err(c, `${p}.things`, 'must be a list');
        else {
          if (pl.things.length > LIMITS.thingsPerPlace) err(c, `${p}.things`, `more than ${LIMITS.thingsPerPlace} things`);
          pl.things.forEach((t: any, j: number) => {
            const tp = `${p}.things[${j}]`;
            thingBase(c, t, tp);
            if (!isObj(t)) return;
            const tid = str(c, t, 'id', tp, { required: true, re: SLUG });
            if (tid) { if (thingIds.has(tid)) err(c, `${tp}.id`, `duplicate thing id "${tid}"`); thingIds.add(tid); }
            pos(c, t.at, `${tp}.at`);
            if (t.count !== undefined && (!Number.isInteger(t.count) || t.count < 1 || t.count > 1000)) err(c, `${tp}.count`, 'must be an integer from 1 to 1000');
            else if (t.count > 64) warn(c, `${tp}.count`, `${t.count} is allowed, but grid layouts (docs/layout.md) draw at most 64 of one thing: split a big number across several things or places`);
            if (t.table !== undefined) { const tb = str(c, t, 'table', tp, { re: SLUG }); if (tb) usedTables.push({ table: tb, path: `${tp}.table` }); }
          });
        }
      }
    });
    // Exits, after all place ids are known
    b.places.forEach((pl: any, i: number) => {
      if (!isObj(pl) || pl.exits === undefined) return;
      const p = `$.body.places[${i}].exits`;
      if (!Array.isArray(pl.exits)) return err(c, p, 'must be a list');
      if (pl.exits.length > LIMITS.exitsPerPlace) err(c, p, `more than ${LIMITS.exitsPerPlace} exits`);
      pl.exits.forEach((ex: any, j: number) => {
        const ep = `${p}[${j}]`;
        if (!isObj(ex)) return err(c, ep, 'must be an object');
        const to = str(c, ex, 'to', ep, { required: true, re: EXIT_TO });
        if (to) {
          if (to.includes(':')) {
            const [chunk] = to.split(':');
            if (!chunkIds.has(chunk)) err(c, `${ep}.to`, `chunk "${chunk}" is not declared in body.chunks`);
          } else if (!placeIds.has(to)) err(c, `${ep}.to`, `no place "${to}"`);
        }
        if (ex.dir !== undefined && !DIRS.has(ex.dir)) err(c, `${ep}.dir`, 'must be n, e, s, w, up, down, in or out');
        description(c, ex, ep);
      });
    });
  }

  if (!Array.isArray(b.doors) || b.doors.length === 0) err(c, '$.body.doors', 'must be a non-empty list (visitors need a way in)');
  else {
    if (b.doors.length > LIMITS.doors) err(c, '$.body.doors', `more than ${LIMITS.doors} doors`);
    const doorIds = new Set<string>();
    b.doors.forEach((d: any, i: number) => {
      const p = `$.body.doors[${i}]`;
      if (!isObj(d)) return err(c, p, 'must be an object');
      const id = str(c, d, 'id', p, { required: true, re: SLUG });
      if (id) { if (doorIds.has(id)) err(c, `${p}.id`, `duplicate door id "${id}"`); doorIds.add(id); }
      const pl = str(c, d, 'place', p, { required: true, re: SLUG });
      if (pl && !placeIds.has(pl)) err(c, `${p}.place`, `no place "${pl}" (a door must be in the main record)`);
      pos(c, d.at, `${p}.at`);
      description(c, d, p);
      if (d.link !== undefined) {
        if (!isObj(d.link)) err(c, `${p}.link`, 'must be an object {world, door}');
        else {
          str(c, d.link, 'world', `${p}.link`, { required: true, re: WORLD_REF });
          str(c, d.link, 'door', `${p}.link`, { required: true, re: SLUG });
          if (d.link.description !== undefined) str(c, d.link, 'description', `${p}.link`, { max: LIMITS.description });
        }
      }
    });
  }
  if (b.start !== undefined && !placeIds.has(b.start)) err(c, '$.body.start', `no place "${b.start}"`);

  const tableIds = new Set<string>();
  if (b.tables !== undefined) {
    if (!isObj(b.tables)) err(c, '$.body.tables', 'must be an object of tables by id');
    else for (const [tid, t] of Object.entries<any>(b.tables)) {
      const p = `$.body.tables.${tid}`;
      if (!SLUG.test(tid)) err(c, p, 'table id must be a-z0-9-');
      tableIds.add(tid);
      if (!isObj(t)) { err(c, p, 'must be an object'); continue; }
      if (t.roll !== 'continuum.roll/0') err(c, `${p}.roll`, 'must be "continuum.roll/0"');
      if (t.verb !== undefined) word(c, t.verb, `${p}.verb`, 'verb');
      if (!Array.isArray(t.entries) || t.entries.length === 0) { err(c, `${p}.entries`, 'must be a non-empty list'); continue; }
      if (t.entries.length > LIMITS.entriesPerTable) err(c, `${p}.entries`, `more than ${LIMITS.entriesPerTable} entries`);
      t.entries.forEach((e: any, i: number) => {
        const ep = `${p}.entries[${i}]`;
        if (!isObj(e)) return err(c, ep, 'must be an object');
        if (!Number.isInteger(e.weight) || e.weight < 1 || e.weight > 1_000_000) err(c, `${ep}.weight`, 'must be an integer from 1 to 1000000');
        const hasThing = e.thing !== undefined;
        if (e.nothing === true && hasThing) err(c, ep, 'has both "nothing" and "thing"');
        else if (e.nothing !== true && !hasThing) err(c, ep, 'needs "nothing": true or a "thing"');
        if (e.nothing !== undefined && e.nothing !== true) err(c, `${ep}.nothing`, 'must be true if present');
        if (hasThing) thingBase(c, e.thing, `${ep}.thing`);
        if (e.description !== undefined) str(c, e, 'description', ep, { max: LIMITS.description });
        if (e.size !== undefined) {
          const s = e.size;
          if (!isObj(s) || !Number.isInteger(s.min) || !Number.isInteger(s.max) || typeof s.unit !== 'string') err(c, `${ep}.size`, 'must be {min, max, unit} with integer min and max');
          else if (s.min > s.max) err(c, `${ep}.size`, 'min is greater than max');
        }
        if (e.variants !== undefined && (!Array.isArray(e.variants) || e.variants.length === 0 || e.variants.some((v: any) => typeof v !== 'string' || !v))) err(c, `${ep}.variants`, 'must be a non-empty list of names');
      });
    }
  }
  for (const u of usedTables) if (!tableIds.has(u.table)) err(c, u.path, `no table "${u.table}"`);

  if (b.takeout !== undefined) {
    if (!Array.isArray(b.takeout)) err(c, '$.body.takeout', 'must be a list');
    else b.takeout.forEach((t: any, i: number) => {
      const p = `$.body.takeout[${i}]`;
      if (!isObj(t)) return err(c, p, 'must be an object');
      const from = str(c, t, 'from', p, { required: true });
      const m = from ? TAKEOUT_FROM.exec(from) : null;
      if (from && !m) err(c, `${p}.from`, 'must be "table:<id>" or "thing:<id>"');
      else if (m && m[1] === 'table' && !tableIds.has(m[2])) err(c, `${p}.from`, `no table "${m[2]}"`);
      else if (m && m[1] === 'thing' && !thingIds.has(m[2])) err(c, `${p}.from`, `no thing "${m[2]}"`);
      description(c, t, p);
    });
  }

  return done();
}

/** Parse + validate untrusted JSON text, with a size cap before parsing. */
export function parseWorld(text: string, maxBytes = LIMITS.bytes): ValidationResult & { record?: WorldRecord } {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > maxBytes) return { ok: false, errors: [{ path: '$', message: `record is ${bytes} bytes, cap is ${maxBytes}` }], warnings: [] };
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [{ path: '$', message: `not JSON: ${(e as Error).message}` }], warnings: [] };
  }
  const res = validateWorld(data);
  return res.ok ? { ...res, record: data as WorldRecord } : res;
}

/** Reference to a world: "<game>/world:<id>". */
export function worldRef(w: { game: string; id: string }): string {
  return `${w.game}/world:${w.id}`;
}

/**
 * Validate a chunk record against its main world record (docs/world.md "Big worlds: chunks").
 * Checks the envelope ties it to the world, the body is a chunk body, ids don't clash with the
 * main record, and every exit resolves (main places by bare id, chunk places by chunk:place).
 */
export function validateChunk(input: unknown, main: WorldRecord): ValidationResult {
  const c: Ctx = { errors: [], warnings: [] };
  const done = (): ValidationResult => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });
  if (!isObj(input)) { err(c, '$', 'must be an object'); return done(); }
  const r = input as any;
  if (r.schema !== 'continuum.content/0') err(c, '$.schema', 'must be "continuum.content/0"');
  if (r.kind !== 'world') err(c, '$.kind', 'must be "world"');
  if (r.game !== main.game) err(c, '$.game', `must be the world's game "${main.game}"`);
  const b = r.body;
  if (!isObj(b)) { err(c, '$.body', 'required object'); return done(); }
  if (b.world !== 'continuum.world/0') err(c, '$.body.world', 'must be "continuum.world/0"');
  const chunkId = str(c, b, 'chunk', '$.body', { required: true, re: SLUG });
  const decl = (main.body.chunks ?? []).find((x) => x.id === chunkId);
  if (chunkId && !decl) err(c, '$.body.chunk', `the world declares no chunk "${chunkId}"`);
  if (chunkId && r.id !== `${main.id}#${chunkId}`) err(c, '$.id', `must be "${main.id}#${chunkId}"`);
  for (const k of ['doors', 'tables', 'takeout', 'chunks']) if (b[k] !== undefined) err(c, `$.body.${k}`, 'not allowed in a chunk (keep it in the main record)');

  const mainPlaces = new Set(main.body.places.map((p) => p.id));
  const mainThings = new Set(main.body.places.flatMap((p) => (p.things ?? []).map((t) => t.id)));
  const tables = new Set(Object.keys(main.body.tables ?? {}));
  const chunkIds = new Set((main.body.chunks ?? []).map((x) => x.id));
  const mine = new Set<string>();
  if (!Array.isArray(b.places) || b.places.length === 0) { err(c, '$.body.places', 'must be a non-empty list'); return done(); }
  b.places.forEach((pl: any, i: number) => {
    const p = `$.body.places[${i}]`;
    if (!isObj(pl)) return err(c, p, 'must be an object');
    const id = str(c, pl, 'id', p, { required: true, re: SLUG });
    if (id) {
      if (mainPlaces.has(id) || mine.has(id)) err(c, `${p}.id`, `place id "${id}" is already used in this world`);
      if (decl?.places && !decl.places.includes(id)) warn(c, `${p}.id`, `"${id}" isn't in the main record's list for chunk "${chunkId}"`);
      mine.add(id);
    }
    str(c, pl, 'name', p, { required: true, max: LIMITS.name });
    description(c, pl, p);
    if (!SIZES.has(pl.size)) err(c, `${p}.size`, 'must be small, medium or large');
    (Array.isArray(pl.things) ? pl.things : []).forEach((t: any, j: number) => {
      const tp = `${p}.things[${j}]`;
      thingBase(c, t, tp);
      if (!isObj(t)) return;
      const tid = str(c, t, 'id', tp, { required: true, re: SLUG });
      if (tid && mainThings.has(tid)) err(c, `${tp}.id`, `thing id "${tid}" is already used in this world`);
      pos(c, t.at, `${tp}.at`);
      if (t.table !== undefined && !tables.has(t.table)) err(c, `${tp}.table`, `no table "${t.table}" in the main record`);
    });
  });
  b.places.forEach((pl: any, i: number) => {
    (Array.isArray(pl?.exits) ? pl.exits : []).forEach((ex: any, j: number) => {
      const ep = `$.body.places[${i}].exits[${j}]`;
      const to = str(c, ex, 'to', ep, { required: true, re: EXIT_TO });
      if (!to) return;
      if (to.includes(':')) { const [ch, pid] = to.split(':'); if (ch === chunkId ? !mine.has(pid) : !chunkIds.has(ch)) err(c, `${ep}.to`, `can't resolve "${to}"`); }
      else if (!mainPlaces.has(to) && !mine.has(to)) err(c, `${ep}.to`, `no place "${to}" in the main record or this chunk`);
      description(c, ex, ep);
    });
  });
  return done();
}
