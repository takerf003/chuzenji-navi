// 画面に依存しないロジック（データ互換・環境判定・スコアリング）
export const LAKE = { lat: 36.735, lng: 139.470 };
export const WINDS = ['北風', '北東の風', '東風', '南東の風', '南風', '南西の風', '西風', '北西の風'];
export const WEATHERS = ['晴れ', '曇り', '雨', '雪', '不明'];
export const SLOTS = ['朝マズメ', '日中', '夕マズメ'];
export const SOURCES = ['自分の釣果', '仲間からの情報', 'SNS最新トレンド', '釣具店・その他'];
export const whoOf = r => String(r.angler ?? '').trim() || (r.source === '自分の釣果' ? '自分' : '名前なし');
export const EXTRA_FIELDS = ['waterTemp', 'waterLevel', 'lightLevel', 'pressure', 'prevWeather', 'castDistance', 'sinkCount', 'sizeCm'];

// 沖の深さ(1=浅い 3=急深)と地形。同梱の深浅図(昭和45年測量)を目視した推定値。調整はここで。
export const TRAITS = {
  1: [1, 'outflow'], 2: [1, 'wando'], 3: [1, 'wando'], 4: [1, 'shore'], 5: [2, 'shore'], 6: [2, 'shore'], 7: [2, 'shore'],
  8: [2, 'cape'], 9: [2, 'shore'], 10: [3, 'shore'], 11: [3, 'shore'], 12: [3, 'shore'], 13: [2, 'shore'], 14: [2, 'shore'],
  16: [2, 'shore'], 19: [3, 'cape'], 20: [1, 'wando'], 21: [2, 'outflow'], 22: [3, 'cape'], 23: [3, 'cape'], 24: [2, 'wando'],
  25: [3, 'shore'], 26: [2, 'shore'], 27: [3, 'shore'], 28: [2, 'wando'], 29: [3, 'shore'], 30: [3, 'cape'], 31: [3, 'cape'],
  32: [3, 'wando'], 101: [2, 'shore'], 102: [2, 'shore'], 103: [2, 'shore'], 104: [2, 'shore'], 105: [2, 'shore'],
  106: [1, 'shore'], 107: [1, 'shore']
};
export function traitsOf(p) {
  if (TRAITS[p.id]) return { depth: TRAITS[p.id][0], type: TRAITS[p.id][1] };
  const n = p.name;
  return { depth: 2, type: /ワンド/.test(n) ? 'wando' : /先端|崎|岬/.test(n) ? 'cape' : /流れ出し|出口/.test(n) ? 'outflow' : 'shore' };
}

