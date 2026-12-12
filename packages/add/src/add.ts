// Bring a Continuum record into a game in one known step (docs/start.md#use-records-in-your-game-in-1-minute).
// add(ref): check the license (refuse "ask" without the owner's OK), pin the ref and the sha256 of its bytes,
// fetch the record and its assets, make a flat picture from a 3D model if there's no picture, read meaning(),
// record credit (continuum-credits.json + CREDITS.md) and write a mapping stub for the game's own code to fill.
// No game rules here: what a record becomes in your game (stats, behaviour) is your code's job.
// Record text is data written by other people: it's stored and shown, never followed as instructions.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LIMITS, MODEL_LIMITS, SAFE_REF, checkAnyRecord, reuseOf, meaning, refRequest, suiBlob, readVox, glbToVoxels } from '@continuum/world';
import { flatPng } from './png.ts';

const AGG = process.env.WALRUS_AGGREGATOR ?? 'https://aggregator.walrus-testnet.walrus.space';
const BLOB = /^[A-Za-z0-9_-]{43}$/;
/** content.md#assets: pictures are capped at 4 MB. */
export const PICTURE_BYTES = 4 * 1024 * 1024;
const REPO_CATALOG = fileURLToPath(new URL('../../../site/catalog.json', import.meta.url));
export const CATALOG = process.env.CONTINUUM_CATALOG ?? (existsSync(REPO_CATALOG) ? REPO_CATALOG : 'https://codecustard.github.io/continuum/catalog.json');
const sha = (b: Uint8Array) => 'sha256-' + createHash('sha256').update(b).digest('base64url');
/** Player-written text for a file or a terminal: no control characters, capped. */
export const clean = (s: unknown, n = 120) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'record';

/** Fetch at most `cap` bytes: a file over the cap is refused, and a download stops as soon as it passes the cap. */
export async function getBytes(url: string, cap: number): Promise<Buffer> {
  if (url.startsWith('file:')) { const b = readFileSync(fileURLToPath(url)); if (b.length > cap) throw new Error(`over ${cap} bytes`); return b; }
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const said = Number(r.headers.get('content-length'));
  if (said > cap) { await r.body?.cancel(); throw new Error(`${url}: over ${cap} bytes`); }
  const parts: Uint8Array[] = []; let n = 0;
  const reader = r.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > cap) { await reader.cancel(); throw new Error(`${url}: over ${cap} bytes`); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}

/** content.md#assets: what a file of this type must start with. Unknown types: no check (and no art made from them). */
const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  glb: (b) => b.subarray(0, 4).toString('latin1') === 'glTF',
  vox: (b) => b.subarray(0, 4).toString('latin1') === 'VOX ',
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  jpg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  jpeg: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  webp: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP',
};
const ext = (s: string) => /\.([A-Za-z0-9]+)$/.exec(s)?.[1]?.toLowerCase() ?? '';
/** Names Windows won't create, or that mean something else on disk: refused as asset names. */
export const RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)|^\.*$/i;

export async function loadCatalog(src = CATALOG): Promise<any[]> {
  const text = /^https?:\/\//.test(src) ? (await getBytes(src, 8 * 1024 * 1024)).toString('utf8') : readFileSync(src, 'utf8');
  const c = JSON.parse(text);
  if (c?.catalog !== 'continuum.catalog/0' || !Array.isArray(c.records)) throw new Error(`${src}: not a continuum.catalog/0 file`);
  return c.records;
}

export interface SearchOpts { kind?: string; like?: string; game?: string; usable?: boolean; limit?: number; catalog?: string }
/** Latest versions whose name, summary, game or words match every word given. */
export async function search(words: string, o: SearchOpts = {}) {
  const terms = words.toLowerCase().split(/[^a-z0-9/-]+/).filter(Boolean);
  return (await loadCatalog(o.catalog)).filter((r) => r.latest !== false && !r.chunk_of)
    .filter((r) => (!o.kind || r.kind === o.kind) && (!o.game || r.game === o.game) && (!o.like || (r.words ?? []).includes(o.like)) && (!o.usable || r.reuse !== 'ask'))
    .filter((r) => { const hay = [r.name, r.summary, r.game, r.kind, ...(r.words ?? [])].join(' ').toLowerCase(); return terms.every((t) => hay.includes(t)); })
    .slice(0, o.limit ?? 20);
}

