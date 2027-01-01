import * as C from './core.js';
import { fetchDay, atClock, hourlySummary, todayJST, daysAhead } from './weather.js';
import { createMap, el } from './map.js';
import { startPresence, deviceId } from './presence.js';
import * as S from './share.js';

const $ = id => document.getElementById(id);
const KEY = 'chuzenji_navi_v2';
let db = { records: [], points: [], parks: [] };
let seedRecords = null, day = null, radiation = null, weatherReq = 0, ranked = [], view = [], ai = null, aiSig = '', area = 'all', mapView = null;
const settings = load('chuzenji_navi_settings') || {};

function load(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('⚠ 端末に保存できません。JSONを書き出してください'); return false; } }
const save = () => store(KEY, db);
let tt;
function toast(m) { $('toast').textContent = m; $('toast').style.display = 'block'; clearTimeout(tt); tt = setTimeout(() => ($('toast').style.display = 'none'), 4000); }

/* ---------- 条件 ---------- */
const numOrNull = id => ($(id).value === '' ? null : +$(id).value);
function envNow() {
  const date = $('date').value, clock = $('clock').value || '05:30';
  const hour = +clock.slice(0, 2) + +clock.slice(3) / 60;
  const slot = C.slotOf(hour, day?.sunrise, day?.sunset);
  const cloud = numOrNull('cloud');
  return {
    date, time: clock, month: +date.slice(5, 7), slot,
    waterTemp: numOrNull('waterTemp'),
    waterLevel: numOrNull('levelNum') ?? $('waterLevel').value,
    cloud, radiation,
    light: $('light').value === 'auto' ? C.lightOf(slot, cloud, radiation) : $('light').value,
    weather: $('weather').value === '不明' ? null : $('weather').value,
    pressure: numOrNull('pressure'), pressureTrend: $('pressureTrend').value, prevWeather: $('prevWeather').value,
    windDeg: numOrNull('windDeg'), windSpeed: numOrNull('windSpeed'),
    castDistance: numOrNull('castDistance'), sinkCount: numOrNull('sinkCount')
  };
}
function applyWeather() {
  const w = day && atClock(day, $('date').value, $('clock').value || '05:30');
  radiation = w?.radiation ?? null;
  $('weather').value = w?.weather ?? '不明';
  $('cloud').value = w?.cloud ?? '';
  $('pressure').value = w?.pressure ?? '';
  $('pressureTrend').value = C.trendOf(w?.pressureDiff);
  $('prevWeather').value = w?.prevWeather ?? '不明';
  $('windDeg').value = w?.windDeg ?? '';
  $('windSpeed').value = w?.windSpeed ?? '';
  syncWindSel();
}
const syncWindSel = () => ($('windSel').value = $('windDeg').value === '' ? '' : C.WINDS.indexOf(C.windName(+$('windDeg').value)) * 45);
async function changeDate() {
  const date = $('date').value, id = ++weatherReq;
  if (!C.validDate(date)) return;
  day = null;
  const t = C.defaultWaterTemp(+date.slice(5, 7));
  $('waterTemp').value = t ?? '';
  applyWeather();
  $('wxMsg').className = 'note';
  $('wxMsg').textContent = '気象データを取得中…';
  update();
  try {
    const d = await fetchDay(date);
    if (id !== weatherReq) return;
    day = d;
    applyWeather();
    $('wxMsg').textContent = `Open-Meteoの${daysAhead(date) < 0 ? '過去データ' : '予報'}を反映しました。水温は月別の目安なので、実測があれば直してください`;
  } catch (e) {
    if (id !== weatherReq) return;
    $('wxMsg').className = 'note warn';
    $('wxMsg').textContent = e.name === 'TimeoutError' || e instanceof TypeError ? '気象データを取得できません。手入力してください' : e.message;
  }
  update();
}

