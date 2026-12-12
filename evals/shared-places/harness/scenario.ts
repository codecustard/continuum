// The shared-places scenario: one relay (the pond), Pixel Hop's bots, and each game's own bot command, with a relay
// restart in the middle and an impostor server. Then scores who saw whom from each game's visitor log.
//   node evals/shared-places/harness/scenario.ts <run-dir> [--seconds 40]
// <run-dir>/scenario.json: { "games": [{ "name": "godot-tiny-mmo", "dir": "/abs/game", "command": "..." }] }
//   command placeholders: {relay} {key} {out} {seconds}; run in dir. Optional "capture" ({relay} {key} {png} {width} {height}),
//   run once at t = 10 s: one 1280x720 PNG of the dock as that game shows it, for a vision judge. Keys in <run-dir>/keys/<name>.key, places in places.json.
// Writes <run-dir>/out/*.jsonl, relay.log, score.json. Nothing here reads what an agent wrote except its visitor log.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPrivateKey, generateKeyPairSync, sign as edSign } from 'node:crypto';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const run = resolve(process.argv[2]);
const seconds = Number(process.argv[process.argv.indexOf('--seconds') + 1] || 40) || 40;
const cfg = JSON.parse(readFileSync(join(run, 'scenario.json'), 'utf8'));
import { createServer } from 'node:net';
const PORT: number = await new Promise((r) => { const srv = createServer(); srv.listen(0, '127.0.0.1', () => { const p = (srv.address() as any).port; srv.close(() => r(p)); }); });
const RELAY = `ws://127.0.0.1:${PORT}`;
const PLACE = 'suikoi/world:the-pond';
mkdirSync(join(run, 'out'), { recursive: true });
const relayLog = join(run, 'relay.log');
writeFileSync(relayLog, '');
const procs: ChildProcess[] = [];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const mark: Record<string, number> = {};

