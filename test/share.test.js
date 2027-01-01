import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as C from '../public/js/core.js';
import * as S from '../public/js/share.js';
import { onRequestPost } from '../functions/api/catches.js';

const seed = C.parseImport(readFileSync(new URL('../public/data/seed.json', import.meta.url), 'utf8')).records;
const sql = new DatabaseSync(':memory:');
const stmt = (q, a = []) => ({ bind: (...x) => stmt(q, x), run: async () => sql.prepare(q).run(...a), all: async () => ({ results: sql.prepare(q).all(...a) }), first: async () => sql.prepare(q).get(...a) ?? null });
const env = { APP_TOKEN: 's', DB: { prepare: q => stmt(q) } };
const post = (body, t = 's', e = env) => onRequestPost({ env: e, request: new Request('https://x', { method: 'POST', headers: { authorization: 'Bearer ' + t }, body: JSON.stringify(body) }) });

const device = n => ({ id: `${n}1111111-1111-1111-1111-111111111111`, db: { records: [...seed] } });
async function sync(d) {
  const state = S.syncState(d.db), push = S.outbox(d.db, seed, 'user' + d.id[0]);
  const res = await (await post({ device: d.id, since: state.seq, push })).json();
  S.markSent(d.db, push);
  S.applyIncoming(d.db, res.items);
  state.seq = res.seq;
  return push;
}
const added = d => d.db.records.slice().filter(r => r.uid);
const rec = () => C.normRecord({ date: '2027-04-10', point: '立木観音前', distance: '45', lure: 'x', time: '朝マズメ', source: '自分の釣果', memo: '', lat: 36.7, lng: 139.4 });

test('合言葉と設定がないと共有できない', async () => {
  assert.equal((await post({}, 'no')).status, 401);
  assert.equal((await post({}, 's', { DB: env.DB })).status, 501);
  assert.equal((await post({})).status, 400);
});
test('追加分だけが仲間に届き、削除も伝わる', async () => {
  const a = device(1), b = device(2);
  a.db.records.push(rec(), rec()); // 同じ内容の2匹は別の記録
  const sent = await sync(a);
  assert.equal(sent.length, 2);
  assert.ok(!('lat' in sent[0].record));
  await sync(b);
  assert.equal(added(b).length, 2);
  assert.deepStrictEqual([added(b)[0].source, added(b)[0].angler, added(b)[0].from], ['仲間からの情報', 'user1', 'team']);
  assert.equal((await sync(b)).length, 0); // 受け取った分は送り返さない
  assert.equal((await sync(a)).length, 0);
  assert.equal(added(a).length, 2);

  // 他人は書き換え・削除できない
  await post({ device: b.id, since: 0, push: [{ uid: added(a)[0].uid, deleted: true }] });
  // 仲間側の削除は自分の端末で非表示になるだけ
  S.removeRecord(b.db, added(b)[0]);
  await sync(b);
  b.db.sync.seq = 0;
  await sync(b);
  assert.equal(added(b).length, 1);
  assert.equal(added(a).length, 2);

  S.removeRecord(a.db, added(a)[1]);
  await sync(a);
  await sync(b);
  assert.equal(added(b).length, 0);
});
test('記録が消えた端末（復元後など）は取り直し、全員分は削除しない', async () => {
  const c = device(3), d = device(4);
  c.db.records.push(rec());
  await sync(c);
  const before = added(c).length;
  c.db = { records: [...seed] };
  await sync(c);
  assert.equal(added(c).length, before);
  await sync(d);
  assert.equal(added(d).length, before);
});
