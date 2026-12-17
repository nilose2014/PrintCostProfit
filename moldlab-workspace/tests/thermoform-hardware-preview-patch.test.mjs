import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { mergeHardwarePreviewPatch } from '../hardware-preview-patch.mjs';

const workspace = await readFile(new URL('../thermoform-workspace.mjs', import.meta.url), 'utf8');

test('incremental hardware refresh appends new fittings without losing the base mesh or rear face', () => {
  const basePiece = { id: 'malla-base', herraje: false };
  const staleAccessory = { id: 'accesorio-antiguo', herraje: true };
  const rearPiece = { id: 'matriz-posterior' };
  const workflow = {
    preview: {
      forma: { piezas: [basePiece, staleAccessory], totalCuerpos: 2 },
      posterior: { piezas: [rearPiece], totalCuerpos: 1 },
      colores: ['#123456'],
    },
    automaticWorkflow: { previewReady: true },
    materialEstimate: { grams: 12 },
  };
  const clip = { id: 'grapa-nueva', herraje: true, accessoryRole: 'grapa-clip' };
  const neck = { id: 'conector-nuevo', herraje: true, accessoryRole: 'neck-front' };
  const result = mergeHardwarePreviewPatch(workflow, {
    schema: 'pcp-moldlab-hardware-preview-delta-1.0',
    pieces: [], loosePieces: [clip, neck], rearPieces: [{ id: 'tapa-posterior' }],
    colors: ['#abcdef'], automaticWorkflow: { previewReady: true, hardware: { types: ['cuello', 'grapa'] } },
    materialEstimate: { grams: 14 },
  });
  assert.deepEqual(result.preview.forma.piezas, [basePiece]);
  assert.equal(result.preview.forma.totalCuerpos, 1);
  assert.deepEqual(result.preview.posterior.piezas, [rearPiece], 'the already-built rear plate remains intact');
  assert.deepEqual(result.preview.hardwareAccessories.front, [clip, neck]);
  assert.deepEqual(result.preview.hardwareAccessories.rear, [{ id: 'tapa-posterior' }]);
  assert.deepEqual(result.preview.colores, ['#abcdef']);
  assert.deepEqual(result.automaticWorkflow.hardware.types, ['cuello', 'grapa']);
  assert.deepEqual(workflow.preview.forma.piezas, [basePiece, staleAccessory], 'the previous workflow is not mutated');
});

test('invalid incremental hardware responses fail explicitly', () => {
  assert.throws(() => mergeHardwarePreviewPatch({ preview: { forma: { piezas: [] } } }, {}), /formato válido/);
});

test('workspace delegates accessory deltas to the tested preview merge helper', () => {
  assert.match(workspace, /mergeHardwarePreviewPatch as mergeHardwarePreviewPatchIntoWorkflow/);
  assert.match(workspace, /return mergeHardwarePreviewPatchIntoWorkflow\(workflow, patch\)/);
  assert.doesNotMatch(workspace, /forma: \{ \.\.\.workflow\.preview\.forma, piezas, totalCuerpos/);
});
