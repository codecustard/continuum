-- The hub index in D1.
CREATE TABLE IF NOT EXISTS sources (id TEXT PRIMARY KEY, chain TEXT, address TEXT, status TEXT, hidden INTEGER DEFAULT 0, added TEXT, data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS sources_address ON sources (chain, address);
CREATE TABLE IF NOT EXISTS items (source TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL, ref TEXT, name TEXT, what TEXT, image TEXT, type TEXT, PRIMARY KEY (source, key));
CREATE INDEX IF NOT EXISTS items_order ON items (source, n);
CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, n INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS hits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL);