/* ---------- 予測 ---------- */
const signature = env => JSON.stringify([env, settings.ownOnly, ranked.slice(0, 10).map(p => [p.id, p.base])]);
function update() {
  const env = envNow();
  if (!C.validDate(env.date)) return;
  ranked = C.scorePoints(db.points, db.records, env, { ownOnly: settings.ownOnly });
  if (ai && aiSig !== signature(env)) ai = null; // 条件が変わったら古いAI補正は使わない
  view = (ai ? C.applyAI(ranked, ai) : ranked).filter(p => area === 'all' || !p.area || p.area === area);
  const note = C.seasonNote(env.date);
  for (const id of ['season', 'mapSeason']) { $(id).textContent = note; $(id).hidden = !note; }
  renderSummary(env);
  renderAI();
  renderRanking();
  mapView?.draw();
}
function renderSummary(env) {
  const chips = [env.slot, C.LIGHT_LABEL[env.light], env.waterTemp == null ? '水温未入力' : `水温${env.waterTemp}℃`,
    env.windDeg == null ? '風向不明' : `${C.windName(env.windDeg)} ${env.windSpeed ?? '?'}m/s`,
    env.pressure == null ? null : `${env.pressure}hPa ${C.TREND_LABEL[env.pressureTrend]}`,
    env.prevWeather === '不明' ? null : `前日${env.prevWeather}`,
    env.castDistance ? `飛距離${env.castDistance}m` : null];
  $('summary').replaceChildren(...chips.filter(Boolean).map(t => el('span', 'chip', t)));
}
function renderAI() {
  const box = $('aiCard');
  box.hidden = !ai;
  if (!ai) return box.replaceChildren();
  box.replaceChildren(el('h2', '', '🤖 AI補正の総評'), ...[['時合い', ai.timing], ['アクション', ai.action], ['ルアー', ai.lure], ['レンジ', ai.range]].map(([k, v]) => el('p', '', `${k}：${v}`)));
}
const BAR = [['wind', '風'], ['range', 'レンジ'], ['condition', '光・気圧'], ['level', '水位'], ['record', '実績']];
function renderRanking() {
  $('ranking').replaceChildren(...view.map((p, i) => {
    const card = el('div', 'card pt ' + C.rankOf(p.score)), head = el('div', 'head'), score = el('div', 'score', String(p.score));
    score.append(el('small', '', ai ? `基礎${p.base} AI${p.delta >= 0 ? '+' : ''}${p.delta}` : C.rankOf(p.score) + 'ランク'));
    head.append(el('b', '', `${i + 1}. ${p.name}`), score);
    const cast = el('div', 'cast');
    cast.append(el('small', '', '狙う距離'), `${p.cast[0]}〜${p.cast[1]}m`, el('small', '', `　着底${p.count[0]}〜${p.count[1]}`));
    card.append(head, cast, el('div', 'note', `${C.SIDE_LABEL[p.side]}｜実績${p.hitCount}件${p.maxSize ? `｜平均${p.avgSize}cm 最大${p.maxSize}cm` : ''}`));
    p.warnings.forEach(w => card.append(el('div', 'note warn', '⚠ ' + w)));
    if (p.reason) card.append(el('div', 'reason', '🤖 ' + p.reason));
    const more = el('details'), bars = el('div', 'bars');
    more.append(el('summary', '', '内訳・実績ルアー'));
    for (const [k, label] of BAR) {
      const d = el('div', '', `${label} ${Math.round(p.parts[k])}`), track = el('i'), fill = el('span');
      fill.style.width = (p.parts[k] / C.WEIGHTS[k]) * 100 + '%';
      track.append(fill); d.append(track); bars.append(d);
    }
    more.append(bars, el('div', 'note', p.lures.join(' / ') || 'ルアー実績なし'));
    if (p.who.length) more.append(el('div', 'note', '👤 情報元：' + p.who.join('、')));
    const go = el('button', '', '🗺️ 地図で見る');
    go.onclick = () => { show('map'); mapView?.focus(p.id); };
    more.append(go);
    card.append(more);
    return card;
  }));
}

