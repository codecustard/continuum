// Settings for the hub index. Defaults here; override with environment variables (Node) or
// [vars] in wrangler.toml (Worker). Nothing about accounts, keys or servers lives in the repo.
export function configFrom(env = {}) {
  const s = (k, d) => (env[k] == null || env[k] === '' ? d : String(env[k]));
  const n = (k, d) => Number(s(k, d));
  return {
    allowOrigin: s('ALLOW_ORIGIN', '*'),
    hubPage: s('HUB_PAGE', 'https://codecustard.github.io/continuum/hub/#outside'), // where a person opening / lands
    roninRpc: s('RONIN_RPC', 'https://api.roninchain.com/rpc'),
    icpHost: s('ICP_HOST', 'https://icp-api.io'),
    icpVerify: s('ICP_VERIFY', '1') === '1', // check node signatures on ICP query answers (costs CPU and one call)
    ipfsGateway: s('IPFS_GATEWAY', 'https://ipfs.io/ipfs/'),
    timeoutMs: n('OUTSIDE_TIMEOUT_MS', 8000),
    callsPerRequest: n('CALLS_PER_REQUEST', 45), // Workers free plan: 50 outside calls per invocation
    firstPage: n('FIRST_PAGE', 15),
    readsPerSourcePerDay: n('READS_PER_SOURCE_PER_DAY', 2000),
    maxItemsPerSource: n('MAX_ITEMS_PER_SOURCE', 5000),
    newSourcesPerDay: n('NEW_SOURCES_PER_DAY', 25),
    perMinute: n('RATE_PER_MINUTE', 60),
    lookupsPerHour: n('LOOKUPS_PER_HOUR', 6),
  };
}
