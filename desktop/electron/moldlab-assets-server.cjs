'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { resolveMoldlabWorkspaceAssetPath } = require('./thermoform-asset-paths.cjs');

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
});

function createMoldlabAssetServerHandler({ projectRoot, log = () => {} } = {}) {
  if (typeof projectRoot !== 'string' || !projectRoot) throw new TypeError('projectRoot is required.');
  const root = path.resolve(projectRoot);
  return (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname); }
    catch (_) { res.writeHead(400); res.end('Bad request'); return; }

    const asset = resolveMoldlabWorkspaceAssetPath(pathname, root);
    if (asset.status !== 200) {
      log(`[THERMOFORM] Recurso rechazado ${pathname}: ${asset.error || asset.status}`);
      res.writeHead(asset.status);
      res.end(asset.error === 'forbidden-path' ? 'Forbidden' : 'Bad request');
      return;
    }

    let stat;
    try { stat = fs.statSync(asset.file); }
    catch (_) {
      log(`[THERMOFORM] Recurso no encontrado (404): ${pathname} -> ${asset.file}`);
      res.writeHead(404); res.end('Not found'); return;
    }
    if (!stat.isFile()) {
      log(`[THERMOFORM] La ruta no es un archivo (404): ${pathname} -> ${asset.file}`);
      res.writeHead(404); res.end('Not found'); return;
    }

    const corp = pathname === '/editor/trabajos-exportar-indexeddb.html' ? 'cross-origin' : 'same-origin';
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(asset.file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': corp,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(asset.file);
    stream.on('error', (error) => {
      log(`[THERMOFORM] Error leyendo ${pathname}: ${error.message}`);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  };
}

module.exports = { createMoldlabAssetServerHandler };
