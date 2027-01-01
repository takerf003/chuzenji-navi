import { rankOf, isPointClosed, windName } from './core.js';

const DEPTH_BOUNDS = [[36.71758816445413, 139.41779827976072], [36.756326225391504, 139.49923790473548]];
const KISHIGAFUCHI = [36.75167, 139.45496], MATSUGASAKI = [36.73847, 139.45718], BAN13 = [36.74857, 139.46495];
const FLOW_AT = [[36.744, 139.485], [36.734, 139.476], [36.741, 139.459], [36.729, 139.458]];
const COLORS = { S: '#ff4d5e', A: '#ff9f1c', B: '#3b82f6' };

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export function createMap(ctx) {
  const L = window.L;
  if (!L) return null;
  const map = L.map('map').setView([36.735, 139.47], 13);
  const gsi = '<a href="https://maps.gsi.go.jp/development/ichiran.html">国土地理院</a>';
  const photo = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg', { attribution: gsi, maxZoom: 18 }).addTo(map);
  const std = L.tileLayer('https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png', { attribution: gsi, maxZoom: 18 });
  L.control.layers({ '航空写真': photo, '地形図': std }).addTo(map);
  map.createPane('depth').style.zIndex = 350;
  const depth = L.imageOverlay('data/depth.webp', DEPTH_BOUNDS, { pane: 'depth', opacity: 0.8, attribution: '深浅図：国土地理院 湖沼図（昭和45年測量）' });
  const layers = { heat: L.layerGroup().addTo(map), line: L.layerGroup().addTo(map), flow: L.layerGroup().addTo(map), park: L.layerGroup().addTo(map), pin: L.layerGroup().addTo(map), ring: L.layerGroup().addTo(map) };
  let editing = false, heat = true, me;

  const icon = (cls, html, size) => L.divIcon({ className: cls, html, iconSize: [size, size] });
  const popup = (ll, node) => L.popup({ maxHeight: 320 }).setLatLng(ll).setContent(node).openOn(map);
  const button = (text, fn, cls) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

  function info(p, rank) {
    const box = el('div', 'pform');
    box.append(el('b', '', `${rank ? rank + '位 ' : ''}${p.name}`));
    if (p.score == null) box.append(el('div', '', p.closed ? '通年禁漁（対象外）' : '9月は禁漁（対象外）'));
    else {
      box.append(el('div', '', `${p.score}点 ／ ${p.cast[0]}〜${p.cast[1]}m`), el('div', 'note', p.who.length ? '👤 ' + p.who.join('、') : '実績なし'));
      if (p.reason) box.append(el('div', 'note', `AI ${p.delta >= 0 ? '+' : ''}${p.delta}：${p.reason}`));
    }
    return box;
  }
  function ring(p) {
    layers.ring.clearLayers();
    if (p.score == null) return;
    const at = (r, deg) => { const a = deg * Math.PI / 180; return [p.lat + r * Math.cos(a) / 111320, p.lng + r * Math.sin(a) / (111320 * Math.cos(p.lat * Math.PI / 180))]; };
    const [from, to] = p.bearing == null ? [0, 360] : [p.bearing - 45, p.bearing + 45];
    const arc = (r, a, b) => Array.from({ length: 37 }, (_, i) => at(r, a + (b - a) * i / 36));
    L.polygon(arc(p.cast[1], from, to).concat(arc(p.cast[0], to, from)), { color: '#ffc83d', weight: 2, fillOpacity: 0.35, interactive: false }).addTo(layers.ring);
  }

  function draw() {
    const { points, ranked, parks, env, area } = ctx.state();
    Object.entries(layers).forEach(([k, g]) => k !== 'ring' && g.clearLayers());
    const scored = new Map(ranked.map((p, i) => [p.id, [p, i + 1]]));
    points.forEach(raw => {
      if (area !== 'all' && raw.area && raw.area !== area) return;
      const hit = scored.get(raw.id);
      const closed = isPointClosed(raw, env.date);
      if (!hit && !closed) return;
      const p = hit ? hit[0] : raw, rank = hit ? rankOf(p.score) : 'X';
      if (hit && heat) L.circle([p.lat, p.lng], { radius: 60 + p.score * 1.5, stroke: false, fillColor: COLORS[rank], fillOpacity: 0.08 + Math.max(0, p.score - 40) / 150, interactive: false }).addTo(layers.heat);
      const size = rank === 'S' ? 36 : rank === 'X' ? 22 : 30;
      const m = L.marker([p.lat, p.lng], { draggable: editing, title: p.name, zIndexOffset: hit ? 1000 - hit[1] : -100, icon: icon('', `<div class="pin ${rank}">${Number(p.id) && !p.no ? p.id : ''}</div>`, size) }).addTo(layers.pin);
      if (p.no) m.getElement()?.querySelector('.pin')?.append(String(p.no));
      m.on('click', () => {
        if (editing) return editPin(raw);
        const box = info(p, hit?.[1]);
        popup([p.lat, p.lng], box);
        ring(p);
      });
      m.on('dragend', () => { const ll = m.getLatLng(); raw.lat = +ll.lat.toFixed(6); raw.lng = +ll.lng.toFixed(6); ctx.changed(raw.name + 'の位置を保存しました'); });
    });
    parks.forEach(q => {
      const m = L.marker([q[1], q[2]], { draggable: editing, title: q[0], icon: icon('park', '🅿️', 28) }).addTo(layers.park);
      m.on('click', () => {
        const box = el('div', 'pform');
        box.append(el('b', '', q[0]), el('div', '', q[3] || 'メモなし'));
        if (editing) box.append(button('この駐車場を削除', () => { if (confirm(q[0] + 'を削除しますか？')) { parks.splice(parks.indexOf(q), 1); map.closePopup(); ctx.changed('削除しました'); } }));
        popup([q[1], q[2]], box);
      });
      m.on('dragend', () => { const ll = m.getLatLng(); q[1] = +ll.lat.toFixed(6); q[2] = +ll.lng.toFixed(6); ctx.changed(q[0] + 'の位置を保存しました'); });
    });
    const line = (a, color, label) => L.polyline([a, MATSUGASAKI], { color, weight: 3, dashArray: '8 6' }).bindPopup(label + '（位置は目安。現地の標識に従ってください）').addTo(layers.line);
    line(KISHIGAFUCHI, '#ff4d5e', '通年：この線より西は禁漁');
    if (env.date.slice(5, 7) === '09') line(BAN13, '#ff9f1c', '9月：この線より西は禁漁');
    if (env.windDeg != null) FLOW_AT.forEach(ll => L.marker(ll, { interactive: false, icon: icon('', `<div class="flow" style="transform:rotate(${env.windDeg}deg)">⬇</div>`, 32) }).addTo(layers.flow));
    document.getElementById('arrow').style.transform = `rotate(${env.windDeg ?? 0}deg)`;
    document.getElementById('windTxt').textContent = env.windDeg == null ? '風向不明' : `${windName(env.windDeg)} ${env.windSpeed ?? '?'}m/s`;
  }

  function editPin(p) {
    const { points, records } = ctx.state();
    const box = el('div', 'pform');
    box.append(el('b', '', p.name), el('div', 'note', '長押ししてドラッグで移動'), button('このピンを削除', () => {
      if (records.some(r => r.point === p.name)) return ctx.toast('釣果データがあるため削除できません');
      if (!confirm(p.name + 'を削除しますか？')) return;
      points.splice(points.indexOf(p), 1); map.closePopup(); ctx.changed('削除しました');
    }));
    popup([p.lat, p.lng], box);
  }
  map.on('click', e => {
    layers.ring.clearLayers();
    if (!editing) return;
    const { points, parks } = ctx.state();
    const box = el('div', 'pform'), name = el('input'), bearing = el('input'), side = el('select'), memo = el('input');
    name.placeholder = '名称'; bearing.type = 'number'; bearing.placeholder = '沖の方位角 0〜359（任意）'; memo.placeholder = '駐車場の徒歩メモ（任意）';
    side.add(new Option('国道側（北岸）', 'north')); side.add(new Option('山側（南岸）', 'south'));
    const lat = +e.latlng.lat.toFixed(6), lng = +e.latlng.lng.toFixed(6);
    box.append(el('b', '', '追加'), name, bearing, side, button('ポイントを追加', () => {
      const n = name.value.trim();
      if (!n || points.some(p => p.name === n)) return ctx.toast('重複しない名称を入力してください');
      points.push({ id: Math.max(0, ...points.map(p => p.id)) + 1, name: n, lat, lng, bearing: bearing.value === '' ? null : ((+bearing.value % 360) + 360) % 360, sepClosed: false, area: side.value, closed: false });
      map.closePopup(); ctx.changed(n + 'を追加しました');
    }, 'pri'), memo, button('🅿️ 駐車場として追加', () => {
      const n = name.value.trim();
      if (!n) return ctx.toast('名称を入力してください');
      parks.push([n, lat, lng, memo.value.trim()]); map.closePopup(); ctx.changed(n + 'を追加しました');
    }));
    popup(e.latlng, box);
  });

  const toggle = (id, on) => document.getElementById(id).classList.toggle('pri', on);
  document.getElementById('depthBtn').onclick = () => { const on = !map.hasLayer(depth); on ? depth.addTo(map) : depth.remove(); toggle('depthBtn', on); };
  document.getElementById('heatBtn').onclick = () => { heat = !heat; toggle('heatBtn', heat); draw(); };
  document.getElementById('editBtn').onclick = () => { editing = !editing; toggle('editBtn', editing); document.getElementById('editMsg').hidden = !editing; map.closePopup(); layers.ring.clearLayers(); draw(); };
  document.getElementById('gpsBtn').onclick = () => map.locate({ enableHighAccuracy: true, timeout: 10000 });
  map.on('locationfound', e => { me?.remove(); me = L.circleMarker(e.latlng, { radius: 9, color: '#fff', fillColor: '#2b8cff', fillOpacity: 1 }).addTo(map); map.setView(e.latlng, 15); });
  map.on('locationerror', () => ctx.toast('現在地を取得できません（位置情報の許可を確認）'));

  return {
    draw,
    focus(id) { const p = ctx.state().ranked.find(p => p.id === id); if (!p) return; map.invalidateSize(); map.setView([p.lat, p.lng], 16); popup([p.lat, p.lng], info(p)); ring(p); },
    resize() { map.invalidateSize(); }
  };
}
