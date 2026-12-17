/**
 * PCP professional 3MF writer owned by MoldLab Core.
 *
 * This module serialises indexed manufacturing meshes into standard 3MF core
 * resources plus slicer project metadata. It has no dependency on the legacy
 * thermoforming source tree or any remote web runtime.
 */
import { sanitizeThermoformMeshPayload } from '../validation/thermoform-mesh-audit.mjs';
import { createStoredZip } from './stored-zip.mjs';

const encoder = new TextEncoder();
const XML_DECL = '<?xml version="1.0" encoding="UTF-8"?>\n';
const MODEL_NS = 'http://schemas.microsoft.com/3dmanufacturing/core/2015/02';
const REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const MODEL_REL = 'http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel';
const SAFE_MARGIN_MM = 8;
const OBJECT_GAP_MM = 10;
const LAYER_REFERENCE_MM = 0.2;
const APP_MARKER = 'BambuStudio-01.07.04.52';

const xml = (value) => String(value ?? '').replace(/[<>&"']/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[char]);
const fmt = (value) => { const rounded = Math.round(Number(value) * 1e4) / 1e4; return Object.is(rounded, -0) ? '0' : String(rounded); };
const fmtTransform = (value) => Object.is(Number(value), -0) ? '0' : String(Number(value));
const cleanHex = (value) => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toUpperCase() : '#808080';

function destinationSlicer(target = 'auto', profile = '') {
  const normalize = (value) => String(value || '').toLowerCase().replace(/[\s_-]+/g, '');
  const candidate = normalize(target) === 'auto' ? normalize(profile) : normalize(target);
  if (['bambu', 'bambustudio', 'bbl'].includes(candidate)) return 'bambu';
  if (['creality', 'crealityprint'].includes(candidate)) return 'creality';
  if (['snapmaker', 'snapmakerorca'].includes(candidate)) return 'snapmaker';
  if (['orca', 'orcaslicer'].includes(candidate)) return 'orca';
  return 'auto';
}

function profileValue(settings, key) {
  const value = settings?.[key];
  if (value == null || value === '') return undefined;
  return value;
}

function projectSettings(colours, { multiPlate = false, targetSlicer = 'auto', profileSlicer = '', activeProfiles = null } = {}) {
  const palette = [...new Set((Array.isArray(colours) ? colours : []).map(cleanHex))];
  const finalPalette = palette.length ? palette : ['#FFFFFF'];
  const slicer = destinationSlicer(targetSlicer, profileSlicer);
  if (!multiPlate || slicer !== 'bambu' || activeProfiles?.complete !== true) {
    // Sin perfiles instalados y seleccionados no se inventan una máquina, un
    // proceso ni un material. El laminador resolverá esos datos al abrir el 3MF.
    return JSON.stringify({ filament_colour: finalPalette }, null, 4);
  }

  const machine = activeProfiles.machine?.settings ?? {};
  const process = activeProfiles.process?.settings ?? {};
  const filaments = Array.isArray(activeProfiles.filaments) ? activeProfiles.filaments : [];
  if (!Object.keys(machine).length || !Object.keys(process).length || filaments.length < finalPalette.length
      || filaments.some((record) => !record?.settings || !Object.keys(record.settings).length)) {
    return JSON.stringify({ filament_colour: finalPalette }, null, 4);
  }

  const result = {};
  const copySettings = (source) => {
    for (const [key, value] of Object.entries(source)) {
      if (['name', 'type', 'from', 'inherits', 'setting_id', 'version', 'compatible_printers', 'description', 'include', 'instantiation'].includes(key)) continue;
      if (value == null || typeof value === 'function') continue;
      result[key] = value;
    }
  };
  copySettings(machine);
  copySettings(process);
  const filamentKeys = new Set(filaments.flatMap((record) => Object.keys(record.settings)));
  for (const key of filamentKeys) {
    const values = filaments.map((record) => profileValue(record.settings, key));
    if (values.some((value) => value !== undefined)) result[key] = values.map((value) => value ?? values.find((entry) => entry !== undefined));
  }
  const machineName = activeProfiles.machine?.name || machine.name;
  const processName = activeProfiles.process?.name || process.name;
  if (machineName) result.printer_settings_id = machineName;
  if (processName) {
    result.print_settings_id = processName;
    result.default_print_profile = processName;
  }
  result.filament_colour = finalPalette;
  result.filament_multi_colour = finalPalette;
  result.filament_settings_id = filaments.map((record) => record.name || record.settings?.name || '');
  result.filament_ids = filaments.map((record) => record.settings?.filament_id ?? '');
  result.filament_vendor = filaments.map((record) => record.settings?.filament_vendor ?? '');
  result.filament_type = filaments.map((record) => record.settings?.filament_type ?? '');
  result.filament_self_index = finalPalette.map((_, index) => String(index + 1));
  result.filament_map = finalPalette.map(() => '1');
  return JSON.stringify(result, null, 4);
}

function pointInside(x, y, polygon) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index], b = polygon[previous];
    const cross = (x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x);
    const dot = (x - a.x) * (x - b.x) + (y - a.y) * (y - b.y);
    if (Math.abs(cross) < 1e-7 && dot <= 1e-7) return true;
    if ((a.y > y) !== (b.y > y)) {
      const crossingX = ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
      if (x < crossingX) inside = !inside;
    }
  }
  return inside;
}

