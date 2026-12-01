import { handle } from '../server/rooms.js';
import { getStore } from '../server/store.js';

const headers = { 'content-type': 'application/json', 'cache-control': 'no-store' };

async function run(request: Request): Promise<Response> {
  const store = getStore();
  if (!store) {
    return new Response(
      JSON.stringify({ error: 'Online play is not configured: add Upstash Redis to this project in Vercel (Storage → Marketplace) and redeploy.' }),
      { status: 500, headers },
    );
  }
  let body: unknown = null;
  if (request.method === 'POST') {
    try {
      body = await request.json();
    } catch {
      return new Response(JSON.stringify({ error: 'Bad JSON' }), { status: 400, headers });
    }
  }
  const url = new URL(request.url);
  const r = await handle(store, { method: request.method, query: url.searchParams, body });
  return new Response(JSON.stringify(r.body), { status: r.status, headers });
}

export const GET = run;
export const POST = run;
