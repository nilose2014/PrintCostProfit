import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { buildThermoformPressedPart } from '../src/integration/thermoform-production-bridge.mjs';

function rectangle(x0, y0, x1, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}

function sourceWithM3Tower() {
  return {
    nombre: 'Prueba de rosca nativa en visor',
    opciones: {
      modo: 'plana', apilado: 'filamento', ancho: 100, grosor: 1.6,
      grosorBase: 1, suavizado: 'recto', anchoSuavizado: 0,
      marco: { activo: true, ancho: 3, grosor: 1.6, color: 0 },
      pared: { activa: false, ancho: 0, alto: 0 },
      molde: { motor: 'nuevo', muro: 8, base: 6, juego: 0.3, pines: 'ninguno', tornillos: false, respiraderos: false, refuerzo: false },
      accesorios: [{ tipo: 'rosca', dir: 90, diametroExterior: 9, diametroRosca: 3, agujero: 2.5, paso: 0.5 }],
    },
    regiones: [{ poligonos: [rectangle(-20, -15, 20, 15)] }],
    colores: [{ nombre: 'Verde', color: '#35a36b', formado: 2, incluir: true }],
    dibujo: [], borde: null, grupos: [],
  };
}


function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) * q)];
}

function radialSliceProfile(mesh, axis, z, tolerance = 0.06) {
  const radii = [];
  const vertices = mesh.vert;
  for (let index = 0; index < vertices.length; index += 3) {
    if (Math.abs(vertices[index + 2] - z) > tolerance) continue;
    const radius = Math.hypot(vertices[index] - axis[0], vertices[index + 1] - axis[1]);
    if (radius >= 1.15 && radius <= 1.8) radii.push(radius);
  }
  if (radii.length < 20) return null;
  return { count: radii.length, p05: quantile(radii, 0.05), p25: quantile(radii, 0.25), p50: quantile(radii, 0.5), p95: quantile(radii, 0.95) };
}

function helicalPhaseCoherence(mesh, axis, pitchMm) {
  const vertices = mesh?.vert;
  assert.ok(vertices instanceof Float32Array, 'the viewer must receive a Float32Array mesh');
  let best = 0;
  for (const direction of [-1, 1]) {
    let cosine = 0, sine = 0, count = 0;
    for (let index = 0; index < vertices.length; index += 3) {
      const dx = vertices[index] - axis[0];
      const dy = vertices[index + 1] - axis[1];
      const z = vertices[index + 2];
      const radius = Math.hypot(dx, dy);
      if (z < 1 || z > 5.7 || radius < 1.35 || radius > 1.75) continue;
      const phase = Math.atan2(dy, dx) - direction * (2 * Math.PI / pitchMm) * z;
      cosine += Math.cos(phase);
      sine += Math.sin(phase);
      count += 1;
    }
    if (count) best = Math.max(best, Math.hypot(cosine, sine) / count);
  }
  return best;
}