function polygonCentroid(polygon, bounds) {
  let area2 = 0, cx = 0, cy = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    const cross = a.x * b.y - b.x * a.y;
    area2 += cross; cx += (a.x + b.x) * cross; cy += (a.y + b.y) * cross;
  }
  return Math.abs(area2) > 1e-8 ? [cx / (3 * area2), cy / (3 * area2)] : [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
}

function rectangleIsInside(cx, cy, halfWidth, halfDepth, polygon) {
  const corners = [[cx - halfWidth, cy - halfDepth], [cx + halfWidth, cy - halfDepth], [cx + halfWidth, cy + halfDepth], [cx - halfWidth, cy + halfDepth]];
  for (let edge = 0; edge < corners.length; edge += 1) {
    const start = corners[edge], end = corners[(edge + 1) % corners.length];
    const segments = Math.max(1, Math.ceil(Math.hypot(end[0] - start[0], end[1] - start[1]) / 4));
    for (let step = 0; step <= segments; step += 1) {
      const t = step / segments;
      if (!pointInside(start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t, polygon)) return false;
    }
  }
  return true;
}

function largestSafeRectangle(polygon, bounds) {
  const minX = bounds.minX + SAFE_MARGIN_MM, maxX = bounds.maxX - SAFE_MARGIN_MM;
  const minY = bounds.minY + SAFE_MARGIN_MM, maxY = bounds.maxY - SAFE_MARGIN_MM;
  if (maxX - minX < 20 || maxY - minY < 20) throw new RangeError('The active slicer bed is too small after applying the safety margin.');
  const candidates = [];
  const add = (x, y) => {
    if (Number.isFinite(x) && Number.isFinite(y) && pointInside(x, y, polygon) && !candidates.some(([px, py]) => Math.hypot(px - x, py - y) < 0.5)) candidates.push([x, y]);
  };
  add(...polygonCentroid(polygon, bounds));
  add((minX + maxX) / 2, (minY + maxY) / 2);
  for (let x = 1; x <= 10; x += 1) for (let y = 1; y <= 10; y += 1) add(minX + (maxX - minX) * x / 11, minY + (maxY - minY) * y / 11);
  const aspect = (maxY - minY) / (maxX - minX);
  const ratios = [...new Set([aspect, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2].map((v) => Math.max(0.25, Math.min(4, v)).toFixed(3)))].map(Number);
  let best = null;
  for (const [cx, cy] of candidates) for (const ratio of ratios) {
    const upper = Math.min((maxX - minX) / 2, (maxY - minY) / (2 * ratio));
    let lower = 0, high = upper;
    for (let attempt = 0; attempt < 18; attempt += 1) {
      const middle = (lower + high) / 2;
      if (rectangleIsInside(cx, cy, middle, middle * ratio, polygon)) lower = middle;
      else high = middle;
    }
    const width = lower * 2, depth = lower * ratio * 2;
    if (width >= 30 && depth >= 30 && (!best || width * depth > best.width * best.depth)) {
      best = { minX: cx - lower, maxX: cx + lower, minY: cy - lower * ratio, maxY: cy + lower * ratio, width, depth };
    }
  }
  if (!best) throw new RangeError('Could not determine a safe rectangular region inside the active slicer bed.');
  return best;
}

