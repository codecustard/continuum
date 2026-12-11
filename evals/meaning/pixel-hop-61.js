// Pixel Hop's own reading as of #61 (8c50ccc), kept only so the meaning eval can show before/after. Not used by the demo.
// What kind of place this is, for the backdrop: 'outdoors', 'indoors', 'underground' or 'water'.
// First a machine-readable field if the world has one (draft 0012: a place's `like`, a core place
// noun); else a guess from the place's own name and description; else outdoors. Presentation only:
// a game's choice of backdrop, never a fact it sends anywhere.

// Draft 0012 core place nouns -> setting (unknown nouns are ignored).
export const PLACE_SETTING = {
  field: 'outdoors', forest: 'outdoors', garden: 'outdoors', street: 'outdoors', square: 'outdoors', shore: 'outdoors', dock: 'outdoors', hill: 'outdoors', sky: 'outdoors',
  room: 'indoors', hall: 'indoors', shop: 'indoors',
  cave: 'underground', tunnel: 'underground', mine: 'underground',
  water: 'water',
};

const WORDS = {
  underground: /\b(tunnel|cave|cavern|grotto|mine|mineshaft|shaft|cellar|basement|dungeon|crypt|catacombs?|burrow|sewer|underground|underworld)\b/g,
  indoors: /\b(room|hall|hallway|corridor|chamber|shop|store|house|inn|tavern|kitchen|library|attic|interior|indoors|inside)\b/g,
  water: /\b(underwater|sea|ocean|lake|reef|seabed)\b/g,
  outdoors: /\b(entrance|outside|outdoors|hillside|meadow|field|forest|woods|garden|street|square|beach|shore|sky|clearing|savanna|grassland|pond|dock|path|trail|hill)\b/g,
};

const count = (re, s) => (s.match(re) ?? []).length;

export function settingOf(place) {
  const like = typeof place?.like === 'string' ? PLACE_SETTING[place.like] : undefined;
  if (like) return like;
  const name = String(place?.name ?? '').toLowerCase().slice(0, 200);
  const text = String(place?.description ?? '').toLowerCase().slice(0, 2000);
  // the name counts twice: "Mine entrance" is outside even though it says "mine"
  const score = Object.fromEntries(Object.entries(WORDS).map(([k, re]) => [k, 2 * count(re, name) + count(re, text)]));
  const best = Object.entries(score).filter(([k]) => k !== 'outdoors').sort((a, b) => b[1] - a[1])[0];
  return best && best[1] > score.outdoors ? best[0] : 'outdoors';
}

/** Cheap details a backdrop can draw because the place names them. */
export function detailsOf(place) {
  const words = [place?.name, place?.description, ...(place?.things ?? []).flatMap((t) => [t.name, t.description])].join(' ').toLowerCase();
  return { rails: /\brails?\b|\btracks?\b/.test(words), lanterns: /\blanterns?\b|\blamps?\b|\btorch(es)?\b/.test(words), crystals: /\bcrystals?\b|\bglitter/.test(words), water: /\bdrip|\bpuddle|\bwater\b/.test(words) };
}

/** Night, if the place or the world's name says so (a night market, a place at dusk). */
export function nightOf(place, world) {
  const words = [place?.name, place?.description, world?.name].join(' ').toLowerCase();
  return /\b(night|nighttime|midnight|moonlit|starlit|starry|dusk)\b/.test(words);
}
