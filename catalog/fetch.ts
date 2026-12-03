// Downloads a snapshot of every blob in catalog/sources.json into catalog/records/ (network).
//   node catalog/fetch.ts            # only missing snapshots
//   node catalog/fetch.ts --all      # refresh all (Walrus blobs never change; this re-checks they're still stored)
// Behind a proxy, run with NODE_USE_ENV_PROXY=1 (Node 22.21+), or fetch with curl into the same paths.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const here = (p: string) => new URL(p, import.meta.url);
const AGG = process.env.WALRUS_AGGREGATOR ?? 'https://aggregator.walrus-testnet.walrus.space';
const MAX = 512 * 1024; // docs/content.md#limits
const { records } = JSON.parse(readFileSync(here('sources.json'), 'utf8'));
let bad = 0;
for (const { walrus } of records) {
  const file = here(`records/${walrus}.json`);
  if (existsSync(file) && !process.argv.includes('--all')) continue;
  try {
    const r = await fetch(`${AGG}/v1/blobs/${walrus}`, { signal: AbortSignal.timeout(20_000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > MAX) throw new Error(`${buf.length} bytes, cap ${MAX}`);
    JSON.parse(buf.toString('utf8'));
    writeFileSync(file, buf);
    console.log(`ok   ${walrus} (${buf.length} bytes)`);
  } catch (e) {
    bad++;
    console.error(`FAIL ${walrus}: ${(e as Error).message}`);
  }
}
process.exit(bad ? 1 : 0);