export function normalizarPerfilCama(cama) {
  if (typeof cama === 'number') {
    if (!Number.isFinite(cama) || cama < 50 || cama > 2000) throw new RangeError('Bed dimension must be between 50 and 2000 mm.');
    cama = { polygon: [{ x: 0, y: 0 }, { x: cama, y: 0 }, { x: cama, y: cama }, { x: 0, y: cama }], source: 'explicit dimensions' };
  }
  const raw = Array.isArray(cama?.polygon) ? cama.polygon : null;
  const polygon = raw?.map((point) => ({ x: Number(point?.x ?? point?.[0]), y: Number(point?.y ?? point?.[1]) })).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (!polygon || polygon.length < 3) throw new TypeError('The active slicer profile must provide a printable-area polygon.');
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const point of polygon) {
    if (point.x < minX) minX = point.x; if (point.x > maxX) maxX = point.x;
    if (point.y < minY) minY = point.y; if (point.y > maxY) maxY = point.y;
  }
  const bounds = { minX, maxX, minY, maxY };
  const width = bounds.maxX - bounds.minX, depth = bounds.maxY - bounds.minY;
  if (width < 50 || depth < 50 || width > 2000 || depth > 2000) throw new RangeError('The active slicer bed dimensions are invalid.');
  const rawNozzles = cama?.nozzleDiameters ?? cama?.nozzle_diameter ?? ['0.4'];
  const nozzleDiameters = (Array.isArray(rawNozzles) ? rawNozzles : [rawNozzles]).map(String);
  const height = Number(cama?.printableHeight ?? cama?.printable_height ?? cama?.height ?? 250);
  return { ...bounds, width, depth, polygon, safe: largestSafeRectangle(polygon, bounds), nozzleDiameters, printableHeight: Number.isFinite(height) && height > 0 ? height : 250, source: cama.source || cama.printer || 'active slicer profile', slicer: cama.slicer || 'auto', fallback: cama.fallback === true };
}

function validatedMesh(mesh, label) {
  const result = sanitizeThermoformMeshPayload(mesh, label);
  if (!result.ok || !result.mesh) {
    const details = (result.issues || []).map((item) => item.code).join(', ') || 'invalid mesh data';
    throw new TypeError(`No se puede exportar la malla "${label}" al 3MF: ${details}.`);
  }
  return result.mesh;
}

function objectBounds(object) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const part of object.parts) {
    const vertices = part.mesh.vert;
    for (let index = 0; index < vertices.length; index += 1) {
      const axis = index % 3, value = Number(vertices[index]);
      min[axis] = Math.min(min[axis], value); max[axis] = Math.max(max[axis], value);
    }
  }
  return { min, max, width: max[0] - min[0], depth: max[1] - min[1] };
}

function shelfPlace(boxes, safe) {
  const placements = [];
  let x = safe.minX, y = safe.maxY, rowDepth = 0;
  for (const box of boxes) {
    if (box.width > safe.width || box.depth > safe.depth) return null;
    if (x > safe.minX && x + box.width > safe.maxX + 1e-7) { x = safe.minX; y -= rowDepth + OBJECT_GAP_MM; rowDepth = 0; }
    if (y - box.depth < safe.minY - 1e-7) return null;
    placements.push([x + box.width / 2, y - box.depth / 2]);
    x += box.width + OBJECT_GAP_MM;
    rowDepth = Math.max(rowDepth, box.depth);
  }
  return placements;
}

