import { meshToBinaryStl } from '../export/stl-mesh.mjs';
import { createStoredZip } from '../export/stored-zip.mjs';
import { serialiseFoldableProject } from './foldable-options.mjs';
import { layoutFoldablePartsForPrint, inspectFoldableMesh } from './foldable-geometry.mjs';
import { normalizarPerfilCama, writeProfessionalProject3MF } from '../export/professional-3mf.mjs';
import { buildSlicerProjectSettings } from '../export/browser-3mf.mjs';

const safeFile = (value) => String(value || 'pieza').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'pieza';

/** Resolve one safety-margined bed and one plate plan shared by preview, STL and 3MF. */
export function createFoldablePrintLayout(assembly, {
  bedWidthMm = assembly?.options?.bedWidthMm ?? 256,
  bedDepthMm = assembly?.options?.bedDepthMm ?? bedWidthMm,
  bedProfile = null,
  targetSlicer = assembly?.options?.targetSlicer || 'auto',
} = {}) {
  const width = Number(bedWidthMm), depth = Number(bedDepthMm);
  if (!Number.isFinite(width) || width < 100 || width > 400) throw new RangeError('El ancho de cama debe estar entre 100 y 400 mm.');
  if (!Number.isFinite(depth) || depth < 100 || depth > 400) throw new RangeError('La profundidad de cama debe estar entre 100 y 400 mm.');
  const rawBed = bedProfile?.polygon ? { ...bedProfile, slicer: targetSlicer } : {
    polygon: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, { x: 0, y: depth }],
    source: `MoldLab Foldable · ${targetSlicer}`,
    slicer: targetSlicer,
    printableHeight: Math.max(100, Number(assembly?.dimensions?.totalHeightMm ?? assembly?.dimensions?.totalClosedHeightMm ?? 100) + Number(assembly?.options?.handleHeightMm || 0) + 20),
    nozzleDiameters: ['0.4'],
  };
  const bed = normalizarPerfilCama(rawBed);
  const safeBed = bed.safe;
  const layout = layoutFoldablePartsForPrint(assembly, safeBed.width, 10, safeBed.depth);
  return { ...layout, bed, safeBed };
}