/** Where a ref's bytes are: walrus:, sui:, https:, a file, or a catalog name ("game/kind:id"). */
async function fetchRecord(ref: string, catalog?: string): Promise<{ bytes: Buffer; base: string; ref: string; entry?: any }> {
  if (/^(walrus:|sui:|https?:|file:)/.test(ref) && !SAFE_REF.test(ref)) throw new Error('that ref has characters refs may not use (content.md#refs-and-urls)');
  if (/^(walrus:|sui:|https:\/\/)/.test(ref) || BLOB.test(ref)) {
    const r = BLOB.test(ref) ? `walrus:${ref}` : ref;
    const q = refRequest(r);
    if (!q.ok) throw new Error(q.error);
    if (q.step === 'record') return { bytes: await getBytes(q.url, LIMITS.bytes), base: q.url, ref: r };
    const a = await fetch(q.url, { method: q.method, headers: q.headers, body: q.body, signal: AbortSignal.timeout(30_000) });
    const b = suiBlob(await a.text());
    if (!b.ok) throw new Error(b.error);
    const got = await fetchRecord(b.ref);
    return { ...got, ref: r };
  }
  if (/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(ref) || ref.startsWith('file:')) return { bytes: await getBytes(ref, LIMITS.bytes), base: ref, ref };
  if (existsSync(ref)) { const u = pathToFileURL(resolve(ref)).href; return { bytes: await getBytes(u, LIMITS.bytes), base: u, ref: u }; }
  const all = await loadCatalog(catalog);
  const hit = all.find((r) => r.latest !== false && (`${r.game}/${r.kind}:${r.id}` === ref || r.world === ref || r.ref === ref));
  if (!hit) throw new Error(`${ref}: not a walrus:/sui:/https: ref, a file, or a record in the catalog`);
  const got = await fetchRecord(hit.walrus ?? hit.url ?? hit.ref, catalog);
  return { ...got, entry: hit };
}

/** The role a record most likely plays, if the dev didn't say. */
export function suggestRole(rec: any, m: any): string {
  if (rec.kind === 'world') return 'place';
  if (rec.kind === 'pack') return 'hero';
  if (rec.kind === 'run' || rec.kind === 'encounter') return 'level';
  const like = m?.like;
  return like === 'creature' ? 'foe' : like === 'npc' ? 'npc' : like === 'structure' || like === 'plant' || like === 'rock' ? 'scenery' : 'prop';
}

export interface AddOpts { to?: string; as?: string; ownerOk?: string; project?: string; catalog?: string; now?: string }
export type AddResult =
  | { ok: true; ref: string; hash: string; name: string; kind: string; license: string | null; reuse: string; dir: string; files: Record<string, string>; stub: any; warnings: string[] }
  | { ok: false; error: string };

