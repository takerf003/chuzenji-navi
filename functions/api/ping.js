// 端末が開いていることの通知。応答で全端末共通の設定を返す。IPアドレスや位置は保存しない。
import { json } from '../_auth.js';
import { open, seedDeleted } from '../_store.js';

const MAX_DEVICES = 200; // いたずらで行が増え続けないように
const text = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);

export async function onRequestPost({ request, env }) {
  if (!env.DB) return json({ error: '管理機能は未設定です' }, 501);
  let b;
  try { b = JSON.parse((await request.text()).slice(0, 2000)); } catch { b = null; }
  if (!b || !/^[0-9a-f-]{36}$/.test(b.id)) return json({ error: 'リクエスト形式が不正です' }, 400);
  const db = await open(env.DB), now = Date.now();
  const known = await db.prepare('SELECT id FROM devices WHERE id = ?').bind(b.id).first();
  if (known || (await db.prepare('SELECT COUNT(*) AS n FROM devices').first()).n < MAX_DEVICES) {
    await db.prepare('INSERT INTO devices (id, name, model, os, browser, is_open, first_seen, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7) ON CONFLICT(id) DO UPDATE SET name = ?2, model = ?3, os = ?4, browser = ?5, is_open = ?6, last_seen = ?7')
      .bind(b.id, text(b.name), text(b.model), text(b.os), text(b.browser), b.closing ? 0 : 1, now).run();
  }
  return json({ seedDeleted: await seedDeleted(db) });
}