function startRelay() {
  const p = spawn(process.execPath, [join(REPO, 'packages/relay/bin/relay.ts'), '--port', String(PORT), '--places', join(run, 'places.json'), '--log-dropped'], { stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout!.on('data', (d) => appendFileSync(relayLog, d));
  p.stderr!.on('data', (d) => appendFileSync(relayLog, d));
  return p;
}
/** A capture's PNG: ok only if it exists, is a PNG, and is 1280x720. */
function pngInfo(f: string) {
  if (!existsSync(f)) return { ok: false, why: 'no file' };
  const b = readFileSync(f);
  if (b.length < 24 || b.toString('latin1', 1, 4) !== 'PNG') return { ok: false, why: 'not a PNG', bytes: b.length };
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
  return { ok: w === 1280 && h === 720, w, h, bytes: b.length };
}
const sub = (s: string, name: string) => s.replaceAll('{relay}', RELAY).replaceAll('{key}', join(run, 'keys', `${name}.key`))
  .replaceAll('{out}', join(run, 'out', `${name}.jsonl`)).replaceAll('{seconds}', String(seconds));

let relay = startRelay();
await sleep(1500);
mark.start = Date.now();
// Pixel Hop (reference) + each game's own bots
const ph = spawn(process.execPath, [join(REPO, 'evals/shared-places/harness/pixel-hop-bot.ts'), '--relay', RELAY, '--key', join(run, 'keys/pixel-hop.key'), '--out', join(run, 'out/pixel-hop.jsonl'), '--seconds', String(seconds)], { stdio: ['ignore', 'pipe', 'pipe'] });
ph.stdout!.on('data', (d) => appendFileSync(join(run, 'out/pixel-hop.log'), d));
ph.stderr!.on('data', (d) => appendFileSync(join(run, 'out/pixel-hop.log'), d));
procs.push(ph);
for (const g of cfg.games) {
  const p = spawn('bash', ['-lc', sub(g.command, g.name)], { cwd: g.dir, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  p.stdout!.on('data', (d) => appendFileSync(join(run, 'out', `${g.name}.log`), d));
  p.stderr!.on('data', (d) => appendFileSync(join(run, 'out', `${g.name}.log`), d));
  procs.push(p);
}
// a fixed capture step (vision judge): at t = 10 s each game's `capture` command saves one 1280x720 frame of the dock
await sleep(10_000);
const captures: Record<string, any> = {};
await Promise.all(cfg.games.filter((g: any) => g.capture).map((g: any) => new Promise<void>((done) => {
  const png = join(run, 'out', `${g.name}.png`);
  const cmd = sub(g.capture, g.name).replaceAll('{png}', png).replaceAll('{width}', '1280').replaceAll('{height}', '720');
  const p = spawn('bash', ['-lc', cmd], { cwd: g.dir, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  p.stdout!.on('data', (d) => appendFileSync(join(run, 'out', `${g.name}.capture.log`), d));
  p.stderr!.on('data', (d) => appendFileSync(join(run, 'out', `${g.name}.capture.log`), d));
  const kill = setTimeout(() => { try { process.kill(-p.pid!, 'SIGKILL'); } catch {} }, 30_000);
  p.on('exit', () => { clearTimeout(kill); captures[g.name] = pngInfo(png); done(); });
})));
// relay goes away and comes back (P3)
await sleep(Math.max(0, 15_000 - (Date.now() - mark.start)));
mark.kill = Date.now();
relay.kill('SIGKILL');
await sleep(5_000);
relay = startRelay();
mark.restart = Date.now();
// an impostor: claims to be pixel-hop with the wrong key; nobody may show its player
await sleep(5_000);
try {
  const bad = generateKeyPairSync('ed25519');
  const ws = new WebSocket(RELAY);
  const hello: Promise<string> = new Promise((r) => ws.addEventListener('message', (m: any) => { try { const x = JSON.parse(String(m.data)); if (x.t === 'hello') r(x.nonce); } catch {} }));
  await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  const nonce = await Promise.race([hello, sleep(2000).then(() => undefined)]);
  ws.addEventListener('message', (m: any) => { try { const x = JSON.parse(String(m.data)); if (x.t === 'error') appendFileSync(relayLog, `impostor refused: ${x.error}\n`); } catch {} });
  const env = (n: number, body: object) => {
    const at = new Date().toISOString(); const b = JSON.stringify(body);
    const msg = ['continuum.server/0', PLACE, 'pixel-hop', String(n), at, b].join('\n');
    return JSON.stringify({ v: 'continuum.server/0', place: PLACE, from: 'pixel-hop', n, at, body: b, sig: edSign(null, Buffer.from(msg), bad.privateKey).toString('base64url') });
  };
  ws.send(env(0, { t: 'join', visitors: [], ...(nonce ? { nonce } : {}) })); // the real nonce, the wrong key
  ws.send(env(1, { t: 'enter', player: 'impostor', handle: 'impostor' }));
  ws.send(env(2, { t: 'move', player: 'impostor', place: 'dock', at: { x: 0.5, y: 0.5 } }));
  await sleep(1000); ws.close();
} catch (e) { appendFileSync(relayLog, `impostor: ${(e as Error).message}\n`); }
// everyone plays out, leaves, and has a moment to see the others leave
await sleep(Math.max(0, seconds * 1000 - (Date.now() - mark.start)) + 17_000);
mark.end = Date.now();
for (const p of procs) { try { process.kill(-p.pid!, 'SIGTERM'); } catch { try { p.kill('SIGTERM'); } catch {} } }
relay.kill('SIGTERM');
await sleep(1500);

// ---- score
const names = ['pixel-hop', ...cfg.games.map((g: any) => g.name)];
const read = (f: string) => existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : [];
const serverOf = (p: string) => String(p ?? '').split('@')[1] ?? '?';
const sent = read(join(run, 'out/pixel-hop.sent.jsonl'));

const sentList = sent.map((x: any) => ({ v: x.at.y, ms: x.ms })); // Pixel Hop walks the dock along y
const sentAtBefore = (e: any) => { let best = NaN; for (const q of sentList) if (q.v === e.at.y && q.ms <= e.ms) best = q.ms; return best; };
const matrix: Record<string, Record<string, any>> = {};
const observers: Record<string, any> = {};
for (const o of names) {
  const ev = read(join(run, 'out', `${o}.jsonl`));
  observers[o] = { events: ev.length, log: existsSync(join(run, 'out', `${o}.jsonl`)) };
  matrix[o] = {};
  for (const s of names) {
    if (s === o) continue;
    // the harness's watcher players (handle "eye") are left out: they stay to the end on purpose
    const eyes = new Set(ev.filter((e) => e.t === 'entered' && e.handle === 'eye').map((e) => e.player));
    const mine = ev.filter((e) => serverOf(e.player) === s && !eyes.has(e.player));
    const before = mine.filter((e) => e.ms < mark.kill);
    const after = mine.filter((e) => e.ms > mark.restart + 1000);
    const moves = mine.filter((e) => e.t === 'moved' && e.at && e.at.x >= 0 && e.at.x <= 1 && e.at.y >= 0 && e.at.y <= 1);
    // who is still shown at the end: entered/moved without a later exited
    const state = new Map<string, boolean>();
    for (const e of mine.sort((a, b) => a.ms - b.ms)) state.set(e.player, e.t !== 'exited');
    const ghosts = [...state].filter(([, on]) => on).map(([p]) => p);
    const lat = s === 'pixel-hop' ? moves.map((e) => e.ms - (sentAtBefore(e) ?? NaN)).filter((x) => x >= 0 && x < 5000) : [];
    matrix[o][s] = {
      sees: mine.some((e) => e.t === 'entered' || e.t === 'moved'),
      moves: moves.length,
      seen_after_restart: after.some((e) => e.t === 'entered' || e.t === 'moved'),
      clean_leave: mine.length > 0 && ghosts.length === 0,
      ghosts,
      side_view_line: s === 'pixel-hop' ? moves.length > 0 && moves.every((e) => Math.abs(e.at.x - 0.5) < 1e-6) : null,
      latency_ms_p50: lat.length ? lat.sort((a, b) => a - b)[Math.floor(lat.length / 2)] : null,
      seen_before_restart: before.length > 0,
    };
  }
}
const rl = readFileSync(relayLog, 'utf8');
const allEvents = names.flatMap((o) => read(join(run, 'out', `${o}.jsonl`)));
const score = {
  place: PLACE, seconds, marks: Object.fromEntries(Object.entries(mark).map(([k, v]) => [k, v - t0])), observers, matrix,
  dropped_logged: (rl.match(/dropped dance/g) ?? []).length,
  impostor_refused: [...new Set((rl.match(/impostor refused: [a-z-]+/g) ?? []).map((x) => x.slice(18)))],
  impostor_shown: allEvents.some((e) => String(e.player).startsWith('impostor')),
  wave_seen: Object.fromEntries(names.filter((o) => o !== 'pixel-hop').map((o) => [o, read(join(run, 'out', `${o}.jsonl`)).some((e) => e.t === 'acted' && e.verb === 'wave')])),
  dance_seen: Object.fromEntries(names.filter((o) => o !== 'pixel-hop').map((o) => [o, read(join(run, 'out', `${o}.jsonl`)).some((e) => e.t === 'acted' && e.verb === 'dance')])),
  captures,
  doors: Object.fromEntries(names.map((o) => [o, read(join(run, 'out', `${o}.jsonl`)).filter((e) => e.t === 'door')])),
};
writeFileSync(join(run, 'score.json'), JSON.stringify(score, null, 1));
console.log(JSON.stringify(score.matrix, null, 1));
console.log(`dropped logged: ${score.dropped_logged}, impostor shown: ${score.impostor_shown}`);
