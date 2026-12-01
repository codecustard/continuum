const [url, handle] = process.argv.slice(2);
const ws = new WebSocket(url);
const others = new Map();
let done = false;
const finish = (who) => {
  if (done) return;
  done = true;
  if (who) console.log(who);
  ws.send(JSON.stringify({ t: 'leave' }));
  ws.close();
  setTimeout(() => process.exit(0), 50);
};
ws.onopen = () => ws.send(JSON.stringify({ t: 'join', world: 'suikoi/world:the-pond', handle, engine: 'agent-engine', look: { shape: 'cube' } }));
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.t === 'welcome') {
    for (const p of m.snapshot.players) if (p.id !== m.id) others.set(p.id, p);
    ws.send(JSON.stringify({ t: 'move', place: 'dock', at: { x: 0.4, y: 0.8 } }));
    ws.send(JSON.stringify({ t: 'say', text: 'hello from the agent' }));
  } else if (m.t === 'joined') others.set(m.player.id, m.player);
  else if (m.t === 'moved' && others.has(m.id)) Object.assign(others.get(m.id), { place: m.place, at: m.at });
  const there = [...others.values()].find((p) => p.place === 'dock');
  if (there && m.t !== 'welcome') finish(there.handle);
  else if (there) setTimeout(() => finish(there.handle), 200);
};
setTimeout(() => finish(null), 5000);
