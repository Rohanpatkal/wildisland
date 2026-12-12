import os from 'node:os';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Lightweight zero-dependency room relay for Vite dev/LAN testing (same Wi-Fi devices).
 * Static builds (Vercel/GitHub Pages) gracefully skip `/__wildland_mp` and use WebRTC PeerJS.
 */
function wildlandMpRelayPlugin() {
  // roomCode -> Map<peerId, res>
  const rooms = new Map();

  const attachRelay = (middlewares) => {
    middlewares.use('/__wildland_mp', (req, res, next) => {
      const url = new URL(req.url || '/', 'http://localhost');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }

      if (req.method === 'GET' && url.searchParams.get('ping') === '1') {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (req.method === 'GET') {
        const room = String(url.searchParams.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        const peerId = String(url.searchParams.get('peerId') || '');
        if (!room || !peerId) {
          res.statusCode = 400;
          res.end('Missing room or peerId');
          return;
        }

        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(':\n\n');

        if (!rooms.has(room)) rooms.set(room, new Map());
        const peers = rooms.get(room);
        peers.set(peerId, res);

        const keepalive = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(keepalive);
          }
        }, 12000);

        req.on('close', () => {
          clearInterval(keepalive);
          const map = rooms.get(room);
          if (map) {
            if (map.get(peerId) === res) map.delete(peerId);
            if (map.size === 0) rooms.delete(room);
          }
        });
        return;
      }

      if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 2 * 1024 * 1024) req.destroy();
        });
        req.on('end', () => {
          try {
            const payload = JSON.parse(body || '{}');
            const room = String(payload.room || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
            const packet = payload.packet;
            const peers = rooms.get(room);
            if (peers && packet && typeof packet === 'object') {
              const line = `data: ${JSON.stringify(packet)}\n\n`;
              for (const [pid, clientRes] of peers.entries()) {
                if (pid === packet.from) continue;
                if (packet.to && packet.to !== pid) continue;
                try {
                  clientRes.write(line);
                } catch {
                  // Ignore broken pipe
                }
              }
            }
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false }));
          }
        });
        return;
      }

      next();
    });
  };

  return {
    name: 'wildland-mp-relay',
    configureServer(server) {
      attachRelay(server.middlewares);
    },
    configurePreviewServer(server) {
      attachRelay(server.middlewares);
    },
  };
}

export default defineConfig({
  base: './',
  cacheDir: path.join(os.tmpdir(), 'wildland-vite-cache'),
  plugins: [
    react({
      exclude: [/[\\/]node_modules[\\/]/, /[\\/]wildland-vite-cache[\\/]/],
    }),
    wildlandMpRelayPlugin(),
  ],
  server: {
    host: true,
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
