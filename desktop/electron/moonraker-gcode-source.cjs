'use strict';

function normalizeMoonrakerRelativePath(value) {
  const raw = String(value || '').trim().replace(/\\/g, '/');
  if (!raw || raw.length > 1024 || /[\r\n\0]/.test(raw)) throw new Error('Nombre de G-code no válido.');
  const parts = raw.split('/').filter(Boolean);
  if (!parts.length || parts.some(part => part === '.' || part === '..')) throw new Error('La ruta del G-code no es segura.');

  // Klipper normally reports a path relative to the Moonraker `gcodes`
  // root, but some printer integrations expose `gcodes/...` or an absolute
  // path ending in the registered gcodes directory. The download endpoint
  // already supplies `/server/files/gcodes/`, so retaining that root here
  // would incorrectly request `gcodes/gcodes/...`.
  const rootIndex = parts.map(part => part.toLowerCase()).indexOf('gcodes');
  const relative = rootIndex >= 0 && rootIndex < parts.length - 1
    ? parts.slice(rootIndex + 1).join('/')
    : parts.join('/');
  if (!relative) throw new Error('La ruta del G-code no contiene un archivo.');
  return relative;
}

function resolveMoonrakerGcodeSource(value) {
  const raw = normalizeMoonrakerRelativePath(value);
  const lower = raw.toLowerCase();
  const marker = lower.indexOf('gcode.3mf/');
  if (marker >= 0) {
    // Klipper-based Creality firmware can report a virtual path inside a
    // .gcode.3mf package as: .job.gcode.3mf/plate-or-project-name.gcode.
    const archivePart = raw.slice(0, marker + 'gcode.3mf'.length);
    const entryPart = raw.slice(marker + 'gcode.3mf/'.length);
    const archiveSegments = archivePart.split('/');
    const entrySegments = entryPart.split('/');
    if (!archivePart.toLowerCase().endsWith('gcode.3mf') || archiveSegments.some(x => !x || x === '.' || x === '..')) throw new Error('La ruta del paquete 3MF activo no es segura.');
    if (!entryPart.toLowerCase().endsWith('.gcode') || entrySegments.some(x => !x || x === '.' || x === '..')) throw new Error('La ruta G-code interna del paquete 3MF no es segura.');
    const displayFilename = entryPart.split('/').pop();
    const plateMatch = displayFilename.match(/(?:^|_)plate_(\d+)\.gcode$/i);
    const plateIndex = plateMatch ? Number(plateMatch[1]) : null;
    const archiveFallback = archiveSegments.slice();
    archiveFallback[archiveFallback.length - 1] = archiveFallback.at(-1).replace(/^\./, '');
    return {
      remotePath: archivePart,
      fallbackRemotePath: archiveFallback.join('/'),
      archiveEntry: entryPart,
      displayFilename,
      plateIndex,
      identity: (archivePart + '/' + entryPart).toLowerCase(),
    };
  }
  const name = raw.split('/').pop();
  if (!name || name.includes('..') || !/\.(?:gcode|gco|gc|bgcode)$/i.test(name)) throw new Error('Nombre de G-code no válido.');
  return { remotePath: raw, archiveEntry: '', displayFilename: name, plateIndex: null, identity: raw.toLowerCase() };
}

function moonrakerFileList(payload) {
  const result = payload?.result ?? payload;
  if (Array.isArray(result)) return result;
  if (Array.isArray(result?.files)) return result.files;
  if (Array.isArray(result?.result)) return result.result;
  return [];
}

