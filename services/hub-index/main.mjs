// The hub index service: serves the index and keeps reading collections in the background.
//   node services/hub-index/main.mjs      (settings: environment, see config.mjs and DEPLOY.md)
import { config } from './config.mjs';
import { openStore, seed } from './store.mjs';
import { makeLookup } from './lookup.mjs';
import { limiter } from './ratelimit.mjs';
import { makeServer } from './server.mjs';

const store = openStore(config.dataDir);
const seeded = seed(store, config.seedFrom);
const lookup = makeLookup(store);
const server = makeServer(store, lookup, limiter(config.rate));
server.listen(config.port, config.host, () => console.log(`hub-index on ${config.host}:${config.port} · ${store.sources.size} collections${seeded ? ` (${seeded} seeded)` : ''}`));
setInterval(() => { try { const n = seed(store, config.seedFrom); if (n) console.log(`refreshed ${n} lists from the repo`); } catch (e) { console.error('seed:', e.message); } }, 3_600_000);
let busy = false;
setInterval(async () => { if (busy) return; busy = true; try { await lookup.work(); } catch (e) { console.error('worker:', e.message); } finally { busy = false; } }, config.workerEveryMs);
