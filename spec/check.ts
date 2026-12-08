// Checks spec/graph.json against the repo. Run: node spec/check.ts
// Fails when a doc section, code symbol, test, conformance section or runner
// the graph names is missing, or when a conformance section on disk (or in the
// conformance README) isn't in the graph. Keeps docs, code and checks in step.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadGraph, read, exists, slugs, defines, sectionsOnDisk, ROOT } from "./lib.ts";
const FIX = process.argv.includes("--fix");

const g = loadGraph();
const errors: string[] = [];
const err = (m: string) => errors.push(m);
const ids = new Set(g.concepts.map((c) => c.id));
const disk = sectionsOnDisk();
const slugCache = new Map<string, Set<string>>();

if (ids.size !== g.concepts.length) err("duplicate concept ids");

for (const c of g.concepts) {
  const at = `concept ${c.id}`;
  if (!c.docs.length) err(`${at}: no doc sections`);
  for (const d of c.docs) {
    const [file, anchor] = d.split("#");
    if (!exists(file)) { err(`${at}: doc ${file} missing`); continue; }
    if (!anchor) continue;
    if (!slugCache.has(file)) slugCache.set(file, slugs(read(file)));
    if (!slugCache.get(file)!.has(anchor)) err(`${at}: no heading #${anchor} in ${file}`);
  }
  for (const s of c.code) {
    if (!exists(s.file)) err(`${at}: code file ${s.file} missing`);
    else if (!defines(s.file, s.symbol)) err(`${at}: ${s.file} doesn't define ${s.symbol}`);
  }
  for (const t of c.tests) if (!exists(t)) err(`${at}: test ${t} missing`);
  for (const s of c.conformance) if (!disk.includes(s)) err(`${at}: conformance section ${s} has no conformance/cases/${s}.json`);
  for (const dep of c.depends_on) if (!ids.has(dep)) err(`${at}: depends on unknown concept ${dep}`);
}

// Every conformance section on disk belongs to a concept.
const covered = new Set(g.concepts.flatMap((c) => c.conformance));
for (const s of disk) if (!covered.has(s)) err(`conformance section ${s} isn't linked to any concept in spec/graph.json`);

// Implementations: paths and runners exist, sections are real.
for (const i of g.implementations) {
  if (!exists(i.path)) err(`implementation ${i.id}: path ${i.path} missing`);
  if (!exists(i.runner_file)) err(`implementation ${i.id}: runner ${i.runner_file} missing`);
  for (const s of i.sections) if (!disk.includes(s)) err(`implementation ${i.id}: unknown section ${s}`);
  // The runner should mention each section it claims (by name or by cases file).
  const src = read(i.runner_file);
  for (const s of i.sections) {
    if (!src.includes(s) && !/readdirSync|DirAccess|read_dir|cases\/\*|glob/.test(src)) err(`implementation ${i.id}: runner ${i.runner_file} never mentions ${s}`);
  }
}

// The conformance README's "who passes what" table is generated from the graph.
// `node spec/check.ts --fix` rewrites it.
const ORDER = ["caps", "envelope", "world-validate", "thing-validate", "encounter-validate", "hash", "roll", "takeout", "ed25519", "witness-message", "license", "chunk-validate", "layout"];
const cols = [...ORDER.filter((s) => disk.includes(s)), ...disk.filter((s) => !ORDER.includes(s))];
const table = [
  `| Implementation | Runner | ${cols.join(" | ")} |`,
  `| --- | --- | ${cols.map(() => "---").join(" | ")} |`,
  ...g.implementations.map((i) => `| ${i.name} | \`${i.runner}\` | ${cols.map((s) => (i.sections.includes(s) ? "✓" : "–")).join(" | ")} |`),
].join("\n");
let readme = read("conformance/README.md");
const tableRe = /\| Implementation \| Runner \|[^\n]*\n(\|[^\n]*\n?)+/;
if (!tableRe.test(readme)) err("conformance/README.md has no 'Implementation | Runner' table");
else if (!readme.includes(table)) {
  if (FIX) { readme = readme.replace(tableRe, table + "\n"); writeFileSync(join(ROOT, "conformance/README.md"), readme); console.log("spec/check: rewrote the table in conformance/README.md"); }
  else err("conformance/README.md 'who passes what' table doesn't match spec/graph.json (run: node spec/check.ts --fix)");
}
for (const s of disk) if (!readme.includes(`\`${s}\``)) err(`conformance/README.md doesn't mention section \`${s}\``);

if (errors.length) {
  console.error(`spec/check: ${errors.length} problem(s)\n- ` + errors.join("\n- "));
  console.error("\nFix the repo or spec/graph.json. See spec/README.md.");
  process.exit(1);
}
console.log(`spec/check: ok (${g.concepts.length} concepts, ${g.implementations.length} implementations, ${disk.length} conformance sections)`);
