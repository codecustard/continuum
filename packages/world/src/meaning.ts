// meaning(place or thing): what a record says something is, read the same way in every library.
// The answer is the "what I understood" note: a game draws from it, and the meaning tests check it.
// Presentation only, never a fact a game sends anywhere. Rules: docs/world.md#what-a-place-or-thing-is.
// Word lists: vocab/meaning.json (one source; the Godot, C++ and C# copies are generated from it).
import data from '../vocab/meaning.json' with { type: 'json' };
import vocab0 from '../vocab/continuum.vocab.0.json' with { type: 'json' };
import behaviors from '../vocab/behaviors.json' with { type: 'json' };

export type Setting = 'underground' | 'indoor' | 'outdoor' | 'water' | 'sky' | 'space' | 'unknown';
export type SizeClass = 'tiny' | 'small' | 'medium' | 'large' | 'huge';
export interface Meaning {
  setting: Setting;
  /** true: lit (light named, or a setting that's lit by default); false: dark; null: can't tell. */
  lit: boolean | null;
  night: boolean;
  /** Things a drawing can show because the words name them, sorted. */
  props: string[];
  /** The core noun it is like (a place's draft-0012 `like`, a thing's `like` or core `is`), or null. */
  like: string | null;
  size_class: SizeClass | null;
  /** Shared behavior words (vocab/behaviors.json) its words suggest, sorted: hints for a composer, never rules. */
  suggests: string[];
}

export const MEANING_DATA = data;
export const BEHAVIORS = behaviors;
const PLACES: Record<string, string> = (vocab0 as any).places ?? {};
const NOUNS = new Set<string>([...vocab0.structural, ...vocab0.nouns]);
const invert = (lists: Record<string, string[]>) => {
  const m = new Map<string, string>();
  for (const [k, words] of Object.entries(lists)) for (const w of words) if (!m.has(w)) m.set(w, k);
  return m;
};
const SETTING_OF = invert(data.settings);
const ADJ_OF = invert(data.adjectives);
const SIZE_OF = invert(data.sizes);
const NOUN_SIZE = invert((data as any).size_by_noun ?? {});
/** The usual size of the first noun we know ("golem" large, "rat" small), singular or plural. */
const nounSize = (L: string[]): SizeClass | null => { for (const w of L) { const s = NOUN_SIZE.get(w) ?? (w.endsWith('s') ? NOUN_SIZE.get(w.slice(0, -1)) : undefined); if (s) return s as SizeClass; } return null; };
const CONTAINERS = new Set(data.containers);
const ARTICLES = new Set(data.articles);
const LIGHT = new Set(data.light);
const DARK = new Set(data.dark);
const NIGHT = new Set(data.night);
const ENCL: Record<string, number> = data.enclosure;
const SIZES = new Set(Object.keys(data.sizes));

/** Lowercase ASCII letters; anything that isn't a-z or 0-9 separates words. At most `cap` words. */
export function meaningWords(text: unknown, cap: number): string[] {
  if (typeof text !== 'string') return [];
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < text.length && out.length < cap; i++) {
    let c = text.charCodeAt(i);
    if (c >= 65 && c <= 90) c += 32;
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) cur += String.fromCharCode(c);
    else if (cur) { out.push(cur); cur = ''; }
  }
  if (cur && out.length < cap) out.push(cur);
  return out;
}

// "inside a cave", "under the old tower": the place is in something that encloses it.
function container(words: string[]): string | null {
  for (let i = 0; i < words.length; i++) {
    if (!CONTAINERS.has(words[i])) continue;
    let j = i + 1;
    if (j < words.length && ARTICLES.has(words[j])) j++;
    const target = SETTING_OF.get(words[j]) ?? SETTING_OF.get(words[j + 1]);
    if (target && ENCL[target]) return target;
  }
  return null;
}

function sizeFromComponent(c: any): SizeClass | null {
  const v = c?.value, u = c?.unit;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return null;
  const per: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000 };
  if (typeof u !== 'string' || !Object.hasOwn(per, u)) return null;
  const m = v * per[u];
  return m < 0.1 ? 'tiny' : m < 0.5 ? 'small' : m < 2 ? 'medium' : m < 10 ? 'large' : 'huge';
}