function splitIntoPlates(groups, bed) {
  const plates = [];
  for (const group of groups) {
    const objects = Array.isArray(group?.objects) ? group.objects : [];
    if (!objects.length) continue;
    const addPlate = (indices, name) => {
      const selected = indices.map((index) => objects[index]);
      const boxes = selected.map(objectBounds);
      let centers;
      if (Array.isArray(group.placements)) {
        centers = indices.map((objectIndex, selectedIndex) => {
          const placement = group.placements[objectIndex];
          const box = boxes[selectedIndex];
          const x = Number(placement?.xMm), y = Number(placement?.yMm);
          if (!Number.isFinite(x) || !Number.isFinite(y)) {
            throw new RangeError(`Object "${selected[selectedIndex].name}" has no valid fixed print placement.`);
          }
          const minX = bed.safe.minX + x, minY = bed.safe.minY + y;
          const maxX = minX + box.width, maxY = minY + box.depth;
          if (minX < bed.safe.minX - 0.02 || minY < bed.safe.minY - 0.02 || maxX > bed.safe.maxX + 0.02 || maxY > bed.safe.maxY + 0.02) {
            throw new RangeError(`Object "${selected[selectedIndex].name}" fixed placement is outside the safe printable region.`);
          }
          return [minX + box.width / 2, minY + box.depth / 2];
        });
        for (let left = 0; left < indices.length; left += 1) for (let right = left + 1; right < indices.length; right += 1) {
          const a = group.placements[indices[left]], b = group.placements[indices[right]];
          const aw = boxes[left].width, ad = boxes[left].depth, bw = boxes[right].width, bd = boxes[right].depth;
          const overlapX = Number(a.xMm) < Number(b.xMm) + bw - 1e-5 && Number(a.xMm) + aw > Number(b.xMm) + 1e-5;
          const overlapY = Number(a.yMm) < Number(b.yMm) + bd - 1e-5 && Number(a.yMm) + ad > Number(b.yMm) + 1e-5;
          if (overlapX && overlapY) throw new RangeError(`Objects "${selected[left].name}" and "${selected[right].name}" overlap on ${name}.`);
        }
      } else {
        centers = shelfPlace(boxes, bed.safe);
        if (!centers) return false;
      }
      plates.push({ name, changes: group.changes || [], objects: selected.map((object, index) => ({ ...object, bounds: boxes[index], center: centers[index] })) });
      return true;
    };
    if (Array.isArray(group.subgroups) && group.subgroups.length) {
      for (let index = 0; index < group.subgroups.length; index += 1) {
        const members = group.subgroups[index];
        if (members.length > 1 && addPlate(members, group.subgroupNames?.[index] || group.name)) continue;
        for (const objectIndex of members) {
          if (addPlate([objectIndex], objects[objectIndex].name)) continue;
          const error = new RangeError(`Part "${objects[objectIndex].name}" exceeds the safe printable region of ${bed.source}.`);
          error.code = 'PCP_MOLDLAB_OBJECT_EXCEEDS_BED'; error.objectName = objects[objectIndex].name; error.bedProfile = bed.source; throw error;
        }
      }
      continue;
    }
    const all = objects.map((_, index) => index);
    if (addPlate(all, group.name)) continue;
    for (const objectIndex of all) {
      if (addPlate([objectIndex], objects[objectIndex].name)) continue;
      const error = new RangeError(`Part "${objects[objectIndex].name}" exceeds the safe printable region of ${bed.source}.`);
      error.code = 'PCP_MOLDLAB_OBJECT_EXCEEDS_BED'; error.objectName = objects[objectIndex].name; error.bedProfile = bed.source; throw error;
    }
  }
  return plates;
}

function filamentIndexMap(plates, explicitOrder) {
  const colours = [];
  const indexFor = (colour) => {
    const normalized = cleanHex(colour);
    let index = colours.indexOf(normalized);
    if (index < 0) { colours.push(normalized); index = colours.length - 1; }
    return index + 1;
  };
  for (const colour of explicitOrder || []) indexFor(colour);
  for (const plate of plates) for (const object of plate.objects) {
    if (object.filament) indexFor(object.filament);
    else for (const part of object.parts) if (!part.modifier) indexFor(part.color);
  }
  for (const plate of plates) for (const change of plate.changes || []) indexFor(change.color);
  return { colours, indexFor };
}

function meshXml(mesh) {
  const vertexLines = [];
  for (let index = 0; index < mesh.vert.length; index += 3) {
    vertexLines.push(`<vertex x="${fmt(mesh.vert[index])}" y="${fmt(mesh.vert[index + 1])}" z="${fmt(mesh.vert[index + 2])}"/>`);
  }
  const triangleLines = [];
  for (let index = 0; index < mesh.tri.length; index += 3) {
    triangleLines.push(`<triangle v1="${mesh.tri[index]}" v2="${mesh.tri[index + 1]}" v3="${mesh.tri[index + 2]}"/>`);
  }
  return `<mesh><vertices>${vertexLines.join('')}</vertices><triangles>${triangleLines.join('')}</triangles></mesh>`;
}

