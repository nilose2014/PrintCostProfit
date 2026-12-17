import test from 'node:test';
import assert from 'node:assert/strict';
import { EJEMPLOS_DISENO } from '../src/editor/design-svg.mjs?build=2.0.664';
import { normaliseDesignElements } from '../src/editor/design-document.mjs?build=2.0.664';

test('example library exposes ten unique editable sample designs', () => {
  const ids = EJEMPLOS_DISENO.map((sample) => sample.id);
  assert.ok(ids.length >= 10, 'the editable sample library must retain at least ten examples');
  assert.equal(new Set(ids).size, ids.length);
  for (const sample of EJEMPLOS_DISENO) {
    const elements = sample.elementos();
    assert.ok(elements.length >= 4, `${sample.id} should contain a useful sample`);
    assert.equal(normaliseDesignElements(elements).length, elements.length);
  }
});
