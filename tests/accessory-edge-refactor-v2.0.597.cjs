const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

(async () => {
  const version = read('VERSION').trim();
  const build = read('BUILD_ID').trim();
  const pkg = JSON.parse(read('package.json'));
  const corePkg = JSON.parse(read('moldlab-core/package.json'));
  assert.match(version, /^2\.0\.597$/);
  assert.equal(build, version);
  assert.equal(pkg.version, version);
  assert.match(corePkg.version, /^2\.172\.126$/);

  const edgeGeometry = read('moldlab-core/src/hardware/accessory-edge-geometry.mjs');
  assert.match(edgeGeometry, /export function puntoDentroAnillo/);
  assert.match(edgeGeometry, /export function puntoInteriorAnillo/);
  assert.match(edgeGeometry, /export function normalizarAnilloBorde/);
  assert.doesNotMatch(edgeGeometry, /viewer\/accessory-placement/);

  const facade = read('moldlab-core/src/hardware/accessory-edge-composition.mjs');
  const frame = read('moldlab-core/src/hardware/accessory-edge-frame.mjs');
  const reinforcement = read('moldlab-core/src/hardware/accessory-edge-reinforcement.mjs');
  const connectors = read('moldlab-core/src/hardware/accessory-edge-connectors.mjs');
  for (const [source, names] of [
    [frame, ['normaliseThermoformEdgeFrame', 'buildThermoformEdgeFrameBox', 'calculateEdgeFrameInsertion']],
    [reinforcement, ['buildThermoformReinforcementWall', 'applyThermoformEdgeAttachmentCuts', 'buildThermoformAccessoryEdgeFoot']],
    [connectors, ['buildQuestionHookEdgeGeometry', 'buildCircularThermoformEdgeConnector']],
  ]) for (const name of names) assert.match(source, new RegExp(`export function ${name}\\(`));
  assert.match(facade, /accessory-edge-frame\.mjs/);
  assert.match(facade, /accessory-edge-reinforcement\.mjs/);
  assert.match(facade, /accessory-edge-connectors\.mjs/);

  const serialisation = read('moldlab-core/src/workflow/thermoform-project-serialization.mjs');
  assert.match(serialisation, /MAX_SERIALIZED_PIXEL_ITEMS/);
  assert.match(serialisation, /createNumericTypedArray/);
  const index = read('moldlab-core/src/index.mjs');
  assert.match(index, new RegExp(`accessory-edge-composition\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));
  assert.match(index, new RegExp(`accessory-edge-geometry\\.mjs\\?build=${version.replaceAll('.', '\\.')}`));

  const moduleUrl = `${pathToFileURL(path.join(root, 'moldlab-core/src/hardware/accessory-edge-composition.mjs')).href}?build=${version}`;
  const module = await import(moduleUrl);
  for (const name of ['buildThermoformReinforcementWall','applyThermoformEdgeAttachmentCuts','buildQuestionHookEdgeGeometry','buildCircularThermoformEdgeConnector']) {
    assert.equal(typeof module[name], 'function', `The public compatibility facade must export ${name}`);
  }
  const solidFacade = read('moldlab-core/src/hardware/accessory-edge-solids.mjs');
  for (const [file, names] of [
    ['accessory-edge-solid-ring.mjs', ['argollaRedonda']],
    ['accessory-edge-solid-fixed-joint.mjs', ['cejaGrapa', 'grapaU']],
    ['accessory-edge-solid-projecting-joint.mjs', ['pestanaSaliente', 'pinzaSaliente']],
    ['accessory-edge-solid-thread-tower.mjs', ['torreRosca']],
    ['accessory-edge-solid-dispatch.mjs', ['solidosDeAccesorio']],
    ['accessory-edge-solids-primitives.mjs', ['ACCESSORY_PART_SPACING_MM', 'perfilRedondo', 'cajaN', 'cilX', 'echarSobrePlano']],
  ]) {
    const source = read(`moldlab-core/src/hardware/${file}`);
    for (const name of names) assert.match(source, new RegExp(`(?:export const|export function) ${name}\\b`));
  }
  assert.match(solidFacade, /accessory-edge-solid-fixed-joint\.mjs/);
  assert.match(solidFacade, /accessory-edge-solid-projecting-joint\.mjs/);
  assert.match(solidFacade, /accessory-edge-solid-thread-tower\.mjs/);
  console.log(`PASS PCP ${version}: edge geometry is independent and accessory composition is separated into focused Core modules.`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