function relationshipXml(target, id) {
  return `${XML_DECL}<Relationships xmlns="${REL_NS}"><Relationship Target="${target}" Id="${id}" Type="${MODEL_REL}"/></Relationships>`;
}
function contentTypesXml() {
  return `${XML_DECL}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="gcode" ContentType="text/x.gcode"/><Default Extension="json" ContentType="application/json"/></Types>`;
}
function modelPartFile(objects) {
  const resources = [];
  for (const object of objects) for (const part of object.parts) {
    resources.push(`<object id="${part.id}" type="model">${object.single ? `<metadata name="Name">${xml(part.name)}</metadata>` : ''}${meshXml(part.mesh)}</object>`);
  }
  return `${XML_DECL}<model unit="millimeter" xml:lang="en-US" xmlns="${MODEL_NS}" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${resources.join('')}</resources></model>`;
}
function compositeObjectXml(object) {
  return `<object id="${object.id}" type="model"><components>${object.parts.map((part) => `<component p:path="/3D/Objects/object_1.model" objectid="${part.id}"/>`).join('')}</components></object>`;
}

function bedMetadata(bed) {
  return { minX: bed.minX, minY: bed.minY, maxX: bed.maxX, maxY: bed.maxY, width: bed.width, depth: bed.depth, source: bed.source, slicer: bed.slicer, fallback: bed.fallback === true };
}

