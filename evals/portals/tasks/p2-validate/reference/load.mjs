// packages/world/vocab/continuum.vocab.0.json
var continuum_vocab_0_default = {
  vocab: "continuum.vocab/0",
  structural: ["place", "exit", "door"],
  nouns: [
    "ground",
    "water",
    "path",
    "structure",
    "plant",
    "rock",
    "item",
    "creature",
    "npc",
    "container",
    "seat",
    "light",
    "sign"
  ],
  verbs: [
    "go",
    "look",
    "talk",
    "say",
    "give",
    "take",
    "drop",
    "use",
    "open",
    "sit",
    "fish",
    "fight",
    "trade",
    "wave",
    "enter"
  ]
};

// packages/world/src/vocab.ts
var VOCAB_VERSION = continuum_vocab_0_default.vocab;
var NOUNS = /* @__PURE__ */ new Set([...continuum_vocab_0_default.structural, ...continuum_vocab_0_default.nouns]);
var VERBS = new Set(continuum_vocab_0_default.verbs);
var WORD_RE = /^([a-z0-9][a-z0-9-]{0,63}\/)?[a-z0-9][a-z0-9-]{0,63}$/;
function nounKind(word2) {
  if (typeof word2 !== "string" || !WORD_RE.test(word2)) return "malformed";
  if (word2.includes("/")) return "extension";
  return NOUNS.has(word2) ? "core" : "unknown-core";
}
function verbKind(word2) {
  if (typeof word2 !== "string" || !WORD_RE.test(word2)) return "malformed";
  if (word2.includes("/")) return "extension";
  return VERBS.has(word2) ? "core" : "unknown-core";
}

