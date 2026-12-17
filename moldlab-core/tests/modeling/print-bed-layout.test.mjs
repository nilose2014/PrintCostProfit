import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSeparatedPrintLayout } from '../../src/export/print-bed-layout.mjs';

test('compound body and sliding lid are arranged as separate parts on the build plate', () => {
  const bounds = [
    { name: 'Caja · cuerpo', min: { x: -50, y: -32.5, z: 0 }, max: { x: 50, y: 32.5, z: 30 } },
    { name: 'Caja · tapa deslizante', min: { x: -48.1, y: -29.1, z: 27 }, max: { x: 48.1, y: 28.9, z: 30 } },
  ];
  const layout = calculateSeparatedPrintLayout(bounds);
  assert.equal(layout.length, 2);
  const placed = bounds.map((box, index) => ({
    minX: box.min.x + layout[index].x, maxX: box.max.x + layout[index].x,
    minY: box.min.y + layout[index].y, maxY: box.max.y + layout[index].y,
    minZ: box.min.z + layout[index].z, maxZ: box.max.z + layout[index].z,
  }));
  assert.ok(placed.every((box) => Math.abs(box.minZ) < 1e-9), 'each print part must rest on Z=0');
  const separatedX = placed[0].maxX <= placed[1].minX || placed[1].maxX <= placed[0].minX;
  const separatedY = placed[0].maxY <= placed[1].minY || placed[1].maxY <= placed[0].minY;
  assert.ok(separatedX || separatedY, 'body and lid must not remain in their assembled overlapping position');
  assert.ok(placed.every((box) => box.minX >= 0 && box.minY >= 0), 'parts must be placed in positive build-plate coordinates');
});

test('a single part is centred and lowered to the build plate', () => {
  const [position] = calculateSeparatedPrintLayout([
    { min: { x: 30, y: -20, z: 9 }, max: { x: 70, y: 20, z: 19 } },
  ]);
  assert.deepEqual(position, { x: 60, y: 110, z: -9 });
});

test('layout rejects independent parts that cannot fit on one plate rather than silently overlapping them', () => {
  assert.throws(() => calculateSeparatedPrintLayout([
    { name: 'Pieza A', min: { x: 0, y: 0, z: 0 }, max: { x: 110, y: 100, z: 10 } },
    { name: 'Pieza B', min: { x: 0, y: 0, z: 0 }, max: { x: 110, y: 100, z: 10 } },
    { name: 'Pieza C', min: { x: 0, y: 0, z: 0 }, max: { x: 110, y: 100, z: 10 } },
    { name: 'Pieza D', min: { x: 0, y: 0, z: 0 }, max: { x: 110, y: 100, z: 10 } },
  ]), /do not fit together/);
});
