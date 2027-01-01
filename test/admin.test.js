import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { onRequest } from '../functions/admin/_middleware.js';
import * as admin from '../functions/admin/api.js';
import { onRequestPost as ping } from '../functions/api/ping.js';

const d1 = () => {
  const db = new DatabaseSync(':memory:');
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), run: async () => db.prepare(sql).run(...args), all: async () => ({ results: db.prepare(sql).all(...args) }), first: async () => db.prepare(sql).get(...args) ?? null });
  return { prepare: sql => stmt(sql) };
};
const req = (body, headers = { 'content-type': 'application/json' }, method = body ? 'POST' : 'GET') => new Request('https://x/admin/api', { method, headers, body: body && JSON.stringify(body) });
const basic = p => ({ authorization: 'Basic ' + Buffer.from('a:' + p).toString('base64') });

test('管理画面はパスワードがないと開けない', async () => {
  const go = async (env, headers, method) => (await onRequest({ env, request: req(null, headers, method), next: async () => new Response('ok') })).status;
  const env = { ADMIN_PASSWORD: 'ひみつ-pass' };
  assert.equal(await go({}, basic('x')), 503);
  assert.equal(await go(env, {}), 401);
  assert.equal(await go(env, basic('wrong')), 401);
  assert.equal(await go(env, basic('ひみつ-pass')), 200);
  assert.equal(await go(env, { ...basic('ひみつ-pass'), origin: 'https://evil.example' }, 'POST'), 403);
});
test('端末の登録・名前付け・初期データの削除と復帰', async () => {
  const env = { DB: d1() }, id = '11111111-2222-3333-4444-555555555555';
  const send = async b => (await ping({ env, request: req(b) })).json();
  assert.equal((await send({ id, name: '田中', model: 'Pixel 7', os: 'Android' })).seedDeleted, false);
  await send({ id, name: '田中', closing: true });
  await admin.onRequestPost({ env, request: req({ action: 'label', id, label: '田中のスマホ' }) });
  await admin.onRequestPost({ env, request: req({ action: 'seed', deleted: true }) });
  assert.equal((await send({ id })).seedDeleted, true);
  let s = await (await admin.onRequestGet({ env })).json();
  assert.equal(s.devices.length, 1);
  assert.equal(s.devices[0].label, '田中のスマホ');
  await admin.onRequestPost({ env, request: req({ action: 'seed', deleted: false }) });
  assert.equal((await send({ id })).seedDeleted, false);
  assert.equal((await ping({ env, request: req({ id: 'bad' }) })).status, 400);
  assert.equal((await ping({ env: {}, request: req({ id }) })).status, 501);
});
