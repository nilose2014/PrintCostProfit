import test from 'node:test';
import assert from 'node:assert/strict';

let listener;
const posted = [];
const transferable = [];
globalThis.self = {
  addEventListener(type, callback) {
    if (type !== 'message') throw new Error(`Unexpected worker event: ${type}`);
    listener = callback;
  },
  postMessage(message, transfer = []) {
    posted.push(message);
    transferable.push(...transfer);
  },
};
await import('../moldlab-core/src/advanced/mold-studio-workspace.worker.mjs?worker-test=2.0.369');

let sequence = 0;
async function request(action, payload = {}) {
  const requestId = `mold-studio-worker-test-${++sequence}`;
  const previous = posted.length;
  await listener({ data: { requestId, action, payload } });
  const message = posted[previous];
  assert.ok(message, `worker should answer ${action}`);
  assert.equal(message.requestId, requestId);
  if (!message.ok) throw new Error(message.error);
  return message.result;
}

test('Mold Studio worker generates preview meshes and exports the current Manifold project', async () => {
  const generated = await request('generate', {
    settings: {
      kind: 'tray', name: 'Worker integration', widthMm: 64, depthMm: 48, heightMm: 22,
      wallMm: 2.4, baseMm: 2.4, dividersX: 1, dividersY: 1, includeLid: true,
      accessory: 'locator-pins', pinDiameterMm: 4, pinHeightMm: 6,
    },
  });
  assert.equal(generated.project.kind, 'tray');
  assert.equal(generated.project.summary.partCount, 6);
  assert.equal(generated.previewParts.length, 6);
  for (const part of generated.previewParts) {
    assert.ok(part.mesh.vertices instanceof Float32Array);
    assert.ok(part.mesh.triangles instanceof Uint32Array);
    assert.ok(part.mesh.vertices.length >= 9);
    assert.ok(part.mesh.triangles.length >= 3);
    assert.equal(part.mesh.triangles.length % 3, 0);
    assert.equal(part.mesh.previewTriangles, part.mesh.sourceTriangles, 'the preview must preserve every source triangle');
    assert.ok(part.mesh.normals instanceof Float32Array);
    assert.equal(part.mesh.normals.length, part.mesh.vertices.length);
    for (const index of part.mesh.triangles) assert.ok(index * 3 < part.mesh.vertices.length);
  }
  assert.ok(transferable.length >= generated.previewParts.length * 2, 'the worker transfers compact typed arrays to the renderer');

  const threeMf = await request('export-3mf');
  assert.ok(threeMf.bytes instanceof Uint8Array);
  assert.equal(new DataView(threeMf.bytes.buffer, threeMf.bytes.byteOffset, threeMf.bytes.byteLength).getUint32(0, true), 0x04034b50);
  assert.match(threeMf.filename, /Worker_integration\.3mf$/);

  const stlKit = await request('export-stl-kit');
  assert.ok(stlKit.bytes instanceof Uint8Array);
  assert.equal(new DataView(stlKit.bytes.buffer, stlKit.bytes.byteOffset, stlKit.bytes.byteLength).getUint32(0, true), 0x04034b50);
  assert.match(stlKit.filename, /Worker_integration_STL\.zip$/);

  const disposed = await request('dispose');
  assert.deepEqual(disposed, { disposed: true });
  const afterDispose = posted.length;
  const requestId = `mold-studio-worker-test-${++sequence}`;
  await listener({ data: { requestId, action: 'export-3mf', payload: {} } });
  assert.equal(posted[afterDispose].ok, false, 'export is blocked after disposing the active project');
});
