// What does a change touch? Run before editing, paste into the PR.
//   node spec/impact.ts roll                      # a concept id
//   node spec/impact.ts packages/world/src/roll.ts # a file (or folder prefix)
//   node spec/impact.ts witnessMessage             # a code symbol
//   node spec/impact.ts docs/world.md#doors        # a doc section
//   node spec/impact.ts --list                     # all concepts
// Prints the concepts it hits, everything linked to them, the concepts that
// depend on them, and the checks to run.
import { loadGraph, type Concept } from "./lib.ts";

const g = loadGraph();
const q = process.argv[2];
if (!q || q === "--help") { console.log("usage: node spec/impact.ts <concept | file | symbol | doc#section | --list>"); process.exit(q ? 0 : 1); }
if (q === "--list") { for (const c of g.concepts) console.log(`${c.id.padEnd(16)} ${c.name}`); process.exit(0); }

const norm = q.replace(/^\.\//, "");
const hit = (c: Concept) =>
  c.id === norm ||
  c.docs.some((d) => d === norm || d.split("#")[0] === norm) ||
  c.code.some((s) => s.symbol === norm || s.file === norm || s.file.startsWith(norm.replace(/\/?$/, "/"))) ||
  c.tests.some((t) => t === norm || t.startsWith(norm.replace(/\/?$/, "/"))) ||
  c.conformance.includes(norm.replace(/^conformance\/cases\/|\.json$/g, ""));
const direct = g.concepts.filter(hit);
if (!direct.length) {
  console.log(`No concept in spec/graph.json links to "${q}".`);
  console.log("If it's part of the standard, add it to spec/graph.json (see spec/README.md). Try --list.");
  process.exit(1);
}

// Concepts that depend on a hit one, transitively.
const byId = new Map(g.concepts.map((c) => [c.id, c]));
const downstream = new Set<string>();
const walk = (id: string) => { for (const c of g.concepts) if (c.depends_on.includes(id) && !downstream.has(c.id)) { downstream.add(c.id); walk(c.id); } };
direct.forEach((c) => walk(c.id));
direct.forEach((c) => downstream.delete(c.id));

const sections = new Set(direct.flatMap((c) => c.conformance));
const impls = g.implementations.filter((i) => i.sections.some((s) => sections.has(s)));
const uniq = <T,>(a: T[]) => [...new Set(a)];

console.log(`Impact of "${q}"\n`);
for (const c of direct) {
  console.log(`● ${c.id}: ${c.name}\n  ${c.summary}`);
  if (c.docs.length) console.log(`  docs:  ${c.docs.join(", ")}`);
  if (c.code.length) console.log(`  code:  ${c.code.map((s) => `${s.file} ${s.symbol}`).join("\n         ")}`);
  if (c.tests.length) console.log(`  tests: ${c.tests.join(", ")}`);
  if (c.conformance.length) console.log(`  conformance: ${c.conformance.join(", ")}`);
  if (c.depends_on.length) console.log(`  built on: ${c.depends_on.join(", ")}`);
  console.log();
}
if (downstream.size) {
  console.log("Also affected (built on the above):");
  for (const id of downstream) console.log(`  ${id}: ${byId.get(id)!.name}`);
  console.log();
}
if (impls.length) {
  console.log("Implementations that must still pass:");
  for (const i of impls) console.log(`  ${i.name}: ${i.runner}  [${i.sections.filter((s) => sections.has(s)).join(", ")}]`);
  console.log();
}
console.log("Run before you push:");
const runs = uniq([
  "npm test",
  ...(sections.size ? ["node conformance/generate.ts && git diff --exit-code conformance/", ...impls.map((i) => i.runner)] : []),
  "node spec/check.ts",
]);
for (const r of runs) console.log(`  ${r}`);
if (sections.size) console.log("\nChanging behavior in a conformance section is a spec change: write a proposal first (docs/proposals/).");
