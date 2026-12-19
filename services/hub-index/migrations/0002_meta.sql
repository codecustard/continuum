-- Small facts about the service itself, e.g. the last cron run (shown on /health).
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
