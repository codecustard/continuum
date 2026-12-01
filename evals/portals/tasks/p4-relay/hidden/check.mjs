import { spawn } from 'node:child_process';
import { join } from 'node:path';
const [relayPkg] = process.argv.slice(2);
const { startRelay } = await import(join(relayPkg, 'src/relay.ts'));
const relay = await startRelay({ port: 0 });
const url = `ws://127.0.0.1:${relay.port}`;
const seen = { moved: false, said: false };
const ws = new WebSocket(url);
await new Promise((ok) => (ws.onopen = ok));
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.t === 'moved' && m.place === 'dock' && Math.abs(m.at.x - 0.4) < 1e-9 && Math.abs(m.at.y - 0.8) < 1e-9) seen.moved = true;
  if (m.t === 'said' && m.text === 'hello from the agent') seen.said = true;
};
ws.send(JSON.stringify({ t: 'join', world: 'suikoi/world:the-pond', handle: 'dock-friend', engine: 'checker' }));
await new Promise((r) => setTimeout(r, 100));
ws.send(JSON.stringify({ t: 'move', place: 'dock', at: { x: 0.6, y: 0.7 } }));
const out = await new Promise((ok) => {
  const p = spawn('node', ['client.mjs', url, 'agent-1'], { stdio: ['ignore', 'pipe', 'inherit'] });
  let s = '';
  p.stdout.on('data', (d) => (s += d));
  const t = setTimeout(() => p.kill(), 15000);
  p.on('exit', (code) => { clearTimeout(t); ok({ code, s }); });
});
let pass = 0;
const checks = [['moved to the dock', seen.moved], ['said hello', seen.said], ['printed the other handle', out.s.includes('dock-friend')], ['exited 0', out.code === 0]];
for (const [name, ok] of checks) { if (ok) pass++; else console.log('FAIL', name); }
console.log(`${pass}/${checks.length}`);
ws.close();
await relay.close();
process.exit(pass === checks.length ? 0 : 1);
