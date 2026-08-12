import BetterSqlite3 from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

export type DB = BetterSqlite3.Database;

export function openDb(): DB {
  const dataDir = path.join(process.cwd(), "data");

  fs.mkdirSync(dataDir, { recursive: true });

  const db = new BetterSqlite3(
    path.join(dataDir, "surfing-alien.sqlite")
  );

  db.exec(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      content TEXT NOT NULL,
      confidence REAL NOT NULL,
      source TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      pinned INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  try {
    db.prepare(`
      ALTER TABLE memories
      ADD COLUMN pinned INTEGER DEFAULT 0
    `).run();
  } catch {
    // Column already exists.
  }

  return db;
}