function serialiseProject(groups, { title, order, bed, targetSlicer, multiPlateSettings = true, activeProfiles = null, projectSettingsOverride = null }) {
  const plates = splitIntoPlates(groups, bed);
  if (!plates.length) throw new TypeError('The export project contains no printable objects.');
  const { colours, indexFor } = filamentIndexMap(plates, order);
  let partId = 0, objectId = 0;
  const items = [];
  for (let plateIndex = 0; plateIndex < plates.length; plateIndex += 1) {
    for (const object of plates[plateIndex].objects) {
      object.parts = object.parts.map((part, partIndex) => ({
        ...part,
        name: String(part.name || `${object.name || 'Object'} part ${partIndex + 1}`),
        mesh: validatedMesh(part.mesh, `${object.name || 'Object'} / ${part.name || `part ${partIndex + 1}`}`),
        id: ++partId,
      }));
      object.id = ++objectId;
      const bounds = object.bounds;
      const virtualColumns = Math.ceil(Math.sqrt(Math.max(1, plates.length)));
      const gridX = (plateIndex % virtualColumns) * bed.width * 1.2;
      const gridY = -Math.floor(plateIndex / virtualColumns) * bed.depth * 1.2;
      object.translation = [
        object.center[0] - bed.minX - (bounds.min[0] + bounds.max[0]) / 2 + gridX,
        object.center[1] - bed.minY - (bounds.min[1] + bounds.max[1]) / 2 + gridY,
        -bounds.min[2],
      ];
      const local = {
        minX: bounds.min[0] + object.translation[0] - gridX,
        maxX: bounds.max[0] + object.translation[0] - gridX,
        minY: bounds.min[1] + object.translation[1] - gridY,
        maxY: bounds.max[1] + object.translation[1] - gridY,
        minZ: bounds.min[2] + object.translation[2],
      };
      const safe = bed.safe, epsilon = 0.02;
      const native = { minX: local.minX + bed.minX, maxX: local.maxX + bed.minX, minY: local.minY + bed.minY, maxY: local.maxY + bed.minY };
      if (native.minX < safe.minX - epsilon || native.maxX > safe.maxX + epsilon || native.minY < safe.minY - epsilon || native.maxY > safe.maxY + epsilon || local.minZ < -epsilon) {
        const error = new RangeError(`Part "${object.name}" would lie outside the active bed in the exported 3MF.`);
        error.code = 'PCP_MOLDLAB_EXPORTED_OBJECT_OUTSIDE_BED'; error.objectName = object.name; error.plateName = plates[plateIndex].name;
        error.bounds = native; error.serializedBounds = local; error.safeBounds = { minX: safe.minX, maxX: safe.maxX, minY: safe.minY, maxY: safe.maxY }; throw error;
      }
      items.push({ object, plateIndex });
    }
  }
  const partsXml = modelPartFile(items.map(({ object }) => object));
  const rootObjects = items.map(({ object }) => compositeObjectXml(object)).join('');
  const rootModel = `${XML_DECL}<model unit="millimeter" xml:lang="en-US" xmlns="${MODEL_NS}" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"><metadata name="Application">${APP_MARKER}</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><metadata name="Title">${xml(title)}</metadata><metadata name="Designer">Print Cost &amp; Profit · MoldLab</metadata><resources>${rootObjects}</resources><build>${items.map(({ object }) => `<item objectid="${object.id}" transform="1 0 0 0 1 0 0 0 1 ${object.translation.map(fmtTransform).join(' ')}" printable="1"/>`).join('')}</build></model>`;
  const includeIdentifyMetadata = destinationSlicer(targetSlicer, bed.slicer) !== 'bambu';
  const modelSettings = `${XML_DECL}<config>`
    + items.map(({ object, plateIndex }) => {
      const primaryFilament = object.filament ? indexFor(object.filament) : indexFor(object.parts.find((part) => !part.modifier)?.color);
      return `<object id="${object.id}"><metadata key="name" value="${xml(object.name)}"/><metadata key="extruder" value="${primaryFilament}"/>`
        + object.parts.map((part) => `<part id="${part.id}" subtype="${part.modifier ? 'modifier_part' : 'normal_part'}"><metadata key="name" value="${xml(part.name)}"/>${part.modifier ? '' : `<metadata key="extruder" value="${part.extruderIndex != null ? part.extruderIndex + 1 : (object.filament ? primaryFilament : indexFor(part.color))}"/>`}${Object.entries(part.settings || {}).map(([key, value]) => `<metadata key="${xml(key)}" value="${xml(value)}"/>`).join('')}</part>`).join('')
        + '</object>';
    }).join('')
    + plates.map((plate, index) => `<plate><metadata key="plater_id" value="${index + 1}"/><metadata key="plater_name" value="${xml(plate.name)}"/><metadata key="locked" value="false"/>${items.filter((item) => item.plateIndex === index).map(({ object }) => `<model_instance><metadata key="object_id" value="${object.id}"/><metadata key="instance_id" value="0"/>${includeIdentifyMetadata ? `<metadata key="identify_id" value="${object.id}"/>` : ''}</model_instance>`).join('')}</plate>`).join('')
    + `<assemble>${items.map(({ object }) => `<assemble_item object_id="${object.id}" instance_id="0" transform="1 0 0 0 1 0 0 0 1 ${object.translation.map(fmtTransform).join(' ')}" offset="0 0 0"/>`).join('')}</assemble></config>`;
  const changes = plates.map((plate, index) => ({ plate, index })).filter(({ plate }) => (plate.changes || []).length > 1);
  const customGcode = changes.length ? `${XML_DECL}<custom_gcodes_per_layer>${changes.map(({ plate, index }) => `<plate><plate_info id="${index + 1}"/>${plate.changes.slice(1).map((change) => `<layer top_z="${fmt(Number(change.z) + LAYER_REFERENCE_MM)}" type="2" extruder="${indexFor(change.color)}" color="${cleanHex(change.color)}" extra="" gcode="tool_change"/>`).join('')}<mode value="MultiAsSingle"/></plate>`).join('')}</custom_gcodes_per_layer>` : null;
  const profileSlicer = bed.slicer;
  const settings = projectSettingsOverride == null
    ? projectSettings(colours, { multiPlate: multiPlateSettings, targetSlicer, profileSlicer, activeProfiles })
    : (typeof projectSettingsOverride === 'string' ? projectSettingsOverride : JSON.stringify(projectSettingsOverride, null, 4));
  const files = {
    '[Content_Types].xml': contentTypesXml(),
    '_rels/.rels': relationshipXml('/3D/3dmodel.model', 'rel-1'),
    '3D/3dmodel.model': rootModel,
    '3D/_rels/3dmodel.model.rels': relationshipXml('/3D/Objects/object_1.model', 'rel-2'),
    '3D/Objects/object_1.model': partsXml,
    'Metadata/model_settings.config': modelSettings,
    'Metadata/project_settings.config': settings,
  };
  if (activeProfiles) {
    files['Metadata/pcp_active_slicer_profiles.json'] = JSON.stringify({
      schema: 'moldlab-foldable-active-slicer-profiles-1.0',
      slicer: destinationSlicer(targetSlicer, profileSlicer),
      complete: activeProfiles?.complete === true,
      selected: activeProfiles?.selected ?? null,
      resolved: {
        machine: activeProfiles?.machine?.name ?? null,
        process: activeProfiles?.process?.name ?? null,
        filaments: (activeProfiles?.filaments || []).map((record) => record?.name).filter(Boolean),
      },
    }, null, 2);
  }
  if (destinationSlicer(targetSlicer, profileSlicer) === 'creality') files['Metadata/creality.config'] = `${XML_DECL}<config><metadata key="Company" value="Print Cost &amp; Profit"/><metadata key="Application" value="Creality_Print"/><metadata key="FileVersion" value="1.0"/><metadata key="FileType" value="Undefined"/></config>`;
  if (customGcode) files['Metadata/custom_gcode_per_layer.xml'] = customGcode;
  return { data: createStoredZip(files), bed: bedMetadata(bed), plates: plates.map((plate) => ({ name: plate.name, objects: plate.objects.map((object) => object.name) })) };
}

