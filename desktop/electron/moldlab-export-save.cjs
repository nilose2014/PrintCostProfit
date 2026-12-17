'use strict';

function sanitizeExportName(value, path) {
  const requested = String(value || 'moldlab-export.zip').replace(/[\\/:*?"<>|\r\n\u0000-\u001f]/g, '_');
  return path.basename(requested).slice(0, 150) || 'moldlab-export.zip';
}

function asBuffer(raw) {
  if (raw instanceof ArrayBuffer) return Buffer.from(raw);
  if (ArrayBuffer.isView(raw)) return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
  throw new TypeError('Los datos de exportación no son binarios.');
}

function createMoldLabExportSaveHandler({ app, dialog, fs, path, isAuthorized, getWindow = () => null, onSaved = null }) {
  if (!app || !dialog || !fs || !path || typeof isAuthorized !== 'function') {
    throw new TypeError('Faltan dependencias para guardar exportaciones de MoldLab.');
  }
  return async function saveMoldLabExport(event, payload = {}) {
    if (!isAuthorized(event)) throw new Error('Origen no autorizado para guardar una exportación MoldLab.');
    const requestedName = sanitizeExportName(payload.fileName, path);
    const extension = path.extname(requestedName).toLowerCase();
    if (!new Set(['.zip', '.3mf', '.stl']).has(extension)) throw new Error('Extensión de exportación no permitida.');
    const bytes = asBuffer(payload.bytes);
    if (!bytes.length || bytes.length > 700 * 1024 * 1024) {
      throw new RangeError('El tamaño de la exportación está vacío o supera el límite de 700 MiB.');
    }

    if (extension === '.zip') {
      const downloadsDir = app.getPath('downloads');
      await fs.promises.mkdir(downloadsDir, { recursive: true });
      const parsed = path.parse(requestedName);
      const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z').replace('T', '_');
      let filePath = path.join(downloadsDir, requestedName);
      let suffix = 1;
      while (fs.existsSync(filePath)) {
        filePath = path.join(downloadsDir, `${parsed.name}-${stamp}${suffix > 1 ? `-${suffix}` : ''}${parsed.ext}`);
        suffix += 1;
      }
      await fs.promises.writeFile(filePath, bytes, { flag: 'wx' });
      const written = await fs.promises.stat(filePath);
      if (written.size !== bytes.length) {
        await fs.promises.rm(filePath, { force: true });
        throw new Error('El kit ZIP guardado no coincide con el tamaño generado.');
      }
      let locationRevealed = false;
      try { if (typeof onSaved === 'function') { await onSaved(filePath); locationRevealed = true; } } catch (_) { /* A shell reveal failure must not invalidate a verified saved ZIP. */ }
      return { ok: true, canceled: false, filePath, bytes: written.size, method: 'downloads-folder', locationRevealed };
    }

    const filters = extension === '.3mf' ? [{ name: 'Proyecto 3MF', extensions: ['3mf'] }]
      : [{ name: 'Malla STL', extensions: ['stl'] }];
    const result = await dialog.showSaveDialog(getWindow() || undefined, {
      title: 'Guardar exportación de MoldLab',
      defaultPath: path.join(app.getPath('downloads'), requestedName),
      buttonLabel: 'Guardar',
      filters,
    });
    if (result.canceled || !result.filePath) return { ok: true, canceled: true };
    await fs.promises.writeFile(result.filePath, bytes);
    const written = await fs.promises.stat(result.filePath);
    if (written.size !== bytes.length) throw new Error('El archivo guardado no coincide con el tamaño generado.');
    return { ok: true, canceled: false, filePath: result.filePath, bytes: written.size, method: 'save-dialog' };
  };
}

module.exports = { createMoldLabExportSaveHandler, sanitizeExportName };
