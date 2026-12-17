'use strict';

const path = require('node:path');

/**
 * Resolves a URL path exposed by the loopback Thermoform asset server.
 * The server intentionally exposes only two static roots:
 *   /                      -> <project>/moldlab-workspace
 *   /moldlab-core/...      -> <project>/moldlab-core
 *   /node_modules/three/... -> <project>/node_modules/three
 * The dependency mount is deliberately allow-listed; other project files and
 * other node_modules packages remain inaccessible to the loopback server.
 */
function resolveMoldlabWorkspaceAssetPath(pathname, projectRoot) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) {
    return { status: 400, error: 'invalid-path' };
  }
  if (typeof projectRoot !== 'string' || !projectRoot) {
    throw new TypeError('projectRoot must be a non-empty path.');
  }

  const coreMount = '/moldlab-core';
  const threeMount = '/node_modules/three';
  const isMoldlab = pathname === coreMount || pathname.startsWith(`${coreMount}/`);
  const isThree = pathname === threeMount || pathname.startsWith(`${threeMount}/`);
  const namespace = isThree ? 'three' : (isMoldlab ? 'moldlab-core' : 'moldlab-workspace');
  const relative = isThree
    ? pathname.slice(threeMount.length).replace(/^\/+/, '')
    : isMoldlab
      ? pathname.slice(coreMount.length).replace(/^\/+/, '')
      : (pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, ''));
  const root = path.resolve(projectRoot, isThree ? 'node_modules/three' : (isMoldlab ? 'moldlab-core' : 'moldlab-workspace'));
  const file = path.resolve(root, relative);

  // Reject traversal, including encoded separators after URL decoding. The
  // Three.js mount exposes only its own package subtree, never sibling modules.
  if (file !== root && !file.startsWith(`${root}${path.sep}`)) {
    return { status: 403, error: 'forbidden-path', root, file };
  }
  return { status: 200, root, file, namespace };
}

const resolveThermoformAssetPath = resolveMoldlabWorkspaceAssetPath; // API compatibility for existing callers.
module.exports = { resolveMoldlabWorkspaceAssetPath, resolveThermoformAssetPath };
