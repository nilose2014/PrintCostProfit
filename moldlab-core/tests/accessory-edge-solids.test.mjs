import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { cejaGrapa, grapaU, pestanaSaliente, pinzaSaliente, torreRosca, solidosDeAccesorio } from '../src/hardware/accessory-edge-solids.mjs';
import { readFile } from 'node:fs/promises';

const UNION = { CORTE: 6, JUEGO: 0.3, LADO: 1, REC: 1, LARGO: 2, BRAZO: 1.2, CEJA: 0.35, MARCO_MIN: 3, SALE: 3, EJE: 1.7, ANCHO_SAL: 8 };
let runtime;
const kept = [];
after(() => { for (const solid of kept.reverse()) { try { solid.delete(); } catch {} } });
const t = (solid) => { if (solid && typeof solid.delete === 'function') kept.push(solid); return solid; };
function valid(solid) { assert.ok(solid, 'solid exists'); assert.equal(solid.status(), 'NoError'); assert.ok(solid.volume() > 0, 'solid has positive volume'); }

test('Core exposes stable accessory solid APIs through dedicated PCP geometry modules', async () => {
  const facade = await readFile(new URL('../src/hardware/accessory-edge-solids.mjs', import.meta.url), 'utf8');
  const fixed = await readFile(new URL('../src/hardware/accessory-edge-solid-fixed-joint.mjs', import.meta.url), 'utf8');
  const projecting = await readFile(new URL('../src/hardware/accessory-edge-solid-projecting-joint.mjs', import.meta.url), 'utf8');
  const tower = await readFile(new URL('../src/hardware/accessory-edge-solid-thread-tower.mjs', import.meta.url), 'utf8');
  const dispatch = await readFile(new URL('../src/hardware/accessory-edge-solid-dispatch.mjs', import.meta.url), 'utf8');
  assert.match(facade, /export \{ cejaGrapa, grapaU \} from/);
  assert.match(facade, /export \{ pestanaSaliente, pinzaSaliente \} from/);
  assert.match(facade, /export \{ torreRosca \} from/);
  assert.match(fixed, /export function cejaGrapa/);
  assert.match(fixed, /export function grapaU/);
  assert.match(projecting, /export function pestanaSaliente/);
  assert.match(projecting, /export function pinzaSaliente/);
  assert.match(tower, /export function torreRosca/);
  assert.match(dispatch, /if \(accessory\.tipo === 'grapa'\)[\s\S]*?grapaU/);
  assert.doesNotMatch(dispatch, /cejaGrapa\(/,
    'the compatibility adapter must never fuse the old retaining bead to the sheet');
});

test('Core builds U-clip lip, U clip, projecting tab and C clip solids', async () => {
  runtime ??= await loadManifoldRuntime();
  valid(cejaGrapa(runtime, t, 0.6, UNION));
  valid(grapaU(runtime, t, 3, UNION));
  valid(pestanaSaliente(runtime, t, 5.5, 0.6, 0.1, UNION));
  valid(pinzaSaliente(runtime, t, 5.5, UNION));
});

test('Core generates a positive-volume female M3 threaded tower', async () => {
  runtime ??= await loadManifoldRuntime();
  valid(torreRosca(runtime, t, { c: [3.25, -2.5], def: { alto: 6, interior: 1.25, exterior: 3 } }, 1.2));
});

test('Core dispatcher builds rounded ring and fixed joint accessory assemblies', async () => {
  runtime ??= await loadManifoldRuntime();
  const deps = {
    UNION, medidasUnion: () => ({ R: 2, ri: 1 }),
    cuelloAdelante: () => runtime.Manifold.cube([1, 1, 1]),
    tapaSola: () => runtime.Manifold.cube([1, 1, 1]), medidasTornillo: () => ({ Rt: 1 }),
    ASA_TAPA: 'reforzado', OPCIONES_TORNILLO: { largo: 1 },
    solidosBisagra: () => ({}), armada: () => ({}), OPCIONES_BISAGRA: {},
  };
  const ring = solidosDeAccesorio(runtime, t, {
    tipo: 'argolla', c: [0, 0], p: [0, 0], tg: [1, 0],
    redonda: { R: 4, ri: 2, w: 2, h: 2, ytop: 4, hondo: 2 },
  }, 0, deps);
  assert.equal(ring.length, 1); valid(ring[0]);
  const grapa = solidosDeAccesorio(runtime, t, { tipo: 'grapa', p: [0, 0], tg: [1, 0] }, 0, deps, { sueltos: true, grosor: 0.6 });
  assert.equal(grapa.length, 1, 'grapa is only a detached printable clamp; it must not add an integral bead');
  valid(grapa[0]);
  const tab = solidosDeAccesorio(runtime, t, { tipo: 'saliente', p: [0, 0], tg: [1, 0], sale: 5.5, entra: 0.1 }, 0, deps, { sueltos: true, grosor: 0.6 });
  assert.equal(tab.length, 2, 'saliente still generates its integral tab and separate clip');
  tab.forEach(valid);
});

test('U-clip solid dimensions scale physically with the supplied 3 mm reference base', async () => {
  runtime ??= await loadManifoldRuntime();
  const { resolveGrapaUFit } = await import('../src/hardware/accessory-edge-fit.mjs');
  const samples = [];
  for (const thickness of [1.5, 3, 4.5]) {
    const solid = grapaU(runtime, t, thickness, UNION);
    valid(solid);
    const bounds = solid.boundingBox();
    const size = bounds.max.map((value, axis) => Number((value - bounds.min[axis]).toFixed(4)));
    const fit = resolveGrapaUFit(thickness);
    assert.equal(size[0], Number((10 * fit.scale).toFixed(4)), 'overall clip width scales with base thickness');
    assert.equal(size[1], Number((3 * fit.scale).toFixed(4)), 'recess and insertion length scale with base thickness');
    assert.equal(size[2], fit.outerHeightMm, 'opening and both walls scale with base thickness');
    samples.push(size);
  }
  assert.ok(samples[0][0] < samples[1][0] && samples[1][0] < samples[2][0]);
});

test('C-clip opening expands with actual sheet thickness instead of the global default', async () => {
  runtime ??= await loadManifoldRuntime();
  const thin = pinzaSaliente(runtime, t, 5.5, UNION, { sheetThicknessMm: 0.6 });
  const thick = pinzaSaliente(runtime, t, 5.5, UNION, { sheetThicknessMm: 1.2 });
  valid(thin); valid(thick);
  assert.ok(thick.volume() < thin.volume(), 'the larger entry mouth removes more material from the clip');
});
