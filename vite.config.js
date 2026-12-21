import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import {
  ADMIN_CONFIG_FILES,
  isAllowedConfigPath,
  normalizeConfigPath,
  prettyJson,
} from './src/admin/adminConfigRegistry.js';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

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

function wildlandAdminConfigPlugin() {
  const attachAdminApi = (middlewares) => {
    middlewares.use('/__wildland_admin/configs', (req, res, next) => {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');

      if (req.method === 'GET') {
        Promise.all(
          ADMIN_CONFIG_FILES.map(async (meta) => {
            const absPath = path.resolve(ROOT_DIR, meta.path);
            const rawText = await fs.readFile(absPath, 'utf-8');
            const parsed = JSON.parse(rawText);
            return {
              ...meta,
              content: parsed,
              rawText,
            };
          })
        )
          .then((files) => {
            res.end(JSON.stringify({ ok: true, files }));
          })
          .catch((err) => {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Failed to read config files.' }));
          });
        return;
      }

      if (req.method === 'POST') {
        let body = '';
        req.on('data', (chunk) => {
          body += chunk;
          if (body.length > 4 * 1024 * 1024) req.destroy();
        });
        req.on('end', async () => {
          try {
            const payload = JSON.parse(body || '{}');
            const relPath = normalizeConfigPath(payload.file);
            if (!isAllowedConfigPath(relPath)) {
              res.statusCode = 403;
              res.end(JSON.stringify({ ok: false, error: `Config file not editable: ${relPath}` }));
              return;
            }
            const parsedContent =
              typeof payload.content === 'string' ? JSON.parse(payload.content) : payload.content;
            if (!parsedContent || typeof parsedContent !== 'object') {
              res.statusCode = 400;
              res.end(JSON.stringify({ ok: false, error: 'Config content must be a JSON object or array.' }));
              return;
            }
            const absPath = path.resolve(ROOT_DIR, relPath);
            const formatted = prettyJson(parsedContent);
            await fs.writeFile(absPath, formatted, 'utf-8');
            res.end(
              JSON.stringify({
                ok: true,
                file: relPath,
                savedAt: new Date().toISOString(),
                rawText: formatted,
              })
            );
          } catch (err) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: err?.message || 'Invalid JSON payload.' }));
          }
        });
        return;
      }

      next();
    });
  };

  return {
    name: 'wildland-admin-config',
    configureServer(server) {
      attachAdminApi(server.middlewares);
    },
    configurePreviewServer(server) {
      attachAdminApi(server.middlewares);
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
    wildlandAdminConfigPlugin(),
  ],
  server: {
    host: true,
    port: 5173,
    open: false,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: path.resolve(ROOT_DIR, 'index.html'),
        admin: path.resolve(ROOT_DIR, 'admin.html'),
      },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (id.includes('node_modules/react')) return 'react-vendor';
          if (
            id.includes('node_modules/peerjs') ||
            id.includes('node_modules/webrtc') ||
            id.includes('node_modules/mqtt') ||
            id.includes('src/multiplayer/')
          ) {
            return 'net-vendor';
          }
          if (id.includes('/data/') || id.includes('\\data\\')) return 'game-data';
          if (id.includes('/src/world/') || id.includes('\\src\\world\\')) return 'world-engine';
          return undefined;
        },
      },
    },
  },
});