export function createFoldableStlKit(assembly, { bedWidthMm = assembly?.options?.bedWidthMm, bedDepthMm = assembly?.options?.bedDepthMm ?? bedWidthMm, bedProfile = null, targetSlicer = assembly?.options?.targetSlicer || 'auto', separateOversize = true } = {}) {
  if (!Array.isArray(assembly?.parts) || !assembly.parts.length) throw new TypeError('No hay piezas plegables para exportar.');
  const layout = createFoldablePrintLayout(assembly, { bedWidthMm, bedDepthMm, bedProfile, targetSlicer });
  const files = {};
  const usedNames = new Set();
  const fileByPartIndex = new Map();
  for (const item of layout.placements) {
    inspectFoldableMesh(item.mesh);
    const base = safeFile(item.part.name);
    let name = base, suffix = 2;
    while (usedNames.has(name)) name = `${base}-${suffix++}`;
    usedNames.add(name);
    const path = item.oversize ? `placas-extra/${name}.stl` : `piezas/${name}.stl`;
    files[path] = meshToBinaryStl(item.mesh, `MoldLab Foldable · ${item.part.name}`);
    fileByPartIndex.set(item.partIndex, path);
  }
  for (const plate of layout.plates) {
    const platePayload = {
      format: 'MoldLab Foldable print plate',
      formatVersion: 1,
      units: 'mm',
      plateIndex: plate.index,
      name: plate.name,
      bed: { widthMm: layout.bedWidthMm, depthMm: layout.bedDepthMm, gapMm: layout.gapMm, safetyMarginMm: 8, originXmm: layout.safeBed.minX, originYmm: layout.safeBed.minY },
      parts: plate.placements.map((item) => ({
        partId: item.part.id,
        name: item.part.name,
        file: fileByPartIndex.get(item.partIndex),
        xMm: item.x,
        yMm: item.y,
        rotationZDeg: item.rotationDeg,
        orientation: item.orientation,
        boundsMm: { width: item.part.bounds.width, depth: item.part.bounds.depth, height: item.part.bounds.height },
      })),
    };
    files[`placas/placa-${String(plate.index + 1).padStart(2, '0')}.json`] = JSON.stringify(platePayload, null, 2);
  }
  const project = serialiseFoldableProject(assembly.options);
  files['proyecto/moldlab-foldable.json'] = JSON.stringify({
    ...project,
    generatedBy: 'MoldLab Core',
    format: 'MoldLab Foldable native kit',
    formatVersion: 1,
    units: 'mm',
    exportType: 'separate-stl-kit',
    layout: {
      bedWidthMm: Number(bedWidthMm),
      bedDepthMm: Number(layout.bedDepthMm),
      physicalBedWidthMm: Number(bedWidthMm),
      physicalBedDepthMm: Number(bedDepthMm),
      safeAreaOriginMm: { x: layout.safeBed.minX, y: layout.safeBed.minY },
      usedWidthMm: layout.usedWidthMm,
      usedDepthMm: layout.usedDepthMm,
      plateCount: layout.plateCount,
      plates: layout.plates.map((plate) => ({ index: plate.index, name: plate.name, partIds: plate.placements.map((item) => item.part.id) })),
      placements: layout.placements.map((item) => ({
        partId: item.part.id,
        fits: Boolean(item.fits),
        oversize: Boolean(item.oversize),
        plateIndex: Number.isInteger(item.plateIndex) ? item.plateIndex : null,
        xMm: Number.isFinite(item.x) ? item.x : null,
        yMm: Number.isFinite(item.y) ? item.y : null,
        rotationZDeg: Number(item.rotationDeg || 0),
        note: item.note || null,
        printOrientation: item.orientation || item.part.metadata?.printOrientation || 'as-designed',
      })),
    },
    warnings: [...(assembly.warnings || []), ...layout.warnings],
    parts: assembly.parts.map((part) => ({ id: part.id, name: part.name, group: part.group, color: part.color, bounds: part.bounds, metadata: part.metadata })),
  }, null, 2);
  const architectureInstructions = assembly.model === 'acordeon'
    ? [
      'Arquitectura propia MoldLab: Acordeón lateral modular PRO de bastidor abierto tipo escalera, con dos montantes, travesaños y bandejas articuladas por los laterales.',
      'No reproduce una torre radial: no incorpora mástil central, coronas circulares, cajones sectoriales ni pisos telescópicos.',
      `Perfil de bandejas: ${assembly.summary.trayProfile === 'trapezoidal' ? 'trapezoidal' : 'redondeada'}.`,
      `Patrón de bisagras: ${{ alternating: 'alternado izquierda/derecha', left: 'todas a la izquierda', right: 'todas a la derecha', pairs: 'por parejas' }[assembly.summary.swingPattern] || 'alternado izquierda/derecha'}.`,
      'Cada bandeja utiliza dos seguidores cautivos en pistas concéntricas, con brazo inferior reforzado para repartir el esfuerzo y limitar la torsión.',
      'La apertura se realiza en cascada desde la bandeja inferior; al cerrar, las bandejas regresan en orden inverso. Comprueba que el bastidor deja libre todo el recorrido lateral.',
      'Imprime por separado el bastidor/base, los cuatro brazos estabilizadores, sus collares de bloqueo, patas TPU, bandejas, tapas protectoras articuladas, pasadores y retenes de tapa, cierres frontales, placas frontales, separadores extraíbles, soportes del asa, asa abatible y eje transversal.',
      'Monta los dos montantes y travesaños sobre la base. Después instala cada bandeja y pasador, encaja sus placas frontales y monta los separadores en las ranuras de fondo.',
      'Los separadores se imprimen como piezas independientes y se pueden reorganizar o retirar. En configuración de cuadrícula, sus medias ranuras se entrecruzan para formar una rejilla desmontable.',
      'Cada tapa individual permanece unida a su bandeja mediante una bisagra de tres nudillos y un pasador horizontal con anillo de retención. En el borde opuesto incorpora un cierre frontal flexible que entra en un alojamiento de la pared. Para abrir, libera la pestaña frontal y levanta la tapa; esta permanece articulada durante el giro de la bandeja. No es hermética ni está diseñada para contener líquidos.',
      'Material recomendado para el cierre frontal flexible: PETG. Si se utiliza PLA o PLA+, prueba primero el encaje y no fuerces la lengüeta; ajusta la holgura según la calibración real de la impresora.',
      'Las placas de identificación se fijan con dos tetones de presión y se pueden sustituir. Las patas antideslizantes se recomiendan en TPU 95A y se insertan desde debajo de la base.',
      'La base ampliada recibe cuatro brazos diagonales desmontables. Cada brazo se sujeta mediante hombro inferior y collar partido superior y termina en un apoyo TPU. Instala y bloquea los cuatro brazos antes de desplegar bandejas. La huella de apoyo se calcula para rebasar la envolvente de apertura configurada; aun así, la estabilidad con carga debe comprobarse mediante prueba física de vuelco y carga antes de uso definitivo.',
    ]
    : [
      'MoldLab prepara la varilla central en horizontal sobre su cara plana para reducir su altura de impresión.',
    ];
  files['LEEME.txt'] = [
    'MoldLab · Kit de piezas plegables',
    'Formato propio: moldlab.foldable-project · versión 1',
    'Unidades geométricas: milímetros (mm).',
    '',
    'Cada archivo STL contiene una pieza independiente.',
    ...architectureInstructions,
    'Cada archivo placas/placa-NN.json indica la placa, coordenadas XY y giro Z de cada pieza.',
    'Las piezas que caben se asignan automáticamente a una placa numerada; las piezas realmente sobredimensionadas se incluyen en placas-extra.',
    'Comprueba orientación, soportes y resistencia de las bisagras en el laminador antes de fabricar el juego completo.',
    '',
    `Piezas: ${assembly.parts.length}`,
    `Placas necesarias: ${layout.plateCount}`,
    `Cama física: ${Number(bedWidthMm).toFixed(1)} × ${Number(bedDepthMm).toFixed(1)} mm`,
    `Zona segura de impresión: ${layout.bedWidthMm.toFixed(1)} × ${layout.bedDepthMm.toFixed(1)} mm (margen de seguridad de 8 mm por lado)`,
    `Distribución máxima por placa: ${layout.usedWidthMm.toFixed(1)} × ${layout.usedDepthMm.toFixed(1)} mm`,
    ...layout.warnings.map((warning) => `AVISO: ${warning}`),
    ...assembly.warnings.map((warning) => `AVISO: ${warning}`),
  ].join('\n');
  return { data: createStoredZip(files), files: Object.keys(files), warnings: [...(assembly.warnings || []), ...layout.warnings], layout };
}