/** What a place or a thing (anything with a string `is`) says it is. `world` (a world record) only adds night words from its name. */
export function meaning(item: any, world?: any): Meaning {
  const it = item && typeof item === 'object' ? item : {};
  const thing = typeof it.is === 'string';
  const caps = data.caps;
  const N = meaningWords(it.name, caps.name_words);
  const D = meaningWords(it.description, caps.description_words);
  const extra: string[] = [];
  if (!thing && Array.isArray(it.things)) {
    for (const t of it.things.slice(0, caps.things)) {
      if (!t || typeof t !== 'object') continue;
      extra.push(...meaningWords(t.name, caps.thing_words), ...meaningWords(t.description, caps.thing_words));
    }
  }

  let like: string | null = null;
  if (!thing) like = typeof it.like === 'string' && Object.hasOwn(PLACES, it.like) ? it.like : null;
  else if (typeof it.like === 'string' && NOUNS.has(it.like)) like = it.like;
  else if (NOUNS.has(it.is)) like = it.is;

  let setting: Setting = 'unknown';
  const adj = [...N, ...D].find((w) => ADJ_OF.has(w));
  if (!thing && like) setting = PLACES[like] as Setting;
  else if (adj) setting = ADJ_OF.get(adj) as Setting;
  else {
    let head: string | null = null;
    for (const w of N) if (SETTING_OF.has(w)) head = SETTING_OF.get(w)!;
    const box = container(N) ?? container(D);
    if (head) setting = (box && ENCL[box] > (ENCL[head] ?? 0) ? box : head) as Setting;
    else if (box) setting = box as Setting;
    else {
      const count: Record<string, number> = {};
      for (const w of D) {
        let s = SETTING_OF.get(w);
        if (s === 'sky') s = 'outdoor'; // "under a blue sky" is outdoors
        if (s) count[s] = (count[s] ?? 0) + 1;
      }
      const max = Math.max(0, ...Object.values(count));
      if (max > 0) setting = data.tie_order.find((s) => count[s] === max) as Setting;
    }
  }

  const words = new Set([...N, ...D, ...extra, ...(like ? [like] : [])]);
  const props = Object.keys(data.props).sort().filter((p) => (data.props as Record<string, string[]>)[p].some((w) => words.has(w)));
  const night = [...words, ...meaningWords(world?.name, caps.name_words)].some((w) => NIGHT.has(w));
  const has = (set: Set<string>) => [...words].some((w) => set.has(w));
  const lit = has(LIGHT) ? true : has(DARK) || night ? false
    : setting === 'underground' ? false : setting === 'unknown' ? null : true;

  let size_class: SizeClass | null = null;
  if (typeof it.size === 'string' && SIZES.has(it.size)) size_class = it.size as SizeClass;
  else if (thing && sizeFromComponent(it.components?.size)) size_class = sizeFromComponent(it.components.size);
  else {
    // the usual size: of a noun we know ("golem" large, "rat" small), else of its like. A size word before another
    // word is an adjective ("giant rat"): its size, kept within one step of the usual size; as the last word
    // ("a giant") it is the size itself. Name first, then description.
    const base = nounSize(N) ?? nounSize(D) ?? (like && Object.hasOwn(data.size_by_like, like) ? (data.size_by_like as Record<string, SizeClass>)[like] : null);
    const order = data.size_order as SizeClass[];
    for (const L of [N, D]) {
      const i = L.findIndex((x) => SIZE_OF.has(x));
      if (i < 0) continue;
      const own = SIZE_OF.get(L[i]) as SizeClass;
      if (i === L.length - 1) size_class = own;
      else {
        const b = order.indexOf(base ?? 'medium');
        size_class = order[Math.max(b - 1, Math.min(b + 1, order.indexOf(own)))];
      }
      break;
    }
    if (!size_class) size_class = base;
  }
  // behavior words: any of a word's `from` entries matches a word, or like:/size:/setting:/prop: of this note
  const keys = new Set([...words, ...(like ? [`like:${like}`] : []), ...(size_class ? [`size:${size_class}`] : []), `setting:${setting}`, ...props.map((p) => `prop:${p}`)]);
  const suggests = Object.keys(behaviors.words).sort().filter((b) => (behaviors.words as Record<string, { from: string[] }>)[b].from.some((f) => keys.has(f)));
  return { setting, lit, night, props, like, size_class, suggests };
}
