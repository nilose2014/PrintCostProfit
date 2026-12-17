import { exportBinaryStlBrowser, slicerPlateVirtualOrigin } from './browser-3mf.mjs';
import { createStoredZip } from './stored-zip.mjs';

const PRODUCTION_NS = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
const BAMBU_APP = 'BambuStudio-02.06.00.51';
const PRESET_ENVELOPE = new Set(['name','type','from','inherits','version','setting_id','setting_version','updated_time','is_custom_defined','compatible_printers','compatible_printers_condition','compatible_prints','compatible_prints_condition','include','instantiation','description','vendor','user_id','base_id','renamed_from','aliases','force_update','filament_id','filament_settings_id','printer_extruder_id','print_extruder_id','master_extruder_id','is_project_embedded','filament_colour','default_filament_colour','filament_color','default_filament_color','filament_colour_rgba','filament_color_rgba']);

const encoder = new TextEncoder();
const xml = (value) => String(value ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));


function firstProfileValue(value) {
  if (Array.isArray(value)) return value.find((item) => item !== undefined && item !== null && String(item).trim() !== '');
  return value;
}
function hexColor(value) {
  const numericRgb = Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every((item) => Number.isFinite(Number(item)));
  const candidate = numericRgb ? value : firstProfileValue(value);
  if (Array.isArray(candidate) && candidate.length >= 3 && candidate.slice(0, 3).every((item) => Number.isFinite(Number(item)))) {
    const channels = candidate.slice(0, 3).map(Number);
    const scale = channels.every((item) => item >= 0 && item <= 1) ? 255 : 1;
    return `#${channels.map((item) => Math.max(0, Math.min(255, Math.round(item * scale))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }
  const text = String(candidate ?? '').trim();
  const match = text.match(/^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  if (match) return `#${match[1].toUpperCase()}`;
  const rgb = text.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i);
  if (rgb) return `#${rgb.slice(1, 4).map((item) => Math.max(0, Math.min(255, Number(item))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  return null;
}
function slicerFilamentColor(record) {
  const settings = record?.settings || record || {};
  // The desktop profile resolver already normalises each selected preset colour
  // onto record.color. Prefer that value: it is the exact colour exposed in the
  // active-profile picker and avoids reparsing vendor-specific raw settings.
  const fields = [
    record?.color, record?.filamentColor, record?.colorHex,
    settings.default_filament_colour, settings.filament_colour,
    settings.default_filament_color, settings.filament_color,
    settings.filament_colour_rgba, settings.filament_color_rgba,
    settings.default_color, settings.default_colour, settings.color, settings.colour,
  ];
  for (const value of fields) {
    const color = hexColor(value);
    if (color) return color;
  }
  return null;
}
function partColor(part) {
  return hexColor(part?.color) || '#A0A0A0';
}
function colorDistance(a, b) {
  const aa = [1, 3, 5].map((offset) => parseInt(a.slice(offset, offset + 2), 16));
  const bb = [1, 3, 5].map((offset) => parseInt(b.slice(offset, offset + 2), 16));
  return aa.reduce((sum, value, index) => sum + (value - bb[index]) ** 2, 0);
}
function mapColorsToFilaments(colors, records) {
  if (colors.length > 8) throw new RangeError('El proyecto supera los ocho canales de filamento admitidos.');
  // Only real, selected slicer presets are eligible. Colour metadata is
  // optional: a colourless but printable preset remains a valid choice.
  const slots = records.map((record, index) => ({ index, record, color: slicerFilamentColor(record) }))
    .filter((slot) => recordIsUsable(slot.record));
  if (!slots.length) throw new Error('Selecciona al menos un perfil de filamento real y utilizable en el laminador.');
  const missingColorPenalty = 195076;
  const score = (color, slot) => slot.color
    ? colorDistance(color, slot.color)
    : missingColorPenalty + slot.index / 100000;

  // When the user has enough real profiles, keep a one-to-one assignment.
  // If fewer real profiles are selected than the model's colours, reuse the
  // closest selected real preset. This does not invent a filament or colour;
  // it simply assigns multiple model colour groups to the same physical profile.
  if (slots.length < colors.length) {
    return colors.map((color) => slots.reduce((best, slot) => !best || score(color, slot) < score(color, best) ? slot : best, null));
  }
  let best = null;
  const visit = (channel, used, chosen, cost) => {
    if (channel === colors.length) {
      if (!best || cost < best.cost) best = { cost, chosen: chosen.slice() };
      return;
    }
    for (const slot of slots) {
      if (used.has(slot.index)) continue;
      const nextCost = cost + score(colors[channel], slot);
      if (best && nextCost >= best.cost) continue;
      used.add(slot.index); chosen.push(slot); visit(channel + 1, used, chosen, nextCost); chosen.pop(); used.delete(slot.index);
    }
  };
  visit(0, new Set(), [], 0);
  if (!best) throw new Error('No se pudo resolver una asignación de colores a los perfiles reales seleccionados.');
  return best.chosen;
}
function firstPositiveProfileValue(...values) {
  for (const raw of values) {
    const candidates = Array.isArray(raw) ? raw : [raw];
    for (const candidate of candidates) {
      const number = Number(candidate);
      if (candidate !== undefined && candidate !== null && String(candidate).trim() !== ''
        && Number.isFinite(number) && number > 0) return number;
    }
  }
  return 0;
}
function recordIsUsable(record) {
  const settings = record?.settings;
  if (!settings || typeof settings !== 'object') return false;
  const type = String(firstProfileValue(settings.filament_type) || '').trim();
  // Keep the same fallback semantics as desktop/electron/orca-bed-profile.cjs:
  // slicers may report a zero/empty normal-layer temperature while the
  // initial-layer value contains the valid printing temperature.
  const nozzle = firstPositiveProfileValue(settings.nozzle_temperature, settings.nozzle_temperature_initial_layer);
  const bed = firstPositiveProfileValue(settings.bed_temperature, settings.bed_temperature_initial_layer, settings.textured_plate_temp);
  return Boolean(type && nozzle > 0 && bed > 0);
}
function stripPresetEnvelope(settings = {}) {
  return Object.fromEntries(Object.entries(settings).filter(([key, value]) =>
    !PRESET_ENVELOPE.has(key) && value !== undefined && value !== null));
}
function profileSettingsForProject(activeProfiles, filamentRecords, filamentColors, targetSlicer) {
  const machine = activeProfiles.machine, process = activeProfiles.process;
  const output = {
    ...stripPresetEnvelope(machine.settings),
    ...stripPresetEnvelope(process.settings),
  };
  const keys = new Set(filamentRecords.flatMap((record) => Object.keys(record.settings || {})));
  for (const key of keys) {
    if (PRESET_ENVELOPE.has(key) || ['filament_multi_colour','filament_colour_type'].includes(key)) continue;
    const values = filamentRecords.map((record) => firstProfileValue(record.settings?.[key]));
    if (values.every((value) => value !== undefined && value !== null)) output[key] = values;
  }
  output.filament_colour = filamentColors;
  output.default_filament_colour = filamentColors;
  output.filament_multi_colour = filamentColors;
  output.filament_colour_type = filamentColors.map(() => '0');
  output.filament_settings_id = filamentRecords.map((record) => record.name);
  output.filament_self_index = filamentRecords.map((_, index) => String(index + 1));
  output.printer_settings_id = machine.name;
  output.print_settings_id = process.name;
  output.default_print_profile = process.name;
  output.default_filament_profile = filamentRecords[0]?.name || '';
  const machineSettings = machine.settings || {};
  const declared = firstProfileValue(machineSettings.printer_extruder_id ?? machineSettings.print_extruder_id ?? machineSettings.extruder_id);
  const ids = Array.isArray(declared) ? declared.map(String).filter(Boolean) : [];
  const count = Number(firstProfileValue(machineSettings.extruder_count));
  const identity = String(machineSettings.printer_model || machine.name || '');
  const singleNozzle = /bambu\s+lab\s+(?:a1(?:\s*mini)?|p1p|p1s|x1c|x1e)\b/i.test(identity)
    || String(firstProfileValue(machineSettings.single_extruder_multi_material) ?? '') === '1'
    || count === 1 || ids.length === 1 || (!count && !ids.length && targetSlicer === 'bambu');
  const physicalCount = singleNozzle ? 1 : Math.max(1, count || ids.length || 1);
  const physicalIds = ids.length ? ids : Array.from({ length: physicalCount }, (_, index) => String(index + 1));
  output.filament_map = filamentRecords.map((_, index) => physicalIds[Math.min(index, physicalIds.length - 1)] || '1');
  output.filament_volume_map = filamentRecords.map((record) => String(firstProfileValue(record.settings?.filament_volume_map) ?? '0'));
  if (singleNozzle) output.filament_nozzle_map = filamentRecords.map(() => '0');
  const filamentIds = filamentRecords.map((record) => firstProfileValue(record.settings?.filament_id));
  if (filamentIds.every((value) => value !== undefined && value !== null && String(value).trim())) output.filament_ids = filamentIds.map(String);
  return output;
}
function uuid(index) {
  const tail = String(index).padStart(12, '0').slice(-12);
  return `57200000-0000-4000-8000-${tail}`;
}
function printableLayout(parts, bedProfile) {
  const safe = bedProfile?.safe || {};
  const minX = Number.isFinite(Number(safe.minX)) ? Number(safe.minX) : 8;
  const minY = Number.isFinite(Number(safe.minY)) ? Number(safe.minY) : 8;
  const maxX = Number.isFinite(Number(safe.maxX)) ? Number(safe.maxX) : Number(bedProfile.width || 256) - 8;
  const maxY = Number.isFinite(Number(safe.maxY)) ? Number(safe.maxY) : Number(bedProfile.depth || 256) - 8;
  const gap = 6;
  const bedWidth = Number(bedProfile.width || maxX - minX || 256);
  const bedDepth = Number(bedProfile.depth || maxY - minY || 256);
  let plateIndex = 1, x = minX, y = minY, rowDepth = 0;
  const layout = [];
  for (const part of parts) {
    const mesh = part.solid.getMesh();
    try {
      const vertices = [], bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      for (let index = 0; index < mesh.numVert; index += 1) {
        const point = mesh.position(index);
        for (let axis = 0; axis < 3; axis += 1) { bounds.min[axis] = Math.min(bounds.min[axis], point[axis]); bounds.max[axis] = Math.max(bounds.max[axis], point[axis]); }
        vertices.push(point);
      }
      const width = bounds.max[0] - bounds.min[0], depth = bounds.max[1] - bounds.min[1];
      if (width > maxX - minX || depth > maxY - minY) throw new RangeError(`La pieza ${part.name} no cabe individualmente en la zona imprimible de la cama activa.`);
      let nextX = x, nextY = y, nextRowDepth = rowDepth;
      if (nextX + width > maxX + 1e-6) { nextX = minX; nextY += nextRowDepth + gap; nextRowDepth = 0; }
      if (nextY + depth > maxY + 1e-6) {
        // Independent Mold Studio components (for example box body and lid)
        // may be printed on separate plates in one native 3MF project.
        plateIndex += 1; nextX = minX; nextY = minY; nextRowDepth = 0;
      }
      if (nextX + width > maxX + 1e-6 || nextY + depth > maxY + 1e-6) {
        throw new RangeError(`La pieza ${part.name} no cabe individualmente en la zona imprimible de la cama activa.`);
      }
      const translation = [nextX - bounds.min[0], nextY - bounds.min[1], -bounds.min[2]];
      layout.push({ part, vertices, triangles: Array.from(mesh.triVerts), bounds, translation, plateIndex, plateName: `MoldLab · ${String(part.name || `Pieza ${layout.length + 1}`)}` });
      x = nextX + width + gap; y = nextY; rowDepth = Math.max(nextRowDepth, depth);
    } finally { try { mesh.delete(); } catch {} }
  }
  const plateCount = Math.max(1, ...layout.map((entry) => entry.plateIndex));
  for (const entry of layout) {
    const [gridX, gridY] = slicerPlateVirtualOrigin(entry.plateIndex, plateCount, bedWidth, bedDepth, bedProfile?.slicer || 'bambu');
    entry.translation[0] += gridX;
    entry.translation[1] += gridY;
  }
  return layout;
}
function nativeBambuPackage(project, bedProfile, targetSlicer) {
  const active = bedProfile?.activeProfiles;
  if (!bedProfile?.ok || !active?.complete || !active.machine?.settings || !active.process?.settings) {
    throw new Error('No hay perfiles completos del laminador. Comprueba primero la máquina, el proceso y los filamentos reales.');
  }
  const sourceColors = [...new Set(project.parts.map(partColor))];
  const slots = mapColorsToFilaments(sourceColors, active.filaments || []);
  const mappedColors = slots.map((slot, index) => slot.color || sourceColors[index]);
  const slotForSourceColor = new Map(sourceColors.map((color, index) => [color, index + 1]));
  const layout = printableLayout(project.parts, bedProfile);
  const partResources = [], rootObjects = [], buildItems = [], modelSettings = [], assemble = [];
  const plateInstances = new Map();
  const partIdFor = (index) => index + 1;
  const objectIdFor = (index) => project.parts.length + index + 1;
  for (let index = 0; index < layout.length; index += 1) {
    const entry = layout[index], part = entry.part, partId = partIdFor(index), objectId = objectIdFor(index);
    const verticesXml = entry.vertices.map((point) => `<vertex x="${point[0].toFixed(5)}" y="${point[1].toFixed(5)}" z="${point[2].toFixed(5)}"/>`).join('');
    const trianglesXml = [];
    for (let face = 0; face < entry.triangles.length; face += 3) trianglesXml.push(`<triangle v1="${entry.triangles[face]}" v2="${entry.triangles[face + 1]}" v3="${entry.triangles[face + 2]}"/>`);
    partResources.push(`<object id="${partId}" type="model" name="${xml(part.name)}"><mesh><vertices>${verticesXml}</vertices><triangles>${trianglesXml.join('')}</triangles></mesh></object>`);
    rootObjects.push(`<object id="${objectId}" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="${partId}"/></components></object>`);
    const filament = slotForSourceColor.get(partColor(part));
    const transform = `1 0 0 0 1 0 0 0 1 ${entry.translation.map((value) => Number(value.toFixed(4))).join(' ')}`;
    buildItems.push(`<item objectid="${objectId}" p:UUID="${uuid(index + 1)}" transform="${transform}" printable="1"/>`);
    modelSettings.push(`<object id="${objectId}"><metadata key="name" value="${xml(part.name)}"/><metadata key="extruder" value="${filament}"/><part id="${partId}" subtype="normal_part"><metadata key="name" value="${xml(part.name)}"/><metadata key="extruder" value="${filament}"/></part></object>`);
    if (!plateInstances.has(entry.plateIndex)) plateInstances.set(entry.plateIndex, { name: entry.plateName, items: [] });
    plateInstances.get(entry.plateIndex).items.push(`<model_instance><metadata key="object_id" value="${objectId}"/><metadata key="instance_id" value="0"/></model_instance>`);
    assemble.push(`<assemble_item object_id="${objectId}" instance_id="0" transform="${transform}" offset="0 0 0"/>`);
  }
  const modelPart = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${partResources.join('')}</resources></model>`;
  const rootModel = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"><metadata name="Application">${BAMBU_APP}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">${xml(project.name)}</metadata><metadata name="Designer">Print Cost &amp; Profit · MoldLab</metadata><resources>${rootObjects.join('')}</resources><build>${buildItems.join('')}</build></model>`;
  const projectSettings = profileSettingsForProject(active, slots.map((slot) => slot.record), mappedColors, targetSlicer);
  const plateBlocks = [...plateInstances.entries()].sort(([a], [b]) => a - b).map(([index, plate]) => `<plate><metadata key="plater_id" value="${index}"/><metadata key="plater_name" value="${xml(plate.name)}"/><metadata key="locked" value="false"/>${plate.items.join('')}</plate>`).join('');
  const modelSettingsXml = `<?xml version="1.0" encoding="UTF-8"?><config>${modelSettings.join('')}${plateBlocks}<assemble>${assemble.join('')}</assemble></config>`;
  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/xml"/><Default Extension="json" ContentType="application/json"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': rootModel,
    '3D/_rels/3dmodel.model.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/Objects/object_1.model" Id="rel-2" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/Objects/object_1.model': modelPart,
    'Metadata/model_settings.config': modelSettingsXml,
    'Metadata/project_settings.config': JSON.stringify(projectSettings, null, 4),
    'Metadata/slice_info.config': '<?xml version="1.0" encoding="UTF-8"?><config><header><header_item key="X-BBL-Client-Type" value="slicer"/><header_item key="X-BBL-Client-Version" value="02.06.00.51"/></header></config>',
    'Metadata/pcp_active_slicer_profiles.json': JSON.stringify({ schema: 'pcp-mold-studio-slicer-export-1.1', slicer: targetSlicer, complete: true, selected: active.selected, plateCount: Math.max(1, ...layout.map((entry) => entry.plateIndex)), mapping: sourceColors.map((sourceColor, index) => ({ sourceColor, filamentIndex: index + 1, filamentName: slots[index].record.name, filamentColor: slots[index].color || null, profileColorAvailable: Boolean(slots[index].color), reusesRealProfile: slots.filter((slot) => slot.index === slots[index].index).length > 1 })) }, null, 2),
  };
  return createStoredZip(files);
}

function validateProject(project) {
  if (project?.schema !== 'pcp-moldlab-workspace-project-2.3.0' || !Array.isArray(project.parts) || !project.parts.length) {
    throw new TypeError('A generated Mold Studio project is required for export.');
  }
  for (const part of project.parts) {
    if (!part.solid || part.solid.status() !== 'NoError' || part.solid.isEmpty()) throw new Error(`Part ${part.id} is not a valid Manifold solid.`);
  }
}

/** Write a standard Core 3MF package with base materials and one build item per part. */
export function exportMoldStudio3mf230(project) {
  validateProject(project);
  const colors = [...new Set(project.parts.map((part) => /^#[0-9A-F]{6}$/i.test(part.color) ? part.color.toUpperCase() : '#A0A0A0'))];
  const colorIndex = new Map(colors.map((color, index) => [color, index]));
  const objects = [], items = [];
  project.parts.forEach((part, index) => {
    const mesh = part.solid.getMesh();
    try {
      const vertices = [];
      for (let vertex = 0; vertex < mesh.numVert; vertex += 1) {
        const p = mesh.position(vertex);
        if (p.some((value) => !Number.isFinite(value))) throw new Error(`Part ${part.id} contains a non-finite vertex.`);
        vertices.push(`<vertex x="${p[0].toFixed(5)}" y="${p[1].toFixed(5)}" z="${p[2].toFixed(5)}"/>`);
      }
      const triangles = [];
      const material = colorIndex.get(String(part.color || '#A0A0A0').toUpperCase()) ?? 0;
      for (let face = 0; face < mesh.triVerts.length; face += 3) {
        triangles.push(`<triangle v1="${mesh.triVerts[face]}" v2="${mesh.triVerts[face + 1]}" v3="${mesh.triVerts[face + 2]}" pid="1" p1="${material}"/>`);
      }
      const id = index + 2;
      objects.push(`<object id="${id}" type="model" name="${xml(part.name)}"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`);
      items.push(`<item objectid="${id}"/>`);
    } finally {
      try { mesh.delete(); } catch { /* best effort for Manifold wrapper versions without explicit Mesh ownership */ }
    }
  });
  const materials = colors.map((color) => `<base name="${color}" displaycolor="${color}"/>`).join('');
  const model = `<?xml version="1.0" encoding="UTF-8"?><model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" unit="millimeter" xml:lang="es-ES"><metadata name="Title">${xml(project.name)}</metadata><metadata name="Application">Print Cost &amp; Profit · MoldLab Core</metadata><resources><basematerials id="1">${materials}</basematerials>${objects.join('')}</resources><build>${items.join('')}</build></model>`;
  return createStoredZip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': model,
  });
}

export function exportMoldStudioNativeSlicer3mf230(project, options = {}) {
  validateProject(project);
  const targetSlicer = String(options.targetSlicer || 'bambu').toLowerCase();
  if (!['snapmaker', 'bambu', 'orca'].includes(targetSlicer)) throw new TypeError('El proyecto nativo MoldLab solo admite Snapmaker Orca, Bambu Studio u OrcaSlicer.');
  return nativeBambuPackage(project, options.bedProfile, targetSlicer);
}

export function exportMoldStudioStlKit230(project) {
  validateProject(project);
  const files = {};
  project.parts.forEach((part) => {
    const safe = String(part.id).replace(/[^a-z0-9_-]/gi, '_');
    files[`STL/${safe}.stl`] = exportBinaryStlBrowser(part.solid, `MoldLab ${project.name} · ${part.name}`);
  });
  files['project.json'] = JSON.stringify({
    schema: project.schema, version: project.version, name: project.name, kind: project.kind,
    settings: project.settings, dimensions: project.dimensions, analysis: project.analysis,
    warnings: project.warnings, summary: project.summary, reports: project.reports,
  }, null, 2);
  return createStoredZip(files);
}