/** Export a single object as a slicer-compatible 3MF using the independent Core serializer. */
export function writeProfessional3MF(parts, { title = 'Print Cost & Profit · MoldLab', order = null, bed: bedInput = null, targetSlicer = bedInput?.slicer || 'auto' } = {}) {
  const normalizedParts = (Array.isArray(parts) ? parts : []).map((part, index) => ({
    name: String(part?.name || `Part ${index + 1}`),
    color: cleanHex(part?.color),
    mesh: validatedMesh(part?.mesh, part?.name || `Part ${index + 1}`),
    modifier: part?.modifier === true,
    settings: part?.settings || {},
    extruderIndex: Number.isInteger(part?.extruderIndex) ? part.extruderIndex : null,
  }));
  if (!normalizedParts.length) throw new TypeError('At least one mesh is required for 3MF export.');
  const bed = normalizarPerfilCama(bedInput);
  const result = serialiseProject([{ name: title, objects: [{ name: title, parts: normalizedParts }] }], {
    title, order, bed, targetSlicer, multiPlateSettings: false,
  });
  return result.data;
}

/** Export multiple PCP groups into a single 3MF project with real bed-aware plates. */
export function writeProfessionalProject3MF(groups, { title = 'Print Cost & Profit · MoldLab', order = null, bed: bedInput = null, targetSlicer = bedInput?.slicer || 'auto', activeProfiles = null, projectSettingsOverride = null } = {}) {
  const normalized = (Array.isArray(groups) ? groups : []).map((group) => ({
    name: String(group?.nombre || group?.name || 'Group'),
    changes: Array.isArray(group?.cambios) ? group.cambios : (Array.isArray(group?.changes) ? group.changes : []),
    subgroups: group?.subgrupos || group?.subgroups || null,
    subgroupNames: group?.nombresSub || group?.subgroupNames || null,
    placements: Array.isArray(group?.placements) ? group.placements : null,
    objects: (Array.isArray(group?.objetos) ? group.objetos : (Array.isArray(group?.objects) ? group.objects : [])).map((object) => ({
      ...object,
      name: String(object?.nombre || object?.name || 'Object'),
      filament: object?.filamento ?? object?.filament ?? null,
      parts: (Array.isArray(object?.partes) ? object.partes : (Array.isArray(object?.parts) ? object.parts : [])).map((part) => ({
        name: part?.nombre ?? part?.name,
        color: part?.color,
        mesh: part?.malla ?? part?.mesh,
        modifier: part?.modificador === true || part?.modifier === true,
        settings: part?.ajustes || part?.settings || {},
        extruderIndex: Number.isInteger(part?.filamento) ? part.filamento : (Number.isInteger(part?.extruderIndex) ? part.extruderIndex : null),
      })),
    })),
  }));
  for (const group of normalized) for (const object of group.objects) {
    if (!object.parts.length) throw new TypeError(`Object "${object.name}" has no exportable mesh parts.`);
    object.parts = object.parts.map((part, index) => ({ ...part, name: String(part.name || `${object.name} part ${index + 1}`), mesh: validatedMesh(part.mesh, `${object.name} / ${part.name || `part ${index + 1}`}`) }));
  }
  const bed = normalizarPerfilCama(bedInput);
  const result = serialiseProject(normalized, { title, order, bed, targetSlicer, activeProfiles, projectSettingsOverride });
  return { datos: result.data, cama: result.bed, placas: result.plates.map((plate) => ({ nombre: plate.name, piezas: plate.objects })) };
}

/** Utility retained by the PCP UI while it transitions to the Core export API. */
export function normalizarDestinoSlicer(target, profile) { return destinationSlicer(target, profile); }
export function generarAjustesProyecto(colours, options) { return projectSettings(colours, options); }
