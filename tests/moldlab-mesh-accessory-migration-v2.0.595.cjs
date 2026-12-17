'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const exists = (file) => fs.existsSync(path.join(root, file));

(async () => {
  const version = JSON.parse(read('package.json')).version;
  const coreVersion = JSON.parse(read('moldlab-core/package.json')).version;
  const lock = JSON.parse(read('package-lock.json'));
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(read('VERSION').trim(), version);
  assert.equal(read('BUILD_ID').trim(), version);
  assert.equal(lock.version, version);
  assert.equal(lock.packages[''].version, version);
  assert.equal(lock.packages['moldlab-core'].version, coreVersion);

  const required = [
    'moldlab-core/src/geometry/manifold-mesh.mjs',
    'moldlab-core/src/hardware/thermoform-accessory-builder.mjs',
    'moldlab-core/src/hardware/thermoform-accessory-assembly.mjs',
    'moldlab-core/src/hardware/accessory-surface-elevation.mjs',
    'moldlab-core/src/hardware/accessory-mesh-annotations.mjs',
    'moldlab-core/src/hardware/accessory-edge-solids.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-ring.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-fixed-joint.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-projecting-joint.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-thread-tower.mjs',
    'moldlab-core/src/hardware/accessory-edge-solid-dispatch.mjs',
    'moldlab-core/src/hardware/accessory-edge-solids-primitives.mjs',
  ];
  for (const file of required) assert.ok(exists(file), `Missing Core accessory module: ${file}`);

  const builder = read('moldlab-core/src/hardware/thermoform-accessory-builder.mjs');
  assert.ok(builder.includes(`catalogue-components.mjs?build=${version}`));
  assert.ok(builder.includes(`thermoform-hinge.mjs?build=${version}`));
  assert.ok(builder.includes(`thermoform-neck.mjs?build=${version}`));
  assert.match(builder, /export function buildThermoformAccessorySolids/);

  const assembly = read('moldlab-core/src/hardware/thermoform-accessory-assembly.mjs');
  assert.ok(assembly.includes(`accessory-surface-elevation.mjs?build=${version}`));
  assert.ok(assembly.includes(`accessory-mesh-annotations.mjs?build=${version}`));
  assert.match(assembly, /export function assembleThermoformAccessoryMeshes/);
  assert.match(read('moldlab-core/src/hardware/accessory-surface-elevation.mjs'), /export function applyAccessorySurfaceElevations/);
  assert.match(read('moldlab-core/src/hardware/accessory-mesh-annotations.mjs'), /export function annotateAccessoryMeshes/);

  const solidFacade = read('moldlab-core/src/hardware/accessory-edge-solids.mjs');
  for (const [file, names] of [
    ['accessory-edge-solid-ring.mjs', ['argollaRedonda']],
    ['accessory-edge-solid-fixed-joint.mjs', ['cejaGrapa', 'grapaU']],
    ['accessory-edge-solid-projecting-joint.mjs', ['pestanaSaliente', 'pinzaSaliente']],
    ['accessory-edge-solid-thread-tower.mjs', ['torreRosca']],
    ['accessory-edge-solid-dispatch.mjs', ['solidosDeAccesorio']],
  ]) {
    const source = read(`moldlab-core/src/hardware/${file}`);
    for (const name of names) assert.match(source, new RegExp(`export function ${name}\\b`));
    assert.match(solidFacade, new RegExp(`${file.replaceAll('.', '\\.')}\\?build=${version.replaceAll('.', '\\.')}`));
  }
  assert.match(solidFacade, /accessory-edge-solid-fixed-joint\.mjs/);
  assert.match(solidFacade, /accessory-edge-solid-thread-tower\.mjs/);
  assert.doesNotMatch(read('moldlab-core/src/hardware/accessory-edge-solid-dispatch.mjs'), /cejaGrapa\(/,
    'the detachable clip dispatcher must not fuse the legacy retaining ledge to the laminate');

  const bridge = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
  for (const file of ['thermoform-accessory-builder.mjs', 'thermoform-accessory-assembly.mjs', 'thermoform-accessory-placement.mjs']) {
    assert.ok(bridge.includes(`${file}?build=${version}`), `bridge cache key is stale for ${file}`);
  }
  for (const duplicated of ['function meshFromSolid(', 'function reflectMesh(', 'function applyAccessorySurfaceElevations(']) {
    assert.equal(bridge.includes(duplicated), false, `bridge must delegate ${duplicated}`);
  }

  const index = read('moldlab-core/src/index.mjs');
  for (const file of ['accessory-edge-solids.mjs', 'thermoform-accessory-assembly.mjs', 'thermoform-accessory-builder.mjs', 'thermoform-accessory-placement.mjs']) {
    assert.ok(index.includes(`${file}?build=${version}`), `Core index cache is stale for ${file}`);
  }
  const coreUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-solids.mjs')).href}?build=${version}`;
  const api = await import(coreUrl);
  for (const name of ['argollaRedonda', 'cejaGrapa', 'grapaU', 'pestanaSaliente', 'pinzaSaliente', 'torreRosca', 'solidosDeAccesorio']) {
    assert.equal(typeof api[name], 'function', `public solid API missing ${name}`);
  }
  console.log(`PASS PCP ${version} / MoldLab Core ${coreVersion}: accessory solids split by family, stable facade, placement and assembly delegates, cache/import contract.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
