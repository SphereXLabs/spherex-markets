import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DAY = 86_400_000;

/** Opens (and creates) the SQLite database. Pass ':memory:' in tests. */
export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT UNIQUE,
      password TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS portfolio_items (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL,
      amount REAL NOT NULL, buy_price REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS portfolio_user ON portfolio_items(user_id);
    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL,
      condition TEXT NOT NULL, target REAL NOT NULL,
      created_at TEXT NOT NULL, triggered_at TEXT, triggered_price REAL
    );
    CREATE INDEX IF NOT EXISTS alerts_user ON alerts(user_id);
    CREATE TABLE IF NOT EXISTS watchlist (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL,
      added_at TEXT NOT NULL,
      UNIQUE (user_id, type, symbol)
    );
    CREATE TABLE IF NOT EXISTS signal_snapshots (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS signals_user ON signal_snapshots(user_id);
  `);

  const statements = new Map();
  const sql = (text) => {
    if (!statements.has(text)) statements.set(text, db.prepare(text));
    return statements.get(text);
  };

  function tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  /** Drops expired sessions and anonymous users nobody can reach any more. */
  function purge(now = Date.now()) {
    sql('DELETE FROM sessions WHERE expires_at < ?').run(now);
    sql(`DELETE FROM users WHERE username IS NULL AND created_at < ?
         AND id NOT IN (SELECT user_id FROM sessions)`).run(now - DAY);
  }

  return { sql, tx, purge, close: () => db.close() };
}
