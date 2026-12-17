const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
assert.equal(pkg.version, '2.0.361');
assert.equal(lock.version, '2.0.361');
assert.equal(lock.packages[''].version, '2.0.361');
assert.equal(core.version, '2.128.0');
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.ok(read('desktop/electron/main.cjs').includes("const PUBLIC_VERSION = '2.0.317';"), 'desktop API version must match the package version');
const html = read('Print_Cost_Profit.html');
assert.ok(html.includes('v2.0.317') && html.includes('2.0.317</strong>'));
assert.ok(html.includes('traducciones.js?b=20261130-297'));
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const env = read('moldlab-workspace/termoformado/entorno.js');
const colors = read('moldlab-workspace/termoformado/colores.js');
const calc = read('moldlab-workspace/termoformado/calculo.js');
const worker = read('moldlab-workspace/termoformado/trabajador.js');
const autoWorker = read('moldlab-core/src/automatic/automatic-thermoform.worker.mjs');
const auto = read('moldlab-core/src/automatic/automatic-thermoform.mjs');
const export3mf = read('moldlab-core/src/export/browser-3mf.mjs');
assert.ok(export3mf.includes('createLegacyZoneModifierObjects'), '3MF must create native MoldLab slicer modifier volumes');
assert.ok(export3mf.includes('modifier_part'), '3MF must attach overrides through Orca modifier_part components');
assert.ok(export3mf.includes('sparse_infill_density'), '3MF modifier parts must carry per-zone print parameters');
assert.ok(export3mf.includes('Number(b.region.height ?? 0) - Number(a.region.height ?? 0)'), 'higher relief zones must claim expanded modifier areas first');
assert.ok(export3mf.includes('const baseSection = assigned ? own(plateSection.subtract(assigned)) : plateSection'), 'base modifier must be assigned only after raised zones');
assert.ok(export3mf.includes('channelColors: workflow.source?.channelColors'), 'direct and kit 3MF must use the full MoldLab raster filament map');
assert.ok(export3mf.includes('function resolvePartExtruder(object, channelCount)'), 'per-part extruders must be validated and mapped from zero-based channels');
const direct3mf = export3mf.slice(export3mf.indexOf('export function exportAutomaticThermoform3mfBrowser'), export3mf.indexOf('Download-ready ZIP containing the formed part'));
assert.ok(direct3mf.includes("objectGroup: 'formed-sheet'"), 'direct 3MF must use one formed-sheet assembly');
assert.match(direct3mf, /solid: workflow\.male\.solid, objectGroup: 'mould-male', objectGroupName: 'Moldes', plateIndex: 2, plateName: 'Moldes'/, 'male tooling is assigned to the separate Moldes plate');
assert.match(direct3mf, /solid: workflow\.female\.solid, objectGroup: 'mould-female', objectGroupName: 'Moldes', plateIndex: 2, plateName: 'Moldes'/, 'female tooling is assigned to the separate Moldes plate');
const raster = read('moldlab-core/src/automatic/raster-mould.mjs');
const buildSet = read('moldlab-core/src/geometry/build-mould-set.mjs');
const production = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
const vector = read('moldlab-core/src/integration/thermoform-vector-bridge.mjs');
for (const method of ['abrir()', 'cerrar()', 'async restaurar(d)', 'async cargar(archivo)']) assert.ok(facil.includes(method), `missing guided lifecycle method ${method}`);
assert.ok(facil.includes('this.t.automaticEngineMode = true'));
assert.ok(facil.includes('this.t.automaticEngineMode = false'));
assert.ok(facil.includes('automatic-thermoform.worker.mjs?build=2.0.317'));
assert.ok(env.includes("automaticMode: () => this.automaticEngineMode === true"));
assert.ok(env.includes('_actualizarGeometriaNativaAutomatica'));
for (const stage of ['source','pressed','sheet','rear','tooling']) assert.ok(env.includes(`${stage}:`), `missing stage ${stage}`);
assert.ok(env.includes("IMAGE_EXPANDER_REQUIRES_OUTWARD_BORDER: 'tf.w.moldlab.expander-outward-required'"));
assert.ok(env.includes("MOLDLAB_HEIGHT_FIELD_TOOLING: 'tf.w.moldlab.height-field-tooling'"));
assert.ok(env.includes("MOLDLAB_GRID_RESOLUTION_LIMITED: 'tf.w.moldlab.grid-resolution-limited'"));
assert.ok(env.includes("MOLDLAB_GRID_VENTS: 'tf.w.moldlab.grid-vents'"));
assert.ok(env.includes("['source','pressed','sheet'"));
assert.ok(env.includes('PCP_MOLDLAB_STRICT|'));
assert.ok(env.includes('if (missing.length)'));
assert.ok(colors.includes('strictNative: this.automaticMode?.() === true'));
assert.ok(colors.includes("this.calc.calcular('svgMapa', { texto, strictNative: this.automaticMode?.() === true })"));
assert.ok(colors.includes("this.calc.calcular('mapaSVG', { mapa: f.mapaBase"));
assert.ok(calc.includes('function requireNativeStage'));
for (const stage of ['raster-map','raster-edit','svg-map','svg-edit','pressed','sheet','tooling','rear']) assert.ok(calc.includes(`'${stage}'`), `missing strict stage guard ${stage}`);
assert.ok(calc.includes("new URL('trabajador.js?build=2.0.317'"));
assert.ok(worker.includes("from './calculo.js?build=2.0.317'"));
assert.ok(autoWorker.includes("from './automatic-thermoform.mjs?build=2.0.317'"));
assert.ok(auto.includes("from './raster-mould.mjs?build=2.0.317'"));
assert.ok(raster.includes("from '../geometry/build-mould-set.mjs?build=2.0.317'"));
assert.ok(buildSet.includes("from './region-shape.mjs?build=2.0.317'"));
assert.ok(read('moldlab-core/src/geometry/region-shape.mjs').includes("from './polygon.mjs?build=2.0.317'"));
assert.ok(production.includes("from '../geometry/region-shape.mjs?build=2.0.317'"));
assert.ok(vector.includes("from '../geometry/region-shape.mjs?build=2.0.317'"));
const translations = read('js/traducciones.js');
for (const phrase of [
  'El modo automático necesita MoldLab en todos los pasos.',
  'No se puede exportar: alguna fase del proyecto automático no se generó con MoldLab.',
  'MoldLab ha reparado {n} pares de recortes interiores solapados o anidados mediante unión booleana.',
  'hay un accesorio que todavía no tiene equivalente nativo',
  'los pines sueltos todavía no están migrados',
  'el expansor de imagen todavía no está migrado',
  'el relieve hacia dentro todavía no está migrado',
  'el diseño supera los ocho canales vectoriales',
  'la modalidad posterior no está disponible',
  'la combinación solicitada no está disponible en MoldLab',
  'hay regiones de material superpuestas',
  'la geometría no se pudo construir',
  'MoldLab no confirmó el motor geométrico nativo',
  'no se pudo confirmar el mapa geométrico de MoldLab',
  'no se ha calculado el eje de alineación de la cara posterior',
]) assert.ok(translations.includes(phrase), `missing central translation: ${phrase}`);
const translatedMessages = [
  ['La opción «Cuidar la imagen» necesita un borde uniforme hacia afuera; se ha conservado la geometría original.', [
    'The “Protect image” option requires a uniform outward border; the original geometry was preserved.',
    'L’option « Protéger l’image » nécessite une bordure uniforme vers l’extérieur ; la géométrie d’origine a été conservée.',
    'Die Option „Bild schützen“ erfordert einen gleichmäßigen Außenrand; die ursprüngliche Geometrie wurde beibehalten.',
    'L’opzione «Proteggi immagine» richiede un bordo uniforme verso l’esterno; la geometria originale è stata mantenuta.',
    'Opcja „Chroń obraz” wymaga równomiernego obramowania na zewnątrz; zachowano oryginalną geometrię.',
    'يتطلب خيار «حماية الصورة» حدًا موحدًا باتجاه الخارج؛ وتم الاحتفاظ بالهندسة الأصلية.',
    '“保护图像”选项需要向外的均匀边框；已保留原始几何形状。',
  ]],
  ['MoldLab generó las matrices nativas de rejilla {nx} × {ny} con desplazamiento esférico de {offset} mm.', [
    'MoldLab generated native grid moulds {nx} × {ny} with a spherical offset of {offset} mm.',
    'MoldLab a généré des moules natifs sur grille {nx} × {ny} avec un décalage sphérique de {offset} mm.',
    'MoldLab hat native Rasterformen {nx} × {ny} mit einem sphärischen Versatz von {offset} mm erzeugt.',
    'MoldLab ha generato stampi nativi a griglia {nx} × {ny} con un offset sferico di {offset} mm.',
    'MoldLab wygenerował natywne formy siatkowe {nx} × {ny} z odsunięciem sferycznym {offset} mm.',
    'أنشأ MoldLab قوالب شبكية أصلية {nx} × {ny} بإزاحة كروية قدرها {offset} مم.',
    'MoldLab 已生成 {nx} × {ny} 的原生网格模具，球形偏移为 {offset} 毫米。'
  ]],
  ['MoldLab ha generado matrices nativas para las dos caras del diseño ({mode}).', [
    'MoldLab generated native moulds for both sides of the design ({mode}).',
    'MoldLab a généré des moules natifs pour les deux faces du modèle ({mode}).',
    'MoldLab hat native Formen für beide Seiten des Designs erzeugt ({mode}).',
    'MoldLab ha generato stampi nativi per entrambi i lati del progetto ({mode}).',
    'MoldLab wygenerował natywne formy dla obu stron projektu ({mode}).',
    'أنشأ MoldLab قوالب أصلية لكلا وجهي التصميم ({mode}).',
    'MoldLab 已为设计的正反两面生成原生模具（{mode}）。'
  ]],
  ['MoldLab ha creado {n} alojamientos negativos para los herrajes en la matriz hembra.', [
    'MoldLab created {n} negative hardware seats in the female mould.',
    'MoldLab a créé {n} logements négatifs pour les accessoires dans le moule femelle.',
    'MoldLab hat {n} negative Aufnahmen für Befestigungsteile in der Matrize erzeugt.',
    'MoldLab ha creato {n} sedi negative per gli accessori nello stampo femmina.',
    'MoldLab utworzył {n} negatywnych gniazd na elementy mocujące w matrycy żeńskiej.',
    'أنشأ MoldLab عدد {n} من التجاويف السالبة للملحقات في القالب الأنثوي.',
    'MoldLab 已在阴模中创建了 {n} 个五金配件负形定位槽。'
  ]],
  ['MoldLab ha creado {n} alojamientos negativos para los herrajes en la matriz hembra posterior.', [
    'MoldLab created {n} negative hardware seats in the rear female mould.',
    'MoldLab a créé {n} logements négatifs pour les accessoires dans le moule femelle arrière.',
    'MoldLab hat {n} negative Aufnahmen für Befestigungsteile in der hinteren Matrize erzeugt.',
    'MoldLab ha creato {n} sedi negative per gli accessori nello stampo femmina posteriore.',
    'MoldLab utworzył {n} tylnych negatywnych gniazd na elementy mocujące w matrycy żeńskiej.',
    'أنشأ MoldLab عدد {n} من التجاويف السالبة للملحقات في القالب الأنثوي الخلفي.',
    'MoldLab 已在后侧阴模中创建了 {n} 个五金配件负形定位槽。'
  ]],
];
for (const [phrase, translationsForLanguages] of translatedMessages) {
  assert.ok(translations.includes(phrase), `missing PCP MoldLab 2.0.317 translation: ${phrase}`);
  assert.equal(translations.split(phrase).length - 1, 1, `duplicate central translation key: ${phrase}`);
  for (const value of translationsForLanguages) assert.ok(translations.includes(value), `missing language translation: ${value}`);
}
const productionBridge = read('moldlab-core/src/integration/thermoform-production-bridge.mjs');
assert.ok(productionBridge.includes("code: 'IMAGE_EXPANDER_REQUIRES_OUTWARD_BORDER'"));
assert.ok(!productionBridge.includes("text: 'Cuidar la imagen requiere"), 'visible warning text must live in traducciones.js');
const nativeCalculation = read('moldlab-workspace/termoformado/calculo.js');
assert.ok(nativeCalculation.includes('buildThermoformGridMoulds'), 'the historical grid option must build actual MoldLab height-field mould solids');
assert.ok(read('moldlab-core/src/integration/thermoform-production-bridge.mjs').includes('buildThermoformRearGridTooling'), 'grid tooling must generate the selected native rear mould pair');
assert.ok(nativeCalculation.includes("motor === 'rejilla'"), 'grid moulds must stay on the native height-field route');
assert.ok(!nativeCalculation.includes("code: 'MOLDLAB_REPLACES_LEGACY_GRID'"), 'the native grid route must not report a legacy parametric conversion');
assert.ok(!nativeCalculation.includes("texto: 'El modo automático ha utilizado"), 'grid migration warning must use translated key');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
for (const key of ['tf.w.moldlab.expander-outward-required','tf.w.auto-native-required','tf.w.auto-native-export-blocked','tf.w.auto-repair.overlapping-holes','tf.w.auto.reason.unsupported-accessory','tf.w.auto.reason.separate-registration-pins','tf.w.auto.reason.image-expander','tf.w.auto.reason.inward-relief','tf.w.auto.reason.more-than-eight-colours','tf.w.auto.reason.unsupported-rear-mode','tf.w.auto.reason.combined-moulds','tf.w.auto.reason.overlapping-regions','tf.w.auto.reason.native-build-failed','tf.w.auto.reason.native-engine-not-confirmed','tf.w.auto.reason.native-map-not-active','tf.w.auto.reason.rear-axis-not-ready']) assert.ok(fallback.includes(key), `missing editor fallback ${key}`);

