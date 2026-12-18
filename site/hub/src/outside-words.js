// Words the hub never shows for outside collections (legal review open). Shared by the hub page,
// the snapshot builder and the CI check (site/hub/outside-check.mjs).
export const BANNED = /\b(nfts?|tokens?|on-?chain|canisters?|wallets?|mint(ed|ing)?|trad(e|es|ed|ing)|owns?|owned|owner|prices?|markets?|marketplace)\b/i;

// An outside item as the hub shows it, or null to show nothing.
// Only name, picture, short description and link back; a picture only from the source's own host.
export function cleanItem(it, src) {
  const name = String(it?.name ?? '').trim().slice(0, 120);
  if (!name || BANNED.test(name)) return null;
  let what = String(it?.what ?? '').trim().slice(0, 160);
  if (BANNED.test(what)) what = '';
  let image = '';
  try { const u = new URL(it.image); if (u.protocol === 'https:' && u.host === src.live?.image_host) image = u.href; } catch {}
  return { name, what, image, link: src.item_link ?? src.link, source: src.id, id: it.id };
}
