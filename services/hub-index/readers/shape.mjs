// Turning outside metadata into index items: { key, ref, name, what, image, type, kind }.
// key is what makes two copies "the same design": a type field if the collection has one,
// else name + picture. ref is what the Hub links by: the type if there is one, else the item id.
import { normalizeUrl } from '../guard.mjs';

export function typeOf(m) {
  const attrs = Array.isArray(m.attributes) ? m.attributes : [];
  const at = attrs.find((a) => /^(type|unit|class|item type)$/i.test(String(a?.trait_type ?? '')));
  const t = m.type_id ?? m.typeId ?? m.item_type ?? m.properties?.type_id ?? m.type ?? at?.value;
  return t == null || t === '' ? null : String(t);
}
export function shape(m, id, gateway) {
  const name = String(m.name ?? m.title ?? '').trim().slice(0, 120);
  const image = normalizeUrl(m.image ?? m.image_url ?? m.thumbnail ?? m.icon ?? '', gateway);
  const what = String(m.description ?? '').trim().replace(/\s+/g, ' ').slice(0, 160);
  const type = typeOf(m);
  return { key: type ? `t:${type}` : `n:${name}|${image ?? ''}`, ref: type ?? String(id), name, what, image, type, kind: m.kind ?? null };
}
// Is this set worth indexing? null if yes, else the reason it's skipped.
export function junk(items) {
  if (items.length < 3) return null;
  const good = items.filter((i) => i.name && i.image);
  if (good.length < items.length / 2) return 'no names or pictures';
  const numbered = good.filter((i) => /#\s*\d+\s*$/.test(i.name)).length;
  const typed = good.some((i) => i.type);
  const described = new Set(good.map((i) => i.what).filter(Boolean)).size > 1;
  if (numbered >= good.length * 0.8 && !typed && !described) return 'numbered profile-picture style set with no game data';
  return null;
}
