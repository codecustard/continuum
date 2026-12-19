// Outside items as the hub shows them, and how they cross-link. Shared by the hub page,
// the daily list builders and the tests. Their names and descriptions are shown as they are.

// An outside item for display, or null if it has no name. Pictures only over https, and only from the
// source's own host unless the index service already checked it (any_image).
export function cleanItem(it, src) {
  const name = String(it?.name ?? '').trim().slice(0, 120);
  if (!name) return null;
  const what = String(it?.what ?? '').trim().slice(0, 160);
  let image = '';
  try { const u = new URL(it.image); if (u.protocol === 'https:' && (src.any_image || u.host === src.live?.image_host)) image = u.href; } catch {}
  return { name, what, image, link: src.item_link ?? src.link, source: src.id, id: it.id };
}

// What kind of thing an item is: the source's own kind if it has one (Wild Forest: unit),
// else the last word of its description ("Rare armour" -> armour).
export function kindOf(it, src) {
  if (src.kind) return src.kind;
  const w = String(it.what ?? '').toLowerCase().match(/[a-z]+$/)?.[0];
  return w || 'item';
}
// The Continuum noun a kind maps to, for "could show up in": games say what they take by `like`.
export const LIKE = { unit: 'npc', character: 'npc', npc: 'npc', creature: 'creature', beast: 'creature', monster: 'creature', place: 'world', world: 'world' };
export const likeOf = (kind) => LIKE[kind] ?? 'item';

// Name words for matching: lower case, possessive 's dropped, simple plurals folded, filler dropped.
const FILLER = new Set(['of', 'the', 'a', 'an', 'and', 'in', 'on', 'to', 'with', 'for', 'level', 'i', 'ii', 'iii', 'iv', 'v']);
// blueprints and books about a thing aren't the thing
const DERIVED = new Set(['schematic', 'recipe', 'pattern', 'plans', 'manual', 'insignia', 'formula', 'blueprint', 'book', 'tome', 'scroll']);
export function words(name) {
  return String(name).toLowerCase().replace(/'s\b/g, '').replace(/[^a-z]+/g, ' ').trim().split(' ')
    .filter((w) => w && !FILLER.has(w)).map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}
// Two names are related when every word of the shorter one is a word of the longer one
// (Wild Forest "Knight" ~ Goblox "Knight's Torc"; "Tank" is not "Tankard"; "Blood Hunter" is not "Hunter's Pack").
export function related(a, b) {
  const wa = words(a), wb = words(b);
  if (!wa.length || !wb.length) return false;
  if (wa.some((w) => DERIVED.has(w)) || wb.some((w) => DERIVED.has(w))) return false;
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa];
  if (short.length === 1 && short[0].length < 4) return false;
  const set = new Set(long);
  return short.every((w) => set.has(w));
}
// How close a related pair is, lower first: a match outside brackets beats "(ninja blue kit)",
// then shorter names.
export function closeness(a, b) {
  const plain = (s) => String(s).replace(/\([^)]*\)/g, ' ');
  return (related(plain(a), plain(b)) ? 0 : 100) + words(b).length;
}
