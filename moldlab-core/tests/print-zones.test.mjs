import test from 'node:test';
import assert from 'node:assert/strict';
import { ajustesDeZona, zonasPorColor, PATRONES, RELLENO, RELLENO_LAMINA, PAREDES_CIMA, PAREDES_BORDE } from '../src/fabrication/print-zones.mjs';

class FakeSection {
  constructor(value, calls = []) { this.value = value; this.calls = calls; }
  area() { return this.value; }
  offset(distance, join) { this.calls.push({ op: 'offset', distance, join }); return new FakeSection(this.value, this.calls); }
  subtract(other) { this.calls.push({ op: 'subtract', other: other.value }); return new FakeSection(this.value, this.calls); }
  isEmpty() { return this.value <= 0; }
}
const identity = (value) => value;
const color = (k, alto, area) => ({ k, alto, sec: new FakeSection(area) });

 test('Core preserves the original zone defaults and slicer policy constants', () => {
  assert.deepEqual(PATRONES, ['honeycomb', 'gyroid']);
  assert.equal(RELLENO, '40%');
  assert.equal(RELLENO_LAMINA, '30%');
  assert.equal(PAREDES_CIMA, 3);
  assert.equal(PAREDES_BORDE, 3);
});

test('returns no modifiers for fewer than two colour regions', () => {
  assert.deepEqual(zonasPorColor(null, identity, { colores: [color(0, 2, 20)], llena: new FakeSection(100), marco: 0 }), []);
});

test('orders zones from the base to the top and applies frame/top wall rules', () => {
  const colours = [color(0, 2, 100), color(1, 4, 60), color(2, 6, 20)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: 2 });
  assert.deepEqual(zones.map((zone) => zone.k), [0, 1, 2]);
  assert.equal(zones.find((zone) => zone.k === 0).paredes, 0, 'base sheet region has no walls');
  assert.equal(zones.find((zone) => zone.k === 1).paredes, 3, 'upper colour gets the top wall count');
  assert.equal(zones.find((zone) => zone.k === 2).paredes, PAREDES_BORDE, 'frame gets structural border walls');
  assert.equal(zones.find((zone) => zone.k === 0).patron, 'honeycomb');
  assert.equal(zones.find((zone) => zone.k === 1).patron, 'gyroid');
  assert.equal(zones.find((zone) => zone.k === 2).patron, 'honeycomb');
  assert.equal(zones.find((zone) => zone.k === 0).lamina, true);
});

test('honours an explicit base colour without changing the height/area sort of remaining colours', () => {
  const colours = [color(0, 2, 100), color(1, 4, 60), color(2, 6, 20)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: 2, base: 1 });
  assert.deepEqual(zones.map((zone) => zone.k), [1, 0, 2]);
  assert.equal(zones[0].lamina, true);
});

test('laminaAparte keeps the sheet outside the colour modifiers', () => {
  const colours = [color(0, 2, 100), color(1, 4, 60), color(2, 6, 20)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: 2, laminaAparte: true });
  assert.ok(zones.every((zone) => zone.lamina !== true));
  assert.equal(zones.find((zone) => zone.k === 0).paredes, 2);
  assert.equal(zones.find((zone) => zone.k === 1).paredes, 3);
});

test('passes the requested offset and computes non-overlapping sections through the injected wrapper', () => {
  const calls = [];
  const sec = new FakeSection(80, calls);
  const full = new FakeSection(250, calls);
  const zones = zonasPorColor(null, (value) => { calls.push({ op: 'wrap' }); return value; }, {
    colores: [{ k: 0, alto: 2, sec }, { k: 1, alto: 4, sec: new FakeSection(40, calls) }],
    llena: full,
    marco: null,
    margen: 0.65,
  });
  assert.equal(zones.length, 2);
  assert.ok(calls.some((call) => call.op === 'offset' && call.distance === 0.65 && call.join === 'Round'));
  assert.ok(calls.some((call) => call.op === 'subtract'));
  assert.ok(calls.filter((call) => call.op === 'subtract').length >= 1);
  assert.ok(!calls.some((call) => call.op === 'add'), 'the independent partitioner carves accepted upper regions directly instead of building a union');
  assert.ok(calls.some((call) => call.op === 'wrap'));
});

test('applies slicer settings for border, sheet and regular colour zones', () => {
  assert.deepEqual(ajustesDeZona({ tipo: 'borde', paredes: 2 }), {
    wall_loops: 3,
    sparse_infill_density: '40%',
    top_shell_layers: 3,
    bottom_shell_layers: 2,
    top_shell_thickness: 0,
    bottom_shell_thickness: 0,
  });
  assert.deepEqual(ajustesDeZona({ paredes: 0, patron: 'gyroid', tipo: 'lamina' }), {
    wall_loops: 0,
    sparse_infill_pattern: 'gyroid',
    sparse_infill_density: '30%',
    top_shell_layers: 0,
    bottom_shell_layers: 0,
    top_shell_thickness: 0,
    bottom_shell_thickness: 0,
  });
  assert.equal(ajustesDeZona({ paredes: 2, patron: 'honeycomb' }).sparse_infill_density, '40%');
  assert.equal(ajustesDeZona({ paredes: 1, patron: 'gyroid', lamina: true }).sparse_infill_density, '30%');
});

test('same-height colours use the widest footprint as the deterministic sheet base', () => {
  const colours = [color(4, 2, 25), color(2, 2, 100), color(8, 2, 40)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: null });
  assert.equal(zones[0].k, 2);
  assert.equal(zones[0].lamina, true);
  assert.deepEqual(zones.map((zone) => zone.k), [2, 8, 4]);
});

test('colour zones below the minimum manufacturing area are omitted', () => {
  const colours = [color(0, 1, 100), color(1, 2, 0.01)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: null });
  assert.deepEqual(zones.map((zone) => zone.k), [0]);
});

test('duplicate colour identifiers and invalid margins fail explicitly', () => {
  const repeated = [color(0, 1, 100), color(0, 2, 50)];
  assert.throws(() => zonasPorColor(null, identity, { colores: repeated, llena: new FakeSection(200), marco: null }), /duplicate colour key/);
  assert.throws(() => zonasPorColor(null, identity, { colores: [color(0, 1, 100), color(1, 2, 50)], llena: new FakeSection(200), marco: null, margen: -1 }), /non-negative distance/);
});

test('zero-margin plans still partition footprints and preserve the requested slicer recipe', () => {
  const colours = [color('sheet', 0.8, 120), color('top', 1.6, 40)];
  const zones = zonasPorColor(null, identity, { colores: colours, llena: new FakeSection(200), marco: null, margen: 0 });
  assert.deepEqual(zones.map((zone) => zone.k), ['sheet', 'top']);
  assert.equal(zones[0].paredes, 0);
  assert.equal(zones[1].paredes, 3);
  assert.equal(ajustesDeZona({ paredes: 3, patron: zones[1].patron }).sparse_infill_density, '40%');
});
