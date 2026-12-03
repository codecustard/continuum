// One command: relay + static files on http://127.0.0.1:8787/
import { startRelay } from '@continuum/relay';
import { fileURLToPath } from 'node:url';

const port = Number(process.env.PORT ?? 8787);
const relay = await startRelay({ port, demoRecords: true, staticDir: fileURLToPath(new URL('../public', import.meta.url)), log: (s) => console.log(new Date().toISOString().slice(11, 19), s) });
console.log(`Portals demo: http://127.0.0.1:${relay.port}/   (2D: /flat.html, 3D: /3d.html; relay on the same port)`);
