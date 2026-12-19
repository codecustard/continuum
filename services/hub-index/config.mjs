// Settings for the hub index service. Everything comes from the environment; nothing about the
// box (address, keys) lives in the repo. See DEPLOY.md.
const env = (k, d) => process.env[k] ?? d;
const num = (k, d) => Number(process.env[k] ?? d);
export const config = {
  port: num('PORT', 8787),
  host: env('HOST', '127.0.0.1'), // Caddy in front; not exposed directly
  dataDir: env('DATA_DIR', new URL('./data/', import.meta.url).pathname),
  allowOrigin: env('ALLOW_ORIGIN', '*'), // read-only public data; set to the Pages origin if wanted
  trustProxy: env('TRUST_PROXY', '1') === '1', // take the client IP from X-Forwarded-For (Caddy sets it)
  roninRpc: env('RONIN_RPC', 'https://api.roninchain.com/rpc'),
  icpHost: env('ICP_HOST', 'https://icp-api.io'),
  ipfsGateway: env('IPFS_GATEWAY', 'https://ipfs.io/ipfs/'),
  timeoutMs: num('OUTSIDE_TIMEOUT_MS', 8000), // every outside call
  pauseMs: num('OUTSIDE_PAUSE_MS', 150), // between the worker's calls
  firstPage: 20,
  readsPerSourcePerDay: num('READS_PER_SOURCE_PER_DAY', 2000),
  maxItemsPerSource: num('MAX_ITEMS_PER_SOURCE', 5000),
  newSourcesPerDay: num('NEW_SOURCES_PER_DAY', 25),
  rate: { perMinute: num('RATE_PER_MINUTE', 60), lookupsPerHour: num('LOOKUPS_PER_HOUR', 6) },
  workerEveryMs: num('WORKER_EVERY_MS', 60_000),
  seedFrom: env('SEED_FROM', new URL('../../site/hub/', import.meta.url).pathname), // the Hub's built lists
};
