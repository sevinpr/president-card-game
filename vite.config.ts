import { defineConfig, type Plugin, type ViteDevServer } from 'vite';
import react from '@vitejs/plugin-react';

/** Serves /api/room from the same handler Vercel runs, backed by memory (or Upstash if env vars are set). */
function devApi(): Plugin {
  return {
    name: 'dev-api',
    configureServer(server: ViteDevServer) {
      server.middlewares.use('/api/room', async (req, res) => {
        try {
          const { handle } = await server.ssrLoadModule('/server/rooms.ts');
          const { getStore } = await server.ssrLoadModule('/server/store.ts');
          let body: unknown = null;
          if (req.method === 'POST') {
            const chunks: Buffer[] = [];
            for await (const c of req) chunks.push(c as Buffer);
            body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
          }
          const url = new URL(req.url ?? '', 'http://localhost');
          const r = await handle(getStore(), { method: req.method ?? 'GET', query: url.searchParams, body });
          res.statusCode = r.status;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify(r.body));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: String(e) }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devApi()],
});
