// Per-IP limits: requests per minute, and lookups of unknown collections per hour.
export function limiter({ perMinute, lookupsPerHour }, now = () => Date.now()) {
  const hits = new Map(), looks = new Map();
  const take = (map, ip, limit, windowMs) => {
    const t = now(); const list = (map.get(ip) ?? []).filter((x) => t - x < windowMs);
    if (list.length >= limit) { map.set(ip, list); return false; }
    list.push(t); map.set(ip, list); return true;
  };
  setInterval(() => { const t = now(); for (const m of [hits, looks]) for (const [k, v] of m) if (!v.some((x) => t - x < 3_600_000)) m.delete(k); }, 600_000).unref();
  return { request: (ip) => take(hits, ip, perMinute, 60_000), lookup: (ip) => take(looks, ip, lookupsPerHour, 3_600_000) };
}
