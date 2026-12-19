// The index in Cloudflare D1 (migrations/0001_init.sql).
export function d1Store(db) {
  const row = (r) => (r ? JSON.parse(r.data) : null);
  return {
    flush() {},
    async getSource(id) { return row(await db.prepare('SELECT data FROM sources WHERE id = ?').bind(id).first()); },
    async findAddress(chain, address) { return row(await db.prepare('SELECT data FROM sources WHERE chain = ? AND lower(address) = lower(?)').bind(chain, address).first()); },
    async listSources() {
      const { results } = await db.prepare('SELECT s.data, (SELECT count(*) FROM items i WHERE i.source = s.id) AS count FROM sources s ORDER BY s.added').all();
      return results.map((r) => ({ ...JSON.parse(r.data), count: r.count }));
    },
    async putSource(s) {
      await db.prepare('INSERT INTO sources (id, chain, address, status, hidden, added, data) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET chain = excluded.chain, address = excluded.address, status = excluded.status, hidden = excluded.hidden, data = excluded.data')
        .bind(s.id, s.chain ?? null, s.address ?? null, s.status, s.hidden ? 1 : 0, s.added ?? null, JSON.stringify(s)).run();
    },
    async addItems(id, list, max) {
      const have = (await db.prepare('SELECT count(*) AS c, coalesce(max(n), 0) AS m FROM items WHERE source = ?').bind(id).first());
      let room = max - have.c, n = have.m;
      const stmts = [];
      for (const it of list) { if (!it.name || !it.image || room <= 0) continue; room--; stmts.push(db.prepare('INSERT OR IGNORE INTO items (source, key, n, ref, name, what, image, type) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, it.key, ++n, it.ref, it.name, it.what ?? '', it.image, it.type ?? null)); }
      if (!stmts.length) return 0;
      const res = await db.batch(stmts);
      return res.reduce((a, r) => a + (r.meta?.changes ?? 0), 0);
    },
    async countItems(id) { return (await db.prepare('SELECT count(*) AS c FROM items WHERE source = ?').bind(id).first()).c; },
    async pageItems(id, offset, limit) { return (await db.prepare('SELECT key, ref, name, what, image, type FROM items WHERE source = ? ORDER BY n LIMIT ? OFFSET ?').bind(id, limit, offset).all()).results; },
    async search(q, limit) {
      const like = '%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
      return (await db.prepare("SELECT i.source, i.key, i.ref, i.name, i.what, i.image, i.type FROM items i JOIN sources s ON s.id = i.source WHERE s.hidden = 0 AND s.status != 'skipped' AND i.name LIKE ? ESCAPE '\\' ORDER BY i.source, i.n LIMIT ?").bind(like, limit).all()).results;
    },
    async newOn(day) { return (await db.prepare('SELECT n FROM days WHERE day = ?').bind(day).first())?.n ?? 0; },
    async countNew(day) { await db.prepare('INSERT INTO days (day, n) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET n = n + 1').bind(day).run(); },
    async hit(key, windowMs, limit, now) {
      const r = await db.prepare('INSERT INTO hits (key, n, reset) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET n = CASE WHEN reset <= ?3 THEN 1 ELSE n + 1 END, reset = CASE WHEN reset <= ?3 THEN ?2 ELSE reset END RETURNING n')
        .bind(key, now + windowMs, now).first();
      return r.n <= limit;
    },
    async getMeta(key) { const r = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(key).first(); return r ? JSON.parse(r.value) : null; },
    async setMeta(key, v) { await db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(key, JSON.stringify(v)).run(); },
    async sweep(now) { await db.prepare('DELETE FROM hits WHERE reset <= ?').bind(now).run(); },
  };
}
