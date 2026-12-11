// Shared helpers for spec/check.ts and spec/impact.ts. No dependencies.
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
export const exists = (p: string) => existsSync(join(ROOT, p));
export const isDir = (p: string) => exists(p) && statSync(join(ROOT, p)).isDirectory();
export const ls = (p: string) => readdirSync(join(ROOT, p));

export type Sym = { file: string; symbol: string };
export type Concept = {
  id: string; name: string; summary: string;
  docs: string[]; code: Sym[]; tests: string[]; conformance: string[]; depends_on: string[];
};
export type Impl = { id: string; name: string; path: string; runner: string; runner_file: string; sections: string[] };
export type Graph = { concepts: Concept[]; implementations: Impl[] };

export const loadGraph = (): Graph => JSON.parse(read("spec/graph.json"));

// GitHub heading slugs, including the -1, -2 suffixes for repeated headings.
export function slugs(md: string): Set<string> {
  const out = new Set<string>();
  const seen = new Map<string, number>();
  let fence = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (fence) continue;
    const m = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = m[1].replace(/`/g, "").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

// Does `file` define `symbol`? Language picked by extension.
export function defines(file: string, symbol: string): boolean {
  const src = read(file);
  const s = symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pats: Record<string, RegExp> = {
    ts: new RegExp(`export\\s+(async\\s+)?(function|const|let|class|type|interface)\\s+${s}\\b`),
    gd: new RegExp(`^(static\\s+)?func\\s+${s}\\s*\\(|^(const|var)\\s+${s}\\b`, "m"),
    hpp: new RegExp(`^(inline\\s+)?[\\w:<>&]+\\s+${s}\\s*\\(|^struct\\s+${s}\\b`, "m"),
    cs: new RegExp(`\\b(class|struct)\\s+${s}\\b|\\bstatic\\s+[\\w<>]+\\s+${s}\\s*\\(`),
    move: new RegExp(`public\\s+(entry\\s+)?fun\\s+${s}\\b|^\\s*entry\\s+fun\\s+${s}\\b`, "m"),
  };
  const ext = file.split(".").pop()!;
  const re = pats[ext];
  if (!re) throw new Error(`no symbol rule for .${ext}`);
  return re.test(src);
}

export function sectionsOnDisk(): string[] {
  return ls("conformance/cases").filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();
}
