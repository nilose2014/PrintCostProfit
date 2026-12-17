import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const script = await readFile(new URL('../workspace.mjs', import.meta.url), 'utf8');
const workspace = await readFile(new URL('../foldable-workspace.mjs', import.meta.url), 'utf8');

test('foldable designs remain parked under construction while the MoldLab module stays independently testable', () => {
  const card = html.match(/<article class="tool-card tool-card-pending">[\s\S]*?<\/article>/)?.[0] || '';
  assert.ok(card, 'the foldable tool card must remain visible on the Workspace home');
  assert.match(card, /Diseños plegables/);
  assert.match(card, /EN CONSTRUCCIÓN/);
  assert.match(card, /Estamos rediseñando esta herramienta para mejorar la estabilidad, los cierres y los mecanismos antes de volver a habilitarla\./);
  assert.match(card, /id="open-foldable"[^>]*disabled[^>]*aria-disabled="true"/);
  assert.doesNotMatch(card, /state-ready/);
  assert.match(html, /<section id="workspace-foldable" class="workspace-view foldable-view" hidden/);
  assert.match(html, /id="foldable-migration-note"/);
  assert.match(script, /if \(name === 'foldable'\) name = 'home';/);
  assert.doesNotMatch(script, /createFoldableWorkspace\(/);
  assert.match(workspace, /export function createFoldableWorkspace/);
  assert.match(workspace, /RECONSTRUCCIÓN DE CAJONES/);
  assert.match(html, /Motor propio MoldLab Core · Fase 19/);
  assert.match(workspace, /Cajones plegables/);
  assert.match(workspace, /Cajones fijos de base/);
  assert.match(workspace, /La fase 18 alinea los seis cajones/);
  assert.match(workspace, /Altura con torre extendida/);
  assert.match(html, /El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables/);
  assert.match(html, /<option value="acordeon" selected/);
  assert.match(html, /0 % · 0 mm/);
  assert.match(workspace, /Abrir módulo de cajones/);
  assert.match(script, /name !== 'foldable'/);
});

test('workspace uses MoldLab Core geometry, without importing an external legacy module', () => {
  assert.match(workspace, /moldlab-core\/src\/foldable\/index\.mjs/);
  assert.doesNotMatch(workspace, /retired-external-app\.app|\.\.\/plegable/i);
});

test('foldable workspace exposes assembly, print arrangement, JSON open/save and STL ZIP export', () => {
  for (const id of ['foldable-view-mode', 'foldable-export-3mf', 'foldable-export-stl', 'foldable-export-calibration', 'foldable-save-json', 'foldable-load-json', 'foldable-regenerate', 'foldable-mechanism-open', 'foldable-mechanism-lock', 'foldable-mechanism-unlock', 'foldable-mechanism-close', 'foldable-handle-toggle']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  assert.match(workspace, /createFoldableStlKit/);
  assert.match(workspace, /createFoldableHingeCalibrationKit/);
  assert.match(workspace, /createFoldable3MF/);
  assert.match(workspace, /createFoldable3MF/);
  assert.match(workspace, /createFoldableProjectJson/);
  assert.match(workspace, /parseFoldableProject/);
  assert.match(workspace, /createFoldablePrintLayout/);
  assert.match(workspace, /createFoldableKinematicPose/);
  assert.match(workspace, /Cajones fijos de base/);
  assert.match(workspace, /La fase 18 alinea los seis cajones/);
  assert.match(workspace, /Altura con torre extendida/);
  assert.match(workspace, /setPartTransforms/);
  assert.match(workspace, /setPartTransforms\([\s\S]*?\{ fitCamera: true \}/);
  assert.match(workspace, /requestAnimationFrame\(animate\)/);
  assert.doesNotMatch(html, /foldable-motion-play|foldable-motion-reset/);
});


test('foldable workspace exposes active slicer profile loading before the native 3MF export', () => {
  assert.match(html, /id="foldable-load-profiles"/);
  assert.match(html, /id="foldable-profile-status"/);
  assert.match(workspace, /pcp-thermoform-request-bed-profile/);
  assert.match(workspace, /profileSettingsComplete/);
  assert.match(workspace, /activeProfiles/);
  assert.match(workspace, /requireCompleteProfiles: Boolean\(profile\)/);
});


test('print preview exposes a plate selector bound to the shared MoldLab layout', () => {
  assert.match(html, /id="foldable-print-plate-field"/);
  assert.match(html, /id="foldable-print-plate"/);
  assert.match(workspace, /function updatePrintPlateSelector\(\)/);
  assert.match(workspace, /layout\?\.plates\?\.\[selectedPrintPlate\]\?\.placements/);
  assert.match(workspace, /foldable-print-plate.*addEventListener\('change'/);
  assert.match(workspace, /layout = createFoldablePrintLayout\(assembly, \{ bedWidthMm: options\.bedWidthMm, bedDepthMm: options\.bedDepthMm, bedProfile: activeExportProfile, targetSlicer: options\.targetSlicer \}\)/);
});

test('foldable profile picker strings are registered in the seven-language dictionary', async () => {
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const accordionArchitectureNote = "El Acordeón lateral PRO utiliza un bastidor de escalera con base ampliada y cuatro brazos estabilizadores desmontables. Cada brazo se fija con un hombro inferior y un collar partido de bloqueo, y termina en una pata TPU. Las bandejas redondeadas o trapezoidales tienen paredes a altura completa y tapas articuladas con pasador pasante y cierre frontal. Cada bandeja usa dos seguidores cautivos en pistas concéntricas. El alcance de los apoyos se calcula según el tamaño y el ángulo máximo de apertura. No levantes el conjunto por el asa con bandejas abiertas o cargadas.";
  assert.ok(translations.includes(accordionArchitectureNote), 'current Acordeón safety/architecture note must have a translation entry');
  const architectureKey = JSON.stringify(accordionArchitectureNote) + ':[';
  const architectureEntryStart = translations.lastIndexOf(architectureKey);
  assert.ok(architectureEntryStart >= 0, 'current Acordeón note must have a translation array');
  const architectureValuesStart = architectureEntryStart + architectureKey.length;
  const architectureValuesEnd = translations.indexOf(']', architectureValuesStart);
  const architectureValues = translations.slice(architectureValuesStart, architectureValuesEnd);
  assert.equal((architectureValues.match(/"(?:[^"\\]|\\.)*"/g) || []).length, 7, 'current Acordeón note must have seven translated values');
  for (const phrase of ['Motor propio MoldLab Core · Fase 19', 'La fase 18 alinea los seis cajones', 'Altura con torre extendida', 'Comprobar perfiles de impresión', 'Leyendo los perfiles del laminador seleccionado…', 'No se exportará un 3MF genérico sin parámetros de impresión.', 'ARQUITECTURA PLEGABLE PROPIA', 'Abrir módulo de cajones', 'Motor propio MoldLab Core · Fase 18', 'Organizador circular plegable con 24 cajones abiertos', 'El organizador se muestra inicialmente montado y cerrado', 'Trabar girando', 'Destrabar', 'El cajón no tiene espacio suficiente para sus paredes y fondo.', 'Historial de pruebas mecánicas', 'Exportar probeta de calibración de bisagra', 'Holgura radial de bisagras', 'Resultados de calibración guardados', 'Guardar calibración', 'Aplicar al diseño', 'Perfil de máquina', 'Perfil de proceso', 'Boquilla', 'Altura de capa', 'Importar informe mecánico', 'Comparar dos informes', 'Contexto de fabricación', 'Placa de impresión', 'Placa {index} · {count} piezas', 'La pieza supera las dimensiones útiles de la cama incluso girada 90°.', 'La pieza no pudo asignarse a una placa por un error de distribución; vuelve a generar la distribución.']) {
    assert.ok(translations.includes(phrase), `missing translated phrase: ${phrase}`);
  }
});


test('foldable designs are persisted and reopened through the PCP local SQLite library', () => {
  for (const id of ['foldable-save-work', 'foldable-refresh-saved', 'foldable-saved-list']) {
    assert.ok(html.includes(`id=\"${id}\"`), `missing ${id}`);
  }
  assert.match(workspace, /pcp-moldlab-db-request/);
  assert.match(workspace, /requestDb\('write'/);
  assert.match(workspace, /requestDb\('read'/);
  assert.match(workspace, /requestDb\('all'/);
  assert.match(workspace, /tool: 'disenos-plegables'/);
  assert.match(workspace, /moldlab-foldable-workspace-1\.0/);
  assert.match(workspace, /parseFoldableProject\(data\.project\)/);
});


test('measured calibration results are registered in the local library and can be reapplied to another design', () => {
  for (const id of ['foldable-calibration-sample', 'foldable-calibration-printer', 'foldable-calibration-material', 'foldable-save-calibration', 'foldable-calibration-saved-list']) {
    assert.ok(html.includes(`id=\"${id}\"`), `missing ${id}`);
  }
  assert.match(workspace, /createFoldableCalibrationProfile/);
  assert.match(workspace, /parseFoldableCalibrationProfile/);
  assert.match(workspace, /applyFoldableCalibrationProfile/);
  assert.match(workspace, /tool: 'disenos-plegables-calibration'/);
  assert.match(workspace, /moldlab-foldable-calibration-record-1\.0/);
  assert.match(workspace, /printConditions: activeFoldablePrintConditions\(\)/);
  assert.match(workspace, /compareFoldableCalibrationContext/);
  assert.match(workspace, /function refreshSavedCalibrations/);
  assert.match(workspace, /function saveCalibrationProfile/);
  assert.match(workspace, /function applySavedCalibration/);
  assert.match(workspace, /invalidateCalibrationKit/);
});


test('mechanical verification history is linked to saved calibration profiles', () => {
  for (const id of ['foldable-test-calibration', 'foldable-test-date', 'foldable-test-movement', 'foldable-test-retention', 'foldable-test-clearance', 'foldable-test-cycles', 'foldable-test-wear', 'foldable-test-assessment', 'foldable-test-notes', 'foldable-test-mounting', 'foldable-test-fixture', 'foldable-test-load', 'foldable-test-load-direction', 'foldable-test-cycle-method', 'foldable-save-mechanical-test', 'foldable-mechanical-test-list']) assert.ok(html.includes(`id=\"${id}\"`), `missing ${id}`);
  assert.match(workspace, /createFoldableMechanicalTestReport/);
  assert.match(workspace, /parseFoldableMechanicalTestReport/);
  assert.match(workspace, /tool: 'disenos-plegables-mechanical-test'/);
  assert.match(workspace, /moldlab-foldable-mechanical-test-record-1\.0/);
  assert.match(workspace, /function exportMechanicalTestReport/);
  assert.match(workspace, /moldlab\.foldable-mechanical-test-export/);
});


test('phase 12 imports and compares native MoldLab mechanical reports', () => {
  for (const id of ['foldable-mechanical-report-file', 'foldable-import-mechanical-report', 'foldable-report-filter-printer', 'foldable-report-filter-material', 'foldable-report-filter-profile', 'foldable-report-filter-calibration', 'foldable-report-filter-clear', 'foldable-report-compare-left', 'foldable-report-compare-right', 'foldable-report-compare', 'foldable-report-comparison-result', 'foldable-report-tools-status']) assert.ok(html.includes(`id=\"${id}\"`), `missing ${id}`);
  for (const token of ['parseFoldableMechanicalTestExport', 'fingerprintFoldableMechanicalTestReport', 'filterFoldableMechanicalTestEntries', 'compareFoldableMechanicalTestReports', 'function importMechanicalTestReports', 'function renderMechanicalComparison', 'sourceRecordId: data.importInfo?.sourceRecordId || id', 'exportedFromRecordId: id']) assert.ok(workspace.includes(token), `missing ${token}`);
  assert.match(workspace, /2 \* 1024 \* 1024/);
  assert.match(workspace, /No se ha creado un duplicado/);
});


test('phase 13 adds batch transfer, print-profile summaries and reproducibility matrix', () => {
  for (const id of ['foldable-mechanical-report-file', 'foldable-import-mechanical-report', 'foldable-export-mechanical-reports', 'foldable-report-profile-summary', 'foldable-report-test-matrix']) {
    assert.ok(html.includes(`id="${id}"`), `missing ${id}`);
  }
  assert.match(html, /id="foldable-mechanical-report-file"[^>]*multiple/);
  for (const token of ['createFoldableMechanicalTestBatchExport', 'parseFoldableMechanicalTestBatchExport', 'summarizeFoldableMechanicalTestsByProfile', 'buildFoldableMechanicalTestMatrix', 'function importMechanicalTestReports', 'function exportMechanicalTestBatch', 'function renderMechanicalProfileSummary', 'function renderMechanicalProtocolMatrix', '20 \* 1024 \* 1024', 'parsedCount > 500']) {
    assert.ok(workspace.includes(token), `missing phase 13 workspace feature ${token}`);
  }
});


test('foldable handle follows the original raised/lowered toggle and all eight languages', async () => {
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  assert.match(workspace, /function setHandleProgress\(/);
  assert.match(workspace, /createFoldableKinematicPose\(assembly, options\.openingProgress, options\.telescopicProgress, options\.handleProgress, mechanismState\)/);
  assert.match(html, /id="foldable-handle-toggle"[^>]*data-ml="Asa levantada"/);
  assert.match(workspace, /foldable-handle-toggle.*setAttribute\('aria-pressed'/s);
  assert.doesNotMatch(workspace, /field\.key === 'handleProgress'/);
  assert.match(translations, /'Asa levantada':\[['"][^\]]+\]/);
  const handleTranslations = translations.match(/'Asa levantada':\[([^\]]+)\]/)?.[1] || '';
  assert.equal((handleTranslations.match(/['"]/g) || []).length / 2, 7, 'seven translated values plus the Spanish key cover eight languages');
});


test('a fresh foldable workspace starts closed and saved/imported mechanism state has an explicit snapshot', () => {
  assert.match(workspace, /let explicitProjectPose = null/);
  assert.match(workspace, /syncMechanismStateFromOptions\(\)/);
  assert.match(workspace, /captureProjectPose\(parsed\.options\)/);
  assert.match(workspace, /openingProgress/);
  assert.match(workspace, /tubeSeatEngaged/);
});



test('each module entry selects the assembled view without auto-opening or auto-locking the mechanism', () => {
  const openStart = workspace.indexOf('    async open() {');
  const disposeStart = workspace.indexOf('    dispose()', openStart);
  assert.ok(openStart >= 0 && disposeStart > openStart, 'workspace open lifecycle must be testable');
  const openBody = workspace.slice(openStart, disposeStart);
  assert.match(openBody, /displayMode\s*=\s*'assembly'/);
  assert.match(openBody, /\$\('foldable-view-mode'\)\.value\s*=\s*'assembly'/);
  assert.match(openBody, /foldable-handle-toggle.*setAttribute\('aria-pressed'/s);
  assert.match(openBody, /ensureGenerated|generate\(\)/);
  assert.doesNotMatch(openBody, /setMotionProgress\(100\)|setTelescopicProgress\(100\)/);
  for (const token of ['openTelescope', 'lockTelescope', 'unlockTelescope', 'closeTelescope', 'asentado: true', 'asentado: false']) assert.ok(workspace.includes(token), `missing mechanism phase ${token}`);
});



test('foldable print-layout warnings are registered and translated in all eight languages', async () => {
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const phrases = [
    'La pieza supera las dimensiones útiles de la cama.',
    'La pieza cabe individualmente, pero no queda espacio en esta placa; se debe colocar en otra placa.',
  ];
  for (const phrase of phrases) {
    assert.ok(workspace.includes(`'${phrase}'`), `workspace phrase missing: ${phrase}`);
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const values = translations.match(new RegExp(`'${escaped}':\\[([^\\]]+)\\]`))?.[1] || '';
    assert.equal((values.match(/['"]/g) || []).length / 2, 7, `seven translations missing for: ${phrase}`);
  }
  assert.match(workspace, /translate\(String\(message\)\.slice\(separator \+ 2\)\)/);
});


test('workspace entry restores the last explicitly saved pose and resets unsaved mechanical previews', () => {
  assert.match(workspace, /let explicitProjectPose = null/);
  assert.match(workspace, /function captureProjectPose\(source = options\)/);
  assert.match(workspace, /explicitProjectPose = captureProjectPose\(savedOptions\)/);
  assert.match(workspace, /function saveJson\(\)[\s\S]*?explicitProjectPose = captureProjectPose\(savedOptions\)/);
  assert.match(workspace, /explicitProjectPose = captureProjectPose\(parsed\.options\)/);
  const openStart = workspace.indexOf('    async open() {');
  const disposeStart = workspace.indexOf('    dispose()', openStart);
  const openBody = workspace.slice(openStart, disposeStart);
  assert.match(openBody, /const entryPose = explicitProjectPose \|\| \{/);
  assert.match(openBody, /options = normaliseFoldableOptions\(\{ \.\.\.options, \.\.\.entryPose \}\)/);
  assert.match(openBody, /syncMechanismStateFromOptions\(\)/);
  for (const [field, value] of [
    ['openingProgress', 0], ['telescopicProgress', 0], ['handleProgress', 0],
    ['tubeLockProgress', 0], ['tubeSeatEngaged', false],
  ]) assert.match(openBody, new RegExp(`${field}:\\s*${value}`));
  assert.match(workspace, /explicitProjectPose = null/);
});

test('the assembly status distinguishes cap removal, replacement and restored partial poses', async () => {
  assert.match(workspace, /mechanismState\.cierre\s*>\s*1e-6/);
  assert.match(workspace, /closureMotion = 'removing'/);
  assert.match(workspace, /closureMotion = 'installing'/);
  assert.match(workspace, /closureMotion === 'installing'[\s\S]*?'Colocando tapa'/);
  assert.match(workspace, /'Tapa parcialmente retirada'/);
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  for (const phrase of ['Tapa retirada', 'Retirando tapa', 'Colocando tapa', 'Tapa parcialmente retirada']) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const values = translations.match(new RegExp(`'${escaped}':\\[([^\\]]+)\\]`))?.[1] || '';
    assert.equal((values.match(/['\"]/g) || []).length / 2, 7,
      `seven translated values missing for: ${phrase}`);
  }
});

test('workspace exposes the MoldLab telescopic bayonet fit-test kit only for Apilado', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="foldable-export-bayonet-calibration"/);
  assert.match(html, /data-ml="Exportar probetas de ajuste telescópico"/);
  assert.match(workspace, /createFoldableBayonetCalibrationKit\(validation\.options,\s*\{\s*manifoldRuntime:\s*foldableManifoldRuntime\s*\}\)/);
  assert.match(workspace, /function exportBayonetCalibration\(\)/);
  assert.match(workspace, /foldable-export-bayonet-calibration'\)\?\.addEventListener\('click', exportBayonetCalibration\)/);
  assert.match(workspace, /bayonetCalibrationButton\.hidden\s*=\s*towerCore/);
  assert.match(workspace, /bayonetCalibrationNote\.hidden\s*=\s*towerCore/);
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const phrases = [
    'Exportar probetas de ajuste telescópico',
    'Probetas de ajuste telescópico generadas correctamente.',
    'No se pudieron generar las probetas de ajuste telescópico.',
    'Las probetas reproducen las ranuras en L y los pasadores de cada unión telescópica. Incluyen cinco holguras alternativas y un recorrido corto de 6 mm para comprobar deslizamiento, giro y asiento antes de imprimir la torre completa.',
    'La probeta de bayoneta solo está disponible para el modelo Apilado.',
  ];
  for (const phrase of phrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const values = translations.match(new RegExp(`'${escaped}':\\[([^\\]]+)\\]`))?.[1] || '';
    assert.equal((values.match(/['"]/g) || []).length / 2, 7, `seven translations missing for: ${phrase}`);
  }
});


test('workspace exposes the MoldLab base and telescopic-foot fit kit only for Apilado', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="foldable-export-apilado-base-calibration"/);
  assert.match(html, /data-ml="Exportar probetas de unión de base y pie telescópico"/);
  assert.match(workspace, /createFoldableApiladoBaseCalibrationKit\(validation\.options,\s*\{\s*manifoldRuntime:\s*foldableManifoldRuntime\s*\}\)/);
  assert.match(workspace, /function exportApiladoBaseCalibration\(\)/);
  assert.match(workspace, /foldable-export-apilado-base-calibration'\)\?\.addEventListener\('click', exportApiladoBaseCalibration\)/);
  assert.match(workspace, /baseCalibrationButton\.hidden\s*=\s*towerCore/);
  assert.match(workspace, /baseCalibrationNote\.hidden\s*=\s*towerCore/);
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  const phrases = [
    'Exportar probetas de unión de base y pie telescópico',
    'Probetas de unión de base y pie generadas correctamente.',
    'No se pudieron generar las probetas de unión de base y pie.',
    'Las probetas verifican el alojamiento en D de la varilla central y la entrada del pie hexagonal del primer tubo sobre el soporte de la base. Incluyen cinco holguras para cada unión y usan las cotas reales del proyecto Apilado.',
    'Las probetas de la base solo están disponibles para el modelo Apilado.',
    'La holgura radial del soporte de base debe estar entre 0,1 y 1,5 mm.',
    'El primer tubo no deja espacio radial para el soporte hexagonal de la base.',
    'El diámetro del tubo fijo no permite conservar la holgura de la varilla y el espesor del soporte hexagonal de la base.',
    'El soporte hexagonal de la base no conserva pared imprimible alrededor de la varilla.',
    'La base deja un apoyo axial insuficiente para fijar el primer tubo sin invadir el recorrido del pasador.',
  ];
  for (const phrase of phrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const values = translations.match(new RegExp(`'${escaped}':\\[([^\\]]+)\\]`))?.[1] || '';
    assert.equal((values.match(/['\"]/g) || []).length / 2, 7, `seven translations missing for: ${phrase}`);
  }
});


test('workspace exposes the Apilado bayonet cycle/wear test kit with translated instructions', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /id="foldable-export-bayonet-wear-test"/);
  assert.match(html, /data-ml="Exportar kit de ensayo cíclico de bayoneta"/);
  assert.match(html, /class="foldable-bayonet-wear-test-note"/);
  assert.match(workspace, /createFoldableBayonetWearTestKit\(validation\.options,\s*\{\s*manifoldRuntime:\s*foldableManifoldRuntime\s*\}\)/);
  assert.match(workspace, /function exportBayonetWearTestKit\(\)/);
  assert.match(workspace, /foldable-export-bayonet-wear-test'\)\?\.addEventListener\('click', exportBayonetWearTestKit\)/);
  assert.match(workspace, /bayonetWearTestButton\.hidden\s*=\s*towerCore\s*\|\|\s*options\.model\s*!==\s*'apilado'/);
  assert.match(workspace, /bayonetWearTestNote\.hidden\s*=\s*towerCore\s*\|\|\s*options\.model\s*!==\s*'apilado'/);
  const translations = await readFile(new URL('../../js/traducciones.js', import.meta.url), 'utf8');
  for (const phrase of [
    'Exportar kit de ensayo cíclico de bayoneta',
    'Kit de ensayo cíclico generado correctamente.',
    'No se pudo generar el kit de ensayo cíclico.',
    'El kit de ensayo cíclico solo está disponible para el modelo Apilado.',
    'El kit reproduce las uniones telescópicas reales con la holgura configurada en el proyecto. Incluye probetas cortas, puntos de inspección de 0 a 500 ciclos y una hoja CSV para anotar medidas observadas. No predice vida útil ni certifica resistencia.',
  ]) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const values = translations.match(new RegExp(`'${escaped}':\\[([^\\]]+)\\]`))?.[1] || '';
    assert.equal((values.match(/['\"]/g) || []).length / 2, 7, `seven translations missing for: ${phrase}`);
  }
});
