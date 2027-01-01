import { json } from '../_auth.js';
import { open, seedDeleted } from '../_store.js';

export async function onRequestGet({ env }) {
  if (!env.DB) return json({ error: 'D1(DB)が未設定です。READMEの「管理画面」を参照' }, 501);
  const db = await open(env.DB);
  const { results } = await db.prepare('SELECT * FROM devices ORDER BY last_seen DESC').all();
  const catches = await db.prepare('SELECT uid, data FROM catches WHERE deleted = 0 ORDER BY seq DESC LIMIT 100').all();
  const total = (await db.prepare('SELECT COUNT(*) AS n FROM catches WHERE deleted = 0').first()).n;
  return json({ now: Date.now(), seedDeleted: await seedDeleted(db), devices: results, total, catches: catches.results.map(c => ({ uid: c.uid, ...JSON.parse(c.data) })) });
}
export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: 'D1(DB)が未設定です' }, 501);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return json({ error: '形式が不正です' }, 415);
  const b = await request.json().catch(() => null);
  const db = await open(env.DB);
  if (b?.action === 'seed' && typeof b.deleted === 'boolean') {
    await db.prepare("INSERT INTO config (k, v) VALUES ('seedDeleted', ?1) ON CONFLICT(k) DO UPDATE SET v = ?1").bind(b.deleted ? '1' : '0').run();
  } else if (b?.action === 'deleteCatch' && b.id) {
    await db.prepare("UPDATE catches SET deleted = 1, data = '{}', seq = (SELECT IFNULL(MAX(seq), 0) + 1 FROM catches) WHERE uid = ?").bind(String(b.id)).run();
  } else if (b?.action === 'label' && b.id) {
    await db.prepare('UPDATE devices SET label = ? WHERE id = ?').bind(String(b.label ?? '').trim().slice(0, 40), String(b.id)).run();
  } else if (b?.action === 'remove' && b.id) {
    await db.prepare('DELETE FROM devices WHERE id = ?').bind(String(b.id)).run();
  } else return json({ error: '不明な操作です' }, 400);
  return json({ ok: true });
}