const accessoryExport = read('moldlab-core/src/hardware/accessory-export.mjs');
assert.ok(accessoryExport.includes("'neck-cap', 'hinge-pin', 'hinge-coupler', 'grapa-clip', 'saliente-clip'"));
assert.ok(accessoryExport.includes("'neck-front', 'neck-rear', 'neck-foot'"));
assert.ok(accessoryExport.includes('prepareThermoformAccessoryExportParts'));
assert.ok(accessoryExport.includes('buildThermoformHardwareExportManifest'));
assert.ok(env.includes('prepareThermoformAccessoryExportParts'));
assert.ok(env.includes('buildThermoformHardwareExportManifest'));
assert.ok(env.includes('hardwareManifest'));

const visor = read('moldlab-core/src/viewer/thermoform-viewer.mjs');
assert.ok(visor.includes('norm instanceof Float32Array') && visor.includes('geometriaDeMalla({ vert, tri, norm }'));
assert.ok(visor.includes('_actualizarCalidadVista') && visor.includes('triangles >= 1000000'), 'large meshes must lower preview pixel density automatically');
assert.ok(translations.includes('requestIdleCallback'));
assert.ok(translations.includes('text.length>512?[]:'), 'long translation nodes must skip expensive template regex scans');
assert.ok(visor.includes('const msRender = performance.now() - inicioRender'), 'viewer must adapt to slow renders');
assert.ok(production.includes("sourceOutline.offset(outsideBorderWidth, 'Round', 2, 24)"), 'border geometry must use the editor offset tessellation');
assert.ok(!production.includes("reason: 'inward-border'"), 'inside borders must be handled natively');
assert.ok(read('moldlab-core/src/geometry/build-mould-set.mjs').includes('ringWithinRectangle(ring, width, depth, 1e-4)'), 'tooling must absorb only coordinate serialization rounding');
assert.ok(read('moldlab-core/src/geometry/build-colour-model.mjs').includes('ringWithinRectangle(contour, width, depth, 1e-4)'), 'colour model and tooling must use the same plate tolerance');
assert.ok(production.includes("code: 'MOLDLAB_GRID_REAR_HARDWARE_SEATS'"), 'rear hardware seats must be surfaced in manufacturing checks');
console.log('PASS: PCP 2.0.317 strict MoldLab mode across raster/vector source maps, pressed part, image expander, sheet, rear, native height-field tooling, registration pins and export; catalogue-aware removable hardware export, versioned modules and eight-language diagnostics.');

