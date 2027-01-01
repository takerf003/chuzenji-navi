import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../public/js/core.js';
import { parseDay, atClock } from '../public/js/weather.js';
import { onRequestPost, sanitize } from '../functions/api/ai-adjust.js';

const raw = readFileSync(new URL('../public/data/seed.json', import.meta.url), 'utf8');
const seed = JSON.parse(raw);
const db = C.parseImport(raw);
const env = o => ({ date: '2027-07-15', month: 7, slot: '朝マズメ', waterTemp: 20, waterLevel: 'normal', light: 'mid', weather: '曇り', pressure: 1010, pressureTrend: 'stable', prevWeather: '晴れ', windDeg: 270, windSpeed: 3, castDistance: 70, sinkCount: 25, ...o });

test('添付バックアップがそのまま往復できる', () => {
  assert.deepStrictEqual({ records: db.records, points: db.points, parks: db.parks }, seed);
});
test('拡張項目は保持し、同じ釣果は重複追加しない', () => {
  const r = C.normRecord({ ...seed.records[0], waterTemp: 12, sizeCm: 60 });
  assert.equal(r.waterTemp, 12);
  assert.equal(C.mergeRecords(db.records, db.records).length, db.records.length);
});
test('通年禁漁は常に除外、9月はsepClosedも除外', () => {
  for (const [date, n] of [['2027-07-15', seed.points.filter(p => !p.closed).length], ['2027-09-05', seed.points.filter(p => !p.closed && !p.sepClosed).length]]) {
    const r = C.scorePoints(db.points, db.records, env({ date, month: +date.slice(5, 7) }));
    assert.equal(r.length, n);
    assert.ok(r.every(p => !p.closed && p.score >= 0 && p.score <= 100));
  }
});
test('風：bearing正面から吹けばウィンディ、背後なら風裏', () => {
  assert.equal(C.windSide(270, 270, 3), 'windy');
  assert.equal(C.windSide(90, 270, 3), 'lee');
  assert.equal(C.windSide(0, 270, 3), 'cross');
});
test('高水温で飛距離が短いと警告し、点が下がる', () => {
  const [a, b] = [70, 40].map(d => C.scorePoints(db.points, db.records, env({ castDistance: d, windSpeed: 0 })).find(p => p.id === 30));
  assert.ok(b.parts.range < a.parts.range && b.warnings.length);
});
test('未来の日付の釣果は実績に使わない', () => {
  assert.ok(C.scorePoints(db.points, db.records, env({ date: '2025-04-01', month: 4 })).every(p => p.hitCount === 0));
});

const call = (AI, body, extra = {}, headers = {}) => onRequestPost({ env: { AI, ...extra }, request: new Request('http://x/api/ai-adjust', { method: 'POST', headers, body }) });
const ranked = C.scorePoints(db.points, db.records, env());
const payload = JSON.stringify(C.aiPayload(env(), ranked, db.records, []));
const reply = { adjustments: [{ id: ranked[0].id, delta: 99, reason: 'a\nb' }, { id: 9999, delta: 3, reason: 'x' }], action: 'a', lure: 'l', range: 'r', timing: 't' };

test('AI: 上位10件と30件以内の記録を送り、補正は±15に丸める', async () => {
  const p = JSON.parse(payload);
  assert.equal(p.points.length, 10);
  assert.ok(p.records.length <= 30 && payload.length < 40000, String(payload.length));
  let input;
  const res = await call({ run: async (_, i) => ((input = i), { response: reply }) }, payload);
  const out = await res.json();
  assert.equal(input.response_format.type, 'json_schema');
  assert.deepStrictEqual(out.adjustments, [{ id: ranked[0].id, delta: 15, reason: 'a b' }]);
  assert.equal(C.applyAI(ranked, out).find(x => x.id === ranked[0].id).score, Math.min(100, ranked[0].base + 15));
});
test('AI: 失敗・壊れた応答・不正入力・認証', async () => {
  const boom = { run: async () => { throw Error("JSON Mode couldn't be met"); } };
  assert.equal((await call(boom, payload)).status, 502);
  assert.equal((await call({ run: async () => ({ response: 'oops' }) }, payload)).status, 502);
  assert.equal((await call(boom, '{}')).status, 400);
  assert.equal((await call(undefined, payload)).status, 503);
  assert.equal((await call(boom, payload, { APP_TOKEN: 's' })).status, 401);
  assert.equal((await call(boom, payload, { APP_TOKEN: 's' }, { authorization: 'Bearer s' })).status, 502);
  assert.ok(sanitize(JSON.stringify(reply), new Set([ranked[0].id])));
});
test('気象: 時刻の値・気圧傾向・前日の雨', () => {
  const time = ['2027-05-01', '2027-05-02'].flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  const col = f => time.map((_, i) => f(i));
  const w = parseDay({ hourly: { time, weather_code: col(() => 3), precipitation: col(i => (i < 24 ? 0.5 : 0)), cloud_cover: col(() => 90), shortwave_radiation: col(() => 50), pressure_msl: col(i => (i < 24 ? 1015 : 1008)), wind_speed_10m: col(() => 4), wind_direction_10m: col(() => 315) }, daily: { time: ['2027-05-01', '2027-05-02'], sunrise: ['2027-05-01T04:55', '2027-05-02T04:54'], sunset: ['2027-05-01T18:25', '2027-05-02T18:26'] } }, '2027-05-02');
  const a = atClock(w, '2027-05-02', '05:30');
  assert.equal(a.prevWeather, '雨');
  assert.equal(C.trendOf(a.pressureDiff), 'down');
  assert.equal(a.slot, '朝マズメ');
});
test('誰の情報か：保持・CSV・重複判定・集計（AIには名前を送らない）', () => {
  const base = db.records[0];
  const a = { ...base, angler: '田中' }, b = { ...base, angler: '佐藤' };
  assert.equal(C.normRecord(a).angler, '田中');
  assert.equal(C.mergeRecords([a], [base]).length, 1);
  assert.equal(C.mergeRecords([a], [a, b]).length, 2);
  assert.ok(C.toCSV([a]).includes('"田中"'));
  const r = C.scorePoints(db.points, [a, b], env({ date: '2027-04-15', month: 4 })).find(p => p.name === base.point);
  assert.deepStrictEqual([...r.who].sort(), ['佐藤1件', '田中1件'].sort());
  assert.ok(!JSON.stringify(C.aiPayload(env(), [r], [a, b], [])).includes('田中'));
});
test('初期データの削除：追加した記録は残る', () => {
  const mine = C.normRecord({ date: '2027-04-10', point: '立木観音前', distance: '45', source: 'SNS最新トレンド', angler: '田中' });
  const { initial, rest } = C.splitSeed([...db.records.map((r, i) => (i ? r : { ...r, angler: '佐藤' })), mine], db.records);
  assert.equal(initial.length, db.records.length);
  assert.deepStrictEqual(rest, [mine]);
});