/* ---------- データ互換 ---------- */
const ALIAS = { '大尻': '大尻（橋下・流れ出し）', '歌ヶ浜': '歌ヶ浜・北（第一P前）', 'イタリア大使館前': 'イタリア大使館別荘記念公園前', '阿世潟': '阿世潟・中央', '大日崎': '大日崎（先端）', '八丁出島': '八丁出島・東ワンド奥', '上野島周辺': '上野島・東（水道側）' };
const num = v => (v === '' || v == null || !Number.isFinite(+v) ? null : +v);
export const distRange = d => {
  const n = (String(d ?? '').normalize('NFKC').match(/\d+(\.\d+)?/g) || []).map(Number).filter(v => v > 0 && v <= 200);
  return n.length ? [Math.min(...n), Math.max(...n)] : null;
};
export function validDate(s) {
  if (!/^\d{4}-\d\d-\d\d$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}
// 元の項目・値はそのまま残す（エクスポート互換）
export function normRecord(r) {
  if (!r || typeof r !== 'object') throw Error('recordsの形式が不正です');
  if (!validDate(String(r.date))) throw Error('dateはYYYY-MM-DD形式です：' + r.date);
  if (!r.point) throw Error('pointがありません（' + r.date + '）');
  return { ...r, month: +String(r.date).slice(5, 7), point: ALIAS[r.point] || String(r.point) };
}
export function checkPoints(list) {
  if (!Array.isArray(list)) throw Error('pointsが配列ではありません');
  const ids = new Set();
  return list.map(p => {
    const id = +p?.id, lat = num(p?.lat), lng = num(p?.lng);
    if (!Number.isInteger(id) || ids.has(id) || !p.name || lat == null || lng == null) throw Error('pointsに不正な行があります：' + JSON.stringify(p));
    ids.add(id);
    return { ...p, id, lat, lng };
  });
}
export function checkParks(list) {
  if (!Array.isArray(list)) throw Error('parksが配列ではありません');
  return list.map(p => {
    if (!p?.[0] || num(p[1]) == null || num(p[2]) == null) throw Error('parksに不正な行があります');
    return [String(p[0]), +p[1], +p[2], String(p[3] ?? '')];
  });
}
export const recordKey = r => JSON.stringify([r.date, r.point, r.time, r.distance, r.lure, r.source, r.memo]);
// 名前だけが違う場合は別の記録。片方が名前なしなら同じ記録とみなす（後から名前を付けても二重にならない）
export function mergeRecords(base, add) {
  const seen = new Map();
  const remember = r => seen.set(recordKey(r), [...(seen.get(recordKey(r)) || []), r.angler || '']);
  base.forEach(remember);
  return base.concat(add.filter(r => {
    const dup = (seen.get(recordKey(r)) || []).some(a => !a || !r.angler || a === r.angler);
    if (!dup) remember(r);
    return !dup;
  }));
}
// 最初から入っていた記録(seed)と一致するものだけを分ける。名前を後付けしていても対象
export function splitSeed(records, seed) {
  const keys = new Set(seed.map(recordKey));
  const initial = records.filter(r => keys.has(recordKey(r)));
  return { initial, rest: records.filter(r => !keys.has(recordKey(r))) };
}
export function parseImport(text) {
  const j = JSON.parse(text.replace(/^\uFEFF/, '').replace(/^\s*```(?:json)?|```\s*$/g, ''));
  const records = Array.isArray(j) ? j : j.records || (j.date ? [j] : null);
  return {
    records: records ? records.map(normRecord) : null,
    points: j.points ? checkPoints(j.points) : null,
    parks: j.parks ? checkParks(j.parks) : null
  };
}
export function toCSV(list) {
  const cols = ['date', 'month', 'weather', 'wind', 'time', 'point', 'distance', 'lure', 'source', 'angler', 'memo', ...EXTRA_FIELDS, 'lat', 'lng'];
  const q = v => {
    if (typeof v === 'number') return `"${v}"`;
    v = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; // Excelの数式実行を防ぐ
    return `"${v.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [cols.join(','), ...list.map(r => cols.map(c => q(r[c])).join(','))].join('\r\n');
}

/* ---------- 環境判定 ---------- */
export const defaultWaterTemp = month => ({ 4: 5.5, 5: 10, 6: 15, 7: 20, 8: 20, 9: 18.5 })[month] ?? null;
export const windName = deg => WINDS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export function slotOf(hour, sunrise = 5.5, sunset = 17.5) {
  return hour < sunrise + 2.5 ? '朝マズメ' : hour >= sunset - 2 ? '夕マズメ' : '日中';
}
export function lightOf(slot, cloud, radiation) {
  if (cloud == null) return 'mid';
  if (slot !== '日中') return cloud >= 50 ? 'low' : 'mid';
  if (cloud >= 85 || (radiation != null && radiation < 150)) return 'low';
  return cloud <= 30 ? 'bright' : 'mid';
}
export const LIGHT_LABEL = { low: 'ローライト', mid: 'やや明るい', bright: '快晴ハイライト' };
export const trendOf = diff => (diff == null ? 'stable' : diff <= -2 ? 'down' : diff >= 2 ? 'up' : 'stable');
export const TREND_LABEL = { down: '下降中', stable: '安定', up: '上昇中' };
export const LEVEL_LABEL = { low: '低水位', normal: '平水', high: '増水' };
export const levelOf = v => {
  if (LEVEL_LABEL[v]) return v;
  const n = num(v);
  return n == null ? 'normal' : n <= -0.2 ? 'low' : n >= 0.2 ? 'high' : 'normal';
};
export function seasonNote(date) {
  const md = date.slice(5);
  if (md < '04-01' || md > '09-19') return '⛔ この日は禁漁期間です（解禁は4月〜9/19）。順位は参考表示です。';
  if (md >= '09-01') return '⚠ 9月：13番と松ヶ崎を結ぶ線より西は禁漁。該当ポイントは除外しています。';
  return '';
}
export const isPointClosed = (p, date) => !!p.closed || (date.slice(5, 7) === '09' && !!p.sepClosed);

/* ---------- スコアリング ---------- */
export const WEIGHTS = { wind: 25, range: 25, condition: 15, level: 5, record: 30 };
const angle = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);

export function windSide(bearing, windDeg, speed) {
  if (windDeg == null || bearing == null || speed == null) return 'unknown';
  if (speed < 1) return 'calm';
  const d = angle(windDeg, bearing); // bearing=岸から沖への方位、windDeg=風が吹いてくる方位
  return d <= 60 ? 'windy' : d >= 120 ? 'lee' : 'cross';
}
export const SIDE_LABEL = { windy: 'ウィンディサイド', lee: '風裏・追い風', cross: '横風', calm: '無風', unknown: '風向不明' };
function windScore(side, speed) {
  if (side === 'unknown') return 12;
  if (side === 'calm') return 15;
  if (speed >= 8) return { lee: 25, cross: 5, windy: 0 }[side];
  if (speed >= 5) return { lee: 24, cross: 9, windy: 6 }[side];
  return { windy: 23, lee: 19, cross: 13 }[side];
}
export function rangeBand(temp) {
  if (temp == null) return { key: 'mid', lo: 35, hi: 60, count: [10, 20] };
  if (temp < 13) return { key: 'cold', lo: 25, hi: 50, count: [5, 15] };
  if (temp < 17) return { key: 'mid', lo: 40, hi: 65, count: [12, 22] };
  return { key: 'hot', lo: 60, hi: 85, count: [20, 35] };
}
function rangeScore(band, depth, reach, count) {
  const byDepth = { cold: [23, 25, 19], mid: [15, 24, 22], hot: [3, 14, 25] }[band.key][depth - 1];
  let factor = 1;
  if (reach != null && reach < band.lo) factor = Math.max(0.4, 1 - (band.lo - reach) / 50);
  if (band.key === 'hot' && count != null && count < band.count[0]) factor *= 0.85;
  return byDepth * factor;
}
// +1=レンジが浮く条件(ワンド出口・流れ出し寄り) / -1=ボトム密着(岬・カケアガリ寄り)
export function shallowBias(env) {
  let b = 0;
  if (env.light === 'low') b += 1;
  if (env.light === 'bright') b -= 1;
  if (env.pressureTrend === 'down') b += 1;
  if (env.pressureTrend !== 'down' && env.pressure >= 1018) b -= 1;
  if (env.prevWeather === '雨') b += 1;
  return Math.max(-1, Math.min(1, b / 2));
}
function conditionScore(env, t) {
  const shallow = { outflow: 1, wando: 0.8, shore: 0, cape: -0.6 }[t.type] - (t.depth - 2) * 0.3;
  let s = 7.5 + 7.5 * shallowBias(env) * Math.max(-1, Math.min(1, shallow));
  if (env.prevWeather === '雨' && t.type === 'outflow') s += 2;
  return Math.max(0, Math.min(15, s));
}
function levelScore(env, t, hits) {
  const level = levelOf(env.waterLevel);
  const same = hits.filter(r => r.waterLevel != null && r.waterLevel !== '' && levelOf(r.waterLevel) === level).length;
  let s = 3;
  if (level === 'low') s = t.depth >= 2 ? 3.5 : 2;          // 減水：浅場が干上がる
  if (level === 'high') s = t.depth === 1 || t.type === 'wando' ? 3.5 : 2.5;
  return Math.min(5, s + same);
}
export function similarity(r, env) {
  const month = +r.date.slice(5, 7), gap = Math.abs(month - env.month);
  let s = gap === 0 ? 1 : gap === 1 ? 0.5 : 0.15;
  const a = WINDS.indexOf(r.wind);
  if (a >= 0 && env.windDeg != null) {
    const d = angle(a * 45, env.windDeg);
    s += d <= 23 ? 0.5 : d <= 68 ? 0.25 : 0;
  }
  const range = distRange(r.distance);
  if (range && env.castDistance && range[0] <= env.castDistance) s += 0.3;
  if (env.weather && r.weather === env.weather) s += 0.25;
  if (r.time === env.slot) s += 0.25;
  if (r.source === '自分の釣果') s *= 1.5;
  return s;
}
export function sizeOf(r) {
  return num(r.sizeCm) ?? num(String(r.memo ?? '').match(/(?:実測|サイズ)\s*(\d{2,3}(?:\.\d)?)\s*cm/)?.[1]);
}
export function usableRecords(records, env, ownOnly = false) {
  return records.filter(r => r.date <= env.date && (!ownOnly || r.source === '自分の釣果'));
}

export function scorePoints(points, records, env, { ownOnly = false } = {}) {
  const band = rangeBand(env.waterTemp);
  const usable = usableRecords(records, env, ownOnly);
  return points.filter(p => !isPointClosed(p, env.date)).map(p => {
    const t = traitsOf(p);
    const side = windSide(p.bearing, env.windDeg, env.windSpeed);
    const assist = side === 'lee' ? 10 : side === 'windy' && env.windSpeed >= 4 ? -10 : 0;
    const reach = env.castDistance ? env.castDistance + assist : null;
    const hits = usable.filter(r => r.point === p.name);
    const sims = hits.map(r => similarity(r, env)).sort((a, b) => b - a).slice(0, 8);
    const sum = sims.reduce((s, v, i) => s + v / (1 + i * 0.35), 0);
    const parts = {
      wind: windScore(side, env.windSpeed),
      range: rangeScore(band, t.depth, reach, env.sinkCount),
      condition: conditionScore(env, t),
      level: levelScore(env, t, hits),
      record: 30 * (1 - Math.exp(-sum / 3.5))
    };
    const sizes = hits.map(sizeOf).filter(v => v != null);
    const who = {};
    hits.forEach(r => (who[whoOf(r)] = (who[whoOf(r)] || 0) + 1));
    const warnings = [];
    if (band.key === 'hot' && reach != null && reach < band.lo) warnings.push(`飛距離${Math.round(reach)}mではディープに届きにくい（目安${band.lo}m以上）`);
    if (band.key === 'hot' && env.sinkCount != null && env.sinkCount < band.count[0]) warnings.push(`着底${env.sinkCount}カウントは浅め。高水温期は${band.count[0]}以上が目安`);
    if (side === 'windy' && env.windSpeed >= 5) warnings.push('強い向かい風');
    if (side === 'cross' && env.windSpeed >= 5) warnings.push('強い横風でキャスト難');
    const lures = {};
    hits.forEach(r => r.lure && (lures[r.lure] = (lures[r.lure] || 0) + similarity(r, env)));
    return {
      ...p, traits: t, side, parts, warnings,
      base: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)),
      cast: [band.lo, Math.max(band.lo, Math.min(band.hi, reach ?? band.hi))],
      count: band.count,
      hitCount: hits.length,
      who: Object.entries(who).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n}${k}件`),
      avgSize: sizes.length ? Math.round(sizes.reduce((a, b) => a + b, 0) / sizes.length) : null,
      maxSize: sizes.length ? Math.max(...sizes) : null,
      lures: Object.entries(lures).sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0])
    };
  }).map(p => ({ ...p, score: p.base })).sort((a, b) => b.score - a.score || a.id - b.id);
}
export const rankOf = score => (score >= 72 ? 'S' : score >= 58 ? 'A' : 'B');

