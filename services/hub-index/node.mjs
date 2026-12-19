// Run the hub index with Node (local runs and tests): JSON files instead of D1, a timer instead of
// Cron Triggers.   DATA_DIR=./data PORT=8787 node services/hub-index/node.mjs
import { createServer } from 'node:http';
import { lookup } from 'node:dns/promises';
import { configFrom } from './config.mjs';
import { memoryStore } from './store-memory.mjs';
import { makeApp } from './app.mjs';
import { seedRows } from './seed.mjs';

const cfg = configFrom(process.env);
const store = memoryStore(process.env.DATA_DIR || new URL('./data/', import.meta.url).pathname);
for (const { source, items } of seedRows(new URL('../../site/hub/', import.meta.url).pathname)) {
  if (!(await store.getSource(source.id))) { await store.putSource(source); await store.replaceItems(source.id, items); }
}
store.flush();
const resolve = async (h) => (await lookup(h, { all: true })).map((a) => a.address);
const app = makeApp({ store, cfg, resolve });
const trust = process.env.TRUST_PROXY === '1';
createServer(async (req, res) => {
  const ip = (trust && String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim()) || req.socket.remoteAddress;
  const r = await app.handle(new Request(`http://local${req.url}`, { method: req.method }), ip);
  res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1', () => console.log(`hub-index on :${process.env.PORT || 8787}`));
let busy = false;
setInterval(async () => { if (busy) return; busy = true; try { await app.cron(); } catch (e) { console.error('cron:', e.message); } finally { busy = false; } }, Number(process.env.CRON_EVERY_MS || 900_000));
