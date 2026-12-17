import test from 'node:test';
import assert from 'node:assert/strict';
import { DesignEditorSession } from '../src/editor/design-editor-session.mjs?build=2.0.664';

test('clear-all removes the complete design and can be undone/redone', () => {
  const session = new DesignEditorSession();
  session.addShape('cuadrado', { x: 0, y: 0 }, '#123456');
  session.addText('PCP', { x: 10, y: 5 }, '#654321');
  assert.equal(session.elements.length, 2);
  assert.equal(session.clear(), true);
  assert.equal(session.elements.length, 0);
  assert.equal(session.selectedIndex, null);
  assert.equal(session.undo(), true);
  assert.equal(session.elements.length, 2);
  assert.equal(session.redo(), true);
  assert.equal(session.elements.length, 0);
});

test('clear-all on an already empty design does not create history', () => {
  const session = new DesignEditorSession();
  assert.equal(session.clear(), false);
  assert.equal(session.past.length, 0);
  assert.equal(session.revision, 0);
});