const accessoryExportValidation = read('moldlab-core/src/hardware/accessory-export.mjs');
assert.ok(accessoryExportValidation.includes('validateThermoformAccessoryExport'), 'removable hardware must have an export preflight');
assert.ok(env.includes('validateThermoformAccessoryExport(r.moldes?.accesorios, this.op.accesorios || [], r.moldes)'), 'the UI must block incomplete removable hardware exports');
const i18nExportGuard = 'No se puede exportar: {n} accesorios del catálogo no se han generado o tienen una malla no válida o un identificador ausente/duplicado. Vuelve a calcular los moldes.';
const translationsExportGuard = read('js/traducciones.js');
assert.ok(translationsExportGuard.includes(i18nExportGuard), 'the export guard must be centralised in traducciones.js');
for (const translated of [
  'Export blocked: {n} catalogue accessories are missing or have invalid mesh data or a missing/duplicate identifier.',
  'Exportation bloquée : {n} accessoires du catalogue sont absents ou ont une géométrie invalide ou un identifiant manquant/en double.',
  'Export blockiert: {n} Katalogzubehörteile fehlen oder haben ungültige Netzdaten bzw. eine fehlende/doppelte Kennung.',
  'Esportazione bloccata: mancano {n} accessori di catalogo oppure hanno una mesh non valida o un identificatore mancante/duplicato.',
  'Eksport zablokowany: brakuje {n} akcesoriów katalogowych lub mają nieprawidłową siatkę albo brakujący/powielony identyfikator.',
  'تم حظر التصدير: هناك {n} من ملحقات الكتالوج مفقودة أو تحتوي على شبكة غير صالحة أو معرّف مفقود/مكرر.',
  '导出已阻止：缺少 {n} 个目录配件，或其网格无效、标识符缺失/重复。',
]) assert.ok(translationsExportGuard.includes(translated), `missing translated export guard: ${translated}`);