export function createFoldableProjectJson(assembly) {
  if (!assembly?.options) throw new TypeError('No hay un diseño plegable para guardar.');
  return JSON.stringify(serialiseFoldableProject(assembly.options), null, 2);
}


/** Export the MoldLab Foldable assembly as a slicer-compatible 3MF project.
 * STL kit, preview and 3MF share one plate assignment and per-part bed rotation.
 * The Core 3MF writer places each already-grouped plate in the active safe bed area.
 */
function isCompleteActiveProfile(activeProfiles) {
  const machine = activeProfiles?.machine?.settings;
  const process = activeProfiles?.process?.settings;
  const filaments = Array.isArray(activeProfiles?.filaments) ? activeProfiles.filaments : [];
  return activeProfiles?.complete === true
    && machine && Object.keys(machine).length > 0
    && process && Object.keys(process).length > 0
    && filaments.length > 0
    && filaments.every((record) => record?.settings && Object.keys(record.settings).length > 0);
}

function firstProfileColour(activeProfiles, fallback = '#808080') {
  const raw = activeProfiles?.filaments?.[0]?.settings?.filament_colour;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : fallback;
}

export function createFoldable3MF(assembly, {
  bedWidthMm = assembly?.options?.bedWidthMm ?? 256,
  bedDepthMm = assembly?.options?.bedDepthMm ?? bedWidthMm,
  targetSlicer = assembly?.options?.targetSlicer || 'snapmaker',
  bedProfile = null,
  activeProfiles = bedProfile?.activeProfiles ?? null,
  requireCompleteProfiles = false,
} = {}) {
  if (!Array.isArray(assembly?.parts) || !assembly.parts.length) throw new TypeError('No hay piezas plegables para exportar a 3MF.');
  const width = Number(bedWidthMm), depth = Number(bedDepthMm);
  if (!Number.isFinite(width) || width < 100 || width > 400) throw new RangeError('El ancho de cama debe estar entre 100 y 400 mm.');
  if (!Number.isFinite(depth) || depth < 100 || depth > 400) throw new RangeError('La profundidad de cama debe estar entre 100 y 400 mm.');
  const slicer = ['snapmaker', 'orca', 'bambu', 'creality', 'auto'].includes(String(targetSlicer)) ? String(targetSlicer) : 'auto';
  if (requireCompleteProfiles && !isCompleteActiveProfile(activeProfiles)) {
    throw new Error('No se exportará un 3MF genérico sin parámetros de impresión. Carga perfiles completos de máquina, proceso y filamento.');
  }
  if (activeProfiles && !isCompleteActiveProfile(activeProfiles)) {
    throw new Error('Los perfiles cargados están incompletos. Comprueba máquina, proceso y filamentos antes de exportar.');
  }
  const rawBed = bedProfile?.polygon ? { ...bedProfile, slicer, activeProfiles } : {
    polygon: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, { x: 0, y: depth }],
    source: `MoldLab Foldable · ${slicer}`,
    slicer,
    printableHeight: Math.max(100, Number(assembly.dimensions?.totalHeightMm) + Number(assembly.options?.handleHeightMm || 0) + 20),
    nozzleDiameters: ['0.4'],
    activeProfiles,
  };
  const bed = rawBed;
  const layout = createFoldablePrintLayout(assembly, { bedWidthMm: width, bedDepthMm: depth, bedProfile: bed, targetSlicer: slicer });
  const safeBed = layout.safeBed;
  const unassigned = layout.placements.filter((item) => !item.fits);
  if (unassigned.length) {
    const item = unassigned[0];
    throw new RangeError(`La pieza «${item.part.name}» supera la zona imprimible segura (${safeBed.width.toFixed(1)} × ${safeBed.depth.toFixed(1)} mm).`);
  }
  const printableByIndex = new Map(layout.placements.map((item) => [item.partIndex, item.part]));
  const printableParts = assembly.parts.map((_, index) => printableByIndex.get(index));
  const exportItems = printableParts.map((part) => ({
    name: part.name,
    parts: [{ name: part.name, color: part.color, mesh: part.mesh, settings: { moldlab_part_id: part.id, moldlab_part_group: part.group, moldlab_print_rotation_z: String(part.metadata?.bedRotationDeg || 0) } }],
  }));
  const subgroups = layout.plates.map((plate) => plate.placements.map((item) => item.partIndex));
  const groups = [{
    name: String(assembly.options?.name || 'Diseño plegable MoldLab'),
    objects: exportItems,
    subgroups,
    subgroupNames: subgroups.map((_, index) => `Placa ${index + 1}`),
    placements: layout.placements.map((item) => ({
      xMm: item.x,
      yMm: item.y,
      rotationZDeg: item.rotationDeg,
      plateIndex: item.plateIndex,
    })),
  }];
  let projectSettingsOverride = null;
  if (activeProfiles) {
    const filamentColor = firstProfileColour(activeProfiles, assembly.parts[0]?.color || '#808080');
    projectSettingsOverride = buildSlicerProjectSettings({
      targetSlicer: slicer,
      channelCount: 1,
      channelColors: [filamentColor],
      bedProfile: { ...bed, activeProfiles },
    }, [filamentColor]);
  }
  const result = writeProfessionalProject3MF(groups, {
    title: String(assembly.options?.name || 'Diseño plegable MoldLab'),
    bed,
    targetSlicer: slicer,
    activeProfiles,
    projectSettingsOverride,
  });
  return { data: result.datos, bed: result.cama, plates: result.placas, layout, targetSlicer: slicer, profilesIncluded: Boolean(activeProfiles) };
}


