export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const digest = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export async function authorized(request, token) {
  const [a, b] = await Promise.all([digest(request.headers.get('authorization') || ''), digest('Bearer ' + token)]);
  return a.reduce((d, v, i) => d | (v ^ b[i]), 0) === 0;
}