export function applyAI(ranked, ai) {
  const map = new Map((ai?.adjustments || []).map(a => [a.id, a]));
  return ranked.map(p => {
    const a = map.get(p.id);
    return { ...p, delta: a?.delta ?? 0, reason: a?.reason || '', score: Math.max(0, Math.min(100, p.base + (a?.delta ?? 0))) };
  }).sort((a, b) => b.score - a.score || b.base - a.base);
}

export function aiPayload(env, ranked, records, hourly, ownOnly) {
  const top = ranked.slice(0, 10);
  const names = new Set(top.map(p => p.name));
  const related = usableRecords(records, env, ownOnly)
    .map(r => [similarity(r, env) + (names.has(r.point) ? 0.5 : 0), r])
    .sort((a, b) => b[0] - a[0] || b[1].date.localeCompare(a[1].date))
    .slice(0, 30)
    .map(([, r]) => ({ date: r.date, point: r.point, time: r.time, weather: r.weather, wind: r.wind, distance: r.distance, lure: r.lure, sizeCm: sizeOf(r), source: r.source, memo: String(r.memo ?? '').slice(0, 80) }));
  return {
    env: { ...env, light: LIGHT_LABEL[env.light], pressureTrend: TREND_LABEL[env.pressureTrend], waterLevel: LEVEL_LABEL[levelOf(env.waterLevel)], windName: env.windDeg == null ? null : windName(env.windDeg) },
    points: top.map(p => ({ id: p.id, name: p.name, baseScore: p.base, depth: p.traits.depth, type: p.traits.type, windSide: SIDE_LABEL[p.side], records: p.hitCount })),
    records: related,
    hourly: (hourly || []).slice(0, 24)
  };
}