function resolveMoonrakerListedPath(source, payload) {
  const files = moonrakerFileList(payload)
    .map(file => ({ ...file, path: String(file?.path || '').replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter(file => file.path && !file.path.split('/').some(part => !part || part === '.' || part === '..'));
  const expectedPaths = [...new Set([source?.remotePath, source?.fallbackRemotePath].filter(Boolean).map(value => String(value).replace(/^\/+/, '').toLowerCase()))];
  const allowedExt = source?.archiveEntry ? /\.(?:gcode\.3mf|3mf)$/i : /\.(?:gcode|gco|gc|bgcode)$/i;
  const candidates = files.filter(file => allowedExt.test(file.path));

  const exact = candidates.filter(file => expectedPaths.includes(file.path.toLowerCase()));
  if (exact.length === 1) return exact[0].path;
  if (exact.length > 1) throw new Error('Moonraker ha devuelto rutas duplicadas para el G-code activo; no se elegirá una a ciegas.');

  const expectedNames = [...new Set(expectedPaths.map(value => value.split('/').pop()).filter(Boolean))];
  const byName = candidates.filter(file => expectedNames.includes(file.path.split('/').pop().toLowerCase()));
  if (byName.length === 1) return byName[0].path;
  if (byName.length > 1) throw new Error(`Moonraker encontró varias rutas para ${expectedNames.join(' / ')}; no se elegirá un archivo de otra impresión.`);

  // A file name reported by print_stats can be stale or omit its subfolder.
  // A basename fallback is safe only when the G-code root contains one unique
  // candidate with that exact basename.
  const requestedName = String(source?.displayFilename || '').toLowerCase();
  const basenameMatches = candidates.filter(file => file.path.split('/').pop().toLowerCase() === requestedName);
  if (basenameMatches.length === 1) return basenameMatches[0].path;
  if (basenameMatches.length > 1) throw new Error(`Hay varios archivos llamados ${source.displayFilename} en Moonraker; no se asociará una impresión equivocada.`);
  return '';
}

/**
 * Download a Moonraker file. If the reported path cannot be downloaded,
 * Moonraker's recursive `server.files.list?root=gcodes` index is consulted
 * and a unique exact path/basename match is retried. `fetchFile` must return
 * 404 responses instead of throwing for that status.
 */
async function fetchMoonrakerGcodeSource(source, fetchFile, listFiles = null) {
  if (!source || typeof fetchFile !== 'function') throw new TypeError('Se requiere una ruta Moonraker y una función de descarga.');
  const candidates = [...new Set([source.remotePath, source.fallbackRemotePath].filter(Boolean))];
  const attempted = new Set();
  let lastStatus = 0;
  let lastRemotePath = '';

  const tryPath = async remotePath => {
    if (!remotePath || attempted.has(String(remotePath).toLowerCase())) return null;
    attempted.add(String(remotePath).toLowerCase());
    const response = await fetchFile(remotePath);
    lastStatus = Number(response?.status) || 0;
    lastRemotePath = remotePath;
    const isInitialHiddenPath = remotePath === source.remotePath
      && String(source.remotePath || '').split('/').pop().startsWith('.')
      && !!source.fallbackRemotePath
      && source.fallbackRemotePath !== source.remotePath;
    if (lastStatus === 404 || (lastStatus === 403 && isInitialHiddenPath)) {
      try { await response?.body?.cancel?.(); } catch (_) {}
      return null;
    }
    if (!response?.ok) {
      let detail = '';
      try { detail = String(await response?.text?.() || '').slice(0, 400); } catch (_) {}
      throw new Error(`Moonraker no pudo descargar el G-code activo (HTTP ${lastStatus || 'desconocido'})${detail ? ': ' + detail : ''}.`);
    }
    return { response, remotePath };
  };

  for (const remotePath of candidates) {
    const found = await tryPath(remotePath);
    if (found) return found;
  }

  if (lastStatus === 404 && typeof listFiles === 'function') {
    let listing;
    try { listing = await listFiles(); }
    catch (error) {
      throw new Error(`Moonraker devolvió HTTP 404 para ${lastRemotePath || source.remotePath} y no se pudo consultar el índice de archivos G-code: ${error?.message || error}`);
    }
    const listedPath = resolveMoonrakerListedPath(source, listing);
    if (listedPath) {
      const found = await tryPath(listedPath);
      if (found) return found;
    }
  }

  throw new Error(`Moonraker no encontró el G-code activo ${source.displayFilename || ''}. Rutas probadas: ${[...attempted].join(' ; ') || '(ninguna)'} (HTTP ${lastStatus || 404}). Comprueba la carpeta gcodes de la impresora.`);
}

module.exports = {
  resolveMoonrakerGcodeSource,
  fetchMoonrakerGcodeSource,
  moonrakerFileList,
  resolveMoonrakerListedPath,
  normalizeMoonrakerRelativePath,
};