test('the native MoldLab pressed-part payload contains a continuous M3x0.5 female helix', async () => {
  const runtime = await loadManifoldRuntime();
  const result = buildThermoformPressedPart(runtime, sourceWithM3Tower());
  assert.equal(result.supported, true);
  assert.equal(result.motor.id, 'moldlab-core');

  // The active MoldLab workflow receives this Core-built pressed-part payload.
  // Confirm the tower is part of the production geometry, not only an STL/3MF export.
  const tower = result.piezas.find((part) => part.nombre === 'Torre con rosca hembra M3');
  assert.ok(tower, 'the native MoldLab production payload must contain the M3 tower');
  assert.ok(tower.solido, 'the threaded tower must be a real solid in the viewer payload');
  assert.ok(tower.malla.vert.length > 5000, 'the production payload must preserve the detailed threaded mesh');
  assert.ok(tower.malla.tri.length > 12000);

  const accessory = result.accesorios.find((item) => item.tipo === 'rosca');
  assert.ok(accessory?.c, 'the production accessory contract must expose the tower axis');
  const coherence = helicalPhaseCoherence(tower.malla, accessory.c, 0.5);
  assert.ok(coherence > 0.8, `the viewer mesh must follow a continuous 0.5 mm helix (phase coherence ${coherence.toFixed(3)})`);

  // Phase coherence alone accepts both a female inward crest and the inverse
  // geometry (a mostly smooth pilot bore with an outward helical groove).
  // The actual viewer mesh must retain the crest: most inner-wall vertices in
  // each Z slice sit at the major radius (~1.65 mm), while a small helical band
  // reaches inward to the root radius (~1.25 mm). This is the polarity of the
  // already-working legacy loose-file generator.
  const profiles = [];
  for (let z = 1.1; z <= 5.5; z += 0.4) {
    const profile = radialSliceProfile(tower.malla, accessory.c, z);
    if (profile) profiles.push({ z, ...profile });
  }
  assert.ok(profiles.length >= 9, `the viewer mesh must expose enough inner-wall slices (got ${profiles.length})`);
  for (const profile of profiles) {
    assert.ok(profile.p05 >= 1.18 && profile.p05 <= 1.38, `female crest must reach inward near Ø2.5 mm at z=${profile.z.toFixed(1)} (p05=${profile.p05.toFixed(3)})`);
    assert.ok(profile.p25 >= 1.52, `the inner wall must be predominantly at the Ø3.3 mm major radius, not a smooth Ø2.5 mm bore, at z=${profile.z.toFixed(1)} (p25=${profile.p25.toFixed(3)})`);
    assert.ok(profile.p95 <= 1.76, `female thread crest must stay within the major radius at z=${profile.z.toFixed(1)} (p95=${profile.p95.toFixed(3)})`);
  }
});

test('the active PCP iframe and MoldLab workspace load the current build and Core-owned modules', async () => {
  const version = (await readFile(new URL('../../VERSION', import.meta.url), 'utf8')).trim();
  const files = new Map();
  for (const [name, url] of [
    ['pcp-html', new URL('../../Print_Cost_Profit.html', import.meta.url)],
    ['workspace-html', new URL('../../moldlab-workspace/index.html', import.meta.url)],
    ['workspace', new URL('../../moldlab-workspace/workspace.mjs', import.meta.url)],
    ['thermoform-workspace', new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url)],
    ['viewer', new URL('../../moldlab-workspace/thermoform-webgl-viewer.mjs', import.meta.url)],
    ['production', new URL('../src/integration/thermoform-production-bridge.mjs', import.meta.url)],
    ['vector', new URL('../src/integration/thermoform-vector-bridge.mjs', import.meta.url)],
    ['catalogue', new URL('../src/hardware/catalogue-components.mjs', import.meta.url)],
    ['accessory-builder', new URL('../src/hardware/thermoform-accessory-builder.mjs', import.meta.url)],
  ]) files.set(name, await readFile(url, 'utf8'));

  assert.match(files.get('pcp-html'), new RegExp(`new URL\\('index\\.html\\?pcpEmbed=1&build=${version.replaceAll('.', '\\.')}`));
  assert.match(files.get('workspace-html'), new RegExp(`workspace\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.match(files.get('workspace'), new RegExp(`thermoform-workspace\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.match(files.get('thermoform-workspace'), new RegExp(`moldlab-core\\/src\\/hardware\\/accessory-panel-controller\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.match(files.get('thermoform-workspace'), new RegExp(`thermoform-webgl-viewer\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.match(files.get('viewer'), /WebGL2/);
  assert.match(files.get('production'), /thermoform-vector-bridge\.mjs/);
  assert.match(files.get('vector'), /thermoform-accessory-builder\.mjs/);
  assert.match(files.get('accessory-builder'), /catalogue-components\.mjs/);
  assert.match(files.get('catalogue'), /export function buildCatalogueHardware/);
  for (const [name, content] of files) {
    if (name === 'pcp-html') continue;
    assert.doesNotMatch(content, /thermoform-engine\.app/i, `${name} must not rely on the removed runtime tree`);
  }
});
