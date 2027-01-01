// この端末が開いていることを60秒ごとに通知し、全端末共通の設定を受け取る
export function deviceId() {
  try {
    let id = localStorage.getItem('chuzenji_device_id');
    if (!id) localStorage.setItem('chuzenji_device_id', (id = crypto.randomUUID()));
    return id;
  } catch { return null; }
}
async function describe() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : 'その他';
  const browser = /Edg\//.test(ua) ? 'Edge' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'その他';
  let model = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : '';
  try { model = (await navigator.userAgentData.getHighEntropyValues(['model'])).model || model; } catch {}
  return { os, browser, model };
}
export async function startPresence(getName, onConfig) {
  const id = deviceId();
  if (!id) return;
  const info = await describe();
  const body = closing => JSON.stringify({ id, ...info, name: getName(), closing });
  const ping = async () => {
    if (document.visibilityState !== 'visible') return;
    try {
      const r = await fetch('api/ping', { method: 'POST', body: body(false), signal: AbortSignal.timeout(10000) });
      if (r.ok) onConfig(await r.json());
    } catch {} // オフラインや未設定のときは何もしない
  };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'visible' ? ping() : navigator.sendBeacon('api/ping', body(true))));
  setInterval(ping, 60000);
  ping();
}
