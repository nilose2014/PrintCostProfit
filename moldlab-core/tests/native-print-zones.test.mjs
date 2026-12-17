import test from 'node:test';
import assert from 'node:assert/strict';
import { buildThermoformNativePrintZones } from '../src/fabrication/native-print-zones.mjs';

class Section {
  constructor(area, rings = [[[0,0],[10,0],[10,10],[0,10]]]) { this.value = area; this.rings = rings; }
  area() { return this.value; }
  isEmpty() { return this.value <= 0; }
  clone() { return new Section(this.value, this.rings); }
  offset() { return new Section(this.value, this.rings); }
  intersect(other) { return new Section(Math.min(this.value, other.value), this.rings); }
  subtract(other) { return new Section(Math.max(0, this.value - other.value), this.rings); }
  add(other) { return new Section(this.value + other.value, this.rings); }
  toPolygons() { return this.rings; }
}
const arena = { keep(value) { return value; } };
const runtime = { CrossSection: { union(items) { return new Section(items.reduce((sum, item) => sum + item.area(), 0)); }, ofPolygons(rings) { return new Section(100, rings); } } };
const sourceRoot = (design, index) => design.colores?.[index]?.grupo != null ? Math.max(0, Math.round(Number(design.colores[index].de ?? index))) : index;
const unionSections = (_runtime, _arena, items) => { const valid = items.filter((item) => item && !item.isEmpty() && item.area() > 0.001); return !valid.length ? null : valid.length === 1 ? valid[0].clone() : runtime.CrossSection.union(valid); };
function makeContext({ heights = [0,0], structural = false } = {}) {
  const sections = [new Section(80), new Section(40)];
  const band = structural ? new Section(5) : null;
  return { arena, runtime, project: { regions: [{ sourceColorIndex: 0 }, { sourceColorIndex: 1 }] }, sections, occupied: new Section(100), converted: { baseColorIndex: 0 }, designBorderBand: band, frameBand: null, wallBand: null, expanderBand: null };
}
const extrudeCalls = [];
const extrudeMesh = (_arena, section, z0, z1) => { if (!section || section.isEmpty() || !(z1 - z0 > 0.03) || section.area() < 0.01) return null; extrudeCalls.push({ area: section.area(), z0, z1 }); return { vert: new Float32Array([0,0,z0, 1,0,z0, 0,1,z1]), tri: new Uint32Array([0,1,2]) }; };
const helpers = { extrudeMesh, unionSections, sourceRoot };
const makeDesign = (overrides = {}) => ({ opciones: { modo: 'altura', apilado: 'filamento', zonas: true, marco: {}, pared: {}, ...overrides.opciones }, colores: overrides.colores ?? [{ incluir: true, impresion: 0 }, { incluir: true, impresion: 0 } ] });

test('Core skips native modifiers only when the design explicitly disables zones', () => {
  assert.deepEqual(buildThermoformNativePrintZones(makeContext(), makeDesign({ opciones: { zonas: false } }), 1.2, helpers), []);
});

test('Core builds full-height classic modifier meshes with base laminate marking', () => {
  extrudeCalls.length = 0;
  const zones = buildThermoformNativePrintZones(makeContext(), makeDesign({ opciones: { zonasModo: 'clasica' } }), 1.2, helpers);
  assert.equal(zones.length, 2);
  assert.equal(zones.find((zone) => zone.k === 0)?.lamina, true);
  assert.equal(zones.every((zone) => zone.malla?.vert instanceof Float32Array && zone.malla?.tri instanceof Uint32Array), true);
  assert.ok(extrudeCalls.every((call) => call.z0 === 0 && call.z1 >= 1.2));
});

test('Core builds raised colour modifiers and a separate laminate modifier', () => {
  extrudeCalls.length = 0;
  const zones = buildThermoformNativePrintZones(makeContext(), makeDesign({ colores: [{ incluir: true, impresion: 0 }, { incluir: true, impresion: 0.8 }] }), 1.2, helpers);
  assert.equal(zones.some((zone) => zone.tipo === 'lamina' && zone.lamina === true), true);
  assert.equal(zones.some((zone) => zone.k === 1 && zone.tipo == null), true);
  assert.ok(zones.find((zone) => zone.k === 1 && zone.tipo == null).malla);
  assert.equal(extrudeCalls.some((call) => call.z0 === 1.2 && call.z1 >= 2.0), true);
});

test('Core emits the structural perimeter as an independent border modifier', () => {
  const zones = buildThermoformNativePrintZones(makeContext({ structural: true }), makeDesign({ opciones: { zonasModo: 'clasica' } }), 1.2, helpers);
  const border = zones.find((zone) => zone.tipo === 'borde');
  assert.ok(border);
  assert.equal(border.paredes, 3);
  assert.equal(border.patron, 'honeycomb');
});

test('Core rejects a missing injected production primitive instead of silently falling back', () => {
  assert.throws(() => buildThermoformNativePrintZones(makeContext(), makeDesign(), 1.2, {}), /requires extrusion/);
});

test('native 3MF modifiers keep the mesh margin at artwork height and outer wall separate', () => {
  extrudeCalls.length = 0;
  const ctx = makeContext();
  ctx.frameBand = new Section(8);
  ctx.wallBand = new Section(20);
  const design = {
    opciones: { modo: 'altura', apilado: 'filamento', zonas: true, pared: { alto: 4.5 }, marco: {} },
    regiones: [{ sourceColorIndex: 0 }, { sourceColorIndex: 1 }],
    colores: [{ incluir: true, impresion: 0 }, { incluir: true, impresion: 1.2 }],
  };
  const zones = buildThermoformNativePrintZones(ctx, design, 1.6, helpers);
  const border = zones.find((zone) => zone.tipo === 'borde' && zone.subtipo === 'structural-perimeter');
  assert.ok(border, 'the margin and outer wall remain inside one slicer modifier mesh');
  assert.deepEqual(border.subtipos, ['mesh-margin', 'outer-wall']);
  assert.ok(Math.abs(border.segmentos.find((item) => item.subtipo === 'mesh-margin').alturaMm - 2.8) < 1e-5);
  assert.ok(Math.abs(border.segmentos.find((item) => item.subtipo === 'outer-wall').alturaMm - 4.5) < 1e-5);
  assert.ok(Math.abs(Math.max(...Array.from(border.malla.vert).filter((_, index) => index % 3 === 2)) - 4.5) < 1e-5);
});
