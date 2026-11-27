-- ───────────────────────────────────────────────────────────
-- Canopy SaaS — Cloudflare D1 (SQLite) Relational Schema
-- Run once:
--   npx wrangler d1 execute canopy-db --local --file=./schema.sql
--   npx wrangler d1 execute canopy-db --remote --file=./schema.sql
-- ───────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS farms (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'My Farm',
  owner TEXT NOT NULL DEFAULT '',
  lat REAL NOT NULL DEFAULT -28.6955,
  lng REAL NOT NULL DEFAULT 153.3352,
  address TEXT NOT NULL DEFAULT '',
  climate TEXT NOT NULL DEFAULT 'subtropical',
  area_ha REAL NOT NULL DEFAULT 2,
  currency TEXT NOT NULL DEFAULT 'AUD',
  elevation REAL,
  onboarded INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

-- Relational table for every collection item (features, guilds, plantings,
-- tasks, harvests, animals, animalLogs, water, soilTests, compost, seeds,
-- journal, customPlants, chat).
CREATE TABLE IF NOT EXISTS farm_items (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection TEXT NOT NULL,
  id TEXT NOT NULL,
  sort_idx INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, collection, id)
);
CREATE INDEX IF NOT EXISTS idx_farm_items_user_col ON farm_items(user_id, collection, sort_idx);


CREATE TABLE IF NOT EXISTS password_resets (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