/**
 * Native export path for the Compacto tower-core migration. It deliberately
 * uses its own project schema rather than serialiseFoldableProject(), whose
 * current editable workspace contract still describes Apilado.
 */
function createFoldableTowerCoreStlKit(assembly, {
  architecture = assembly?.model,
  bedWidthMm = 256,
  bedDepthMm = bedWidthMm,
  bedProfile = null,
  targetSlicer = 'snapmaker',
  gapMm = 10,
} = {}) {
  if (assembly?.schema !== 'moldlab.foldable-tower-assembly' || assembly.model !== architecture
      || !['compacto', 'antena'].includes(architecture)
      || !Array.isArray(assembly.parts) || !assembly.parts.length) {
    throw new TypeError(`La exportación ${architecture === 'antena' ? 'Antena' : 'Compacto'} necesita una torre nativa de MoldLab.`);
  }
  const modelLabel = architecture === 'antena' ? 'Antena' : 'Compacto';
  const width = Number(bedWidthMm), depth = Number(bedDepthMm);
  if (!Number.isFinite(width) || width < 100 || width > 400) throw new RangeError('El ancho de cama debe estar entre 100 y 400 mm.');
  if (!Number.isFinite(depth) || depth < 100 || depth > 400) throw new RangeError('La profundidad de cama debe estar entre 100 y 400 mm.');
  const slicer = ['snapmaker', 'orca', 'bambu', 'creality', 'auto'].includes(String(targetSlicer)) ? String(targetSlicer) : 'auto';
  const rawBed = bedProfile?.polygon ? { ...bedProfile, slicer } : {
    polygon: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, { x: 0, y: depth }],
    source: `MoldLab ${modelLabel} · ${slicer}`,
    slicer,
    printableHeight: Math.max(100, Number(assembly.dimensions?.totalClosedHeightMm || 100) + 20),
    nozzleDiameters: ['0.4'],
  };
  const bed = normalizarPerfilCama(rawBed);
  const layout = layoutFoldablePartsForPrint(assembly, bed.safe.width, Number(gapMm), bed.safe.depth);
  const files = {};
  const usedNames = new Set();
  const fileByPartIndex = new Map();
  for (const item of layout.placements) {
    inspectFoldableMesh(item.mesh);
    const base = safeFile(item.part.name);
    let fileName = base, suffix = 2;
    while (usedNames.has(fileName)) fileName = `${base}-${suffix++}`;
    usedNames.add(fileName);
    const path = item.fits ? `piezas/${fileName}.stl` : `piezas-fuera-de-cama/${fileName}.stl`;
    files[path] = meshToBinaryStl(item.mesh, `MoldLab ${modelLabel} · ${item.part.name}`);
    fileByPartIndex.set(item.partIndex, path);
  }
  for (const plate of layout.plates) {
    files[`placas/placa-${String(plate.index + 1).padStart(2, '0')}.json`] = JSON.stringify({
      format: `MoldLab ${modelLabel} tower-core print plate`,
      formatVersion: 1,
      architecture,
      units: 'mm',
      plateIndex: plate.index,
      name: plate.name,
      bed: {
        physicalWidthMm: width, physicalDepthMm: depth,
        safeWidthMm: layout.bedWidthMm, safeDepthMm: layout.bedDepthMm,
        safeOriginMm: { x: bed.safe.minX, y: bed.safe.minY },
        safetyMarginMm: 8, gapMm: layout.gapMm,
      },
      parts: plate.placements.map((item) => ({
        partId: item.part.id,
        name: item.part.name,
        file: fileByPartIndex.get(item.partIndex),
        xMm: item.x, yMm: item.y, rotationZDeg: item.rotationDeg,
        orientation: item.orientation,
        boundsMm: { width: item.part.bounds.width, depth: item.part.bounds.depth, height: item.part.bounds.height },
      })),
    }, null, 2);
  }
  const project = {
    schema: `moldlab.foldable-${architecture}-tower-project`,
    schemaVersion: 1,
    engine: 'MoldLab Core',
    architecture,
    units: 'mm',
    generatedBy: 'MoldLab Core',
    migrationScope: assembly.summary?.migrationScope || 'native-telescopic-tower-core',
    options: assembly.options,
    dimensions: assembly.dimensions,
    summary: assembly.summary,
    parts: assembly.parts.map((part) => ({ id: part.id, name: part.name, group: part.group, color: part.color, bounds: part.bounds, metadata: part.metadata })),
    layout: {
      bedWidthMm: width, bedDepthMm: depth,
      safeBedOriginMm: { x: bed.safe.minX, y: bed.safe.minY },
      safeBedWidthMm: layout.bedWidthMm, safeBedDepthMm: layout.bedDepthMm,
      usedWidthMm: layout.usedWidthMm, usedDepthMm: layout.usedDepthMm,
      plateCount: layout.plateCount,
      plates: layout.plates.map((plate) => ({ index: plate.index, name: plate.name, partIds: plate.placements.map((item) => item.part.id) })),
      placements: layout.placements.map((item) => ({
        partId: item.part.id, fits: Boolean(item.fits), oversize: Boolean(item.oversize),
        plateIndex: Number.isInteger(item.plateIndex) ? item.plateIndex : null,
        xMm: Number.isFinite(item.x) ? item.x : null, yMm: Number.isFinite(item.y) ? item.y : null,
        rotationZDeg: Number(item.rotationDeg || 0), note: item.note || null,
        printOrientation: item.orientation || item.part.metadata?.printOrientation || 'as-designed',
      })),
    },
    warnings: layout.warnings,
  };
  files[`proyecto/moldlab-${architecture}-tower.json`] = JSON.stringify(project, null, 2);
  files['LEEME.txt'] = [
    `MoldLab · ${modelLabel} · núcleo telescópico`,
    architecture === 'antena'
      ? 'Kit de fabricación Antena: tubo fijo exterior y tubos interiores telescópicos con cabezales hexagonales.'
      : 'Kit de fabricación del núcleo telescópico Compacto. No incluye cajones, pétalos ni coronas.',
    'Motor geométrico: MoldLab Core. Unidades: milímetros.',
    '',
    `Piezas exportadas: ${assembly.parts.length}`,
    `Placas necesarias: ${layout.plateCount}`,
    `Cama física: ${width.toFixed(1)} × ${depth.toFixed(1)} mm`,
    `Zona segura: ${layout.bedWidthMm.toFixed(1)} × ${layout.bedDepthMm.toFixed(1)} mm; margen 8 mm por lado.`,
    `Distribución: ${layout.usedWidthMm.toFixed(1)} × ${layout.usedDepthMm.toFixed(1)} mm`,
    '',
    'Incluye únicamente las piezas que aparecen en este ensamblaje del núcleo telescópico.',
    `Revisa los manifiestos de placa: la exportación conserva cada pieza individual del ensamblaje ${modelLabel}.`,
    'Este paquete contiene STL y manifiestos de placa; no contiene un 3MF con perfiles de laminador.',
    ...layout.warnings.map((warning) => `AVISO: ${warning}`),
  ].join('\n');
  return { data: createStoredZip(files), files: Object.keys(files), warnings: layout.warnings, layout, project };
}

