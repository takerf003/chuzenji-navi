// 仲間内の共有：送る分を選ぶ／受け取った分を取り込む（通信はapp.js）
import { EXTRA_FIELDS, splitSeed, recordKey } from './core.js';

export const SHARE_FIELDS = ['date', 'month', 'weather', 'wind', 'time', 'point', 'distance', 'lure', 'source', 'angler', 'memo', ...EXTRA_FIELDS];
export const pickShared = r => Object.fromEntries(SHARE_FIELDS.filter(k => r[k] != null && r[k] !== '').map(k => [k, r[k]])); // GPS座標は送らない
export const syncState = db => (db.sync ||= { seq: 0, sent: {}, deletes: [], hidden: {} });

// 初期データと、仲間から受け取った記録は送らない
export function outbox(db, seed, myName, newId = () => crypto.randomUUID()) {
  const s = syncState(db);
  const items = s.deletes.map(uid => ({ uid, deleted: true }));
  for (const r of splitSeed(db.records, seed).rest) {
    if (r.from === 'team') continue;
    r.uid ||= newId();
    const record = pickShared({ ...r, angler: r.angler || myName });
    const hash = JSON.stringify(record);
    if (s.sent[r.uid] !== hash) items.push({ uid: r.uid, record, hash });
  }
  return items.slice(0, 100);
}
export function markSent(db, items) {
  const s = syncState(db);
  for (const i of items) {
    if (i.deleted) { s.deletes = s.deletes.filter(u => u !== i.uid); delete s.sent[i.uid]; }
    else s.sent[i.uid] = i.hash;
  }
}
// 変更があればtrue
export function applyIncoming(db, items) {
  const s = syncState(db);
  let changed = false;
  for (const it of items) {
    const at = db.records.findIndex(r => r.uid === it.uid);
    if (it.deleted) {
      if (at >= 0) { db.records.splice(at, 1); changed = true; }
      delete s.sent[it.uid];
      continue;
    }
    if (s.hidden[it.uid] || s.deletes.includes(it.uid)) continue;
    const r = { ...it.record, uid: it.uid };
    if (!it.mine) {
      // 仲間の「自分の釣果」は、こちらでは仲間からの情報
      if (r.source === '自分の釣果') r.source = '仲間からの情報';
      r.angler ||= '仲間';
      r.from = 'team';
    }
    if (at >= 0) {
      if (!it.mine && JSON.stringify(db.records[at]) !== JSON.stringify(r)) { db.records[at] = r; changed = true; }
      continue;
    }
    // 手動で読み込んだ同じ内容の記録があれば二重にしない
    if (db.records.some(x => !x.uid && x.angler === r.angler && recordKey(x) === recordKey(r))) continue;
    db.records.push(r);
    if (it.mine) s.sent[it.uid] = JSON.stringify(pickShared(r));
    changed = true;
  }
  return changed;
}
export function removeRecord(db, r) {
  const s = syncState(db);
  if (r.uid) {
    if (r.from === 'team') s.hidden[r.uid] = 1;
    else s.deletes.push(r.uid);
  }
  db.records.splice(db.records.indexOf(r), 1);
}