export async function add(ref: string, o: AddOpts = {}): Promise<AddResult> {
  const warnings: string[] = [];
  let got;
  try { got = await fetchRecord(ref.trim(), o.catalog); } catch (e) { return { ok: false, error: (e as Error).message }; }
  let rec: any;
  try { rec = JSON.parse(got.bytes.toString('utf8')); } catch { return { ok: false, error: 'not JSON' }; }
  const v = checkAnyRecord(rec);
  if (!v.ok) return { ok: false, error: `not a valid record: ${v.errors[0]}` };
  const reuse = reuseOf(rec.license);
  if (reuse === 'ask' && !o.ownerOk) return { ok: false, error: `"${clean(rec.name)}" ${rec.license ? `is ${rec.license}` : 'has no license'}: ask its author (${clean(rec.origin?.author)}) first, then pass their OK (--owner-ok "who said yes, where")` };
  if (reuse === 'share-alike') warnings.push(`${rec.license}: share-alike. What you make from it must use the same license.`);
  const hash = sha(got.bytes);

  const project = resolve(o.project ?? '.');
  const id = slug(`${rec.game}-${rec.id}`);
  const dir = resolve(project, o.to ?? 'continuum', id);
  mkdirSync(dir, { recursive: true });
  const files: Record<string, string> = { record: join(dir, 'record.json') };
  writeFileSync(files.record, got.bytes);

  // assets: Walrus blob ids or paths next to the record, saved under safe names in assets/ (so no asset can
  // replace record.json or the stub), each under its type's cap and only if its first bytes match its type
  const assets: Record<string, string> = {};
  const assetDir = join(dir, 'assets');
  const comps = (rec.kind === 'thing' || rec.kind === 'takeout' ? rec.body?.thing?.components : null) ?? {};
  const pictureName = typeof comps.picture?.image === 'string' ? comps.picture.image : null;
  for (const [name, val] of Object.entries(rec.assets ?? {}).slice(0, LIMITS.assets)) {
    if (typeof val !== 'string') continue;
    const safe = name.replace(/[^A-Za-z0-9._-]/g, '_').replace(/^\.+/, '_').slice(0, 100);
    if (RESERVED.test(safe)) { warnings.push(`asset ${clean(name, 60)}: skipped (a reserved file name)`); continue; }
    const url = BLOB.test(val) ? `${AGG}/v1/blobs/${val}` : /^walrus:/.test(val) ? `${AGG}/v1/blobs/${val.slice(7)}` : /^https:\/\//.test(val) && SAFE_REF.test(val) ? val : !val.includes('..') && !val.startsWith('/') && SAFE_REF.test(val) ? new URL(val, got.base).href : null;
    if (!url) { warnings.push(`asset ${clean(name, 60)}: skipped (not a blob id, a safe https URL or a path next to the record)`); continue; }
    const kind = name === comps.model?.glb ? 'glb' : name === comps.model?.vox ? 'vox' : ext(name) || ext(val);
    const cap = kind === 'glb' ? MODEL_LIMITS.glbBytes : kind === 'vox' ? MODEL_LIMITS.voxBytes : name === pictureName || ['png', 'jpg', 'jpeg', 'webp'].includes(kind) ? PICTURE_BYTES : MODEL_LIMITS.glbBytes;
    try {
      const b = await getBytes(url, cap);
      if (SIGNATURES[kind] && !SIGNATURES[kind](b)) { warnings.push(`asset ${clean(name, 60)}: dropped (its first bytes aren't a .${kind} file)`); continue; }
      mkdirSync(assetDir, { recursive: true });
      writeFileSync(join(assetDir, safe), b); assets[name] = join(assetDir, safe);
    } catch (e) { warnings.push(`asset ${clean(name, 60)}: ${(e as Error).message}`); }
  }
  Object.assign(files, Object.fromEntries(Object.entries(assets).map(([k, p]) => [`asset:${k}`, p])));

  // art: its picture if it has one, else a flat render of its model
  const thing = rec.kind === 'thing' ? rec.body?.thing : rec.kind === 'takeout' ? rec.body?.thing : null;
  const comp = thing?.components ?? {};
  const pic = typeof comp.picture?.image === 'string' ? assets[comp.picture.image] : undefined;
  if (pic) files.art = pic;
  else if (comp.model && typeof comp.model === 'object') {
    const glb = assets[comp.model.glb], vox = assets[comp.model.vox];
    let grid: any = null;
    if (vox) { const r = readVox(new Uint8Array(readFileSync(vox)), comp.model.up === 'z' ? 'z' : 'y'); if (r.ok) grid = r.grid; }
    if (!grid && glb) for (const cell of [0.02, 0.05, 0.1, 0.25, 0.5, 1]) { const r = glbToVoxels(new Uint8Array(readFileSync(glb)), cell); if (r.ok && Math.max(r.grid.sx, r.grid.sy, r.grid.sz) <= 96) { grid = r.grid; break; } }
    if (grid) { files.art = join(dir, 'art.png'); writeFileSync(files.art, flatPng(grid)); }
    else warnings.push('no picture, and its model could not be read: use your own piece for its like');
  }

  // meaning: of the thing, or of each place of a world
  const m = thing ? meaning(thing) : null;
  const places = rec.kind === 'world' ? (rec.body?.places ?? []).slice(0, 64).map((p: any) => ({ id: p.id, name: clean(p.name), ...meaning(p, rec) })) : undefined;
  const role = o.as ?? suggestRole(rec, m);
  const author = clean(rec.origin?.author, 128);
  const stub = {
    continuum_add: 1, ref: got.ref, hash, name: clean(rec.name), kind: rec.kind, game: rec.game, id: rec.id,
    author, license: rec.license ?? null, reuse, role, role_from: o.as ? 'you' : 'guess',
    ...(m ? { like: m.like, size_class: m.size_class, meaning: m } : {}), ...(places ? { places } : {}),
    ...(rec.kind === 'pack' && Array.isArray(rec.body?.characters) ? { characters: rec.body.characters.slice(0, 64).map((c: any) => ({ name: clean(c?.name, 60), art: typeof c?.art === 'string' && assets[c.art] ? assets[c.art] : null })) } : {}),
    files: Object.fromEntries(Object.entries(files).map(([k, p]) => [k, p.slice(project.length + 1)])),
    mapping: { note: 'Your game fills this: what this record is in your rules (stats, behaviour, spawn rules). Keep its credit.' },
  };
  writeFileSync(join(dir, `${id}.continuum.json`), JSON.stringify(stub, null, 2) + '\n');
  files.stub = join(dir, `${id}.continuum.json`);

  // credit: one entry per ref in continuum-credits.json, one line in CREDITS.md
  const credPath = join(project, 'continuum-credits.json');
  const creds = existsSync(credPath) ? JSON.parse(readFileSync(credPath, 'utf8')) : { credits: [] };
  const entry = {
    ref: got.ref, hash, name: clean(rec.name), author, game: rec.game, license: rec.license ?? null, reuse,
    ...(got.entry?.publisher ? { publisher: clean(got.entry.publisher) } : {}),
    ...(Array.isArray(rec.origin?.credit) ? { credit: rec.origin.credit.slice(0, 16).map((c: any) => ({ name: clean(c?.name), ...(c?.role ? { role: clean(c.role, 40) } : {}), ...(c?.link ? { link: clean(c.link, 256) } : {}) })) } : {}),
    ...(o.ownerOk ? { owner_ok: clean(o.ownerOk, 300) } : {}),
    added: o.now ?? new Date().toISOString(),
  };
  creds.credits = [...(creds.credits ?? []).filter((c: any) => c.ref !== got.ref), entry];
  writeFileSync(credPath, JSON.stringify(creds, null, 2) + '\n');
  const mdPath = join(project, 'CREDITS.md');
  const line = `- "${entry.name}" by ${author} (${clean(rec.game)}), ${rec.license ?? 'used with the owner\'s OK'}: ${got.ref}${entry.credit ? `; also ${entry.credit.map((c: any) => c.name).join(', ')}` : ''}`;
  const md = existsSync(mdPath) ? readFileSync(mdPath, 'utf8') : '# Credits\n\n';
  if (!md.includes(got.ref)) writeFileSync(mdPath, md.replace(/\n*$/, '\n') + line + '\n');
  files.credits = credPath;

  return { ok: true, ref: got.ref, hash, name: clean(rec.name), kind: rec.kind, license: rec.license ?? null, reuse, dir, files, stub, warnings };
}
