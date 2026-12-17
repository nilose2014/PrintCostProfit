const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

test('PCP and MoldLab versions are synchronized for phase 18 Apilado dimensional alignment', () => {
  const pcp = JSON.parse(read('package.json'));
  const core = JSON.parse(read('moldlab-core/package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.match(pcp.version, /^\d+\.\d+\.\d+$/);
  assert.equal(core.version, pcp.version, 'MoldLab Core version must match PCP');
  assert.equal(fs.readFileSync(path.join(root, 'VERSION'), 'utf8').trim(), pcp.version);
  assert.equal(fs.readFileSync(path.join(root, 'BUILD_ID'), 'utf8').trim(), pcp.version);
  assert.equal(lock.version, pcp.version);
  assert.equal(lock.packages[''].version, pcp.version);
  assert.equal(lock.packages['moldlab-core'].version, core.version);
  assert.ok(read('desktop/electron/main.cjs').includes(`const PUBLIC_VERSION = '${pcp.version}'`));
  assert.ok(read('Print_Cost_Profit.html').includes(`id=\"pcpHeaderVersion\">v${pcp.version}`));
});

test('foldable design, hinge hardware and measured calibration profile are owned by MoldLab Core', () => {
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  const modules = [
    'moldlab-core/src/foldable/foldable-options.mjs',
    'moldlab-core/src/foldable/foldable-geometry.mjs',
    'moldlab-core/src/foldable/foldable-kinematics.mjs',
    'moldlab-core/src/foldable/foldable-export.mjs',
    'moldlab-core/src/foldable/foldable-calibration.mjs',
    'moldlab-core/src/foldable/foldable-bayonet-calibration.mjs',
    'moldlab-core/src/foldable/foldable-bayonet-stops.mjs',
    'moldlab-core/src/foldable/foldable-bayonet-wear-test.mjs',
    'moldlab-core/src/foldable/foldable-calibration-profile.mjs',
    'moldlab-core/src/foldable/foldable-mechanical-report-tools.mjs',
    'moldlab-workspace/foldable-workspace.mjs',
  ];
  for (const relative of modules) assert.doesNotMatch(read(relative), /from\s+['\"][^'\"]*(?:retired-external-app|\.\.\/plegable)/i, relative);
  const geometry = read('moldlab-core/src/foldable/foldable-geometry.mjs');
  for (const token of ['buildHingeCarrierMeshes', 'buildPetalHingeLeaf', 'hinge-anchor', 'hinge-retainer', 'leaf-anchor-leaf']) assert.ok(geometry.includes(token), token);
  const reportTools = read('moldlab-core/src/foldable/foldable-mechanical-report-tools.mjs');
  for (const token of ['parseFoldableMechanicalTestExport', 'fingerprintFoldableMechanicalTestReport', 'filterFoldableMechanicalTestEntries', 'compareFoldableMechanicalTestReports']) assert.ok(reportTools.includes(token), token);
  const bayonetStopContract = read('moldlab-core/src/foldable/foldable-bayonet-stops.mjs');
  for (const token of ['resolveFoldableBayonetStopDesign', 'FOLDABLE_BAYONET_MIN_BACKING_WALL_MM', 'strengthCertification: false']) assert.ok(bayonetStopContract.includes(token), token);
  assert.ok(read('moldlab-core/src/index.mjs').includes('resolveFoldableBayonetStopDesign'), 'the independent engine entry point must expose the bayonet hard-stop contract');
  assert.ok(read('moldlab-core/src/index.mjs').includes('createFoldableBayonetWearTestKit'), 'the independent engine entry point must expose the native bayonet wear-test kit');
  const options = read('moldlab-core/src/foldable/foldable-options.mjs');
  assert.match(options, /hingePinDiameterMm: 4/);
  assert.match(options, /Diámetro del pasador/);
  assert.match(options, /baseOriginZMm = -\(op\.baseThicknessMm \+ 10\)/);
  assert.ok(geometry.includes('buildFoldableCompactTower'), 'Compacto central tower must be built natively by MoldLab Core');
  const bayonetCalibration = read('moldlab-core/src/foldable/foldable-bayonet-calibration.mjs');
  for (const token of ['createFoldableBayonetCalibrationKit', 'foldableBayonetCalibrationClearances', 'moldlab.foldable-bayonet-calibration', "generatedBy: 'MoldLab Core'"]) assert.ok(bayonetCalibration.includes(token), token);
  assert.ok(workspace.includes('createFoldableBayonetCalibrationKit'), 'workspace must export the native MoldLab bayonet fit coupons');
  assert.ok(read('moldlab-core/src/index.mjs').includes('createFoldableBayonetCalibrationKit'), 'the independent engine entry point must expose the bayonet fit-test API');
  assert.ok(read('moldlab-core/src/foldable/foldable-model-architectures.mjs').includes('resolveFoldableArchitectureDimensions'), 'Compacto and Antena dimensional resolvers must be native');
  const exportModule = read('moldlab-core/src/foldable/foldable-export.mjs');
  for (const token of ['createFoldableCompactTowerStlKit', 'createFoldableCompactTower3MF', 'schema: `moldlab.foldable-${architecture}-tower-project`', "architecture === 'antena'", 'createFoldableAntennaTowerStlKit', 'createFoldableAntennaTower3MF']) assert.ok(exportModule.includes(token), token);
});

test('phase 9 stores and checks slicer process conditions to SQLite and applies it to the active design', () => {
  const html = read('moldlab-workspace/index.html');
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  assert.match(html, /El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables/);
assert.match(html, /tapas articuladas con pasador pasante y cierre frontal/);
assert.match(html, /No levantes el conjunto por el asa con bandejas abiertas o cargadas/);
  for (const id of ['foldable-calibration-sample', 'foldable-calibration-printer', 'foldable-calibration-material', 'foldable-save-calibration', 'foldable-calibration-saved-list']) assert.match(html, new RegExp(`id=\"${id}\"`));
  for (const token of ["requestDb('write'", "requestDb('read'", "requestDb('all'", "tool: 'disenos-plegables-calibration'", 'applyFoldableCalibrationProfile', 'parseFoldableCalibrationProfile', 'compareFoldableCalibrationContext']) assert.ok(workspace.includes(token), token);
  assert.match(workspace, /invalidateCalibrationKit/);
});

test('phase 9 calibration form and statuses have seven-language translations', () => {
  const dictionary = read('js/traducciones.js');
  for (const phrase of [
    'EN MIGRACIÓN · FASE 9', 'Abrir módulo (fase 9)', 'AJUSTE MECÁNICO', 'Resultados de calibración guardados', 'Perfil de máquina', 'Perfil de proceso', 'Boquilla', 'Altura de capa',
    'Registra la muestra que mejor funcionó después de imprimir la probeta. La holgura medida se guardará en SQLite y podrás aplicarla a otros diseños.',
    'Muestra que ha funcionado mejor', 'Genera primero la probeta de calibración', 'Impresora', 'Material / filamento',
    'Guardar calibración', 'Calibración guardada en SQLite.', 'No se ha podido guardar la calibración.',
    'No hay calibraciones guardadas. Imprime una probeta y registra el resultado.', 'Aplicar al diseño',
    'Calibración aplicada. Regenera la geometría y guarda el proyecto para conservar el ajuste.',
    'No se ha podido aplicar la calibración.', 'El perfil de calibración guardado no es válido.',
    'Muestra {index} · {clearance} mm radial · agujero {bore} mm',
  ]) {
    assert.ok(dictionary.includes(JSON.stringify(phrase)) || dictionary.includes(phrase), `Missing translation: ${phrase}`);
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = dictionary.match(new RegExp(`\"${escaped}\":\\[([^\\]]+)\\]`));
    if (match) {
      const translatedValues = match[1].match(/\"(?:[^\"\\]|\\.)*\"/g) || [];
      assert.equal(translatedValues.length, 7, `Expected seven translated values: ${phrase}`);
    }
  }
});


test('phase 11 mechanical reports include a repeatable protocol and standalone JSON export', () => {
  const html = read('moldlab-workspace/index.html');
  const workspace = read('moldlab-workspace/foldable-workspace.mjs');
  const report = read('moldlab-core/src/foldable/foldable-mechanical-test.mjs');
  for (const id of ['foldable-test-calibration', 'foldable-test-date', 'foldable-test-movement', 'foldable-test-retention', 'foldable-test-clearance', 'foldable-test-cycles', 'foldable-test-wear', 'foldable-test-assessment', 'foldable-test-notes', 'foldable-test-mounting', 'foldable-test-fixture', 'foldable-test-load', 'foldable-test-load-direction', 'foldable-test-cycle-method', 'foldable-save-mechanical-test', 'foldable-mechanical-test-list']) assert.match(html, new RegExp(`id=\"${id}\"`));
  for (const token of ['createFoldableMechanicalTestReport', 'parseFoldableMechanicalTestReport', 'disenos-plegables-mechanical-test', 'moldlab-foldable-mechanical-test-record-1.0', 'refreshSavedMechanicalTests', 'exportMechanicalTestReport', 'moldlab.foldable-mechanical-test-export']) assert.ok(workspace.includes(token), token);
  assert.match(report, /automatedStrengthCertification: false/);
  assert.match(report, /FOLDABLE_MECHANICAL_TEST_SCHEMA_VERSION = 2/);
  assert.match(report, /MOUNTING_CONDITIONS/);
});


test('phase 19 bayonet hard-stop validation message has seven-language translations', () => {
  const dictionary = read('js/traducciones.js');
  const phrase = 'El espesor del tubo es insuficiente para mantener la pared de refuerzo mínima detrás del tope de bayoneta.';
  assert.ok(dictionary.includes(phrase), 'Spanish source phrase must be present');
  const line = dictionary.split(/\r?\n/).find((entry) => entry.includes(phrase));
  assert.ok(line, 'translation entry must be present');
  const values = line.match(/:\[(.*)\]\s*,?$/);
  assert.ok(values, 'translation array must be present');
  const translatedValues = values[1].match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) || [];
  assert.equal(translatedValues.length, 7, 'seven translated values are required');
});
