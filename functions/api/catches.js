// 仲間内の釣果の共有。APP_TOKEN(合言葉)と DB(D1) の両方がないと動かない。
import { json, authorized } from '../_auth.js';
import { open } from '../_store.js';
import { SHARE_FIELDS } from '../../public/js/share.js';
import { validDate } from '../../public/js/core.js';

const MAX_TOTAL = 5000, PAGE = 500;
const NEXT = '(SELECT IFNULL(MAX(seq), 0) + 1 FROM catches)'; // 更新順の番号

function clean(r) {
  if (!r || !validDate(String(r.date)) || !r.point) return null;
  const out = {};
  for (const k of SHARE_FIELDS) {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
    else if (typeof v === 'string' && v) out[k] = v.slice(0, k === 'memo' ? 500 : 80);
  }
  return out;
}

export async function onRequestPost({ request, env }) {
  if (!env.DB || !env.APP_TOKEN) return json({ error: '共有は未設定です（管理者がREADMEの設定をしてください）' }, 501);
  if (!(await authorized(request, env.APP_TOKEN))) return json({ error: '合言葉が違います' }, 401);
  const raw = await request.text();
  let b;
  try { b = raw.length <= 300000 ? JSON.parse(raw) : null; } catch { b = null; }
  if (!b || !/^[0-9a-f-]{36}$/.test(b.device) || !Array.isArray(b.push) || b.push.length > 100) return json({ error: 'リクエスト形式が不正です' }, 400);

  const db = await open(env.DB);
  let total = (await db.prepare('SELECT COUNT(*) AS n FROM catches').first()).n;
  for (const item of b.push) {
    const uid = String(item?.uid ?? '');
    if (!/^[0-9a-f-]{36}$/.test(uid)) continue;
    const old = await db.prepare('SELECT device, deleted FROM catches WHERE uid = ?').bind(uid).first();
    if (old && (old.device !== b.device || old.deleted)) continue; // 書き換えは登録した端末だけ
    if (item.deleted) {
      if (old) await db.prepare(`UPDATE catches SET deleted = 1, data = '{}', seq = ${NEXT} WHERE uid = ?`).bind(uid).run();
      continue;
    }
    const record = clean(item.record);
    if (!record || (!old && total >= MAX_TOTAL)) continue;
    if (!old) total++;
    await db.prepare(`INSERT INTO catches (uid, device, data, deleted, seq) VALUES (?1, ?2, ?3, 0, ${NEXT}) ON CONFLICT(uid) DO UPDATE SET data = ?3, seq = ${NEXT}`)
      .bind(uid, b.device, JSON.stringify(record)).run();
  }
  const since = Number.isInteger(b.since) && b.since > 0 ? b.since : 0;
  const { results } = await db.prepare('SELECT * FROM catches WHERE seq > ? ORDER BY seq LIMIT ?').bind(since, PAGE).all();
  return json({
    items: results.map(x => ({ uid: x.uid, deleted: !!x.deleted, mine: x.device === b.device, record: JSON.parse(x.data) })),
    seq: results.length ? results.at(-1).seq : since,
    more: results.length === PAGE
  });
}
