import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProfessionalMouldDeliveryPackage } from '../src/export/professional-mould-package.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readStoredZipEntries(zip) {
  const files = new Map();
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let offset = 0;
  while (offset + 30 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const size = view.getUint32(offset + 18, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(zip.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    assert.equal(method, 0, `ZIP entry ${name} must be stored without compression`);
    files.set(name, zip.subarray(start, start + size));
    offset = start + size;
  }
  assert.ok(files.size > 0, 'ZIP must contain local file entries');
  return files;
}

function boxMesh(x, y, width, depth, height) {
  const vert = new Float32Array([
    x, y, 0, x + width, y, 0, x + width, y + depth, 0, x, y + depth, 0,
    x, y, height, x + width, y, height, x + width, y + depth, height, x, y + depth, height,
  ]);
  const tri = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7,
    0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  return { vert, tri };
}

const bed = {
  source: 'Test printer profile',
  polygon: [{ x: 0, y: 0 }, { x: 270, y: 0 }, { x: 270, y: 270 }, { x: 0, y: 270 }],
};

test('dedicated mould ZIP contains a genuine multi-plate 3MF plus the existing STL fallbacks', () => {
  const packageResult = createProfessionalMouldDeliveryPackage({
    base: 'test-part',
    moulds: {
      macho: { malla: boxMesh(-24, -12, 16, 12, 6) },
      hembra: { malla: boxMesh(4, -12, 16, 12, 6) },
      pines: { malla: boxMesh(-3, 0, 3, 3, 4) },
      atras: {
        macho: { malla: boxMesh(-24, 18, 12, 10, 5) },
        hembra: { malla: boxMesh(4, 18, 12, 10, 5) },
      },
    },
    looseParts: [{ nombre: 'Tapa de cuello', nombreArchivo: 'tapa-cuello', malla: boxMesh(24, 18, 8, 8, 5) }],
    color: '#A0522D',
    bed,
    targetSlicer: 'orca',
    hardwareManifest: { engine: 'moldlab-core', accessoryCount: 1 },
  });

  const outer = readStoredZipEntries(packageResult.datos);
  const required = [
    'test-part-molde-macho.stl',
    'test-part-molde-hembra.stl',
    'test-part-pines.stl',
    'test-part-molde-macho-atras.stl',
    'test-part-molde-hembra-atras.stl',
    'test-part-tapa-cuello.stl',
    'test-part-moldes.3mf',
    'test-part-herrajes-y-alojamientos.json',
    'LEEME-3MF.txt',
  ];
  for (const name of required) assert.ok(outer.has(name), `outer mould ZIP must include ${name}`);

  const project = readStoredZipEntries(outer.get('test-part-moldes.3mf'));
  for (const name of ['3D/3dmodel.model', '3D/Objects/object_1.model', 'Metadata/model_settings.config', 'Metadata/project_settings.config']) {
    assert.ok(project.has(name), `nested 3MF must include ${name}`);
  }
  const modelSettings = new TextDecoder().decode(project.get('Metadata/model_settings.config'));
  for (const name of ['Molde macho', 'Molde hembra', 'Molde macho atrás', 'Molde hembra atrás', 'Pines de alineación', 'Tapa de cuello']) {
    assert.ok(modelSettings.includes(name), `3MF slicer settings must retain ${name}`);
  }
  assert.equal((modelSettings.match(/<plate>/g) || []).length, 3, 'front moulds, rear moulds, and loose accessories are separated into plate groups');
  assert.ok(packageResult.archivos.includes('test-part-moldes.3mf'));
});

test('the public MoldLab Core entrypoint exposes the current mould-delivery package builder', async () => {
  const entrypoint = fs.readFileSync(path.join(root, 'moldlab-core/src/index.mjs'), 'utf8');
  assert.match(entrypoint, /createProfessionalMouldDeliveryPackage/);
  assert.match(entrypoint, /professional-mould-package\.mjs/);
  assert.doesNotMatch(entrypoint, /thermoform-engine/i);
});
