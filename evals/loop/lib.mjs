import { spawnSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
export function run(cmd, args, cwd) {
  const p = spawnSync(cmd, args, { cwd, encoding: 'utf8', timeout: 120000 });
  return { ok: p.status === 0, out: (p.stdout ?? '') + (p.stderr ?? '') };
}
export function findFile(dir, name, depth = 3) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (f === name) return p;
    if (depth > 0 && f !== 'node_modules' && !f.startsWith('.') && statSync(p).isDirectory()) { const q = findFile(p, name, depth - 1); if (q) return q; }
  }
  return null;
}
export function report() {
  const checks = [];
  return {
    check(name, pass, detail = '') { checks.push({ name, pass: !!pass, detail: pass ? '' : String(detail ?? '') }); },
    done() {
      const passed = checks.filter((c) => c.pass).length;
      console.log(JSON.stringify({ passed, total: checks.length, checks }));
      process.exit(passed === checks.length ? 0 : 1);
    },
  };
}
