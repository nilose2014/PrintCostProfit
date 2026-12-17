import test from 'node:test';
import assert from 'node:assert/strict';
import { moldStudioFitScale, moldStudioExportReady } from '../moldlab-workspace/mold-studio-workspace.mjs';

test('wide desktop canvas fits a tray to both projected dimensions instead of the short side only', () => {
  const scale = moldStudioFitScale(110, 82, 980, 450, 1);
  assert.ok(scale > 4);
  assert.ok(110 * scale <= 980 * 0.78 + 1e-9);
  assert.ok(82 * scale <= 450 * 0.76 + 1e-9);
});

test('fit view respects zoom while retaining safe margins', () => {
  const normal = moldStudioFitScale(100, 80, 900, 500, 1);
  const zoomed = moldStudioFitScale(100, 80, 900, 500, 1.5);
  assert.ok(Math.abs(zoomed / normal - 1.5) < 1e-12);
});

test('exports are enabled only for a generated, clean project with preview parts', () => {
  const project = { schema: 'pcp-moldlab-workspace-project-2.3.0' };
  assert.equal(moldStudioExportReady(project, false, [{ id: 'body' }]), true);
  assert.equal(moldStudioExportReady(project, true, [{ id: 'body' }]), false);
  assert.equal(moldStudioExportReady(null, false, [{ id: 'body' }]), false);
  assert.equal(moldStudioExportReady(project, false, []), false);
});