// packages/world/src/validate.ts
var LIMITS = {
  bytes: 512 * 1024,
  places: 256,
  thingsPerPlace: 256,
  exitsPerPlace: 32,
  doors: 64,
  entriesPerTable: 64,
  description: 2e3,
  name: 120
};
var SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
var EXIT_TO = /^([a-z0-9][a-z0-9-]{0,63}:)?[a-z0-9][a-z0-9-]{0,63}$/;
var TAKEOUT_FROM = /^(table|thing):([a-z0-9][a-z0-9-]{0,63})$/;
var DIRS = /* @__PURE__ */ new Set(["n", "e", "s", "w", "up", "down", "in", "out"]);
var SIZES = /* @__PURE__ */ new Set(["small", "medium", "large"]);
var RATINGS = /* @__PURE__ */ new Set(["everyone", "teen", "mature"]);
var HEX = /^#[0-9a-fA-F]{6}$/;
var isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function err(c, path, message) {
  c.errors.push({ path, message });
}
function warn(c, path, message) {
  c.warnings.push({ path, message });
}
function str(c, o, key, path, opts = {}) {
  const v = o?.[key];
  if (v === void 0) {
    if (opts.required) err(c, `${path}.${key}`, "required");
    return void 0;
  }
  if (typeof v !== "string" || v.length === 0) {
    err(c, `${path}.${key}`, "must be a non-empty string");
    return void 0;
  }
  if (opts.max && v.length > opts.max) err(c, `${path}.${key}`, `longer than ${opts.max} characters`);
  if (opts.re && !opts.re.test(v)) err(c, `${path}.${key}`, `doesn't match ${opts.re}`);
  return v;
}
function description(c, o, path) {
  return str(c, o, "description", path, { required: true, max: LIMITS.description });
}
function pos(c, v, path) {
  if (v === void 0) return;
  if (!isObj(v)) return err(c, path, "must be an object {x, y}");
  for (const k of ["x", "y", "z"]) {
    if (k === "z" && v.z === void 0) continue;
    const n = v[k];
    if (typeof n !== "number" || !Number.isFinite(n) || n < 0 || n > 1) err(c, `${path}.${k}`, "must be a number from 0 to 1");
  }
}
function hints(c, v, path) {
  if (v === void 0) return;
  if (!isObj(v)) return err(c, path, "must be an object");
  if (v.palette !== void 0) {
    if (!Array.isArray(v.palette) || v.palette.length > 16) err(c, `${path}.palette`, "must be a list of up to 16 colors");
    else v.palette.forEach((p, i) => {
      if (typeof p !== "string" || !HEX.test(p)) err(c, `${path}.palette[${i}]`, "must be #rrggbb");
    });
  }
  for (const k of ["mood", "style"]) if (v[k] !== void 0) str(c, v, k, path, { max: 200 });
  if (v.refs !== void 0 && (!Array.isArray(v.refs) || v.refs.some((r) => typeof r !== "string"))) err(c, `${path}.refs`, "must be a list of strings");
}
function word(c, v, path, kind) {
  const k = kind === "noun" ? nounKind(v) : verbKind(v);
  if (k === "malformed") err(c, path, 'must be a word: "core" or "namespace/word" (a-z0-9-)');
  else if (k === "unknown-core") warn(c, path, `"${v}" is not a core ${kind} in this vocabulary version (treated as unknown, not an error)`);
  return k;
}
function thingBase(c, t, path) {
  if (!isObj(t)) return err(c, path, "must be an object");
  const isKind = t.is === void 0 ? (err(c, `${path}.is`, "required"), "malformed") : word(c, t.is, `${path}.is`, "noun");
  if (t.like !== void 0) {
    const lk = word(c, t.like, `${path}.like`, "noun");
    if (lk === "extension") err(c, `${path}.like`, `must be a core noun (it is the fallback for engines that don't know "is")`);
  } else if (isKind === "extension" || isKind === "unknown-core") {
    err(c, `${path}.like`, `required when "is" (${t.is}) is not a core noun`);
  }
  str(c, t, "name", path, { max: LIMITS.name });
  description(c, t, path);
  if (t.verbs !== void 0) {
    if (!Array.isArray(t.verbs)) err(c, `${path}.verbs`, "must be a list");
    else t.verbs.forEach((v, i) => word(c, v, `${path}.verbs[${i}]`, "verb"));
  }
  hints(c, t.hints, `${path}.hints`);
}
function validateWorld(input) {
  const c = { errors: [], warnings: [] };
  const done = () => ({ ok: c.errors.length === 0, errors: c.errors, warnings: c.warnings });
  if (!isObj(input)) {
    err(c, "$", "must be an object");
    return done();
  }
  const r = input;
  if (r.schema !== "continuum.content/0") err(c, "$.schema", 'must be "continuum.content/0"');
  str(c, r, "game", "$", { required: true, re: SLUG });
  if (r.kind !== "world") err(c, "$.kind", 'must be "world"');
  str(c, r, "id", "$", { required: true, max: 128 });
  str(c, r, "name", "$", { required: true, max: LIMITS.name });
  str(c, r, "published", "$", { required: true });
  if (typeof r.published === "string" && Number.isNaN(Date.parse(r.published))) err(c, "$.published", "must be an RFC 3339 date-time");
  if (!isObj(r.origin)) err(c, "$.origin", "required object {author, parent, game}");
  else {
    str(c, r.origin, "author", "$.origin", { required: true, max: 128 });
    if (!("parent" in r.origin)) err(c, "$.origin.parent", "required (string or null)");
    else if (r.origin.parent !== null && typeof r.origin.parent !== "string") err(c, "$.origin.parent", "must be a string or null");
    str(c, r.origin, "game", "$.origin", { required: true, re: SLUG });
  }
  const b = r.body;
  if (!isObj(b)) {
    err(c, "$.body", "required object");
    return done();
  }
  if (b.world !== "continuum.world/0") err(c, "$.body.world", 'must be "continuum.world/0"');
  if (typeof b.vocab !== "string" || !/^continuum\.vocab\/[0-9]+$/.test(b.vocab)) err(c, "$.body.vocab", 'must be like "continuum.vocab/0"');
  else if (b.vocab !== "continuum.vocab/0") warn(c, "$.body.vocab", `written against ${b.vocab}; reading with continuum.vocab/0 (newer words are unknown words)`);
  description(c, b, "$.body");
  if (!RATINGS.has(b.rating)) err(c, "$.body.rating", "must be everyone, teen or mature");
  hints(c, b.hints, "$.body.hints");
  const placeIds = /* @__PURE__ */ new Set();
  const thingIds = /* @__PURE__ */ new Set();
  const usedTables = [];
  const chunkIds = /* @__PURE__ */ new Set();
  if (b.chunks !== void 0) {
    if (!Array.isArray(b.chunks)) err(c, "$.body.chunks", "must be a list");
    else b.chunks.forEach((ch, i) => {
      const p = `$.body.chunks[${i}]`;
      if (!isObj(ch)) return err(c, p, "must be an object");
      const id = str(c, ch, "id", p, { required: true, re: SLUG });
      if (id) {
        if (chunkIds.has(id)) err(c, `${p}.id`, `duplicate chunk id "${id}"`);
        chunkIds.add(id);
      }
      str(c, ch, "ref", p, { required: true, max: 256 });
      description(c, ch, p);
    });
  }
  if (!Array.isArray(b.places) || b.places.length === 0) err(c, "$.body.places", "must be a non-empty list");
  else {
    if (b.places.length > LIMITS.places) err(c, "$.body.places", `more than ${LIMITS.places} places`);
    b.places.forEach((pl, i) => {
      const p = `$.body.places[${i}]`;
      if (!isObj(pl)) return err(c, p, "must be an object");
      const id = str(c, pl, "id", p, { required: true, re: SLUG });
      if (id) {
        if (placeIds.has(id)) err(c, `${p}.id`, `duplicate place id "${id}"`);
        placeIds.add(id);
      }
      str(c, pl, "name", p, { required: true, max: LIMITS.name });
      description(c, pl, p);
      if (!SIZES.has(pl.size)) err(c, `${p}.size`, "must be small, medium or large");
      hints(c, pl.hints, `${p}.hints`);
      if (pl.things !== void 0) {
        if (!Array.isArray(pl.things)) err(c, `${p}.things`, "must be a list");
        else {
          if (pl.things.length > LIMITS.thingsPerPlace) err(c, `${p}.things`, `more than ${LIMITS.thingsPerPlace} things`);
          pl.things.forEach((t, j) => {
            const tp = `${p}.things[${j}]`;
            thingBase(c, t, tp);
            if (!isObj(t)) return;
            const tid = str(c, t, "id", tp, { required: true, re: SLUG });
            if (tid) {
              if (thingIds.has(tid)) err(c, `${tp}.id`, `duplicate thing id "${tid}"`);
              thingIds.add(tid);
            }
            pos(c, t.at, `${tp}.at`);
            if (t.count !== void 0 && (!Number.isInteger(t.count) || t.count < 1 || t.count > 1e3)) err(c, `${tp}.count`, "must be an integer from 1 to 1000");
            if (t.table !== void 0) {
              const tb = str(c, t, "table", tp, { re: SLUG });
              if (tb) usedTables.push({ table: tb, path: `${tp}.table` });
            }
          });
        }
      }
    });
    b.places.forEach((pl, i) => {
      if (!isObj(pl) || pl.exits === void 0) return;
      const p = `$.body.places[${i}].exits`;
      if (!Array.isArray(pl.exits)) return err(c, p, "must be a list");
      if (pl.exits.length > LIMITS.exitsPerPlace) err(c, p, `more than ${LIMITS.exitsPerPlace} exits`);
      pl.exits.forEach((ex, j) => {
        const ep = `${p}[${j}]`;
        if (!isObj(ex)) return err(c, ep, "must be an object");
        const to = str(c, ex, "to", ep, { required: true, re: EXIT_TO });
        if (to) {
          if (to.includes(":")) {
            const [chunk] = to.split(":");
            if (!chunkIds.has(chunk)) err(c, `${ep}.to`, `chunk "${chunk}" is not declared in body.chunks`);
          } else if (!placeIds.has(to)) err(c, `${ep}.to`, `no place "${to}"`);
        }
        if (ex.dir !== void 0 && !DIRS.has(ex.dir)) err(c, `${ep}.dir`, "must be n, e, s, w, up, down, in or out");
        description(c, ex, ep);
      });
    });
  }
  if (!Array.isArray(b.doors) || b.doors.length === 0) err(c, "$.body.doors", "must be a non-empty list (visitors need a way in)");
  else {
    if (b.doors.length > LIMITS.doors) err(c, "$.body.doors", `more than ${LIMITS.doors} doors`);
    const doorIds = /* @__PURE__ */ new Set();
    b.doors.forEach((d, i) => {
      const p = `$.body.doors[${i}]`;
      if (!isObj(d)) return err(c, p, "must be an object");
      const id = str(c, d, "id", p, { required: true, re: SLUG });
      if (id) {
        if (doorIds.has(id)) err(c, `${p}.id`, `duplicate door id "${id}"`);
        doorIds.add(id);
      }
      const pl = str(c, d, "place", p, { required: true, re: SLUG });
      if (pl && !placeIds.has(pl)) err(c, `${p}.place`, `no place "${pl}" (a door must be in the main record)`);
      pos(c, d.at, `${p}.at`);
      description(c, d, p);
    });
  }
  if (b.start !== void 0 && !placeIds.has(b.start)) err(c, "$.body.start", `no place "${b.start}"`);
  const tableIds = /* @__PURE__ */ new Set();
  if (b.tables !== void 0) {
    if (!isObj(b.tables)) err(c, "$.body.tables", "must be an object of tables by id");
    else for (const [tid, t] of Object.entries(b.tables)) {
      const p = `$.body.tables.${tid}`;
      if (!SLUG.test(tid)) err(c, p, "table id must be a-z0-9-");
      tableIds.add(tid);
      if (!isObj(t)) {
        err(c, p, "must be an object");
        continue;
      }
      if (t.roll !== "continuum.roll/0") err(c, `${p}.roll`, 'must be "continuum.roll/0"');
      if (t.verb !== void 0) word(c, t.verb, `${p}.verb`, "verb");
      if (!Array.isArray(t.entries) || t.entries.length === 0) {
        err(c, `${p}.entries`, "must be a non-empty list");
        continue;
      }
      if (t.entries.length > LIMITS.entriesPerTable) err(c, `${p}.entries`, `more than ${LIMITS.entriesPerTable} entries`);
      t.entries.forEach((e, i) => {
        const ep = `${p}.entries[${i}]`;
        if (!isObj(e)) return err(c, ep, "must be an object");
        if (!Number.isInteger(e.weight) || e.weight < 1 || e.weight > 1e6) err(c, `${ep}.weight`, "must be an integer from 1 to 1000000");
        const hasThing = e.thing !== void 0;
        if (e.nothing === true && hasThing) err(c, ep, 'has both "nothing" and "thing"');
        else if (e.nothing !== true && !hasThing) err(c, ep, 'needs "nothing": true or a "thing"');
        if (e.nothing !== void 0 && e.nothing !== true) err(c, `${ep}.nothing`, "must be true if present");
        if (hasThing) thingBase(c, e.thing, `${ep}.thing`);
        if (e.description !== void 0) str(c, e, "description", ep, { max: LIMITS.description });
        if (e.size !== void 0) {
          const s = e.size;
          if (!isObj(s) || !Number.isInteger(s.min) || !Number.isInteger(s.max) || typeof s.unit !== "string") err(c, `${ep}.size`, "must be {min, max, unit} with integer min and max");
          else if (s.min > s.max) err(c, `${ep}.size`, "min is greater than max");
        }
        if (e.variants !== void 0 && (!Array.isArray(e.variants) || e.variants.length === 0 || e.variants.some((v) => typeof v !== "string" || !v))) err(c, `${ep}.variants`, "must be a non-empty list of names");
      });
    }
  }
  for (const u of usedTables) if (!tableIds.has(u.table)) err(c, u.path, `no table "${u.table}"`);
  if (b.takeout !== void 0) {
    if (!Array.isArray(b.takeout)) err(c, "$.body.takeout", "must be a list");
    else b.takeout.forEach((t, i) => {
      const p = `$.body.takeout[${i}]`;
      if (!isObj(t)) return err(c, p, "must be an object");
      const from = str(c, t, "from", p, { required: true });
      const m = from ? TAKEOUT_FROM.exec(from) : null;
      if (from && !m) err(c, `${p}.from`, 'must be "table:<id>" or "thing:<id>"');
      else if (m && m[1] === "table" && !tableIds.has(m[2])) err(c, `${p}.from`, `no table "${m[2]}"`);
      else if (m && m[1] === "thing" && !thingIds.has(m[2])) err(c, `${p}.from`, `no thing "${m[2]}"`);
      description(c, t, p);
    });
  }
  return done();
}
function parseWorld(text, maxBytes = LIMITS.bytes) {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > maxBytes) return { ok: false, errors: [{ path: "$", message: `record is ${bytes} bytes, cap is ${maxBytes}` }], warnings: [] };
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: [{ path: "$", message: `not JSON: ${e.message}` }], warnings: [] };
  }
  const res = validateWorld(data);
  return res.ok ? { ...res, record: data } : res;
}

// packages/world/src/roll.ts
var enc = new TextEncoder();

// ../../../tmp/p2src.ts
function loadWorld(text) {
  try {
    const r = parseWorld(text);
    return r.ok ? { ok: true, world: r.record } : { ok: false, errors: r.errors.map((e) => `${e.path}: ${e.message}`) };
  } catch (e) {
    return { ok: false, errors: [String(e)] };
  }
}
export {
  loadWorld
};
