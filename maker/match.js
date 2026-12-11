// "Play this": which game templates (maker/templates.json) can play a record, and the link to each.
// Level 1 of the game maker: routing only, no AI. A product on top of Continuum, not part of the spec.
//   playLinks(templates, record, { ref, walrus }) -> [{ template, name, url, note? }]
// `ref` is how the record was opened (walrus:… or sui:…); `walrus` its Walrus blob ref if known.

import { reuseOf } from '../packages/world/src/index.ts';

const SHORT_REF = /^[a-z]+:[a-z0-9:-]{1,80}$/; // a parent ref like "github:owner:repo" (not a blob id)
const ASK = (license) => reuseOf(license) === 'ask';

function get(obj, path) {
  return path.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), obj);
}

function holds(record, when = {}) {
  for (const [path, want] of Object.entries(when)) {
    const v = get(record, path);
    if (want === 'absent') { if (v !== undefined && v !== null) return false; }
    else if (want === 'short-ref') { if (v !== null && v !== undefined && !(typeof v === 'string' && SHORT_REF.test(v))) return false; }
    else if (v !== want) return false;
  }
  return true;
}

const BLOB = /^walrus:([A-Za-z0-9_-]{43})$/;
const REF = /^(walrus:[A-Za-z0-9_-]{43}|sui:0x[0-9a-fA-F]{1,64})$/;

export function playLinks(templates, record, { ref, walrus } = {}) {
  if (!record || typeof record !== 'object' || record.schema !== 'continuum.content/0') return [];
  const out = [];
  for (const t of templates?.templates ?? []) {
    const own = record.game === t.id;
    if (!own && ASK(record.license)) continue; // ask (or no license): only its own game plays it
    const known = (walrus && t.known?.[walrus]) || (ref && t.known?.[ref]);
    if (known) { out.push({ template: t.id, name: t.name, url: known }); continue; }
    for (const e of t.eats ?? []) {
      if (e.kind !== record.kind || (e.game && e.game !== record.game) || !holds(record, e.when)) continue;
      const blob = BLOB.exec(walrus ?? '')?.[1] ?? BLOB.exec(ref ?? '')?.[1];
      const r = REF.test(ref ?? '') ? ref : walrus;
      if (e.play.includes('{blob}') && !blob) continue;
      if (e.play.includes('{ref}') && !(r && REF.test(r))) continue;
      out.push({ template: t.id, name: t.name, url: e.play.replace('{blob}', blob ?? '').replace('{ref}', encodeURIComponent(r ?? '')), ...(e.note ? { note: e.note } : {}) });
      break;
    }
  }
  return out;
}
