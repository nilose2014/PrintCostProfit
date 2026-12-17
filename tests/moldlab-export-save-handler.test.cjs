'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createMoldLabExportSaveHandler } = require('../desktop/electron/moldlab-export-save.cjs');

test('kit ZIP is written and verified directly in Downloads without opening a save dialog', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-moldlab-save-'));
  const downloads = path.join(root, 'Downloads');
  let dialogCalls = 0;
  const revealed = [];
  const handler = createMoldLabExportSaveHandler({
    app: { getPath: (key) => key === 'downloads' ? downloads : root },
    dialog: { showSaveDialog: async () => { dialogCalls += 1; return { canceled: true }; } },
    fs, path, isAuthorized: (event) => event.sender === 'main-window',
    onSaved: async (filePath) => { revealed.push(filePath); },
  });
  try {
    const bytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
    const first = await handler({ sender: 'main-window' }, { fileName: 'kit-fabricacion.zip', bytes });
    assert.equal(first.ok, true);
    assert.equal(first.method, 'downloads-folder');
    assert.equal(first.bytes, bytes.byteLength);
    assert.deepEqual([...fs.readFileSync(first.filePath)], [...bytes]);
    assert.equal(first.locationRevealed, true);
    assert.equal(revealed[0], first.filePath, 'the saved ZIP location must be opened in Explorer');
    const second = await handler({ sender: 'main-window' }, { fileName: 'kit-fabricacion.zip', bytes });
    assert.equal(second.ok, true);
    assert.notEqual(second.filePath, first.filePath, 'an existing kit must not be overwritten');
    assert.deepEqual([...fs.readFileSync(second.filePath)], [...bytes]);
    assert.equal(dialogCalls, 0, 'ZIP saving must not depend on the modal dialog');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('non-ZIP exports retain Save As and reject untrusted senders', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pcp-moldlab-save-'));
  const target = path.join(root, 'piece.3mf');
  let owner = null;
  const handler = createMoldLabExportSaveHandler({
    app: { getPath: () => root },
    dialog: { showSaveDialog: async (window) => { owner = window; return { canceled: false, filePath: target }; } },
    fs, path, isAuthorized: (event) => event.sender === 'main-window', getWindow: () => 'main-window-object',
  });
  try {
    await assert.rejects(() => handler({ sender: 'guest' }, { fileName: 'piece.3mf', bytes: new Uint8Array([1]) }), /no autorizado/i);
    const result = await handler({ sender: 'main-window' }, { fileName: 'piece.3mf', bytes: new Uint8Array([9, 8, 7]) });
    assert.equal(result.method, 'save-dialog');
    assert.equal(owner, 'main-window-object');
    assert.deepEqual([...fs.readFileSync(target)], [9, 8, 7]);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
