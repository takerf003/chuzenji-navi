// /admin 以下はすべてパスワード必須（ユーザー名は何でもよい）。未設定なら誰も開けない。
const digest = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

export async function onRequest({ request, env, next }) {
  if (!env.ADMIN_PASSWORD) return new Response('ADMIN_PASSWORD が未設定です', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  let given = '';
  try {
    const raw = atob((request.headers.get('authorization') || '').replace(/^Basic /, ''));
    const decoded = new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0)));
    given = decoded.slice(decoded.indexOf(':') + 1);
  } catch {}
  const [a, b] = await Promise.all([digest(given), digest(env.ADMIN_PASSWORD)]);
  if (a.reduce((d, v, i) => d | (v ^ b[i]), 0) !== 0) {
    return new Response('認証が必要です', { status: 401, headers: { 'www-authenticate': 'Basic realm="admin", charset="UTF-8"', 'content-type': 'text/plain; charset=utf-8' } });
  }
  // 別サイトからの操作を拒否
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin && origin !== new URL(request.url).origin) return new Response('forbidden', { status: 403 });
  const res = await next();
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'no-store');
  return out;
}
