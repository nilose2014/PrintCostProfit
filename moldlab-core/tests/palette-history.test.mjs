import test from 'node:test';
import assert from 'node:assert/strict';
import { recordPaletteHistory, takePaletteUndo, takePaletteRedo, clearPaletteHistory, paletteHistoryState } from '../src/editor/palette-history.mjs';

test('palette history is bounded and clears redo after a new edit', () => {
  const past = [], future = [];
  recordPaletteHistory(past, future, { value: 1 }, 'color', 2);
  recordPaletteHistory(past, future, { value: 2 }, 'merge', 2);
  recordPaletteHistory(past, future, { value: 3 }, 'background', 2);
  assert.deepEqual(past.map((entry) => entry.value), [2, 3]);
  future.push({ value: 4, tipo: 'redo' });
  recordPaletteHistory(past, future, { value: 5 }, 'new-branch', 2);
  assert.equal(future.length, 0);
  assert.deepEqual(past.map((entry) => entry.tipo), ['background', 'new-branch']);
});

test('undo and redo exchange snapshots while retaining the original change type', () => {
  const past = [{ value: 'before', tipo: 'color' }], future = [];
  const undo = takePaletteUndo(past, future, { value: 'after' });
  assert.deepEqual(undo, { value: 'before', tipo: 'color' });
  assert.deepEqual(future, [{ value: 'after', tipo: 'color' }]);
  const redo = takePaletteRedo(past, future, { value: 'before-again' });
  assert.deepEqual(redo, { value: 'after', tipo: 'color' });
  assert.deepEqual(past, [{ value: 'before-again', tipo: 'color' }]);
  assert.deepEqual(paletteHistoryState(past, future), { canUndo: true, canRedo: false, undoDepth: 1, redoDepth: 0 });
});

test('empty history is a safe no-op and clear resets both branches', () => {
  const past = [], future = [];
  assert.equal(takePaletteUndo(past, future, {}), null);
  assert.equal(takePaletteRedo(past, future, {}), null);
  past.push({ value: 1 }); future.push({ value: 2 });
  clearPaletteHistory(past, future);
  assert.deepEqual(past, []);
  assert.deepEqual(future, []);
});
