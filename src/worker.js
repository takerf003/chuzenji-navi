import * as ai from '../functions/api/ai-adjust.js';
import * as catches from '../functions/api/catches.js';
import * as ping from '../functions/api/ping.js';
import * as admin from '../functions/admin/api.js';
import * as adminPage from '../functions/admin/index.js';
import { onRequest as adminAuth } from '../functions/admin/_middleware.js';

const api = { '/api/ai-adjust': ai, '/api/catches': catches, '/api/ping': ping };

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, '');
    const ctx = { request, env };
    const run = mod => {
      const handler = request.method === 'GET' ? mod.onRequestGet : request.method === 'POST' ? mod.onRequestPost : null;
      return handler ? handler(ctx) : new Response('Method Not Allowed', { status: 405 });
    };
    if (api[path]) return run(api[path]);
    if (path === '/admin' || path === '/admin/api') return adminAuth({ ...ctx, next: async () => run(path === '/admin' ? adminPage : admin) });
    return env.ASSETS.fetch(request);
  }
};