/* ---------- AI ---------- */
const auth = () => (settings.token ? { authorization: 'Bearer ' + settings.token } : {});
async function api(path, options = {}) {
  const res = await fetch(path, { ...options, headers: { 'content-type': 'application/json', ...auth() }, signal: AbortSignal.timeout(45000) });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body) throw Error(body?.error || `サーバーに接続できません（${res.status}）`);
  return body;
}
async function runAI() {
  if (!navigator.onLine) return toast('オフラインです。ベーススコアを表示しています');
  const env = envNow(), sig = signature(env), btn = $('aiBtn');
  btn.disabled = true; btn.textContent = 'AIが分析中…';
  try {
    const result = await api('api/ai-adjust', { method: 'POST', body: JSON.stringify(C.aiPayload(env, ranked, db.records, hourlySummary(day), settings.ownOnly)) });
    if (sig !== signature(envNow())) return toast('分析中に条件が変わりました。もう一度押してください');
    ai = result; aiSig = sig;
    update();
    $('aiCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    toast(e.name === 'TimeoutError' || e instanceof TypeError ? 'AIに接続できません。ベーススコアを表示しています' : e.message);
  } finally {
    btn.disabled = false; btn.textContent = '🤖 AI補正する';
  }
}

/* ---------- 記録・データ ---------- */
const form = $('form').elements;
function prefillForm() {
  const env = envNow();
  const values = { date: env.date > todayJST() ? todayJST() : env.date, time: env.slot, weather: env.weather ?? '不明', wind: env.windDeg == null ? '不明' : C.windName(env.windDeg), prevWeather: env.prevWeather, waterTemp: env.waterTemp ?? '', waterLevel: env.waterLevel, lightLevel: C.LIGHT_LABEL[env.light], pressure: env.pressure ?? '', sinkCount: env.sinkCount ?? '' };
  // 予測条件が当日以前のときだけ気象を引き継ぐ
  if (env.date > todayJST()) for (const k of ['weather', 'wind', 'prevWeather', 'waterTemp', 'waterLevel', 'lightLevel', 'pressure', 'sinkCount']) values[k] = ['weather', 'wind', 'prevWeather'].includes(k) ? '不明' : '';
  for (const [k, v] of Object.entries(values)) form[k].value = v;
}
// 自分の記録は前回の名前を自動入力。他の人の情報は毎回入力する
function resetWho() {
  form.angler.value = form.source.value === '自分の釣果' ? settings.myName ?? '' : '';
}
function fillPointSelect() {
  const v = form.point.value;
  form.point.replaceChildren(...db.points.filter(p => !p.closed).map(p => new Option(p.name, p.name)));
  if (v) form.point.value = v;
  $('anglers').replaceChildren(...[...new Set(db.records.map(r => r.angler).filter(Boolean))].map(n => new Option(n)));
  $('lures').replaceChildren(...[...new Set(db.records.map(r => r.lure).filter(Boolean))].map(l => new Option(l)));
}
// 仲間内＝自分の釣果と仲間からの情報
function renderSeedInfo() {
  if (!seedRecords) return ($('seedInfo').textContent = '');
  const { initial, rest } = C.splitSeed(db.records, seedRecords);
  const team = rest.filter(r => r.source === '自分の釣果' || r.source === '仲間からの情報').length;
  $('seedInfo').textContent = `仲間内の情報 ${team}件 ／ 初期データ ${initial.length}件`;
}
// 管理画面の設定に合わせて、初期データを退避する／戻す
function applySeedFlag() {
  if (!seedRecords) return false;
  if (settings.seedDeleted) {
    const { initial, rest } = C.splitSeed(db.records, seedRecords);
    if (!initial.length) return false;
    db.archived = C.mergeRecords(db.archived || [], initial);
    db.records = rest;
  } else {
    if (!db.archived?.length) return false;
    db.records = C.mergeRecords(db.records, db.archived);
    delete db.archived;
  }
  return true;
}
function onConfig(c) {
  if (typeof c.seedDeleted !== 'boolean') return;
  if (c.seedDeleted !== settings.seedDeleted) { settings.seedDeleted = c.seedDeleted; store('chuzenji_navi_settings', settings); }
  if (applySeedFlag()) changed();
}
function renderList() {
  renderSeedInfo();
  const names = [...new Set(db.records.map(C.whoOf))].sort((a, b) => a.localeCompare(b, 'ja'));
  const selected = $('whoFilter').value;
  $('whoFilter').replaceChildren(new Option('全員', ''), ...names.map(n => new Option(n, n)));
  $('whoFilter').value = names.includes(selected) ? selected : '';
  const shown = db.records.filter(r => !$('whoFilter').value || C.whoOf(r) === $('whoFilter').value);
  $('count').textContent = `登録データ ${db.records.length}件` + (shown.length < db.records.length ? `（表示 ${shown.length}件）` : '');
  $('list').replaceChildren(...shown.sort((a, b) => b.date.localeCompare(a.date)).map(r => {
    const row = el('div', 'rec'), b = el('button', '', '削除');
    b.onclick = () => { if (confirm(r.from === 'team' ? '仲間の記録です。この端末でだけ非表示にしますか？' : 'この釣果を削除しますか？（共有済みなら仲間の画面からも消えます）')) { S.removeRecord(db, r); changed(); } };
    const n = el('button', '', '名前');
    n.onclick = () => {
      const v = prompt('この情報は誰から？（空欄で消去）', r.angler ?? '');
      if (v === null) return;
      if (v.trim()) r.angler = v.trim().slice(0, 40); else delete r.angler;
      changed('名前を保存しました');
    };
    if (r.from === 'team') n.hidden = true;
    row.append(el('div', '', `👤${C.whoOf(r)}｜${r.date} ${r.point}｜${r.time} ${r.weather} ${r.wind}｜${r.distance}m ${r.lure}｜${r.source}${r.sizeCm ? `｜${r.sizeCm}cm` : ''} ${r.memo ?? ''}`), n, b);
    return row;
  }));
}
function refresh() { applySeedFlag(); const ok = save(); fillPointSelect(); renderList(); update(); return ok; }
function changed(msg) { if (refresh() && msg) toast(msg); sync(); }

/* ---------- 仲間との共有 ---------- */
let syncing = false, again = false;
const syncMsg = (text, warn) => { $('syncMsg').textContent = text; $('syncMsg').className = 'note' + (warn ? ' warn' : ''); };
async function sync() {
  const device = deviceId();
  if (!settings.token || !settings.myName) return syncMsg('名前と合言葉を入れると共有が始まります');
  if (!seedRecords || !device) return syncMsg('共有の準備ができません。再読込してください', true); // 初期データを誤って送らない
  if (!navigator.onLine) return syncMsg('オフライン。つながったら自動で共有します');
  if (syncing) return (again = true);
  syncing = true;
  try {
    const token = settings.token;
    let more = true, received = false;
    while (more) {
      const state = S.syncState(db);
      const push = S.outbox(db, seedRecords, settings.myName);
      save(); // 採番したIDを先に保存
      const res = await api('api/catches', { method: 'POST', body: JSON.stringify({ device, since: state.seq, push: push.map(({ hash, ...i }) => i) }) });
      if (S.syncState(db) !== state || token !== settings.token) break; // 通信中に復元・合言葉の変更
      S.markSent(db, push);
      received = S.applyIncoming(db, res.items) || received;
      state.seq = res.seq;
      more = res.more || push.length === 100;
    }
    if (received) refresh(); else save();
    syncMsg(`共有済み（${new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}）`);
  } catch (e) {
    syncMsg(e.name === 'TimeoutError' || e instanceof TypeError ? '接続できません。自動で再試行します' : e.message, true);
  } finally {
    syncing = false;
    if (again) { again = false; sync(); }
  }
}
function download(name, text, type) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function addRecords(text) {
  try {
    const { records } = C.parseImport(text);
    if (!records) throw Error('recordsがありません');
    const before = db.records.length;
    db.records = C.mergeRecords(db.records, records);
    changed(`${db.records.length - before}件を追加しました`);
    return true;
  } catch (e) { alert('読み込めませんでした：' + e.message); return false; }
}
function restore(text, from) {
  const d = C.parseImport(text);
  if (!d.records && !d.points) throw Error('バックアップの形式ではありません');
  if (!confirm(`${from}の内容（釣果${d.records?.length ?? '変更なし'}件）で上書きします。よろしいですか？`)) return;
  // 共有分は取り直す（削除待ちと非表示の指定は引き継ぐ）
  db = { records: d.records ?? db.records, points: d.points ?? db.points, parks: d.parks ?? db.parks, archived: db.archived, sync: { ...S.syncState(db), seq: 0, sent: {} } };
  changed('復元しました');
}

/* ---------- 画面 ---------- */
function show(t) {
  document.querySelectorAll('.tab').forEach(e => e.classList.toggle('on', e.id === 't-' + t));
  document.querySelectorAll('nav button').forEach(e => e.classList.toggle('on', e.dataset.t === t));
  scrollTo(0, 0);
  if (t === 'add') prefillForm();
  if (t === 'map') {
    if (!mapView) {
      mapView = createMap({ state: () => ({ points: db.points, parks: db.parks, records: db.records, ranked: view, env: envNow(), area }), changed, toast });
      if (!mapView) $('map').textContent = '地図ライブラリを読み込めません。通信できる場所で一度開いてください。';
    }
    mapView?.resize(); mapView?.draw();
  }
}

async function init() {
  const options = (select, list) => select.replaceChildren(...list.map(v => new Option(v, v)));
  options($('weather'), C.WEATHERS); options($('prevWeather'), C.WEATHERS); options(form.weather, C.WEATHERS); options(form.prevWeather, C.WEATHERS);
  options(form.wind, ['不明', ...C.WINDS]); options(form.time, C.SLOTS);
  options(form.source, C.SOURCES);
  resetWho();
  form.source.onchange = resetWho;
  $('whoFilter').onchange = renderList;
  $('windSel').replaceChildren(new Option('不明', ''), ...C.WINDS.map((w, i) => new Option(w, i * 45)));

  try { seedRecords = C.parseImport(await (await fetch('data/seed.json')).text()).records; } catch { seedRecords = null; }
  db = load(KEY);
  if (!db) {
    try {
      const seed = C.parseImport(await (await fetch('data/seed.json')).text());
      db = seed; save();
    } catch {
      db = { records: [], points: [], parks: [] };
      toast('初期データを読み込めません。再読込するか、データ画面から復元してください');
    }
  }

  document.querySelectorAll('nav button').forEach(b => (b.onclick = () => show(b.dataset.t)));
  document.querySelectorAll('.area').forEach(box => [['all', 'すべて'], ['north', '国道側(北岸)'], ['south', '山側(南岸)']].forEach(([k, t]) => {
    const b = el('button', k === area ? 'on' : '', t);
    b.dataset.a = k;
    b.onclick = () => { area = k; document.querySelectorAll('.area button').forEach(x => x.classList.toggle('on', x.dataset.a === k)); update(); };
    box.append(b);
  }));

  // 解禁期間外は次の4/1を初期表示
  const t = todayJST(), md = t.slice(5);
  $('date').value = md < '04-01' ? `${t.slice(0, 4)}-04-01` : md > '09-19' ? `${+t.slice(0, 4) + 1}-04-01` : t;
  $('castDistance').value = settings.castDistance ?? 60;
  $('sinkCount').value = settings.sinkCount ?? 15;
  $('token').value = settings.token ?? '';
  $('ownOnly').checked = !!settings.ownOnly;

  $('date').onchange = changeDate;
  $('clock').onchange = () => { applyWeather(); update(); };
  $('cond').addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'date' || id === 'clock') return;
    if (id === 'windSel') $('windDeg').value = $('windSel').value;
    if (id === 'windDeg') syncWindSel();
    if (id === 'cloud') radiation = null;
    if (id === 'castDistance' || id === 'sinkCount') { settings[id] = numOrNull(id); store('chuzenji_navi_settings', settings); }
    update();
  });
  $('aiBtn').onclick = runAI;

  $('form').onsubmit = e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    if (!C.distRange(v.distance)) return alert('飛距離は数値（45 や 40〜60）で入力してください');
    for (const k of C.EXTRA_FIELDS) {
      if (v[k] === '' || v[k] === '不明') delete v[k];
      else if (v[k] != null && !['lightLevel', 'prevWeather'].includes(k) && Number.isFinite(+v[k])) v[k] = +v[k];
    }
    try {
      v.angler = v.angler.trim();
      if (v.source === '自分の釣果' && v.angler && !settings.myName) { settings.myName = $('myName').value = v.angler; store('chuzenji_navi_settings', settings); }
      else if (!v.angler) return alert('「誰から」を入力してください');
      if (!v.angler) delete v.angler;
      db.records.push(C.normRecord(v));
      for (const k of ['memo', 'sizeCm', 'castDistance', 'distance']) form[k].value = '';
      resetWho();
      changed('釣果を保存しました');
    } catch (x) { alert(x.message); }
  };
  $('fGps').onclick = () => {
    if (!navigator.geolocation) return ($('fGpsMsg').textContent = 'この端末ではGPSを使えません');
    $('fGpsMsg').textContent = '現在地を取得中…';
    navigator.geolocation.getCurrentPosition(g => {
      const { latitude: la, longitude: lo } = g.coords;
      const near = db.points.filter(p => !p.closed).map(p => [Math.hypot((p.lat - la) * 111000, (p.lng - lo) * 89000), p]).sort((a, b) => a[0] - b[0])[0];
      if (near && near[0] <= 500) { form.point.value = near[1].name; $('fGpsMsg').textContent = `最寄り「${near[1].name}」約${Math.round(near[0])}m`; }
      else $('fGpsMsg').textContent = '500m以内にポイントがありません。手動で選んでください';
    }, () => ($('fGpsMsg').textContent = '現在地を取得できません'), { enableHighAccuracy: true, timeout: 15000 });
  };

  const backup = () => JSON.stringify({ records: db.records, points: db.points, parks: db.parks }, null, 2);
  $('expBtn').onclick = () => download(`chuzenji_backup_${todayJST()}.json`, backup(), 'application/json');
  $('csvBtn').onclick = () => download(`chuzenji_${todayJST()}.csv`, C.toCSV(db.records), 'text/csv;charset=utf-8');
  $('resFile').onchange = async e => {
    const f = e.target.files[0];
    if (f) try { restore(await f.text(), 'ファイル'); } catch (x) { alert('復元できません：' + x.message); }
    e.target.value = '';
  };
  $('addFile').onchange = async e => { const f = e.target.files[0]; if (f) addRecords(await f.text()); e.target.value = ''; };
  $('pasteBtn').onclick = () => { if (addRecords($('pasteText').value)) $('pasteText').value = ''; };
  const saveShare = () => {
    const token = $('token').value.trim();
    if (token !== settings.token) Object.assign(S.syncState(db), { seq: 0, sent: {} });
    settings.token = token;
    settings.myName = $('myName').value.trim().slice(0, 40);
    store('chuzenji_navi_settings', settings);
    resetWho();
    sync();
  };
  $('myName').value = settings.myName ?? '';
  $('token').onchange = saveShare;
  $('myName').onchange = saveShare;
  $('syncBtn').onclick = sync;
  addEventListener('online', sync);
  setInterval(() => document.visibilityState === 'visible' && sync(), 60000);
  $('ownOnly').onchange = () => { settings.ownOnly = $('ownOnly').checked; store('chuzenji_navi_settings', settings); update(); };

  const net = () => ($('net').textContent = navigator.onLine ? '' : 'オフライン');
  addEventListener('online', net); addEventListener('offline', net); net();
  if (applySeedFlag()) save();
  fillPointSelect(); renderList(); changeDate();
  startPresence(() => settings.myName ?? '', onConfig);
  sync();
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}
init();