export function createFoldableCompactTowerStlKit(assembly, options = {}) {
  return createFoldableTowerCoreStlKit(assembly, { ...options, architecture: 'compacto' });
}

export function createFoldableAntennaTowerStlKit(assembly, options = {}) {
  return createFoldableTowerCoreStlKit(assembly, { ...options, architecture: 'antena' });
}

/**
 * Tower-core 3MF export requires active machine, process and filament profiles.
 * The same guarded pathway serves the independently generated Compacto/Antena cores.
 */
function createFoldableTowerCore3MF(assembly, {
  architecture = assembly?.model,
  bedWidthMm = 256,
  bedDepthMm = bedWidthMm,
  targetSlicer = 'snapmaker',
  bedProfile = null,
  activeProfiles = bedProfile?.activeProfiles ?? null,
} = {}) {
  if (assembly?.schema !== 'moldlab.foldable-tower-assembly' || assembly.model !== architecture
      || !['compacto', 'antena'].includes(architecture)) {
    throw new TypeError(`La exportación ${architecture === 'antena' ? 'Antena' : 'Compacto'} necesita una torre nativa de MoldLab.`);
  }
  const modelLabel = architecture === 'antena' ? 'Antena' : 'Compacto';
  if (!isCompleteActiveProfile(activeProfiles)) {
    throw new Error(`${modelLabel} no se exportará a 3MF sin perfiles completos de máquina, proceso y filamento.`);
  }
  const width = Number(bedWidthMm), depth = Number(bedDepthMm);
  const profile = bedProfile?.polygon ? { ...bedProfile, activeProfiles } : {
    polygon: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, { x: 0, y: depth }],
    source: `MoldLab ${modelLabel} · ${targetSlicer}`,
    slicer: targetSlicer,
    printableHeight: Math.max(100, Number(assembly.dimensions?.totalClosedHeightMm || 100) + 20),
    nozzleDiameters: ['0.4'],
    activeProfiles,
  };
  const exportAssembly = {
    ...assembly,
    options: { ...assembly.options, name: `${modelLabel} · núcleo telescópico`, bedWidthMm: width, bedDepthMm: depth, targetSlicer },
    dimensions: { ...assembly.dimensions, totalHeightMm: assembly.dimensions?.totalClosedHeightMm || 100 },
  };
  return createFoldable3MF(exportAssembly, {
    bedWidthMm: width, bedDepthMm: depth, targetSlicer,
    bedProfile: profile, activeProfiles, requireCompleteProfiles: true,
  });
}


export function createFoldableCompactTower3MF(assembly, options = {}) {
  return createFoldableTowerCore3MF(assembly, { ...options, architecture: 'compacto' });
}

export function createFoldableAntennaTower3MF(assembly, options = {}) {
  return createFoldableTowerCore3MF(assembly, { ...options, architecture: 'antena' });
}
