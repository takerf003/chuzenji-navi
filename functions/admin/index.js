const PAGE = `<!DOCTYPE html>
<html lang="ja"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>管理画面</title>
<link rel="stylesheet" href="/styles.css">
<style>body{padding-bottom:24px}.dev{border-top:1px solid var(--line);padding:10px 0}.dev button{margin-top:4px}.dev.on b::before{content:"🟢 "}.dev:not(.on) b::before{content:"⚪ "}.dev .row button{margin-top:6px}.big{font-size:40px;font-weight:900;color:var(--gold)}</style></head>
<body><header>🔒 管理画面</header><main>
<div class="card"><h2>いま開いている端末</h2><div class="big" id="online">–</div><p class="note" id="total"></p></div>
<div class="card"><h2>端末一覧</h2><div id="list"></div></div>
<div class="card"><h2 id="shared">仲間内の情報</h2><div id="catches"></div></div>
<div class="card"><h2>初期データ</h2><p class="note" id="seed"></p><button id="seedBtn" disabled>読み込み中</button></div>
<p class="note warn" id="err"></p>
</main><script>
const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let seedCount = 100, state;
async function post(body) {
  const r = await fetch('/admin/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) alert('操作に失敗しました');
  load();
}
const when = t => new Date(t).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
async function load() {
  try {
    const r = await fetch('/admin/api');
    const d = await r.json();
    if (!r.ok) throw Error(d.error);
    state = d;
    const isOn = x => x.is_open && d.now - x.last_seen < 150000;
    $('online').textContent = d.devices.filter(isOn).length + '台';
    $('total').textContent = 'これまでに開いた端末：' + d.devices.length + '台';
    $('list').replaceChildren(...d.devices.map(x => {
      const box = el('div', 'dev' + (isOn(x) ? ' on' : '')), row = el('div', 'row');
      const rename = el('button', '', '名前を付ける'), remove = el('button', '', '一覧から消す');
      rename.onclick = () => { const v = prompt('この端末の呼び名', x.label || x.name || ''); if (v !== null) post({ action: 'label', id: x.id, label: v }); };
      remove.onclick = () => { if (confirm('一覧から消しますか？（次に開くとまた載ります）')) post({ action: 'remove', id: x.id }); };
      row.append(rename, remove);
      box.append(el('b', '', x.label || x.name || '名前未設定'), el('div', 'note', [x.model, x.os, x.browser].filter(Boolean).join(' / ') + '　ID ' + x.id.slice(0, 4)),
        el('div', 'note', '最後に確認 ' + when(x.last_seen) + '／初回 ' + when(x.first_seen)), row);
      return box;
    }));
    $('shared').textContent = '仲間内の情報 ' + d.total + '件' + (d.total > 100 ? '（新しい100件を表示）' : '');
    $('catches').replaceChildren(...d.catches.map(c => {
      const box = el('div', 'dev'), del = el('button', '', '全員の画面から削除');
      del.onclick = () => { if (confirm('この記録を全員の画面から削除しますか？')) post({ action: 'deleteCatch', id: c.uid }); };
      box.append(el('div', 'note', [c.date, c.angler, c.point, c.distance + 'm', c.lure, c.memo].filter(Boolean).join('｜')), del);
      return box;
    }));
    $('seed').textContent = d.seedDeleted ? '全端末で初期データ' + seedCount + '件を消しています。' : '初期データ' + seedCount + '件は表示中です。';
    $('seedBtn').textContent = d.seedDeleted ? '↩️ 元に戻す' : '🧹 初期データを全端末から消す';
    $('seedBtn').disabled = false;
    $('err').textContent = '';
  } catch (e) { $('err').textContent = e.message || '読み込めません'; }
}
$('seedBtn').onclick = () => {
  const next = !state.seedDeleted;
  if (confirm(next ? '全端末から初期データを消しますか？（後で元に戻せます）' : '初期データを全端末に戻しますか？')) post({ action: 'seed', deleted: next });
};
fetch('/data/seed.json').then(r => r.json()).then(j => { seedCount = j.records.length; }).catch(() => {}).finally(load);
setInterval(load, 30000);
</script></body></html>`;

export const onRequestGet = () => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } });
