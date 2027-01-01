// D1の表は初回アクセス時に自動で作る
export async function open(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT, label TEXT, model TEXT, os TEXT, browser TEXT, is_open INTEGER, first_seen INTEGER, last_seen INTEGER)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS config (k TEXT PRIMARY KEY, v TEXT)').run();
  await db.prepare('CREATE TABLE IF NOT EXISTS catches (uid TEXT PRIMARY KEY, device TEXT, data TEXT, deleted INTEGER, seq INTEGER)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS catches_seq ON catches (seq)').run();
  return db;
}
export const seedDeleted = async db => (await db.prepare("SELECT v FROM config WHERE k = 'seedDeleted'").first())?.v === '1';
