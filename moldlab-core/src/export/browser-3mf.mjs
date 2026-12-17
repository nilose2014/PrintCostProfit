import { summariseSegmentation } from '../fabrication/segmented-mould.mjs';
import { ajustesDeZona } from '../fabrication/print-zones.mjs?build=2.1.0';
import { assertAutomaticPreviewParity } from '../automatic/preview-integrity.mjs';
import { createRegionCrossSection } from '../geometry/region-shape.mjs?build=2.1.0';
import { transformSolidForPullAxis } from '../geometry/pull-axis-orientation.mjs?build=2.1.0';
import { manifoldSolidToTriangleMesh, reflectTriangleMesh } from '../geometry/manifold-mesh.mjs?build=2.1.0';
const MOLDLAB_CORE_PACKAGE_VERSION = '2.1.0';

function numericExtent(values, fallback = 0) {
  let min = Infinity, max = -Infinity;
  for (const raw of values) {
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value); max = Math.max(max, value);
  }
  return Number.isFinite(min) ? { min, max } : { min: fallback, max: fallback };
}

/** Browser-native STL and 3MF exporters. No Node Buffer, zlib or filesystem APIs. */
const encoder = new TextEncoder();
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let value = n;
  for (let bit = 0; bit < 8; bit++) value = (value & 1) ? (0xedb88320 ^ (value >>> 1)) : (value >>> 1);
  CRC_TABLE[n] = value >>> 0;
}
function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function concat(chunks) {
  const size = chunks.reduce((sum, item) => sum + item.length, 0);
  const out = new Uint8Array(size); let offset = 0;
  for (const item of chunks) { out.set(item, offset); offset += item.length; }
  return out;
}
function normaliseColor(value) {
  const color = String(value ?? '#9AABB8').toUpperCase();
  if (!/^#[0-9A-F]{6}$/.test(color)) throw new TypeError(`Invalid colour ${value}`);
  return `${color}FF`;
}
function mesh(solid, printTransform = null) {
  const source = solid.getMesh(), stride = Number(source.numProp ?? 3), vertices = [];
  for (let i = 0; i < source.vertProperties.length; i += stride) vertices.push([source.vertProperties[i], source.vertProperties[i + 1], source.vertProperties[i + 2]]);
  if (printTransform?.orientation?.axisMap) {
    const { orientation } = printTransform;
    const mapped = vertices.map((point) => {
      let value = orientation.axisMap.map((sourceAxis, destinationAxis) => point[sourceAxis] * (destinationAxis === 2 && orientation.flipZ ? -1 : 1));
      if (printTransform.rotateXY) value = [value[1], -value[0], value[2]];
      return value;
    });
    const minimum = [Infinity, Infinity, Infinity];
    for (const point of mapped) for (let axis = 0; axis < 3; axis += 1) minimum[axis] = Math.min(minimum[axis], point[axis]);
    const offset = printTransform.offsetMm ?? [0, 0, 0];
    for (let i = 0; i < mapped.length; i += 1) vertices[i] = mapped[i].map((value, axis) => value - minimum[axis] + Number(offset[axis] ?? 0));
  } else if (printTransform?.offsetMm) {
    const offset = printTransform.offsetMm;
    for (let i = 0; i < vertices.length; i += 1) {
      vertices[i] = vertices[i].map((value, axis) => value + Number(offset[axis] ?? 0));
    }
  }
  const triangles = [];
  for (let i = 0; i < source.triVerts.length; i += 3) {
    const a = source.triVerts[i], b = source.triVerts[i + 1], c = source.triVerts[i + 2];
    if (a !== b && b !== c && a !== c) triangles.push(a, b, c);
  }
  return { vertices, triangles };
}
function normal(a, b, c) {
  const ux=b[0]-a[0], uy=b[1]-a[1], uz=b[2]-a[2], vx=c[0]-a[0], vy=c[1]-a[1], vz=c[2]-a[2];
  const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, length=Math.hypot(x,y,z)||1;
  return [x/length,y/length,z/length];
}
export function exportBinaryStlBrowser(solid, header = 'PCP MoldLab', printTransform = null) {
  const data = mesh(solid, printTransform), count = data.triangles.length / 3;
  const output = new Uint8Array(84 + count * 50), view = new DataView(output.buffer);
  encoder.encode(String(header).slice(0,80)).forEach((byte, i) => { output[i] = byte; });
  view.setUint32(80, count, true); let offset = 84;
  for (let i=0;i<data.triangles.length;i+=3) {
    const a=data.vertices[data.triangles[i]], b=data.vertices[data.triangles[i+1]], c=data.vertices[data.triangles[i+2]];
    for (const value of [...normal(a,b,c), ...a, ...b, ...c]) { view.setFloat32(offset, value, true); offset += 4; }
    view.setUint16(offset, 0, true); offset += 2;
  }
  return output;
}
function xmlEscape(value) { return String(value ?? '').replace(/[<>&"']/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[c])); }
const MOLDLAB_COMPATIBILITY_APPLICATION_MARKER = 'BambuStudio-02.06.00.51'; // marcador de proyecto Bambu/Orca derivado del esquema nativo
const PRODUCTION_EXTENSION_NS = 'http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
function createProductionUuid() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID();
  const hex = () => Math.floor(Math.random() * 16).toString(16);
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = Number.parseInt(hex(), 16);
    return (char === 'x' ? value : ((value & 0x3) | 0x8)).toString(16);
  });
}
function normalizarDestinoSlicer(targetSlicer = 'auto', slicerFromProfile = '') {
  const raw = String(targetSlicer || 'auto').trim().toLowerCase();
  const profile = String(slicerFromProfile || '').trim().toLowerCase();
  const value = (raw === 'auto' || !raw ? profile : raw).replace(/[ _-]+/g, '');
  if (['bambu', 'bambustudio', 'bbl'].includes(value)) return 'bambu';
  if (['creality', 'crealityprint'].includes(value)) return 'creality';
  if (['snapmaker', 'snapmakerorca'].includes(value)) return 'snapmaker';
  if (['orca', 'orcaslicer'].includes(value)) return 'orca';
  return 'auto';
}
function channelValue(value, index) {
  if (Array.isArray(value)) return value[Math.min(index, Math.max(0, value.length - 1))];
  return value;
}
function profileChannelValues(profileRecords, key, channelCount) {
  return Array.from({ length: channelCount }, (_, index) => {
    const record = profileRecords[Math.min(index, Math.max(0, profileRecords.length - 1))];
    const settings = record?.settings;
    if (!settings || !Object.prototype.hasOwnProperty.call(settings, key)) return undefined;
    return channelValue(settings[key], index);
  });
}
function cleanMachinePresetName(value) {
  const name = String(value ?? '').trim();
  if (!name || /\.3mf(?:$|[?#])/i.test(name) || /[\\/]/.test(name)) return '';
  return name;
}

function resolveMachinePresetId(activeProfiles, targetSlicer = 'auto') {
  const target = normalizarDestinoSlicer(targetSlicer, activeProfiles?.slicer);
  const machine = activeProfiles?.machine ?? {};
  const settings = machine.settings && typeof machine.settings === 'object' ? machine.settings : {};
  const selected = cleanMachinePresetName(machine.name)
    || cleanMachinePresetName(activeProfiles?.selected?.machine)
    || cleanMachinePresetName(settings.printer_settings_id);
  if (target !== 'bambu') return selected;
  const rawModel = cleanMachinePresetName(firstProfileValue(settings, 'printer_model'))
    || cleanMachinePresetName(activeProfiles?.printer);
  const selectedBrandModel = selected && /^bambu\s+lab\b/i.test(selected)
    ? selected.replace(/\s+\d(?:\.\d)?\s*nozzle$/i, '') : '';
  const model = selectedBrandModel || rawModel || (selected && !/^bambulab$/i.test(selected) ? selected : '');
  const nozzleValue = firstProfileValue(settings, 'nozzle_diameter') ?? firstProfileValue(settings, 'nozzle_diameter[0]');
  const nozzle = Array.isArray(nozzleValue) ? nozzleValue[0] : nozzleValue;
  const knownBambuModel = /bambu\s+lab/i.test(model)
    || /^(a1(?:\s*mini)?|p1p|p1s|x1c|x1e)$/i.test(model);
  const hasNozzleSuffix = /\b\d(?:\.\d)?\s*nozzle\b/i.test(selected || '');
  if (knownBambuModel && model && nozzle && !hasNozzleSuffix && !/\.3mf$/i.test(model)) {
    return `${model} ${String(nozzle).replace(/\s*mm$/i, '')} nozzle`;
  }
  if (selected && !/^bambulab$/i.test(selected)) return selected;
  return model || selected;
}

function resolveBambuBedType(activeProfiles, options = {}) {
  const machine = activeProfiles?.machine?.settings ?? {};
  const candidates = [
    firstProfileValue(machine, 'curr_bed_type'), firstProfileValue(machine, 'bed_type'),
    firstProfileValue(machine, 'build_plate_type'), options.bedProfile?.curr_bed_type,
    options.bedProfile?.bedType, options.bedProfile?.plateType,
  ];
  const explicit = candidates.find((value) => typeof value === 'string' && value.trim());
  if (explicit) return explicit.trim();
  const model = String(firstProfileValue(machine, 'printer_model') ?? activeProfiles?.machine?.name ?? '').toLowerCase();
  // Bambu Lab A1's stock plate is textured PEI. Prefer a plate explicitly
  // selected by the caller above; this fallback is limited to the A1 model.
  return /bambu\s+lab\s+a1(?:\s|$)/i.test(model) ? 'Textured PEI Plate' : '';
}

function resolveWorkflowChannelColors(workflow) {
  const channelCount = normaliseChannelCount(workflow?.project?.channelCount ?? 1);
  const regions = Array.isArray(workflow?.project?.regions) ? workflow.project.regions : [];
  const bodies = Array.isArray(workflow?.formedModel?.bodies) ? workflow.formedModel.bodies : [];
  const sourcePalette = Array.isArray(workflow?.source?.channelColors) ? workflow.source.channelColors : [];
  return Array.from({ length: channelCount }, (_, channel) => {
    const region = regions.find((item) => Number(item?.channel ?? 0) === channel && /^#[0-9a-f]{6}$/i.test(String(item?.color ?? '')));
    const body = bodies.find((item) => Number(item?.channel ?? 0) === channel && item?.id !== 'base' && /^#[0-9a-f]{6}$/i.test(String(item?.color ?? '')))
      || bodies.find((item) => Number(item?.channel ?? 0) === channel && /^#[0-9a-f]{6}$/i.test(String(item?.color ?? '')));
    const candidate = region?.color ?? body?.color ?? sourcePalette[channel] ?? sourcePalette[0] ?? '#9AABB8';
    return String(candidate).toUpperCase();
  });
}

function createMergedLaminateBodyObjects(runtime, bodies, {
  workflow, group, groupName, plateIndex = 1, plateName = 'Láminas', side = 'front', heightPlan = null,
} = {}) {
  const sourceBodies = Array.isArray(bodies) ? bodies.filter((body) => body?.solid?.getMesh) : [];
  if (!sourceBodies.length) return { objects: [], dispose() {} };
  const channelColors = resolveWorkflowChannelColors(workflow);
  const buckets = new Map();
  if (heightPlan) {
    buckets.set(heightPlan.initial.channel, sourceBodies);
  } else {
    for (const body of sourceBodies) {
      const channel = Number(body.channel ?? body.metadata?.channel ?? 0);
      if (!Number.isInteger(channel) || channel < 0 || channel >= channelColors.length) {
        throw new RangeError(`La pieza ${body.name ?? body.id ?? ''} apunta a un canal de filamento no válido (${body.channel}).`);
      }
      if (!buckets.has(channel)) buckets.set(channel, []);
      buckets.get(channel).push(body);
    }
  }
  const owned = [];
  try {
    const objects = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([channel, members]) => {
      let solid = members[0].solid;
      if (members.length > 1) {
        solid = runtime.Manifold.union(members.map((body) => body.solid));
        owned.push(solid);
        const status = solid.status?.();
        if ((status && status !== 'NoError') || solid.isEmpty?.() || !(solid.volume() > 0)) {
          throw new Error(`No se pudo unir la geometría del canal ${channel + 1} de la cara ${side}.`);
        }
      }
      const colour = heightPlan ? heightPlan.initial.color : (channelColors[channel] ?? members[0].color);
      return {
        name: heightPlan ? `Lámina multicolor por altura · ${side}` : `Lámina canal ${channel + 1} · ${side}`,
        color: String(colour).toUpperCase(), solid,
        channel: heightPlan ? heightPlan.initial.channel : channel,
        objectGroup: group, objectGroupName: groupName, plateIndex, plateName,
        metadata: {
          assembly: side === 'rear' ? 'formed-part-rear' : 'formed-part-front',
          side, channel: heightPlan ? heightPlan.initial.channel : channel,
          mergedBodyCount: members.length,
          materialMode: heightPlan ? 'height-change' : 'per-channel',
        },
      };
    });
    return { objects, dispose() { for (const solid of owned.splice(0)) try { solid.delete(); } catch {} } };
  } catch (error) {
    for (const solid of owned.splice(0)) try { solid.delete(); } catch {}
    throw error;
  }
}

const PRESET_ENVELOPE_KEYS = new Set([
  // These keys identify a saved Bambu/Orca preset. They are not project
  // print-settings overrides and must never leak into project_settings.config.
  'name', 'type', 'from', 'inherits', 'version', 'setting_id', 'setting_version',
  'updated_time', 'is_custom_defined', 'compatible_printers',
  'compatible_printers_condition', 'compatible_prints', 'compatible_prints_condition',
  'include', 'instantiation', 'description', 'vendor', 'user_id', 'base_id',
  'renamed_from', 'alias', 'aliases', 'force_update', 'filament_id',
  'filament_settings_id', 'printer_extruder_id', 'print_extruder_id',
  'master_extruder_id', 'is_project_embedded',
]);

function projectOverridesFromPreset(settings) {
  return Object.fromEntries(Object.entries(settings || {})
    .filter(([key]) => !PRESET_ENVELOPE_KEYS.has(key)));
}

function buildActiveSlicerSettings(activeProfiles, colours, options = {}) {
  const machine = activeProfiles?.machine?.settings && typeof activeProfiles.machine.settings === 'object'
    ? activeProfiles.machine.settings : {};
  const process = activeProfiles?.process?.settings && typeof activeProfiles.process.settings === 'object'
    ? activeProfiles.process.settings : {};
  const filamentRecords = Array.isArray(activeProfiles?.filaments) ? activeProfiles.filaments : [];
  const channelCount = Math.max(1, colours.length);
  // A preset record contains both actual slicer settings and preset-envelope
  // metadata. Only actual settings belong in the 3MF project config. Mixing
  // `name/type/from/inherits/setting_id` here made Bambu interpret the whole
  // project as an embedded process preset named after the opened project file.
  const output = {
    ...projectOverridesFromPreset(machine),
    ...projectOverridesFromPreset(process),
  };
  const filamentMetadataKeys = PRESET_ENVELOPE_KEYS;
  const filamentKeys = new Set(filamentRecords.flatMap((record) => Object.keys(record?.settings || {}))
    .filter((key) => !filamentMetadataKeys.has(key)));
  for (const key of filamentKeys) {
    if (['filament_colour', 'filament_multi_colour', 'filament_colour_type'].includes(key)) continue;
    const values = profileChannelValues(filamentRecords, key, channelCount);
    // Bambu/Orca project arrays are indexed by filament slot. A null placeholder
    // is not a harmless omission: some slicer builds reject the entire profile
    // payload or silently drop it. Keep only settings resolved for every slot.
    if (values.length === channelCount && values.every((value) => value !== undefined && value !== null)) {
      output[key] = values;
    }
  }
  const targetSlicer = normalizarDestinoSlicer(options.targetSlicer, options.bedProfile?.slicer);
  const bambuNative = targetSlicer === 'bambu';
  // Native project colour swatches use six-digit RGB values, matching the
  // supplied working clone. Alpha is represented by the slicer, not appended
  // to the filament colour identifiers in project_settings.config.
  const projectColours = colours.map((colour) => String(colour).toUpperCase());
  output.filament_colour = projectColours;
  output.filament_multi_colour = projectColours;
  const selectedFilaments = Array.from({ length: channelCount }, (_, index) => filamentRecords[index]?.name || '');
  output.filament_settings_id = selectedFilaments;
  const printerName = resolveMachinePresetId(activeProfiles, targetSlicer);
  const processName = activeProfiles?.process?.name;
  if (printerName) output.printer_settings_id = printerName;
  if (bambuNative) {
    const bedType = resolveBambuBedType(activeProfiles, options);
    if (bedType) output.curr_bed_type = bedType;
  }
  if (processName) {
    output.print_settings_id = processName;
    // Bambu's project container carries both IDs. The working clone stores
    // default_print_profile with the same selected process preset.
    output.default_print_profile = processName;
  }
  if (selectedFilaments[0]) output.default_filament_profile = selectedFilaments[0];
  if (projectColours[0]) output.default_filament_colour = projectColours[0];
  if (filamentRecords.length) {
    const types = profileChannelValues(filamentRecords, 'filament_type', channelCount);
    if (types.length === channelCount && types.every((value) => value !== undefined && value !== null && String(value).trim())) {
      output.filament_type = types.map(String);
    }
    const vendors = profileChannelValues(filamentRecords, 'filament_vendor', channelCount);
    if (vendors.length === channelCount && vendors.every((value) => value !== undefined && value !== null && String(value).trim())) {
      output.filament_vendor = vendors.map(String);
    }
    if (bambuNative) {
      const filamentIds = filamentRecords.slice(0, channelCount).map((record) => record?.settings?.filament_id);
      if (filamentIds.length === channelCount && filamentIds.every((value) => value !== undefined && value !== null && String(value).trim())) {
        output.filament_ids = filamentIds.map(String);
      }
      output.filament_self_index = Array.from({ length: channelCount }, (_, index) => String(index + 1));
      // Match Bambu's native project schema and the working clone. Zero means
      // the standard filament-volume mapping for each AMS slot.
      const volumeMap = profileChannelValues(filamentRecords, 'filament_volume_map', channelCount);
      output.filament_volume_map = volumeMap.length === channelCount
        && volumeMap.every((value) => value !== undefined && value !== null)
        ? volumeMap.map(String)
        : Array.from({ length: channelCount }, () => '0');

      // Bambu single-nozzle machines (A1/P1/X1) feed every AMS slot through
      // physical extruder 1. The supplied working clone uses exactly this map:
      // filament_map=[1,1,1,1], filament_self_index=[1,2,3,4].
      // Multi-nozzle machines use their selected machine profile's physical
      // extruder list; never infer four physical heads from four colour slots.
      const declaredExtruders = machine.printer_extruder_id ?? machine.print_extruder_id ?? machine.extruder_id;
      const declaredIds = Array.isArray(declaredExtruders)
        ? declaredExtruders.map((value) => String(value)).filter(Boolean)
        : [];
      const declaredCount = Number(firstProfileValue(machine, 'extruder_count'));
      const machineIdentity = String(machine.printer_model || activeProfiles?.machine?.name || '');
      const knownSingleNozzle = /bambu\s+lab\s+(a1|a1\s*mini|p1p|p1s|x1c|x1e)\b/i.test(machineIdentity);
      const knownFourNozzle = /snapmaker\s+u1\b/i.test(machineIdentity);
      const singleNozzle = !knownFourNozzle && (String(firstProfileValue(machine, 'single_extruder_multi_material') ?? '') === '1'
        || declaredCount === 1 || declaredIds.length === 1 || knownSingleNozzle
        || (!declaredCount && declaredIds.length === 0));
      const physicalCount = singleNozzle ? 1 : Math.max(1, declaredCount || declaredIds.length || (knownFourNozzle ? 4 : 1));
      const physicalIds = declaredIds.length ? declaredIds : Array.from({ length: physicalCount }, (_, index) => String(index + 1));
      output.filament_map = Array.from({ length: channelCount }, (_, index) => physicalIds[Math.min(index, physicalIds.length - 1)] || '1');
      // Bambu's project colour type 0 is the RGB swatch convention used by
      // the reference project. Project colours stay #RRGGBB (not RGBA).
      output.filament_colour_type = Array.from({ length: channelCount }, () => '0');
      if (singleNozzle) output.filament_nozzle_map = Array.from({ length: channelCount }, () => '0');
    }
  }
  // Bambu A1 is a single physical nozzle with AMS filament slots. The machine
  // preset's `extruder_colour` describes that one physical nozzle, not the AMS
  // slots. Copying it into project_settings.config makes Bambu Studio collapse
  // the imported project to one visible project filament even when the four
  // filament_* slot arrays and part extruders are present. The clone reference
  // deliberately omits this machine-only swatch and singular default
  // filament fields; keep the four channel-indexed filament arrays and the
  // selected process alias (`default_print_profile`).
  const machineIdentity = String(
    machine.printer_model || activeProfiles?.machine?.name || activeProfiles?.selected?.machine || '',
  );
  const declaredExtruders = machine.printer_extruder_id ?? machine.print_extruder_id ?? machine.extruder_id;
  const declaredIds = Array.isArray(declaredExtruders)
    ? declaredExtruders.map((value) => String(value)).filter(Boolean) : [];
  const declaredCount = Number(firstProfileValue(machine, 'extruder_count'));
  const singleNozzleBambu = bambuNative && channelCount > 1
    && /bambu\s+lab\s+(?:a1(?:\s*mini)?|p1p|p1s|x1c|x1e)\b/i.test(machineIdentity)
    && (String(firstProfileValue(machine, 'single_extruder_multi_material') ?? '') === '1'
      || declaredCount === 1 || declaredIds.length === 1 || !declaredCount && declaredIds.length === 0);
  if (singleNozzleBambu) {
    delete output.extruder_colour;
    delete output.default_filament_profile;
    delete output.default_filament_colour;
  }
  // Never carry an X1 custom-bed mesh from a stale machine profile into an A1
  // project. `curr_bed_type` above is the native plate selector and matches the
  // working Bambu project; the local X1 STL path is neither needed nor portable.
  if (bambuNative && /bambu\s+lab\s+a1\b/i.test(machineIdentity)
    && /(?:^|[-_])x1(?:[-_.]|$)/i.test(String(output.bed_custom_model ?? ''))) {
    delete output.bed_custom_model;
  }
  // Match the supplied working clone's native project_settings.config shape:
  // the named local print preset supplies the base defaults; explicit selected
  // profile values above are retained as overrides. Preset-envelope keys are
  // excluded before merging and never serialized into project_settings.config.
  return output;
}
export function buildSlicerProjectSettings(options = {}, colours = []) {
  // Filament slots are channel-indexed. Keep their order from the active raster
  // channel plan and never reconstruct it from incidental mesh body order.
  const channelPalette = Array.isArray(options.channelColors) ? options.channelColors : [];
  const sourcePalette = channelPalette.length ? channelPalette : (Array.isArray(colours) ? colours : []);
  const validPalette = sourcePalette.map((colour) => String(colour || '').trim().toUpperCase())
    .filter((colour) => /^#[0-9A-F]{6}$/.test(colour));
  const uniquePalette = channelPalette.length ? validPalette : [...new Set(validPalette)];
  const requiredChannels = Math.max(1, Number(options.channelCount ?? (channelPalette.length || uniquePalette.length || 1)));
  if (!Number.isInteger(requiredChannels) || requiredChannels > 8) throw new RangeError('The selected slicer export requires between one and eight filament channels.');
  if (uniquePalette.length < requiredChannels) {
    throw new RangeError(`The project has ${uniquePalette.length} resolved colours for ${requiredChannels} configured filament channels.`);
  }
  // Only the active channel palette becomes the slicer's filament slots. Mesh
  // body colours that are not configured as independent channels must not
  // create orphan filament entries in a native project.
  const coloursForProject = uniquePalette.slice(0, requiredChannels);
  const activeProfiles = options.bedProfile?.activeProfiles ?? options.activeProfiles ?? null;
  const settings = buildActiveSlicerSettings(activeProfiles, coloursForProject, options);
  // Keep the 3MF project readable even when a slicer stores only some presets
  // in its user config. Missing profiles are not replaced with fictional A1/PLA
  // defaults; the kit manifest records exactly which selected presets resolved.
  return JSON.stringify(settings, null, 4);
}
function applicationForSlicer(targetSlicer = 'auto', profileSlicer = '') {
  const requested = String(targetSlicer || 'auto').toLowerCase();
  const target = String(requested === 'auto' ? (profileSlicer || requested) : requested).toLowerCase().replace(/[ _-]+/g, '');
  // The actual machine/process/filament presets are embedded below. This
  // compatibility marker describes the shared Bambu-style project container.
  return target === 'creality' ? 'Creality_Print' : MOLDLAB_COMPATIBILITY_APPLICATION_MARKER;
}

function resolveBedOrigin(profile, bedWidth, bedDepth) {
  const polygon = Array.isArray(profile?.polygon) ? profile.polygon : null;
  const xs = polygon?.map((point) => Number(point?.x ?? point?.[0])).filter(Number.isFinite) ?? [];
  const ys = polygon?.map((point) => Number(point?.y ?? point?.[1])).filter(Number.isFinite) ?? [];
  const xExtent = numericExtent(xs), yExtent = numericExtent(ys);
  const minX = Number.isFinite(Number(profile?.minX)) ? Number(profile.minX) : xExtent.min;
  const minY = Number.isFinite(Number(profile?.minY)) ? Number(profile.minY) : yExtent.min;
  return [minX, minY];
}

// Multi-plate projects use a shared XY workspace. Every physical placement is converted
// from the profile origin to a zero-based local 3MF bed before adding the virtual cell offset.
export function slicerPlateVirtualOrigin(plateIndex, plateCount, bedWidth, bedDepth, _application) {
  const count = Math.max(1, Number(plateCount) || 1);
  const columns = Math.ceil(Math.sqrt(count));
  const index = Math.max(0, Number(plateIndex) - 1);
  return [
    (index % columns) * Number(bedWidth) * 1.2,
    (-Math.floor(index / columns) * Number(bedDepth) * 1.2) || 0,
  ];
}

function resolveBedCoordinateCenter(profile, bedWidth, bedDepth) {
  const polygon = Array.isArray(profile?.polygon) ? profile.polygon : null;
  const xs = polygon?.map((point) => Number(point?.x ?? point?.[0])).filter(Number.isFinite) ?? [];
  const ys = polygon?.map((point) => Number(point?.y ?? point?.[1])).filter(Number.isFinite) ?? [];
  const xExtent = numericExtent(xs), yExtent = numericExtent(ys);
  const minX = Number.isFinite(Number(profile?.minX)) ? Number(profile.minX) : xExtent.min;
  const maxX = Number.isFinite(Number(profile?.maxX)) ? Number(profile.maxX) : (xs.length ? xExtent.max : minX + bedWidth);
  const minY = Number.isFinite(Number(profile?.minY)) ? Number(profile.minY) : yExtent.min;
  const maxY = Number.isFinite(Number(profile?.maxY)) ? Number(profile.maxY) : (ys.length ? yExtent.max : minY + bedDepth);
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}
const LEGACY_ZONE_PATTERNS = Object.freeze(['honeycomb', 'gyroid']);

function resolveBedDimensions(options = {}) {
  const profile = options.bedProfile;
  const width = Number(profile?.width ?? options.bedWidthMm ?? options.bedSizeMm);
  const depth = Number(profile?.depth ?? options.bedDepthMm ?? options.bedSizeMm);
  if (![width, depth].every((value) => Number.isFinite(value) && value >= 50 && value <= 2000)) {
    throw new RangeError('A valid active printer bed profile (width and depth) is required for multi-plate 3MF export.');
  }
  return { width, depth };
}

function pointInPrintablePolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i], b = polygon[j];
    const cross = (x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x);
    if (Math.abs(cross) < 1e-7 && x >= Math.min(a.x, b.x) - 1e-7 && x <= Math.max(a.x, b.x) + 1e-7
      && y >= Math.min(a.y, b.y) - 1e-7 && y <= Math.max(a.y, b.y) + 1e-7) return true;
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function rectangleInsidePrintablePolygon(cx, cy, halfWidth, halfDepth, polygon) {
  const corners = [
    [cx - halfWidth, cy - halfDepth], [cx + halfWidth, cy - halfDepth],
    [cx + halfWidth, cy + halfDepth], [cx - halfWidth, cy + halfDepth],
  ];
  for (let edge = 0; edge < 4; edge += 1) {
    const a = corners[edge], b = corners[(edge + 1) % 4];
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let step = 0; step <= steps; step += 1) {
      const t = step / steps;
      if (!pointInPrintablePolygon(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, polygon)) return false;
    }
  }
  return true;
}

export function calculateSafePrintableRectangle(profile, bedWidth, bedDepth) {
  const polygon = Array.isArray(profile?.polygon)
    ? profile.polygon.map((point) => ({ x: Number(point?.x ?? point?.[0]), y: Number(point?.y ?? point?.[1]) })).filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    : null;
  const polygonXs = polygon?.map((point) => point.x) ?? [];
  const polygonYs = polygon?.map((point) => point.y) ?? [];
  const polygonXExtent = numericExtent(polygonXs), polygonYExtent = numericExtent(polygonYs);
  const physicalMinX = Number.isFinite(Number(profile?.minX)) ? Number(profile.minX) : polygonXExtent.min;
  const physicalMaxX = Number.isFinite(Number(profile?.maxX)) ? Number(profile.maxX) : (polygonXs.length ? polygonXExtent.max : physicalMinX + bedWidth);
  const physicalMinY = Number.isFinite(Number(profile?.minY)) ? Number(profile.minY) : polygonYExtent.min;
  const physicalMaxY = Number.isFinite(Number(profile?.maxY)) ? Number(profile.maxY) : (polygonYs.length ? polygonYExtent.max : physicalMinY + bedDepth);
  const supplied = profile?.safe;
  if (supplied && [supplied.minX, supplied.minY, supplied.maxX, supplied.maxY, supplied.width, supplied.depth].every(Number.isFinite)) {
    const width = Number(supplied.maxX) - Number(supplied.minX);
    const depth = Number(supplied.maxY) - Number(supplied.minY);
    const validSize = width >= 30 && depth >= 30
      && Math.abs(width - Number(supplied.width)) <= 0.05
      && Math.abs(depth - Number(supplied.depth)) <= 0.05;
    const insidePhysicalBounds = Number(supplied.minX) >= physicalMinX - 1e-5
      && Number(supplied.maxX) <= physicalMaxX + 1e-5
      && Number(supplied.minY) >= physicalMinY - 1e-5
      && Number(supplied.maxY) <= physicalMaxY + 1e-5;
    const insidePolygon = !polygon || polygon.length < 3 || rectangleInsidePrintablePolygon(
      (Number(supplied.minX) + Number(supplied.maxX)) / 2,
      (Number(supplied.minY) + Number(supplied.maxY)) / 2,
      width / 2, depth / 2, polygon,
    );
    if (validSize && insidePhysicalBounds && insidePolygon) {
      return { minX: Number(supplied.minX), minY: Number(supplied.minY), maxX: Number(supplied.maxX), maxY: Number(supplied.maxY), width, depth };
    }
  }
  if (!polygon || polygon.length < 3) {
    const minX = Number(profile?.minX ?? 0) + 8;
    const minY = Number(profile?.minY ?? 0) + 8;
    const maxX = Number(profile?.maxX ?? bedWidth) - 8;
    const maxY = Number(profile?.maxY ?? bedDepth) - 8;
    const safe = { minX, minY, maxX, maxY, width: maxX - minX, depth: maxY - minY };
    if (safe.width < 30 || safe.depth < 30) throw new RangeError('The selected machine has no sufficiently large safe printable rectangle.');
    return safe;
  }

  const xs = polygon.map((point) => point.x), ys = polygon.map((point) => point.y);
  const xExtent = numericExtent(xs), yExtent = numericExtent(ys);
  const bounds = { minX: xExtent.min + 8, maxX: xExtent.max - 8, minY: yExtent.min + 8, maxY: yExtent.max - 8 };
  if (bounds.maxX - bounds.minX < 20 || bounds.maxY - bounds.minY < 20) throw new RangeError('The selected machine has no sufficiently large safe printable area.');

  let twiceArea = 0, centroidX = 0, centroidY = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index], b = polygon[(index + 1) % polygon.length];
    const cross = a.x * b.y - b.x * a.y;
    twiceArea += cross; centroidX += (a.x + b.x) * cross; centroidY += (a.y + b.y) * cross;
  }
  const centroid = Math.abs(twiceArea) > 1e-8
    ? [centroidX / (3 * twiceArea), centroidY / (3 * twiceArea)]
    : [(bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2];
  const candidates = [];
  const addCandidate = (x, y) => {
    if (Number.isFinite(x) && Number.isFinite(y) && pointInPrintablePolygon(x, y, polygon)
      && !candidates.some((point) => Math.hypot(point[0] - x, point[1] - y) < 0.5)) candidates.push([x, y]);
  };
  addCandidate(...centroid);
  addCandidate((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2);
  for (let ix = 1; ix <= 8; ix += 1) for (let iy = 1; iy <= 8; iy += 1) {
    addCandidate(bounds.minX + (bounds.maxX - bounds.minX) * ix / 9, bounds.minY + (bounds.maxY - bounds.minY) * iy / 9);
  }
  const aspect = (bounds.maxY - bounds.minY) / (bounds.maxX - bounds.minX);
  const ratios = [...new Set([aspect, 0.4, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 2.5].map((value) => Math.max(0.25, Math.min(4, value)).toFixed(3)))].map(Number);
  let best = null;
  for (const [cx, cy] of candidates) for (const ratio of ratios) {
    const maxHalfWidth = Math.min((bounds.maxX - bounds.minX) / 2, ((bounds.maxY - bounds.minY) / 2) / ratio);
    if (maxHalfWidth <= 10) continue;
    let low = 0, high = maxHalfWidth;
    for (let iteration = 0; iteration < 18; iteration += 1) {
      const middle = (low + high) / 2;
      if (rectangleInsidePrintablePolygon(cx, cy, middle, middle * ratio, polygon)) low = middle;
      else high = middle;
    }
    const width = low * 2, depth = low * ratio * 2, area = width * depth;
    if (width >= 30 && depth >= 30 && (!best || area > best.width * best.depth)) {
      best = { minX: cx - low, minY: cy - low * ratio, maxX: cx + low, maxY: cy + low * ratio, width, depth };
    }
  }
  if (!best) throw new RangeError('Could not calculate a safe printable rectangle inside the active machine bed polygon.');
  return best;
}


function profileWithSegmentationSafeArea(profile, segmentation) {
  if (!profile || profile.safe || !segmentation?.printLayout) return profile;

  const margin = Number(segmentation.printLayout.marginMm);
  const width = Number(profile.width);
  const depth = Number(profile.depth);
  if (!Number.isFinite(margin) || margin < 0
    || !Number.isFinite(width) || !Number.isFinite(depth)) return profile;

  const minX = Number.isFinite(Number(profile.minX)) ? Number(profile.minX) : 0;
  const minY = Number.isFinite(Number(profile.minY)) ? Number(profile.minY) : 0;
  const maxX = Number.isFinite(Number(profile.maxX)) ? Number(profile.maxX) : minX + width;
  const maxY = Number.isFinite(Number(profile.maxY)) ? Number(profile.maxY) : minY + depth;
  const safe = {
    minX: minX + margin,
    minY: minY + margin,
    maxX: maxX - margin,
    maxY: maxY - margin,
    width: width - margin * 2,
    depth: depth - margin * 2,
  };
  if (safe.width < 30 || safe.depth < 30) return profile;
  return { ...profile, safe };
}

function format3mfCoordinate(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) throw new TypeError('3MF coordinates must be finite numbers.');
  // 3MF coordinates are single-precision floats. Seven significant digits
  // preserve Float32 precision and avoid serializing meaningless JS double
  // tails such as 19.708648681640625 into every vertex.
  const single = Math.fround(numeric);
  const rounded = Number(single.toPrecision(7));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function firstProfileValue(settings, key) {
  const value = settings?.[key];
  if (Array.isArray(value)) return value.find((item) => item !== undefined && item !== null && String(item).trim() !== '');
  return value;
}

function hasNumericProfileValue(settings, key, { min = Number.EPSILON } = {}) {
  const value = Number(firstProfileValue(settings, key));
  return Number.isFinite(value) && value >= min;
}

function hasCompleteSlicerProfileBundle(bedProfile = null, requiredChannels = 1) {
  const active = bedProfile?.activeProfiles ?? null;
  const machine = active?.machine?.settings;
  const process = active?.process?.settings;
  const filaments = Array.isArray(active?.filaments) ? active.filaments : [];
  const channelCount = Math.max(1, Number(requiredChannels) || 1);
  const machineReady = machine && typeof machine === 'object'
    && hasNumericProfileValue(machine, 'nozzle_diameter')
    && hasNumericProfileValue(machine, 'printable_height')
    && String(machine.printer_model || active?.machine?.name || '').trim().length > 0;
  const processReady = process && typeof process === 'object'
    && hasNumericProfileValue(process, 'layer_height')
    && hasNumericProfileValue(process, 'wall_loops', { min: 0 });
  const filamentReady = (record) => {
    const settings = record?.settings;
    if (!settings || typeof settings !== 'object') return false;
    const filamentType = firstProfileValue(settings, 'filament_type');
    const nozzleTemperature = hasNumericProfileValue(settings, 'nozzle_temperature')
      || hasNumericProfileValue(settings, 'nozzle_temperature_initial_layer');
    const bedTemperature = hasNumericProfileValue(settings, 'bed_temperature')
      || hasNumericProfileValue(settings, 'bed_temperature_initial_layer')
      || hasNumericProfileValue(settings, 'textured_plate_temp');
    return String(filamentType || '').trim().length > 0 && nozzleTemperature && bedTemperature;
  };
  const selected = active?.selected;
  return active?.complete === true
    && !!machineReady && !!processReady
    && String(selected?.machine || '').trim() === String(active.machine.name || '').trim()
    && String(selected?.process || '').trim() === String(active.process.name || '').trim()
    && Array.isArray(selected?.filaments)
    && selected.filaments.length >= channelCount
    && Array.isArray(filaments)
    && filaments.length >= channelCount
    && filaments.slice(0, channelCount).every(filamentReady);
}

function requireNativeBambuProfile(targetSlicer, bedProfile, channelCount) {
  if (normalizarDestinoSlicer(targetSlicer, bedProfile?.slicer) === 'bambu'
      && !hasCompleteSlicerProfileBundle(bedProfile, channelCount)) {
    throw new Error('No se exportará un 3MF genérico sin parámetros de impresión.');
  }
}

function modelXml(objects, title, bedOptions = {}) {
  const portableCore = bedOptions.portableCore === true || !hasCompleteSlicerProfileBundle(bedOptions.bedProfile, bedOptions.channelCount ?? 1);
  const application = portableCore ? 'Print Cost & Profit MoldLab' : applicationForSlicer(bedOptions.targetSlicer, bedOptions.bedProfile?.slicer);
  const targetSlicer = normalizarDestinoSlicer(bedOptions.targetSlicer, bedOptions.bedProfile?.slicer);
  const externalBambuModel = !portableCore && targetSlicer === 'bambu';
  const { width: bedWidth, depth: bedDepth } = resolveBedDimensions(bedOptions);
  if (!Array.isArray(objects) || objects.length === 0) throw new TypeError('A 3MF export requires at least one printable object.');
  const materialColours = [...new Set(objects.map((object) => normaliseColor(object.color).slice(0, 7)))];
  const materialIndexByColour = new Map(materialColours.map((colour, index) => [colour, index]));
  const baseMaterialsXml = portableCore
    ? `<basematerials id="1">${materialColours.map((colour, index) => `<base name="Canal ${index + 1}" displaycolor="${colour}FF"/>`).join('')}</basematerials>`
    : '';
  const groupMap = new Map();
  const partEntries = objects.map((object, index) => {
    if (!object?.solid?.getMesh) throw new TypeError(`3MF object ${index + 1} has no valid solid mesh.`);
    const data = mesh(object.solid, object.printTransform ?? null);
    if (!data.vertices.length || !data.triangles.length) throw new TypeError(`3MF object ${index + 1} has an empty mesh.`);
    const vertices = data.vertices.map(([x, y, z]) => `<vertex x="${format3mfCoordinate(x)}" y="${format3mfCoordinate(y)}" z="${format3mfCoordinate(z)}"/>`).join('');
    const triangles = [];
    const meshBounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const point of data.vertices) for (let axis = 0; axis < 3; axis += 1) {
      meshBounds.min[axis] = Math.min(meshBounds.min[axis], point[axis]);
      meshBounds.max[axis] = Math.max(meshBounds.max[axis], point[axis]);
    }
    for (let triangle = 0; triangle < data.triangles.length; triangle += 3) {
      triangles.push(`<triangle v1="${data.triangles[triangle]}" v2="${data.triangles[triangle + 1]}" v3="${data.triangles[triangle + 2]}"/>`);
    }
    const channel = Number(object.channel ?? object.metadata?.channel);
    // The compatible project schema stores part names and settings in
    // model_settings.config rather than attaching slicer metadata to mesh objects.
    const metadata = '';
    const partId = externalBambuModel ? index + 1 : index + 2;
    // Each formed sheet is one printable object containing normal colour
    // parts plus modifier parts. Other solids remain individual print objects.
    const groupKey = object.objectGroup == null ? `__single_${index + 1}` : String(object.objectGroup);
    const plateIndex = Number.isInteger(Number(object.plateIndex)) && Number(object.plateIndex) > 0 ? Number(object.plateIndex) : 1;
    const plateName = String(object.plateName ?? `Plate ${plateIndex}`);
    const scopedGroupKey = `${plateIndex}::${groupKey}`;
    if (!groupMap.has(scopedGroupKey)) groupMap.set(scopedGroupKey, { key: groupKey, plateIndex, plateName, objectId: objects.length + groupMap.size + (externalBambuModel ? 1 : 2), name: object.objectGroupName ?? object.name ?? `Object ${groupMap.size + 1}`, entries: [] });
    const group = groupMap.get(scopedGroupKey);
    const entry = {
      partId,
      objectId: group.objectId,
      name: object.name ?? `Part ${index + 1}`,
      color: normaliseColor(object.color).slice(0, 7),
      object,
      bounds: meshBounds,
      partXml: portableCore
        ? `<object id="${partId}" type="model" name="${xmlEscape(object.name ?? `Part ${index + 1}`)}" pid="1" pindex="${materialIndexByColour.get(normaliseColor(object.color).slice(0, 7))}"><metadata name="PCP:Channel">${Number.isInteger(channel) && channel >= 0 ? channel + 1 : 1}</metadata>${['assembly', 'region', 'part', 'side'].filter((key) => object.metadata?.[key] !== undefined && object.metadata?.[key] !== null).map((key) => `<metadata name="PCP:${key}">${xmlEscape(object.metadata[key])}</metadata>`).join('')}<mesh><vertices>${vertices}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`
        : `<object id="${partId}" p:UUID="${createProductionUuid()}" type="model">${metadata}<mesh><vertices>${vertices}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`,
    };
    group.entries.push(entry);
    return entry;
  });
  const groups = [...groupMap.values()];
  const profile = bedOptions.bedProfile ?? {};
  const [bedOriginX, bedOriginY] = resolveBedOrigin(profile, bedWidth, bedDepth);
  const safe = calculateSafePrintableRectangle(profile, bedWidth, bedDepth);
  const printOffset = bedOptions.printOffsetMm ?? bedOptions.bedProfile?.printOffsetMm ?? {};
  const offsetX = Number.isFinite(Number(printOffset.x)) ? Number(printOffset.x) : 0;
  const offsetY = Number.isFinite(Number(printOffset.y)) ? Number(printOffset.y) : 0;
  if (!(safe.width >= 30 && safe.depth >= 30)) throw new RangeError('The selected machine has no sufficiently large safe printable rectangle.');
  // A single translation is calculated for each plate, using the union of all
  // its mesh components. Relative placement between parts is preserved.
  const boundsByPlate = new Map();
  for (const group of groups) {
    let bounds = boundsByPlate.get(group.plateIndex);
    if (!bounds) {
      bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      boundsByPlate.set(group.plateIndex, bounds);
    }
    for (const entry of group.entries) for (let axis = 0; axis < 3; axis += 1) {
      bounds.min[axis] = Math.min(bounds.min[axis], entry.bounds.min[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], entry.bounds.max[axis]);
    }
  }
  const machineSettings = profile.activeProfiles?.machine?.settings ?? {};
  const declaredHeight = firstProfileValue(machineSettings, 'printable_height')
    ?? firstProfileValue(machineSettings, 'machine_max_z')
    ?? profile.printableHeight ?? profile.maxZ;
  const printableHeight = Number(declaredHeight);
  if (Number.isFinite(printableHeight) && printableHeight > 0) {
    for (const [plateIndex, bounds] of boundsByPlate) {
      const objectHeight = bounds.max[2] - bounds.min[2];
      if (objectHeight > printableHeight + 0.02) {
        throw new RangeError(`La placa ${plateIndex} necesita ${objectHeight.toFixed(2)} mm de altura, pero el perfil de máquina permite ${printableHeight.toFixed(2)} mm.`);
      }
    }
  }
  const plateShift = new Map();
  for (const [plateIndex, bounds] of boundsByPlate) {
    const width = bounds.max[0] - bounds.min[0];
    const depth = bounds.max[1] - bounds.min[1];
    if (width > safe.width || depth > safe.depth) {
      throw new RangeError(`Plate ${plateIndex} contains geometry larger than the safe printable area of the selected machine.`);
    }
    const desiredCentreX = (safe.minX + safe.maxX) / 2 + offsetX;
    const desiredCentreY = (safe.minY + safe.maxY) / 2 + offsetY;
    if (desiredCentreX - width / 2 < safe.minX - 1e-6 || desiredCentreX + width / 2 > safe.maxX + 1e-6
      || desiredCentreY - depth / 2 < safe.minY - 1e-6 || desiredCentreY + depth / 2 > safe.maxY + 1e-6) {
      throw new RangeError('The manual model placement exceeds the safe printable area of the selected machine. Move the design back inside the bed.');
    }
    plateShift.set(plateIndex, [
      // Center every assembly inside the slicer's real safe printable XY area.
      // Reflected rear tooling may have negative source Z; lift the complete
      // plate assembly so its lowest vertex sits exactly on the build surface.
      desiredCentreX - bedOriginX - (bounds.min[0] + bounds.max[0]) / 2,
      desiredCentreY - bedOriginY - (bounds.min[1] + bounds.max[1]) / 2,
      -bounds.min[2],
    ]);
  }
  const plateCount = Math.max(1, ...groups.map((group) => Number(group.plateIndex) || 1));
  for (const group of groups) group.plateShift = plateShift.get(group.plateIndex) ?? [0, 0, 0];
  const transformForGroup = (group) => {
    const [gridX, gridY] = slicerPlateVirtualOrigin(group.plateIndex, plateCount, bedWidth, bedDepth, application);
    const [safeX, safeY, safeZ] = group.plateShift;
    return `1 0 0 0 1 0 0 0 1 ${Number((safeX + gridX).toFixed(4))} ${Number((safeY + gridY).toFixed(4))} ${Number(safeZ.toFixed(4))}`;
  };
  const objectsXml = groups.map((group) => `<object id="${group.objectId}" name="${xmlEscape(group.name)}"${externalBambuModel ? '' : ` p:UUID="${createProductionUuid()}"`} type="model"><components>${group.entries.map(({ partId }) => externalBambuModel
    ? `<component p:path="/3D/Objects/object_1.model" objectid="${partId}"/>`
    : `<component objectid="${partId}"/>`).join('')}</components></object>`).join('');
  // Bambu Studio's native project structure stores printable meshes in a
  // separate /3D/Objects/object_1.model and references those objects from the
  // multi-plate root model. Match the user's working clone rather than placing
  // every colour region into the root model as a separate printable mesh.
  const externalModel = externalBambuModel
    ? `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="es-PE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"><metadata name="BambuStudio:3mfVersion">1</metadata><resources>${partEntries.map((entry) => entry.partXml.replace(/ p:UUID="[^"]*"/, '')).join('')}</resources></model>`
    : null;
  const externalModelRelationship = externalBambuModel
    ? `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/Objects/object_1.model" Id="rel-2" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`
    : null;
  // Portable Core mode writes each real printable mesh as a direct build item.
  // Native Bambu mode builds assembly objects that resolve their mesh parts
  // through the external model relationship, as in the supplied reference.
  const build = portableCore
    ? groups.flatMap((group) => group.entries.map(({ partId }) => `<item objectid="${partId}" transform="${transformForGroup(group)}"/>`)).join('')
    : groups.map((group) => `<item objectid="${group.objectId}"${externalBambuModel ? '' : ` p:UUID="${createProductionUuid()}"`} transform="${transformForGroup(group)}" printable="1"/>`).join('');
  const resourcesXml = portableCore
    ? `${baseMaterialsXml}${partEntries.map((entry) => entry.partXml).join('')}`
    : externalBambuModel ? objectsXml : `${partEntries.map((entry) => entry.partXml).join('')}${objectsXml}`;
  const vendorNamespace = portableCore ? '' : ` xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="${PRODUCTION_EXTENSION_NS}" requiredextensions="p"`;
  const vendorMetadata = portableCore ? '' : '<metadata name="BambuStudio:3mfVersion">1</metadata>';
  const buildUuid = portableCore || externalBambuModel ? '' : ` p:UUID="${createProductionUuid()}"`;
  const rootModel = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${vendorNamespace}><metadata name="Title">${xmlEscape(title)}</metadata><metadata name="Application">${application}</metadata>${vendorMetadata}<metadata name="Designer">Print Cost &amp; Profit · MoldLab</metadata><resources>${resourcesXml}</resources><build${buildUuid}>${build}</build></model>`;
  return { rootModel, parts: partEntries, groups, externalModel, externalModelRelationship };
}

function normaliseObjectSettings(settings = {}) {
  const output = {};
  for (const [key, value] of Object.entries(settings ?? {})) {
    if (!/^[a-zA-Z0-9_]+$/.test(key) || value === null || value === undefined) continue;
    if (['string', 'number', 'boolean'].includes(typeof value)) output[key] = String(value);
  }
  return output;
}

// Canonical zone metadata policy for printable per-colour objects.
// MoldLab preserves the validated slicer settings and the active machine profile.
export function legacyThermoformObjectSettings(bodies = []) {
  const raised = bodies.filter((body) => body?.id !== 'base')
    .slice().sort((a, b) => Number(a.heightMm ?? 0) - Number(b.heightMm ?? 0) || String(a.id).localeCompare(String(b.id)));
  const settings = new Map();
  const commonOpenShell = { top_shell_layers: 0, bottom_shell_layers: 0, top_shell_thickness: 0, bottom_shell_thickness: 0 };
  for (const body of bodies) {
    if (body?.id === 'base') {
      settings.set(body.id, { wall_loops: 0, sparse_infill_pattern: 'honeycomb', sparse_infill_density: '30%', ...commonOpenShell });
    }
  }
  const structural = raised.filter((body) => /borde|marco|contorno/i.test(`${body?.name ?? ''} ${body?.id ?? ''}`));
  for (const body of structural) {
    settings.set(body.id, {
      wall_loops: 3, sparse_infill_density: '40%',
      top_shell_layers: 3, bottom_shell_layers: 2,
      top_shell_thickness: 0, bottom_shell_thickness: 0,
    });
  }
  const colours = raised.filter((body) => !structural.includes(body));
  colours.forEach((body, index) => {
    const wallLoops = Math.max(1, 3 - (colours.length - 1 - index));
    settings.set(body.id, {
      wall_loops: wallLoops,
      sparse_infill_pattern: LEGACY_ZONE_PATTERNS[index % LEGACY_ZONE_PATTERNS.length],
      sparse_infill_density: '40%',
      ...commonOpenShell,
    });
  });
  return settings;
}

/**
 * Build the real Orca modifier volumes used by the former thermoform motor.
 * These are not printable colour bodies: they are modifier_part meshes inside
 * the same formed-sheet assembly, so Orca applies wall/infill overrides to
 * the intended XY zones at every layer while retaining the active machine profile.
 */
export function createLegacyZoneModifierObjects(runtime, workflow) {
  const project = workflow?.project;
  const nativeZones = Array.isArray(workflow?.nativePrintZones) ? workflow.nativePrintZones : [];
  if (nativeZones.length) {
    const regions = Array.isArray(project?.regions) ? project.regions : [];
    const objects = [];
    const arena = [];
    try {
      for (let index = 0; index < nativeZones.length; index += 1) {
        const zone = nativeZones[index];
        const sourceMesh = zone?.malla;
        if (!(sourceMesh?.vert instanceof Float32Array) || !(sourceMesh?.tri instanceof Uint32Array)
          || !sourceMesh.vert.length || !sourceMesh.tri.length) {
          throw new TypeError(`La zona de impresión nativa ${index + 1} no contiene una malla válida.`);
        }
        const solid = runtime.Manifold.ofMesh({
          numProp: 3,
          vertProperties: sourceMesh.vert,
          triVerts: sourceMesh.tri,
        });
        arena.push(solid);
        const status = solid.status?.();
        if ((status && status !== 'NoError') || solid.isEmpty?.() || !(solid.volume() > 0)) {
          throw new Error(`La zona de impresión nativa ${index + 1} no es un sólido cerrado válido${status ? ` (${status})` : ''}.`);
        }
        const zoneType = zone.tipo === 'borde' ? 'borde'
          : (zone.tipo === 'lamina' || zone.lamina === true) ? 'lamina' : 'color';
        // The reference clone keeps the ordinary two-wall contour on the
        // normal printable part. Only colour zones that intentionally differ
        // from that normal contour become modifier parts (2/3 walls). A
        // one-wall intermediate zone is left on the normal process profile.
        if (zoneType === 'color' && Number(zone.paredes ?? 0) <= 1) continue;
        const channelKey = String(zone.k ?? '');
        const matchingRegion = regions.find((region) => String(region.channel ?? 0) === channelKey)
          || regions.find((region) => String(region.id ?? '') === channelKey);
        const channel = Number.isInteger(Number(zone.k)) ? Number(zone.k) : Number(matchingRegion?.channel ?? 0);
        const settings = ajustesDeZona({
          paredes: Number(zone.paredes ?? 0),
          patron: zone.patron || 'honeycomb',
          tipo: zoneType,
          lamina: zone.lamina === true,
        });
        const label = zoneType === 'borde' ? 'Zona borde'
          : zoneType === 'lamina' ? 'Zona lámina'
          : `Zona ${matchingRegion?.name || `Color ${channel + 1}`}`;
        objects.push({
          name: label,
          color: matchingRegion?.color || project?.baseColor || '#9AABB8',
          solid,
          modifier: true,
          objectGroup: 'formed-sheet',
          objectGroupName: 'Pieza prensada',
          channel,
          printSettings: settings,
          metadata: {
            assembly: 'formed-zone-modifier',
            modifier: true,
            zone: channelKey || `zone-${index + 1}`,
            sourceChannel: channel,
            zoneType,
            sourceColorIndices: Array.isArray(zone.sourceColorIndices) ? zone.sourceColorIndices : [],
          },
        });
      }
      return {
        objects,
        dispose() {
          for (let index = arena.length - 1; index >= 0; index -= 1) {
            try { arena[index].delete(); } catch { /* idempotent best-effort cleanup */ }
          }
          arena.length = 0;
        },
      };
    } catch (error) {
      for (let index = arena.length - 1; index >= 0; index -= 1) {
        try { arena[index].delete(); } catch { /* best-effort cleanup */ }
      }
      throw error;
    }
  }
  if (!project?.plate || !Array.isArray(project.regions) || !workflow?.formedModel?.bodies?.length) {
    throw new TypeError('A MoldLab workflow with plate, regions and formed bodies is required to build slicer modifiers.');
  }
  const { CrossSection } = runtime;
  const arena = [];
  const own = (value) => { if (value && typeof value.delete === 'function') arena.push(value); return value; };
  const objects = [];
  try {
    const width = Number(project.plate.width), depth = Number(project.plate.depth), thickness = Number(project.plate.thickness);
    if (![width, depth, thickness].every(Number.isFinite) || width <= 0 || depth <= 0 || thickness <= 0) {
      throw new TypeError('MoldLab plate dimensions must be finite positive millimetres.');
    }
    const plateSection = own(CrossSection.square([width, depth], true));
    const regions = project.regions.map((region, index) => ({ region, index, section: own(createRegionCrossSection(runtime, region)) }));
    const highestHeight = Math.max(thickness, ...project.regions.map((region) => thickness + Number(region.height ?? 0)));
    const objectSettings = legacyThermoformObjectSettings(workflow.formedModel.bodies);
    const baseBody = workflow.formedModel.bodies.find((body) => body.id === 'base');

    // Assign the 0.4 mm legacy expansion from highest relief to lowest. The
    // remaining plate area is assigned to the base only after all raised zones
    // have claimed their margins, so the base can never steal a raised edge.
    let assigned = null;
    const ordered = regions.slice().sort((a, b) => Number(b.region.height ?? 0) - Number(a.region.height ?? 0)
      || Number(b.section.area()) - Number(a.section.area()) || String(a.region.id).localeCompare(String(b.region.id)));
    for (const entry of ordered) {
      const region = entry.region;
      const body = workflow.formedModel.bodies.find((item) => item.id === region.id);
      if (!body) {
        const error = new Error(`No printable colour body exists for MoldLab region ${region.id}.`);
        error.code = 'SLICER_MODIFIER_SOURCE_BODY_MISSING';
        error.details = { regionId: region.id };
        throw error;
      }
      // PCP's previous motor expanded each colour footprint by 0.4 mm and
      // subtracted zones already assigned below it, preventing gaps/overlaps.
      // Raster regions are already a disjoint pixel partition; this reproduces
      // that same ordered modifier-volume rule using MoldLab CrossSections.
      const expanded = own(entry.section.offset(0.4, 'Round'));
      const clipped = own(expanded.intersect(plateSection));
      const zone = assigned ? own(clipped.subtract(assigned)) : clipped;
      if (zone.isEmpty() || zone.area() <= 0.05) continue;
      const solid = own(zone.extrude(highestHeight));
      objects.push({
        name: `Zona ${body.name ?? region.name ?? region.id}`,
        color: body.color,
        solid,
        modifier: true,
        objectGroup: 'formed-sheet',
        objectGroupName: 'Pieza prensada',
        printSettings: objectSettings.get(body.id) ?? {},
        metadata: {
          assembly: 'formed-zone-modifier', modifier: true,
          zone: body.id, sourceRegion: region.id,
          zoneHeightMm: Number(region.height ?? 0), sourceProfile: region.profile ?? 'flat',
        },
      });
      assigned = assigned ? own(CrossSection.union([assigned, zone])) : zone;
    }

    // The base modifier is the exact remainder after raised zones have claimed
    // their expanded footprints. This preserves a disjoint, complete partition
    // of the plate and gives the 0.4 mm priority margin to the tallest region.
    if (baseBody) {
      const baseSection = assigned ? own(plateSection.subtract(assigned)) : plateSection;
      if (!baseSection.isEmpty() && baseSection.area() > 0.05) {
        const solid = own(baseSection.extrude(highestHeight));
        objects.push({
          name: 'Zona lámina', color: baseBody.color, solid, modifier: true,
          objectGroup: 'formed-sheet', objectGroupName: 'Pieza prensada',
          printSettings: objectSettings.get('base') ?? {},
          metadata: { assembly: 'formed-zone-modifier', modifier: true, zone: 'base', sourceRegion: 'base' },
        });
      }
    }
    return {
      objects,
      dispose() {
        for (let index = arena.length - 1; index >= 0; index -= 1) {
          try { arena[index].delete(); } catch { /* idempotent best-effort cleanup */ }
        }
        arena.length = 0;
      },
    };
  } catch (error) {
    for (let index = arena.length - 1; index >= 0; index -= 1) {
      try { arena[index].delete(); } catch { /* best-effort cleanup */ }
    }
    throw error;
  }
}


function orientModifierObjects(modifierSet, workflow) {
  const orientation = workflow?.pullAxisOrientation;
  if (!orientation?.applied) return { objects: modifierSet.objects, dispose() {} };
  const owned = [];
  try {
    const objects = modifierSet.objects.map((object) => {
      const solid = transformSolidForPullAxis(object.solid, orientation, { zOffsetMm: orientation.formedGroupZOffsetMm });
      owned.push(solid);
      return { ...object, solid };
    });
    return { objects, dispose() { for (const solid of owned) try { solid.delete(); } catch { /* best effort */ } } };
  } catch (error) {
    for (const solid of owned) try { solid.delete(); } catch { /* best effort */ }
    throw error;
  }
}

function resolveObjectSettings(object) {
  // Do not override machine-wide values (printer, nozzle, layer profile,
  // temperatures, speed) with a hard-coded profile. Only explicit legacy
  // zone/object overrides travel with each component into Orca.
  return normaliseObjectSettings(object.printSettings ?? object.settings ?? {});
}

function resolvePartExtruder(object, channelCount) {
  if (object.extruder !== undefined && object.extruder !== null) {
    const extruder = Number(object.extruder);
    if (!Number.isInteger(extruder) || extruder < 1 || extruder > channelCount) {
      throw new RangeError(`3MF part ${object.name ?? '(unnamed)'} has an invalid 1-based extruder assignment.`);
    }
    return extruder;
  }
  const rawChannel = object.channel ?? object.metadata?.channel;
  if (rawChannel === undefined || rawChannel === null) return 1;
  const channel = Number(rawChannel);
  if (!Number.isInteger(channel) || channel < 0 || channel >= channelCount) {
    throw new RangeError(`3MF part ${object.name ?? '(unnamed)'} references channel ${rawChannel}, outside the ${channelCount}-channel filament map.`);
  }
  return channel + 1;
}

export function slicerModelSettings(modelData, title, options = {}) {
  const channelCount = normaliseChannelCount(options.channelCount);
  const { width: bedWidth, depth: bedDepth } = resolveBedDimensions(options);
  const objectConfigs = modelData.groups.map((group) => {
    const partConfigs = group.entries.map(({ partId, name, object }) => {
      const extruder = resolvePartExtruder(object, channelCount);
      const settings = resolveObjectSettings(object);
      const settingMetadata = Object.entries(settings).map(([key, value]) => `<metadata key="${xmlEscape(key)}" value="${xmlEscape(value)}"/>`).join('');
      const subtype = object.modifier === true || object.metadata?.modifier === true ? 'modifier_part' : 'normal_part';
      return `<part id="${partId}" subtype="${subtype}"><metadata key="name" value="${xmlEscape(name)}"/>${subtype === 'modifier_part' ? '' : `<metadata key="extruder" value="${extruder}"/>`}${settingMetadata}</part>`;
    }).join('');
    const firstPrintable = group.entries.find(({ object }) => object.modifier !== true && object.metadata?.modifier !== true);
    const groupExtruder = firstPrintable ? resolvePartExtruder(firstPrintable.object, channelCount) : 1;
    return `<object id="${group.objectId}"><metadata key="name" value="${xmlEscape(group.name ?? title)}"/><metadata key="extruder" value="${groupExtruder}"/>${partConfigs}</object>`;
  }).join('');
  const plates = new Map();
  for (const group of modelData.groups) {
    if (!plates.has(group.plateIndex)) plates.set(group.plateIndex, { index: group.plateIndex, name: group.plateName, groups: [] });
    plates.get(group.plateIndex).groups.push(group);
  }
  const plateBlocks = [...plates.values()].sort((a, b) => a.index - b.index).map((plate) => {
    const instances = plate.groups.map(({ objectId }) => `<model_instance><metadata key="object_id" value="${objectId}"/><metadata key="instance_id" value="0"/></model_instance>`).join('');
    return `<plate><metadata key="plater_id" value="${plate.index}"/><metadata key="plater_name" value="${xmlEscape(plate.name)}"/><metadata key="locked" value="false"/>${instances}</plate>`;
  }).join('');
  const plateCount = Math.max(1, ...modelData.groups.map((group) => Number(group.plateIndex) || 1));
  const application = applicationForSlicer(options.targetSlicer, options.bedProfile?.slicer);
  const assemble = [...modelData.groups].sort((a, b) => a.plateIndex - b.plateIndex || a.objectId - b.objectId).map((group) => {
    const [gridX, gridY] = slicerPlateVirtualOrigin(group.plateIndex, plateCount, bedWidth, bedDepth, application);
    const [safeX, safeY, safeZ] = group.plateShift ?? [0, 0, 0];
    const transform = `1 0 0 0 1 0 0 0 1 ${Number((safeX + gridX).toFixed(4))} ${Number((safeY + gridY).toFixed(4))} ${Number((safeZ ?? 0).toFixed(4))}`;
    return `<assemble_item object_id="${group.objectId}" instance_id="0" transform="${transform}" offset="0 0 0"/>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?><config>${objectConfigs}${plateBlocks}<assemble>${assemble}</assemble></config>`;
}

function normaliseChannelCount(value) {
  const count = Number(value ?? 1);
  if (!Number.isInteger(count) || count < 1 || count > 8) {
    throw new RangeError('3MF channelCount must be an integer between 1 and 8.');
  }
  return count;
}

function storedZip(files) {
  const local = [], central = [];
  let localOffset = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(path);
    const raw = typeof content === 'string' ? encoder.encode(content) : content;
    const crc = crc32(raw);
    const localHeader = new Uint8Array(30 + name.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true);
    localView.setUint16(8, 0, true);
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x21, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, raw.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(name, 30);
    local.push(localHeader, raw);

    const centralHeader = new Uint8Array(46 + name.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 0, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, raw.length, true);
    centralView.setUint32(24, raw.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(name, 46);
    central.push(centralHeader);
    localOffset += localHeader.length + raw.length;
  }
  const centralBytes = concat(central);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, central.length, true);
  endView.setUint16(10, central.length, true);
  endView.setUint32(12, centralBytes.length, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);
  return concat([...local, centralBytes, end]);
}


async function deflateRawBytesBrowser(raw) {
  if (typeof CompressionStream !== 'function' || typeof Response !== 'function') {
    throw new Error('Este navegador no dispone de compresión ZIP DEFLATE. No se generará un kit de fabricación sin comprimir.');
  }
  let compressor;
  try {
    compressor = new CompressionStream('deflate-raw');
  } catch (error) {
    throw new Error(`No se puede activar la compresión DEFLATE del kit ZIP: ${error?.message || error}`);
  }
  const writer = compressor.writable.getWriter();
  const resultPromise = new Response(compressor.readable).arrayBuffer();
  try {
    await writer.write(raw);
    await writer.close();
    return new Uint8Array(await resultPromise);
  } catch (error) {
    try { await writer.abort(error); } catch {}
    throw new Error(`No se pudo comprimir un archivo del kit de fabricación: ${error?.message || error}`);
  }
}

/**
 * ZIP32 writer for user-facing kits. Unlike storedZip(), this compresses each
 * complete payload with raw DEFLATE (method 8). 3MFs remain normal 3MF files
 * internally; compression here only reduces the outer kit archive.
 */
async function deflatedZip(files) {
  const local = [];
  const central = [];
  let localOffset = 0;
  let entryCount = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encoder.encode(String(path).replace(/\\/g, '/'));
    if (!name.length || name.length > 65535 || String(path).startsWith('/') || String(path).split(/[\\/]/).includes('..')) {
      throw new TypeError(`Invalid manufacturing kit path: ${path}`);
    }
    const raw = typeof content === 'string'
      ? encoder.encode(content)
      : content instanceof Uint8Array
        ? content
        : content instanceof ArrayBuffer
          ? new Uint8Array(content)
          : ArrayBuffer.isView(content)
            ? new Uint8Array(content.buffer, content.byteOffset, content.byteLength)
            : null;
    if (!raw) throw new TypeError(`Unsupported manufacturing kit payload: ${path}`);
    const compressed = await deflateRawBytesBrowser(raw);
    if (raw.length > 0xffffffff || compressed.length > 0xffffffff || localOffset > 0xffffffff) {
      throw new RangeError('El kit supera el límite ZIP32 de 4 GB por archivo o desplazamiento.');
    }
    const crc = crc32(raw);
    const localHeader = new Uint8Array(30 + name.length);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(6, 0x0800, true); // UTF-8 filenames
    localView.setUint16(8, 8, true); // DEFLATE
    localView.setUint16(10, 0, true);
    localView.setUint16(12, 0x21, true);
    localView.setUint32(14, crc, true);
    localView.setUint32(18, compressed.length, true);
    localView.setUint32(22, raw.length, true);
    localView.setUint16(26, name.length, true);
    localView.setUint16(28, 0, true);
    localHeader.set(name, 30);
    local.push(localHeader, compressed);

    const centralHeader = new Uint8Array(46 + name.length);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true);
    centralView.setUint16(4, 20, true);
    centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x0800, true);
    centralView.setUint16(10, 8, true);
    centralView.setUint16(12, 0, true);
    centralView.setUint16(14, 0x21, true);
    centralView.setUint32(16, crc, true);
    centralView.setUint32(20, compressed.length, true);
    centralView.setUint32(24, raw.length, true);
    centralView.setUint16(28, name.length, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(name, 46);
    central.push(centralHeader);
    localOffset += localHeader.length + compressed.length;
    entryCount += 1;
  }
  if (entryCount > 65535 || localOffset > 0xffffffff) {
    throw new RangeError('El kit supera los límites clásicos ZIP32.');
  }
  const centralBytes = concat(central);
  const end = new Uint8Array(22);
  const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true);
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, entryCount, true);
  endView.setUint16(10, entryCount, true);
  endView.setUint32(12, centralBytes.length, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);
  return concat([...local, centralBytes, end]);
}

function buildPackage3mfEntries(modelData, options = {}) {
  const portableCore = options.portableCore === true || !hasCompleteSlicerProfileBundle(options.bedProfile, options.channelCount ?? 1);
  if (portableCore) {
    // Strict 3MF Core/OPC package: no Bambu/Orca private config files and no
    // external or nested component assemblies. Material colours are standard
    // BaseMaterials in 3D/3dmodel.model; machine presets are selected in slicer.
    const contentTypes = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>';
    return {
      '[Content_Types].xml': contentTypes,
      '_rels/.rels': '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      '3D/3dmodel.model': modelData.rootModel,
    };
  }
  const contentTypes = '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>';
  const files = {
    '[Content_Types].xml': contentTypes,
    '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
    '3D/3dmodel.model': modelData.rootModel,
    ...(modelData.externalModel ? {
      '3D/Objects/object_1.model': modelData.externalModel,
      '3D/_rels/3dmodel.model.rels': modelData.externalModelRelationship,
    } : {}),
    'Metadata/model_settings.config': slicerModelSettings(modelData, options.title ?? 'PCP MoldLab project', options),
    'Metadata/project_settings.config': buildSlicerProjectSettings(options, (modelData.parts ?? []).map((part) => part.color)),
    'Metadata/slice_info.config': '<?xml version="1.0" encoding="UTF-8"?><config><header><header_item key="X-BBL-Client-Type" value="slicer"/><header_item key="X-BBL-Client-Version" value="02.06.00.51"/></header></config>',
    'Metadata/pcp_active_slicer_profiles.json': JSON.stringify({
      schema: 'pcp-active-slicer-presets-1.0',
      slicer: normalizarDestinoSlicer(options.targetSlicer, options.bedProfile?.slicer),
      selected: options.bedProfile?.activeProfiles?.selected ?? null,
      complete: options.bedProfile?.activeProfiles?.complete === true,
      resolved: {
        machine: resolveMachinePresetId(options.bedProfile?.activeProfiles, options.targetSlicer),
        process: options.bedProfile?.activeProfiles?.process?.name ?? null,
        // Only publish the filament profiles actually used by this project's
        // channel map. A printer may expose four slots while the design uses
        // three colours; listing the unused fourth profile makes the manifest
        // disagree with project_settings.config and can confuse slicer import.
        filaments: (options.bedProfile?.activeProfiles?.filaments ?? [])
          .slice(0, normaliseChannelCount(options.channelCount))
          .map((record) => record?.name).filter(Boolean),
      },
    }, null, 2),
  };
  if (typeof options.customGcodePerLayer === 'string' && options.customGcodePerLayer.trim()) {
    files['Metadata/custom_gcode_per_layer.xml'] = options.customGcodePerLayer;
    files['[Content_Types].xml'] = files['[Content_Types].xml'].replace(
      '<Default Extension="model"',
      '<Default Extension="xml" ContentType="application/xml"/><Default Extension="model"',
    );
  }
  const targetSlicer = normalizarDestinoSlicer(options.targetSlicer, options.bedProfile?.slicer);
  if (targetSlicer === 'creality') {
    files['Metadata/creality.config'] = '<?xml version="1.0" encoding="UTF-8"?><config><metadata key="Company" value="Creality"/><metadata key="Application" value="Creality_Print"/><metadata key="FileVersion" value="1.0"/><metadata key="FileType" value="Undefined"/></config>';
  }
  return files;
}

function package3mf(modelData, options = {}) {
  return storedZip(buildPackage3mfEntries(modelData, options));
}

/**
 * A normal 3MF is an OPC ZIP package. Use DEFLATE for the XML payload instead
 * of storing a 120 MB text model verbatim. This is especially important for
 * multi-region raster jobs: it reduces disk I/O and peak archive buffers while
 * keeping the model XML and triangle topology unchanged.
 */
async function package3mfCompressed(modelData, options = {}) {
  return deflatedZip(buildPackage3mfEntries(modelData, options));
}

function segmentedPartRecords(segmentation) {
  return [
    ...segmentation.male.parts.map((part) => ({ part, id: part.printLayoutId ?? `positive-frame:${part.id}`, name: part.printName ?? `Backing frame ${part.index}`, color: part.printColor ?? '#AAB4BE', group: 'positive-frame' })),
    ...segmentation.female.parts.map((part) => ({ part, id: part.printLayoutId ?? `negative:${part.id}`, name: part.printName ?? `Negative ${part.index}`, color: part.printColor ?? '#9F5952', group: 'negative' })),
    ...segmentation.colourComponents.flatMap((component) => component.segmentation.parts.map((part) => ({ part, id: part.printLayoutId ?? `colour:${component.id}:${part.id}`, name: part.printName ?? `${component.name} ${part.index}`, color: part.printColor ?? component.color, group: `colour:${component.id}` }))),
  ];
}
/** Export one optimally oriented and automatically nested print plate as a 3MF. */
export function exportSegmentedPrintPlate3mfBrowser(segmentation, plateIndex, { title = 'PCP MoldLab print plate', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  requireNativeBambuProfile(targetSlicer, bedProfile, 1);
  if (!segmentation?.enabled || !segmentation.printLayout?.plates?.length) throw new TypeError('A segmented mould with a print layout is required.');
  const plate = segmentation.printLayout.plates.find((item) => item.index === Number(plateIndex) || item.id === plateIndex);
  if (!plate) throw new RangeError(`Print plate ${plateIndex} does not exist.`);
  const records = new Map(segmentedPartRecords(segmentation).map((record) => [record.id, record]));
  const objects = plate.placements.map((placement) => {
    const record = records.get(placement.id);
    if (!record) throw new Error(`Print layout references unknown part ${placement.id}.`);
    return {
      name: record.name, color: record.color, solid: record.part.solid,
      printTransform: { orientation: record.part.printOrientation, rotateXY: placement.rotatedXY, offsetMm: placement.positionMm },
      metadata: { group: record.group, segment: record.part.id, plate: plate.id, orientation: record.part.printOrientation?.id ?? 'native', position: placement.positionMm.join(',') },
    };
  });
  if (!objects.length) throw new Error(`Print plate ${plate.id} is empty.`);
  const modelData = modelXml(objects, `${title} · ${plate.id}`, { bedProfile, bedSizeMm, targetSlicer, channelCount: 1 });
  return package3mf(modelData, { title: `${title} · ${plate.id}`, channelCount: 1, bedProfile, bedSizeMm, targetSlicer });
}

export function exportRasterMould3mfBrowser(mould, { title = 'PCP MoldLab raster mould', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  requireNativeBambuProfile(targetSlicer, bedProfile, mould?.project?.channelCount ?? 1);
  const activeBedProfile = profileWithSegmentationSafeArea(bedProfile, mould?.segmentation);
  if (!mould?.male?.solid || !mould?.female?.solid) throw new TypeError('A complete raster mould set is required.');
  let printParts;
  if (mould.segmentation?.enabled) {
    const segmentation = mould.segmentation;
    const records = new Map(segmentedPartRecords(segmentation).map((record) => [record.id, record]));
    const plates = segmentation.printLayout?.plates ?? [];
    if (!plates.length) throw new TypeError('A segmented mould needs a completed print layout before 3MF export.');

    printParts = plates.flatMap((plate) => plate.placements.map((placement) => {
      const record = records.get(placement.id);
      if (!record) throw new Error(`Print layout references unknown part ${placement.id}.`);
      return {
        name: record.name,
        color: record.color,
        solid: record.part.solid,
        objectGroup: `print-plate-${plate.index}`,
        objectGroupName: `Placa ${plate.index}`,
        plateIndex: plate.index,
        plateName: plate.id,
        printTransform: {
          orientation: record.part.printOrientation,
          rotateXY: placement.rotatedXY,
          offsetMm: placement.positionMm,
        },
        metadata: {
          group: record.group,
          segment: record.part.id,
          plate: plate.id,
          orientation: record.part.printOrientation?.id ?? 'native',
          position: placement.positionMm.join(','),
        },
      };
    }));
  } else {
    printParts = Array.isArray(mould.multicolorComponents) && mould.multicolorComponents.length
      ? [
        { name: mould.maleFrame?.name ?? 'Backing frame with fasteners', color: mould.maleFrame?.color ?? '#AAB4BE', solid: mould.maleFrame?.solid ?? mould.male.solid,
          objectGroup: 'positive-mould-assembly', objectGroupName: 'Matriz macho', plateIndex: 1, plateName: 'Matriz macho', metadata: { part: 'male-frame' } },
        ...mould.multicolorComponents.map((part) => ({
          name: part.name, color: part.color, solid: part.solid,
          objectGroup: 'positive-mould-assembly', objectGroupName: 'Matriz macho', plateIndex: 1, plateName: 'Matriz macho',
          metadata: { part: 'positive-region', regionId: part.id, channel: part.channel, reliefHeightMm: part.heightMm },
        })),
        { name: 'Negative cavity', color: '#9F5952', solid: mould.female.solid,
          objectGroup: 'negative-mould-assembly', objectGroupName: 'Matriz hembra', plateIndex: 2, plateName: 'Matriz hembra', metadata: { part: 'female-cavity' } },
      ]
      : [
        { name: 'Positive former', color: '#6F9B89', solid: mould.male.solid,
          objectGroup: 'positive-mould-assembly', objectGroupName: 'Matriz macho', plateIndex: 1, plateName: 'Matriz macho' },
        { name: 'Negative cavity', color: '#9F5952', solid: mould.female.solid,
          objectGroup: 'negative-mould-assembly', objectGroupName: 'Matriz hembra', plateIndex: 2, plateName: 'Matriz hembra' },
      ];
  }
  if (mould.loosePinsSolid) printParts.push({
    name: 'Pasadores de registro independientes', color: '#C6A76B', solid: mould.loosePinsSolid,
    objectGroup: 'positive-mould-assembly', objectGroupName: 'Matriz macho', plateIndex: 1, plateName: 'Matriz macho',
    metadata: { group: 'registration-hardware', component: 'loose-alignment-pins', count: mould.metadata?.loosePins?.count ?? null },
  });
  const portableCore = !hasCompleteSlicerProfileBundle(bedProfile, mould.project?.channelCount ?? 1);
  if (portableCore && !mould.segmentation?.enabled) {
    // Unsegmented tooling is packed onto one portable plate. A segmented job
    // already has authoritative per-plate placements; preserve those groups
    // instead of collapsing twelve printable plates into one impossible bed.
    printParts = packObjectGroupsForPlates(printParts, { bedProfile, bedSizeMm, gapMm: 5 });
  }
  const channelCount = mould.project?.channelCount ?? 1;
  const channelColors = mould.source?.channelColors ?? [];
  const exportOptions = { bedProfile: activeBedProfile, bedSizeMm, targetSlicer, portableCore, channelCount, channelColors };
  const modelData = modelXml(printParts, title, exportOptions);
  return package3mf(modelData, { ...exportOptions, title });
}

/**
 * Complete offline manufacturing hand-off: both STL halves, one combined
 * 3MF, a machine-readable JSON manifest and an HTML inspection sheet.
 */
export function exportRasterMouldPackageBrowser(mould, { title = 'PCP MoldLab manufacturing kit', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  if (!mould?.male?.solid || !mould?.female?.solid || !mould?.project) {
    throw new TypeError('A complete MoldLab mould and project are required.');
  }
  const activeBedProfile = profileWithSegmentationSafeArea(bedProfile, mould.segmentation);
  const safeTitle = String(title || 'PCP MoldLab manufacturing kit').slice(0, 120);
  const maleStl = exportBinaryStlBrowser(mould.male.solid, `${safeTitle} · positive former`);
  const femaleStl = exportBinaryStlBrowser(mould.female.solid, `${safeTitle} · negative cavity`);
  const combined3mf = exportRasterMould3mfBrowser(mould, { title: safeTitle, bedProfile: activeBedProfile, bedSizeMm, targetSlicer });
  const venting = mould.metadata?.vacuumVentilation ?? { ventCount: 0, channelCount: 0, vents: [], channels: [] };
  const segmentationReport = mould.segmentation?.enabled ? summariseSegmentation(mould.segmentation) : { enabled: false };
  const manifest = {
    schema: 'pcp-moldlab-manufacturing-kit-1.1',
    application: 'Print Cost & Profit · MoldLab Independent Core',
    engineVersion: mould.version ?? '2.9.0',
    title: safeTitle,
    units: 'mm',
    source: mould.source,
    scaling: mould.scaling,
    plate: mould.project.plate,
    printMode: mould.project.printMode,
    channelCount: mould.project.channelCount,
    regions: mould.project.regions.map((region) => ({
      id: region.id, name: region.name, color: region.color, channel: region.channel,
      reliefHeightMm: region.height, profile: region.profile, topScale: region.topScale ?? 1, draft: region.draft ?? null,
      areaPixels: region.source?.areaPixels ?? null,
      areaPercent: region.source?.areaPercent ?? null,
    })),
    tooling: mould.project.tooling,
    segmentation: segmentationReport,
    printLayout: segmentationReport.enabled ? segmentationReport.printLayout : null,
    printability: segmentationReport.enabled ? segmentationReport.printability : null,
    assemblyInterfaces: segmentationReport.enabled ? segmentationReport.interfaces : [],
    parts: {
      positive: { file: 'parts/macho.stl', ...mould.male.summary },
      negative: { file: 'parts/hembra.stl', ...mould.female.summary },
      combined: 'assembly/conjunto.3mf',
      colourComponents: (mould.multicolorComponents ?? []).map((part) => ({ id: part.id, name: part.name, color: part.color, channel: part.channel, heightMm: part.heightMm, triangles: part.summary?.triangles ?? part.solid?.numTri?.() ?? null })),
      registrationPins: mould.loosePinsSolid ? { file: 'parts/pines-registro.stl', ...(mould.metadata?.loosePins ?? {}) } : null,
      segmented: segmentationReport.enabled ? { totalParts: segmentationReport.totalParts, connectorInterfaces: segmentationReport.connectorInterfaces, connectorCount: segmentationReport.connectorCount, allFitBed: segmentationReport.allFitBed, printPlateCount: segmentationReport.printPlateCount, printPlacedCount: segmentationReport.printPlacedCount, printUnplacedCount: segmentationReport.printUnplacedCount, nestingMode: segmentationReport.nestingMode, printability: segmentationReport.printability } : null,
    },
    draftProfile: { mode: mould.source?.draftMode ?? 'none', angleDegrees: mould.source?.draftAngleDegrees ?? 0, regionProfiles: mould.project.regions.map((region) => ({ id: region.id, profile: region.profile ?? 'flat', topScale: region.topScale ?? 1, draft: region.draft ?? null })) },
    machineProfile: mould.project.printMode === 'multicolor'
      ? { mode: 'multicolor', channels: mould.project.channelCount, recommendedExport: '3MF' }
      : { mode: 'monocolor', channels: 1, recommendedExport: 'STL' },
    vacuumVentilation: {
      ...venting,
      vents: venting.vents ?? [],
      channels: venting.channels ?? [],
    },
    manufacturingReadiness: mould.readiness ?? null,
    toolReleaseAnalysis: mould.releaseAnalysis ?? null,
    notices: mould.notices ?? [],
    validation: {
      positiveManifoldStatus: mould.male.summary?.status ?? 'unknown',
      negativeManifoldStatus: mould.female.summary?.status ?? 'unknown',
      bothSolidsValid: mould.male.summary?.status === 'NoError' && mould.female.summary?.status === 'NoError',
    },
  };
  const esc = (value) => xmlEscape(value);
  const readinessWarnings = mould.readiness?.warnings ?? [];
  const readinessErrors = mould.readiness?.errors ?? [];
  const releaseWarnings = mould.releaseAnalysis?.warnings ?? [];
  const releaseSummary = mould.releaseAnalysis?.summary ?? null;
  const rows = [
    ['Ancho de diseño', `${mould.project.plate.width.toFixed(2)} mm`],
    ['Fondo de diseño', `${mould.project.plate.depth.toFixed(2)} mm`],
    ['Espesor de lámina', `${mould.project.plate.thickness.toFixed(2)} mm`],
    ['Regiones incluidas', String(mould.project.regions.length)],
    ['Respiraderos', String(venting.ventCount ?? 0)],
    ['Canales de vacío', String(venting.channelCount ?? 0)],
    ...(releaseSummary ? [['Dirección de desmoldeo sugerida', releaseSummary.recommendedAxis], ['Área candidata a socavado', `${releaseSummary.undercutAreaPercent}%`], ['Área con ángulo de salida bajo', `${releaseSummary.lowDraftAreaPercent}%`]] : []),
    ['Volumen macho', `${mould.male.summary.volumeMm3.toFixed(1)} mm³`],
    ['Volumen hembra', `${mould.female.summary.volumeMm3.toFixed(1)} mm³`],
  ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`).join('');
  const printabilityWarnings = segmentationReport.enabled ? (segmentationReport.printability?.warnings ?? []) : [];
  const issueItems = [...readinessErrors, ...readinessWarnings, ...releaseWarnings, ...printabilityWarnings].map((issue) =>
    `<li><strong>${esc(issue.code)}</strong> · ${esc(issue.path ?? '')}</li>`).join('');
  const segmentedFiles = {};
  if (segmentationReport.enabled) {
    for (const [group, segmented] of [['positive-frame', mould.segmentation.male], ['negative', mould.segmentation.female]]) {
      for (const part of segmented.parts) {
        const path = `parts/segmented/${group}/${String(part.index).padStart(3, '0')}_${part.id}.stl`;
        segmentedFiles[path] = exportBinaryStlBrowser(part.solid, `${safeTitle} · ${group} ${part.index}`, { orientation: part.printOrientation, rotateXY: part.printPlacement?.rotatedXY });
      }
    }
    for (const component of mould.segmentation.colourComponents) {
      for (const part of component.segmentation.parts) {
        const path = `parts/segmented/colour/${component.id}/${String(part.index).padStart(3, '0')}_${part.id}.stl`;
        segmentedFiles[path] = exportBinaryStlBrowser(part.solid, `${safeTitle} · ${component.name} ${part.index}`, { orientation: part.printOrientation, rotateXY: part.printPlacement?.rotatedXY });
      }
    }
  }
  const segmentedRows = segmentationReport.enabled ? [
    ['Piezas imprimibles divididas', String(segmentationReport.totalParts)],
    ['Bloques de bastidor positivo', String(mould.segmentation.male.totalParts)],
    ['Bloques de regiones de color', String(mould.segmentation.colourComponents.reduce((sum, component) => sum + component.segmentation.totalParts, 0))],
    ['Bloques de cavidad negativa', String(mould.segmentation.female.totalParts)],
    ['Interfaces con uniones', String(segmentationReport.connectorInterfaces)],
    ['Pasadores y alojamientos', String(segmentationReport.connectorCount)],
    ['Todas las piezas caben en la cama', segmentationReport.allFitBed ? 'Sí' : 'No'],
    ['Placas de impresión planificadas', String(segmentationReport.printPlateCount ?? 0)],
    ['Piezas colocadas en placas', String(segmentationReport.printPlacedCount ?? 0)],
    ['Piezas sin colocar', String(segmentationReport.printUnplacedCount ?? 0)],
    ['Método de anidado', String(segmentationReport.nestingMode ?? 'rectangular-fallback')],
    ['Piezas con soportes que revisar', String(segmentationReport.printability?.supportRecommendedParts ?? 0)],
    ['Piezas con estabilidad baja', String(segmentationReport.printability?.lowStabilityParts ?? 0)],
    ['Riesgo ponderado de voladizo', `${segmentationReport.printability?.weightedOverhangRiskPercent ?? 0}%`],
  ].map(([label, value]) => `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>`).join('') : '';
  const reportHtml = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(safeTitle)}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:900px;margin:32px auto;padding:0 20px;color:#20313b}h1{font-size:25px}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{text-align:left;padding:9px 12px;border-bottom:1px solid #d8e1e4}th{width:48%;background:#f3f7f8}.notice{padding:12px 15px;background:#fff5e5;border-left:4px solid #bc8735;margin:18px 0}code{background:#eef3f4;padding:2px 4px;border-radius:4px}</style><h1>${esc(safeTitle)}</h1><p>Paquete de fabricación generado por PCP MoldLab. Unidades: milímetros.</p><table>${rows}${segmentedRows}</table><h2>Archivos incluidos</h2><ul><li><code>parts/macho.stl</code> · matriz positiva completa (referencia)</li><li><code>parts/hembra.stl</code> · matriz negativa completa (referencia)</li><li><code>parts/segmented/</code> · bloques STL separados y mecanizados con uniones</li><li><code>assembly/conjunto.3mf</code> · conjunto de piezas posicionadas y coloreadas</li><li><code>print-plates/</code> · placas 3MF con orientación y distribución optimizadas</li><li><code>assembly/guia-montaje.html</code> · orden de ensamblaje y uniones entre bloques</li><li><code>manufacturing.json</code> · cotas, regiones, respiraderos, segmentación y validación</li></ul><h2>Comprobaciones</h2><p>Dirección de desmoldeo recomendada: <strong>${esc(releaseSummary?.recommendedAxis ?? 'No disponible')}</strong> · Socavados bloqueados: ${esc(releaseSummary?.undercutFaces ?? '—')} · Superficie con poca salida: ${esc(releaseSummary?.lowDraftAreaPercent ?? '—')}%</p><p>Estado Manifold macho: <strong>${esc(mould.male.summary.status)}</strong> · hembra: <strong>${esc(mould.female.summary.status)}</strong></p><p>Errores de preparación: ${readinessErrors.length} · advertencias: ${readinessWarnings.length}</p><ul>${issueItems || '<li>Sin incidencias geométricas registradas.</li>'}</ul><div class="notice"><strong>Importante:</strong> la revisión geométrica no sustituye una prueba física. Verifica estanqueidad, distribución real del vacío, espesor de lámina, temperatura, desmoldeo y resistencia antes de usar el molde en producción.</div><p>El detalle completo de cada respiradero y canal está en <code>manufacturing.json</code>.</p></html>`;
  const printPlateFiles = {};
  if (segmentationReport.enabled) {
    for (const plate of mould.segmentation.printLayout?.plates ?? []) {
      printPlateFiles[`print-plates/${plate.id}.3mf`] = exportSegmentedPrintPlate3mfBrowser(mould.segmentation, plate.index, { title: safeTitle, bedProfile: activeBedProfile, bedSizeMm, targetSlicer });
    }
  }
  const interfaceRows = (segmentationReport.interfaces ?? []).map((item) => `<tr><td>${esc(item.assemblySequence)}</td><td>${esc(item.group)}</td><td>${esc(item.partA)}</td><td>${esc(item.partB)}</td><td>${esc(item.axis.toUpperCase())}</td><td>${esc(item.connectorCount)}</td><td>${esc(item.diameterMm)} mm</td><td>${esc(item.clearanceMm)} mm</td></tr>`).join('');
  const placementRows = (segmentationReport.parts ?? []).map((part) => `<tr><td>${esc(part.id)}</td><td>${esc(part.printPlateId ?? 'Sin asignar')}</td><td>${esc(part.printOrientation?.id ?? '—')}</td><td>${(part.printOrientation?.orientedSizeMm ?? []).map((v) => `${Number(v).toFixed(1)}`).join(' × ')} mm</td><td>${esc(part.printability?.overhangRiskPercent ?? 0)}%</td><td>${esc(part.printability?.contactAreaMm2 ?? 0)} mm²</td><td>${part.printability?.supportRecommended ? 'Revisar' : 'Sin aviso'}</td></tr>`).join('');
  const assemblyGuide = `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(safeTitle)} · Montaje</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:1000px;margin:32px auto;padding:0 20px;color:#20313b}table{border-collapse:collapse;width:100%;margin:18px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #d8e1e4}th{background:#f3f7f8}.note{background:#eef5ff;padding:12px;border-left:4px solid #4779b8}</style><h1>Guía de montaje · ${esc(safeTitle)}</h1><p>Unidades: milímetros. Imprime los archivos de <code>print-plates/</code> y confirma que cada placa corresponde a la cama configurada.</p><h2>Orden de impresión</h2><p>Placas: ${esc(segmentationReport.printPlateCount ?? 0)} · piezas asignadas: ${esc(segmentationReport.printPlacedCount ?? 0)} · sin asignar: ${esc(segmentationReport.printUnplacedCount ?? 0)} · nesting: ${esc(segmentationReport.nestingMode ?? 'rectangular-fallback')}</p><p>Revisar soportes en ${esc(segmentationReport.printability?.supportRecommendedParts ?? 0)} piezas · riesgo de voladizo ponderado: ${esc(segmentationReport.printability?.weightedOverhangRiskPercent ?? 0)}% · piezas con contacto bajo: ${esc(segmentationReport.printability?.lowStabilityParts ?? 0)}</p><table><tr><th>Pieza</th><th>Placa</th><th>Orientación</th><th>Volumen orientado</th><th>Voladizo</th><th>Contacto cama</th><th>Soportes</th></tr>${placementRows}</table><h2>Uniones y montaje</h2><p>Empareja cada pasador con el alojamiento de su mismo identificador de interfaz. Presenta las piezas sin forzar; comprueba tolerancia y holgura antes del montaje definitivo.</p><table><tr><th>Paso</th><th>Grupo</th><th>Pieza con pasadores</th><th>Pieza con alojamientos</th><th>Eje</th><th>Pasadores</th><th>Diámetro</th><th>Holgura</th></tr>${interfaceRows || '<tr><td colspan="8">No se generaron interfaces mecánicas.</td></tr>'}</table><div class="note"><strong>Control obligatorio:</strong> verifica el ajuste real, la resistencia de las uniones, el vacío y la estanqueidad con una prueba física antes de utilizar el molde.</div></html>`;
  return storedZip({
    ...printPlateFiles,
    ...(segmentationReport.enabled ? { 'assembly/guia-montaje.html': encoder.encode(assemblyGuide) } : {}),
    'README-FABRICACION.html': reportHtml,
    'manufacturing.json': JSON.stringify(manifest, null, 2),
    'parts/macho.stl': maleStl,
    'parts/hembra.stl': femaleStl,
    ...(mould.loosePinsSolid ? { 'parts/pines-registro.stl': exportBinaryStlBrowser(mould.loosePinsSolid, `${safeTitle} · pasadores de registro`) } : {}),
    'assembly/conjunto.3mf': combined3mf,
    ...(segmentationReport.enabled ? { 'segmentation.json': JSON.stringify(segmentationReport, null, 2), 'print-layout.json': JSON.stringify(segmentationReport.printLayout, null, 2) } : {}),
    ...segmentedFiles,
  });
}

/** Export both formed faces on one conventional plate; tooling is delivered separately in the kit. */
export async function exportAutomaticThermoform3mfBrowser(workflow, { title = 'PCP MoldLab automatic thermoform', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  if (!workflow?.formedModel?.bodies?.length || !workflow?.male?.solid || !workflow?.female?.solid) {
    throw new TypeError('A completed automatic Thermoform workflow is required.');
  }
  assertAutomaticPreviewParity(workflow);
  const plateFiles = await exportAutomaticManufacturingMultiPlate3mfBrowser(workflow, title, {
    bedProfile, bedSizeMm, targetSlicer, onlyLaminate: true,
  });
  const laminate = plateFiles['01_PROYECTO/01_Laminas.3mf'];
  if (!(laminate instanceof Uint8Array)) throw new Error('The one-plate laminate 3MF could not be generated.');
  return laminate;
}

/** Export the entire manufacturing project as ONE native multi-plate 3MF. */
export async function exportAutomaticThermoformProject3mfBrowser(workflow, { title = 'PCP MoldLab complete multi-plate project', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  if (!workflow?.formedModel?.bodies?.length || !workflow?.male?.solid || !workflow?.female?.solid) {
    throw new TypeError('A completed automatic Thermoform workflow is required.');
  }
  const channelCount = workflow.project?.channelCount ?? 1;
  if (!hasCompleteSlicerProfileBundle(bedProfile, channelCount)) {
    throw new Error('El proyecto multiplaca necesita los perfiles completos de máquina, proceso y todos los canales del laminador seleccionado. Comprueba los perfiles antes de exportar.');
  }
  assertAutomaticPreviewParity(workflow);
  const files = await exportAutomaticManufacturingMultiPlate3mfBrowser(workflow, title, {
    bedProfile, bedSizeMm, targetSlicer, onlyLaminate: false, includeIndividualPlateFiles: false,
  });
  const project = files['01_PROYECTO/00_Proyecto_multiplaca.3mf'];
  if (!(project instanceof Uint8Array)) throw new Error('No se pudo construir el proyecto 3MF con todas las placas.');
  return project;
}

/** Export a three-category manufacturing project with real plate membership. */
function createReflectedToolSolid(runtime, sourceSolid, axis, orientation, offsetKey) {
  if (!runtime?.Manifold?.ofMesh || !sourceSolid?.getMesh || !Array.isArray(axis?.p) || !Array.isArray(axis?.t)) {
    throw new TypeError('A valid MoldLab runtime, tool mesh and rear-face mirror axis are required.');
  }
  let unshifted = null;
  let sourceFrame = sourceSolid;
  let reflected = null;
  let rotated = null;
  let finalSolid = null;
  const applied = Boolean(orientation?.applied && Array.isArray(orientation.rotationDegrees));
  try {
    if (applied) {
      const offset = Number(orientation[offsetKey] ?? 0);
      unshifted = sourceSolid.translate([0, 0, -offset]);
      sourceFrame = unshifted.rotate(orientation.rotationDegrees.map((value) => -Number(value || 0)));
    }
    const reflectedMesh = reflectTriangleMesh(manifoldSolidToTriangleMesh(sourceFrame), axis);
    reflected = runtime.Manifold.ofMesh({
      numProp: 3,
      vertProperties: reflectedMesh.vert,
      triVerts: reflectedMesh.tri,
    });
    if (reflected.status?.() && reflected.status() !== 'NoError') throw new Error(`El molde posterior reflejado no es válido (${reflected.status()}).`);
    if (reflected.isEmpty?.() || !(reflected.volume() > 0)) throw new Error('El molde posterior reflejado está vacío.');
    if (applied) {
      rotated = reflected.rotate(orientation.rotationDegrees);
      const minZ = Number(rotated.boundingBox().min[2]);
      finalSolid = rotated.translate([0, 0, -minZ]);
    } else {
      const minZ = Number(reflected.boundingBox().min[2]);
      finalSolid = reflected.translate([0, 0, -minZ]);
    }
    if (finalSolid.status?.() && finalSolid.status() !== 'NoError') {
      throw new Error(`El molde posterior orientado no es válido (${finalSolid.status()}).`);
    }
    if (finalSolid.isEmpty?.() || !(finalSolid.volume() > 0)) throw new Error('El molde posterior orientado está vacío.');
    return finalSolid;
  } catch (error) {
    try { finalSolid?.delete?.(); } catch {}
    throw error;
  } finally {
    try { sourceFrame !== sourceSolid && sourceFrame?.delete?.(); } catch {}
    try { unshifted?.delete?.(); } catch {}
    try { rotated?.delete?.(); } catch {}
    try { reflected?.delete?.(); } catch {}
  }
}

function createMirroredModifierObjects(runtime, modifierSet, workflow) {
  if (!workflow?.rearFormedModel?.bodies?.length) return { objects: [], dispose() {} };
  const axis = workflow.automaticWorkflow?.rearFace?.axis;
  if (!Array.isArray(axis?.p) || !Array.isArray(axis?.t)) {
    throw new TypeError('No se puede exportar la lámina posterior sin un eje de espejo válido.');
  }
  const orientation = workflow.pullAxisOrientation;
  const owned = [];
  try {
    const objects = modifierSet.objects.map((object) => {
      const reflectedMesh = reflectTriangleMesh(manifoldSolidToTriangleMesh(object.solid), axis);
      const reflectedSource = runtime.Manifold.ofMesh({
        numProp: 3,
        vertProperties: reflectedMesh.vert,
        triVerts: reflectedMesh.tri,
      });
      let solid = reflectedSource;
      try {
        if (orientation?.applied) {
          solid = transformSolidForPullAxis(reflectedSource, orientation, {
            zOffsetMm: orientation.formedGroupZOffsetMm,
          });
          reflectedSource.delete();
        }
        owned.push(solid);
        return {
          ...object,
          name: `${object.name} · posterior`,
          solid,
          objectGroup: 'formed-sheet-rear',
          objectGroupName: 'Lámina posterior',
          metadata: { ...(object.metadata ?? {}), assembly: 'formed-zone-modifier-rear', side: 'rear' },
        };
      } catch (error) {
        try { solid !== reflectedSource && solid.delete(); } catch {}
        try { reflectedSource.delete(); } catch {}
        throw error;
      }
    });
    return { objects, dispose() { for (const solid of owned.splice(0)) try { solid.delete(); } catch {} } };
  } catch (error) {
    for (const solid of owned.splice(0)) try { solid.delete(); } catch {}
    throw error;
  }
}

export function calculateObjectPrintBounds(object) {
  if (!object?.solid || typeof object.solid.boundingBox !== 'function') {
    throw new TypeError('A printable object with a solid boundingBox() is required.');
  }
  const box = object.solid.boundingBox();
  const rawMin = [0, 1, 2].map((axis) => Number(box.min[axis]));
  const rawMax = [0, 1, 2].map((axis) => Number(box.max[axis]));
  if (![...rawMin, ...rawMax].every(Number.isFinite)) throw new TypeError('The printable solid has invalid bounds.');
  const transform = object.printTransform ?? {};
  const orientation = transform.orientation;
  let min = rawMin.slice(), max = rawMax.slice();
  if (Array.isArray(orientation?.axisMap)) {
    if (orientation.axisMap.length !== 3 || !orientation.axisMap.every((axis) => Number.isInteger(axis) && axis >= 0 && axis <= 2)
      || new Set(orientation.axisMap).size !== 3) {
      throw new TypeError('The print orientation axis map must be a permutation of X, Y and Z.');
    }
    const corners = [];
    for (const x of [rawMin[0], rawMax[0]]) for (const y of [rawMin[1], rawMax[1]]) for (const z of [rawMin[2], rawMax[2]]) {
      let point = orientation.axisMap.map((sourceAxis, destinationAxis) => {
        const source = [x, y, z][sourceAxis];
        return source * (destinationAxis === 2 && orientation.flipZ ? -1 : 1);
      });
      if (transform.rotateXY) point = [point[1], -point[0], point[2]];
      corners.push(point);
    }
    min = [0, 1, 2].map((axis) => Math.min(...corners.map((point) => point[axis])));
    max = [0, 1, 2].map((axis) => Math.max(...corners.map((point) => point[axis])));
    // mesh() normalises oriented vertices to their transformed minimum before
    // applying offsetMm. Mirror that rule here so plate packing predicts the
    // exact bounds that are written into the 3MF.
    max = max.map((value, axis) => value - min[axis]);
    min = [0, 0, 0];
  }
  const offset = [0, 1, 2].map((axis) => Number(transform.offsetMm?.[axis] ?? 0));
  if (!offset.every(Number.isFinite)) throw new TypeError('The print transform offset must contain finite coordinates.');
  return {
    min: min.map((value, axis) => value + offset[axis]),
    max: max.map((value, axis) => value + offset[axis]),
  };
}

function groupBounds(objects) {
  const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const object of objects) {
    const objectBounds = calculateObjectPrintBounds(object);
    for (let axis = 0; axis < 3; axis += 1) {
      bounds.min[axis] = Math.min(bounds.min[axis], objectBounds.min[axis]);
      bounds.max[axis] = Math.max(bounds.max[axis], objectBounds.max[axis]);
    }
  }
  return bounds;
}

/**
 * Arrange object groups on each slicer plate without altering the source solids.
 * Every component in a composite laminate receives the same XY offset.
 */
function packObjectGroupsForPlates(objects, { bedProfile = null, bedSizeMm = undefined, gapMm = 5 } = {}) {
  const { width, depth } = resolveBedDimensions({ bedProfile, bedSizeMm });
  const safe = calculateSafePrintableRectangle(bedProfile, width, depth);
  const plateGroups = new Map();
  for (const object of objects) {
    const plate = Number(object.plateIndex ?? 1);
    const group = String(object.objectGroup ?? object.name ?? `object-${plateGroups.size}`);
    const key = `${plate}::${group}`;
    if (!plateGroups.has(key)) plateGroups.set(key, { plate, key, objects: [] });
    plateGroups.get(key).objects.push(object);
  }
  const byPlate = new Map();
  for (const group of plateGroups.values()) {
    if (!byPlate.has(group.plate)) byPlate.set(group.plate, []);
    byPlate.get(group.plate).push(group);
  }
  const output = [];
  for (const [plate, groups] of byPlate) {
    let cursorX = 0, cursorY = 0, rowDepth = 0;
    for (const group of groups) {
      const bounds = groupBounds(group.objects);
      const objectWidth = bounds.max[0] - bounds.min[0];
      const objectDepth = bounds.max[1] - bounds.min[1];
      if (objectWidth > safe.width || objectDepth > safe.depth) {
        throw new RangeError(`El objeto ${group.objects[0].objectGroupName ?? group.objects[0].name} no cabe en la zona de impresión segura.`);
      }
      if (cursorX > 0 && cursorX + objectWidth > safe.width) {
        cursorX = 0;
        cursorY += rowDepth + gapMm;
        rowDepth = 0;
      }
      if (cursorY + objectDepth > safe.depth) {
        throw new RangeError(`La bandeja ${group.objects[0].plateName ?? plate} no tiene espacio para colocar todos sus objetos.`);
      }
      // Every independently placed assembly must touch the bed. The previous
      // zero Z offset left short loose parts (notably registration pins)
      // floating at their source Z height. Preserve relative Z inside each
      // assembly while normalising that assembly's own minimum to Z0.
      const offsetMm = [cursorX - bounds.min[0], cursorY - bounds.min[1], -bounds.min[2]];
      for (const object of group.objects) {
        const previous = object.printTransform?.offsetMm ?? [0, 0, 0];
        output.push({
          ...object,
          printTransform: {
            ...(object.printTransform ?? {}),
            offsetMm: [
              Number(previous[0] ?? 0) + offsetMm[0],
              Number(previous[1] ?? 0) + offsetMm[1],
              Number(previous[2] ?? 0) + offsetMm[2],
            ],
          },
        });
      }
      cursorX += objectWidth + gapMm;
      rowDepth = Math.max(rowDepth, objectDepth);
    }
  }
  return output;
}

function exportAutomaticSingleLamina3mfBrowser(workflow, side, {
  title = 'MoldLab laminate',
  bedProfile = null,
  bedSizeMm = undefined,
  targetSlicer = bedProfile?.slicer ?? 'auto',
} = {}) {
  requireNativeBambuProfile(targetSlicer, bedProfile, workflow?.project?.channelCount ?? 1);
  const runtime = workflow.runtime ?? workflow.wasm ?? workflow.manifoldRuntime;
  const isRear = side === 'rear';
  if (isRear && !workflow.rearFormedModel?.bodies?.length) {
    throw new TypeError('The automatic workflow has no rear laminate to export.');
  }
  const modifierSet = createLegacyZoneModifierObjects(runtime, workflow);
  let rearModifierSet = null;
  let mergedSet = null;
  try {
    const bodies = isRear ? workflow.rearFormedModel.bodies : workflow.formedModel.bodies;
    let modifiers = modifierSet.objects;
    if (isRear) {
      rearModifierSet = createMirroredModifierObjects(runtime, modifierSet, workflow);
      modifiers = rearModifierSet.objects;
    }
    const group = isRear ? 'lamina-posterior' : 'lamina-delantera';
    const plateName = isRear ? 'Lámina posterior' : 'Lámina delantera';
    const portableCore = !hasCompleteSlicerProfileBundle(bedProfile, workflow.project?.channelCount ?? 1);
    const heightPlan = supportsNativeSingleNozzleLayerChanges(bedProfile, targetSlicer, workflow.project?.channelCount ?? 1) ? buildFilamentHeightPlan(workflow) : null;
    mergedSet = createMergedLaminateBodyObjects(runtime, bodies, {
      workflow, group, groupName: plateName, plateIndex: 1, plateName,
      side: isRear ? 'rear' : 'front', heightPlan,
    });
    const objects = [
      ...mergedSet.objects,
      ...modifiers.map((object) => ({
        ...object, objectGroup: group, objectGroupName: plateName, plateIndex: 1, plateName,
      })),
    ];
    const printableObjects = portableCore ? objects.filter((object) => object.modifier !== true && object.metadata?.modifier !== true) : objects;
    const channelColors = resolveWorkflowChannelColors(workflow);
    const model = modelXml(printableObjects, title, { bedProfile, bedSizeMm, targetSlicer, portableCore, channelCount: workflow.project?.channelCount ?? 1, channelColors });
    return package3mf(model, {
      title, bedProfile, bedSizeMm, targetSlicer, portableCore,
      channelCount: workflow.project?.channelCount ?? 1,
      channelColors,
    });
  } finally {
    mergedSet?.dispose();
    rearModifierSet?.dispose();
    modifierSet.dispose();
  }
}
async function exportAutomaticManufacturingMultiPlate3mfBrowser(workflow, title, { bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto', onlyLaminate = false, includeIndividualPlateFiles = true } = {}) {
  requireNativeBambuProfile(targetSlicer, bedProfile, workflow?.project?.channelCount ?? 1);
  const runtime = workflow.runtime ?? workflow.wasm ?? workflow.manifoldRuntime;
  const portableCore = !hasCompleteSlicerProfileBundle(bedProfile, workflow.project?.channelCount ?? 1);
  const modifierSet = createLegacyZoneModifierObjects(runtime, workflow);
  let rearModifierSet = null;
  const rearTools = [];
  let mergedFront = null;
  let mergedRear = null;
  try {
    rearModifierSet = createMirroredModifierObjects(runtime, modifierSet, workflow);
    const objects = [];
    const channelColors = resolveWorkflowChannelColors(workflow);
    const heightPlan = supportsNativeSingleNozzleLayerChanges(bedProfile, targetSlicer, workflow.project?.channelCount ?? 1) ? buildFilamentHeightPlan(workflow) : null;
    mergedFront = createMergedLaminateBodyObjects(runtime, workflow.formedModel.bodies, {
      workflow, group: 'lamina-delantera', groupName: 'Lámina delantera',
      plateIndex: 1, plateName: 'Láminas', side: 'front', heightPlan,
    });
    const frontSheet = [
      ...mergedFront.objects,
      ...modifierSet.objects.map((object) => ({
        ...object, objectGroup: 'lamina-delantera', objectGroupName: 'Lámina delantera',
        plateIndex: 1, plateName: 'Láminas',
      })),
    ];
    objects.push(...frontSheet);

    if (workflow.rearFormedModel?.bodies?.length) {
      mergedRear = createMergedLaminateBodyObjects(runtime, workflow.rearFormedModel.bodies, {
        workflow, group: 'lamina-posterior', groupName: 'Lámina posterior',
        plateIndex: 1, plateName: 'Láminas', side: 'rear', heightPlan,
      });
      objects.push(...mergedRear.objects);
      objects.push(...rearModifierSet.objects.map((object) => ({
        ...object, objectGroup: 'lamina-posterior', objectGroupName: 'Lámina posterior',
        plateIndex: 1, plateName: 'Láminas',
      })));
    }

    if (!onlyLaminate) {
      objects.push({
        name: 'Molde macho · delantero', color: '#AAB4BE', solid: workflow.male.solid,
        objectGroup: 'molde-macho-delantero', objectGroupName: 'Molde macho delantero', plateIndex: 2, plateName: 'Moldes adelante',
        metadata: { assembly: 'tooling-front', part: 'male' },
      });
      objects.push({
        name: 'Molde hembra · delantero', color: '#9F5952', solid: workflow.female.solid,
        objectGroup: 'molde-hembra-delantero', objectGroupName: 'Molde hembra delantero', plateIndex: 2, plateName: 'Moldes adelante',
        metadata: { assembly: 'tooling-front', part: 'female' },
      });
      if (workflow.rearFormedModel?.bodies?.length) {
        const axis = workflow.automaticWorkflow?.rearFace?.axis;
        const rearMale = createReflectedToolSolid(runtime, workflow.male.solid, axis, workflow.pullAxisOrientation, 'positiveToolZOffsetMm');
        rearTools.push(rearMale);
        const rearFemale = createReflectedToolSolid(runtime, workflow.female.solid, axis, workflow.pullAxisOrientation, 'negativeToolZOffsetMm');
        rearTools.push(rearFemale);
        objects.push({
          name: 'Molde macho · posterior', color: '#AAB4BE', solid: rearMale,
          objectGroup: 'molde-macho-posterior', objectGroupName: 'Molde macho posterior', plateIndex: 3, plateName: 'Moldes atrás',
          metadata: { assembly: 'tooling-rear', part: 'male' },
        });
        objects.push({
          name: 'Molde hembra · posterior', color: '#9F5952', solid: rearFemale,
          objectGroup: 'molde-hembra-posterior', objectGroupName: 'Molde hembra posterior', plateIndex: 3, plateName: 'Moldes atrás',
          metadata: { assembly: 'tooling-rear', part: 'female' },
        });
      }
      const loosePlateIndex = workflow.rearFormedModel?.bodies?.length ? 4 : 3;
      const loosePlateName = 'Piezas sueltas';
      for (const [index, item] of (workflow.looseHardware ?? []).entries()) {
        objects.push({
          name: item.name ?? item.id, color: item.color ?? '#B7BCC5', solid: item.solid,
          objectGroup: `hardware-${item.id ?? index}`, objectGroupName: item.name ?? item.id,
          plateIndex: loosePlateIndex, plateName: loosePlateName,
          metadata: { assembly: 'hardware', part: item.accessoryRole ?? item.id, side: item.side ?? 'front' },
        });
      }
      if (workflow.loosePinsSolid) objects.push({
        name: 'Pasadores de registro', color: '#D8D8D8', solid: workflow.loosePinsSolid,
        objectGroup: 'registration-pins', objectGroupName: 'Pasadores de registro',
        plateIndex: loosePlateIndex, plateName: loosePlateName,
        metadata: { assembly: 'hardware', part: 'registration-pins' },
      });
    }

    const printableObjects = portableCore ? objects.filter((object) => object.modifier !== true && object.metadata?.modifier !== true) : objects;
    const packed = packObjectGroupsForPlates(printableObjects, { bedProfile, bedSizeMm, gapMm: 5 });
    const customGcodePerLayer = buildCustomGcodePerLayer(workflow, { bedProfile, targetSlicer });
    const plateRecords = [...new Map(packed.map((object) => [
      Number(object.plateIndex),
      { index: Number(object.plateIndex), name: String(object.plateName ?? `Placa ${object.plateIndex}`) },
    ])).values()].sort((a, b) => a.index - b.index);
    const fileForPlate = (plate) => {
      const key = plate.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      if (key.includes('lamin')) return '01_PROYECTO/01_Laminas.3mf';
      if (key.includes('moldes adelante')) return '01_PROYECTO/02_Moldes_delanteros.3mf';
      if (key.includes('moldes atras')) return '01_PROYECTO/03_Moldes_traseros.3mf';
      if (key.includes('piezas sueltas')) return '01_PROYECTO/04_Piezas_sueltas.3mf';
      throw new Error(`Unknown MoldLab print plate: ${plate.name}`);
    };
    const plateFiles = {};
    // Native Orca/Bambu project: all real plate memberships live in one
    // Metadata/model_settings.config, while the root model carries every
    // assembly on the slicer's PartPlate virtual grid. This matches the
    // multi-plate package shipped by the user's working clone (four <plate>
    // entries plus four sets of model_instance records), not four unrelated
    // projects hidden inside an outer ZIP.
    const completeMultiPlatePath = '01_PROYECTO/00_Proyecto_multiplaca.3mf';
    if (!onlyLaminate && !portableCore) {
      const projectTitle = `${title} · Proyecto multiplaca`;
      const projectModel = modelXml(packed, projectTitle, {
        bedProfile, bedSizeMm, targetSlicer, portableCore: false,
        channelCount: workflow.project?.channelCount ?? 1,
        channelColors,
      });
      plateFiles[completeMultiPlatePath] = await package3mfCompressed(projectModel, {
        title: projectTitle, bedProfile, bedSizeMm, targetSlicer, portableCore: false,
        channelCount: workflow.project?.channelCount ?? 1,
        channelColors,
        // Colour-height changes belong to the laminate plate (plater_id 1).
        customGcodePerLayer: customGcodePerLayer,
      });
    }

    // Keep individual plate files as explicit compatibility fallbacks. They
    // are not the primary project: the complete native file above contains
    // all plate tabs together, with the same machine/process/filament bundle.
    if (includeIndividualPlateFiles || onlyLaminate || portableCore) {
      for (const plate of plateRecords) {
        const plateObjects = packed
          .filter((object) => Number(object.plateIndex) === plate.index)
          .map((object) => ({ ...object, plateIndex: 1, plateName: plate.name }));
        if (!plateObjects.length) continue;
        const plateTitle = `${title} · ${plate.name}`;
        const plateModel = modelXml(plateObjects, plateTitle, { bedProfile, bedSizeMm, targetSlicer, portableCore, channelCount: workflow.project?.channelCount ?? 1, channelColors });
        plateFiles[fileForPlate(plate)] = await package3mfCompressed(plateModel, {
          title: plateTitle, bedProfile, bedSizeMm, targetSlicer, portableCore,
          channelCount: workflow.project?.channelCount ?? 1,
          channelColors,
          customGcodePerLayer: !portableCore && plate.index === 1 ? customGcodePerLayer : null,
        });
      }
    }
    if (!Object.keys(plateFiles).length) throw new Error('The manufacturing kit did not produce any printable plates.');
    return plateFiles;
  } finally {
    mergedRear?.dispose();
    mergedFront?.dispose();
    rearModifierSet?.dispose();
    modifierSet.dispose();
    for (const solid of rearTools) try { solid.delete(); } catch {}
  }
}

function supportsNativeSingleNozzleLayerChanges(bedProfile, targetSlicer, channelCount = 1) {
  const slicer = normalizarDestinoSlicer(targetSlicer, bedProfile?.slicer);
  if (!['bambu', 'orca'].includes(slicer)) return false;
  if (!hasCompleteSlicerProfileBundle(bedProfile, channelCount)) return false;
  const active = bedProfile?.activeProfiles ?? {};
  const machine = active.machine ?? {};
  const settings = machine.settings && typeof machine.settings === 'object' ? machine.settings : {};
  const identity = [
    machine.name, active.selected?.machine, settings.printer_model, settings.printer_settings_id,
  ].filter(Boolean).join(' ');
  // Snapmaker U1 has four independent print heads. Treating its color regions
  // as single-nozzle height changes would silently collapse four real tools
  // into one object/one nozzle. Only enable the clone-compatible Bambu AMS
  // layer-change recipe for known single-nozzle Bambu printer families.
  if (/snapmaker\s*u1/i.test(identity)) return false;
  if (!/bambu\s+lab\s+(?:a1(?:\s*mini)?|p1p|p1s|x1c|x1e)(?:\b|\s)/i.test(identity)) return false;
  const countValues = [settings.extruder_count, settings.nozzle_count, settings.tool_count, settings.num_extruders]
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .map(Number).filter((value) => Number.isFinite(value) && value > 0);
  if (countValues.some((value) => value > 1)) return false;
  return true;
}

function buildFilamentHeightPlan(workflow) {
  if (workflow?.source?.heightMode !== 'color-steps' || workflow?.project?.printMode !== 'multicolor') return null;
  const baseThickness = Number(workflow.project?.plate?.thickness);
  const channelCount = Number(workflow.project?.channelCount ?? 1);
  if (!Number.isFinite(baseThickness) || baseThickness <= 0 || !Number.isInteger(channelCount) || channelCount < 2) return null;
  const byHeight = new Map();
  for (const region of workflow.project.regions ?? []) {
    const height = Number(region.height);
    const channel = Number(region.channel);
    const color = String(region.color ?? '').toUpperCase();
    if (!Number.isFinite(height) || height < 0 || !Number.isInteger(channel) || channel < 0 || channel >= channelCount
      || !/^#[0-9A-F]{6}$/.test(color)) return null;
    const key = height.toFixed(4);
    if (!byHeight.has(key)) byHeight.set(key, { height, channels: new Map() });
    byHeight.get(key).channels.set(channel, color);
  }
  const levels = [...byHeight.values()].sort((a, b) => a.height - b.height);
  // A single-head height-change plan is only valid when each Z level maps to
  // exactly one channel. Never guess when multiple colors share one height.
  if (levels.length < 2 || levels.some((level) => level.channels.size !== 1)) return null;
  const normalised = levels.map((level) => {
    const [channel, color] = [...level.channels.entries()][0];
    return { height: level.height, channel, color };
  });
  const events = [];
  let previousChannel = normalised[0].channel;
  for (const level of normalised.slice(1)) {
    if (level.channel === previousChannel) continue;
    events.push({ topZ: baseThickness + level.height, extruder: level.channel + 1, color: level.color });
    previousChannel = level.channel;
  }
  if (!events.length) return null;
  return { initial: normalised[0], events };
}

function buildCustomGcodePerLayer(workflow, options = {}) {
  if (!supportsNativeSingleNozzleLayerChanges(options.bedProfile ?? null, options.targetSlicer ?? options.bedProfile?.slicer ?? 'auto', workflow?.project?.channelCount ?? 1)) return null;
  const plan = buildFilamentHeightPlan(workflow);
  if (!plan) return null;
  const { events } = plan;
  return `<?xml version="1.0" encoding="UTF-8"?><custom_gcodes_per_layer><plate><plate_info id="1"/>${events.map((event) => `<layer top_z="${Number(event.topZ.toFixed(3))}" type="2" extruder="${event.extruder}" color="${event.color}" extra="" gcode="tool_change"/>`).join('')}<mode value="MultiAsSingle"/></plate></custom_gcodes_per_layer>`;
}


/**
 * Download-ready ZIP containing the formed part, complete tooling, loose
 * registration hardware, segmented print plates and a parity report.
 */
/**
 * Compact, download-ready manufacturing kit.
 * The primary slicer project is one native multi-plate 3MF; single-plate files
 * remain as explicit compatibility fallbacks. Separate STL references are
 * retained for matrices and removable hardware. The outer ZIP uses DEFLATE.
 */
export async function exportAutomaticThermoformKitBrowser(workflow, { title = 'PCP MoldLab automatic manufacturing kit', bedProfile = null, bedSizeMm = undefined, targetSlicer = bedProfile?.slicer ?? 'auto' } = {}) {
  if (!workflow?.formedModel?.bodies?.length || !workflow?.project || !workflow?.male?.solid || !workflow?.female?.solid) {
    throw new TypeError('A completed automatic Thermoform workflow is required.');
  }
  const previewParity = assertAutomaticPreviewParity(workflow);
  const safeTitle = String(title || 'PCP MoldLab automatic manufacturing kit').slice(0, 120);
  const fileSlug = String(safeTitle || 'modelo-termoformado')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'modelo-termoformado';
  const hasRearFace = Boolean(workflow.rearFormedModel?.bodies?.length);
  const segmentationReport = workflow.segmentation?.enabled
    ? summariseSegmentation(workflow.segmentation)
    : { enabled: false, totalParts: 0, printPlateCount: 0, printPlacedCount: 0, printUnplacedCount: 0 };
  const files = {};

  // Main delivery: one native multi-plate 3MF with all four manufacturing
  // stages as real slicer plate tabs. Individual single-plate 3MFs remain as
  // compatibility fallbacks for slicers that do not support native plate tabs.
  const plateProjectFiles = await exportAutomaticManufacturingMultiPlate3mfBrowser(
    workflow,
    `${safeTitle} · fabricación`,
    { bedProfile, bedSizeMm, targetSlicer },
  );
  Object.assign(files, plateProjectFiles);
  const laminateProjectPath = '01_PROYECTO/01_Laminas.3mf';
  const completeProjectPath = '01_PROYECTO/00_Proyecto_multiplaca.3mf';
  if (!files[laminateProjectPath]) throw new Error('The laminate 3MF plate is missing from the manufacturing kit.');
  const plateProjectPaths = Object.keys(plateProjectFiles).filter((file) => file !== completeProjectPath);

  // Explicit matrix STLs are useful for users who prefer to prepare tools
  // separately instead of using the complete project.
  files['02_MATRICES/Macho_delantero.stl'] = exportBinaryStlBrowser(workflow.male.solid, `${safeTitle} · matriz macho delantera`);
  files['02_MATRICES/Hembra_delantera.stl'] = exportBinaryStlBrowser(workflow.female.solid, `${safeTitle} · matriz hembra delantera`);
  const runtime = workflow.runtime ?? workflow.wasm ?? workflow.manifoldRuntime;
  const rearTools = [];
  if (hasRearFace) {
    const axis = workflow.automaticWorkflow?.rearFace?.axis;
    try {
      const rearMale = createReflectedToolSolid(runtime, workflow.male.solid, axis, workflow.pullAxisOrientation, 'positiveToolZOffsetMm');
      rearTools.push(rearMale);
      const rearFemale = createReflectedToolSolid(runtime, workflow.female.solid, axis, workflow.pullAxisOrientation, 'negativeToolZOffsetMm');
      rearTools.push(rearFemale);
      files['02_MATRICES/Macho_posterior.stl'] = exportBinaryStlBrowser(rearMale, `${safeTitle} · matriz macho posterior`);
      files['02_MATRICES/Hembra_posterior.stl'] = exportBinaryStlBrowser(rearFemale, `${safeTitle} · matriz hembra posterior`);
    } finally {
      for (const solid of rearTools.splice(0)) try { solid.delete?.(); } catch {}
    }
  }
  const loosePins = workflow.loosePinsSolid ? {
    file: '02_MATRICES/Pines_de_registro.stl',
    ...(workflow.metadata?.loosePins ?? {}),
  } : null;
  if (workflow.loosePinsSolid) {
    files['02_MATRICES/Pines_de_registro.stl'] = exportBinaryStlBrowser(workflow.loosePinsSolid, `${safeTitle} · pasadores de registro`);
  }

  const looseHardwareFiles = [];
  for (const [index, item] of (workflow.looseHardware ?? []).entries()) {
    const role = String(item.accessoryRole ?? item.id ?? `herrajes-${index + 1}`)
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 48) || `herrajes-${index + 1}`;
    const path = `03_HERRAJES/${String(index + 1).padStart(2, '0')}_${role}.stl`;
    files[path] = exportBinaryStlBrowser(item.solid, `${safeTitle} · ${item.name ?? role}`);
    looseHardwareFiles.push({ file: path, id: item.id ?? null, role: item.accessoryRole ?? null, name: item.name ?? null, side: item.side ?? null });
  }

  // Include separately segmented tooling only when the segmentation workflow
  // actually produced independent printable plates/parts.
  if (workflow.segmentation?.enabled) {
    for (const plate of workflow.segmentation.printLayout?.plates ?? []) {
      const index = String(plate.index).padStart(3, '0');
      files[`04_PLACAS_SEGMENTADAS/Placa_${index}.3mf`] = exportSegmentedPrintPlate3mfBrowser(
        workflow.segmentation, plate.index, { title: safeTitle, bedProfile, bedSizeMm, targetSlicer },
      );
    }
    for (const record of segmentedPartRecords(workflow.segmentation)) {
      const index = String(record.part.index ?? 0).padStart(3, '0');
      const safeId = String(record.part.id ?? record.id).replace(/[^a-z0-9_-]+/gi, '_').slice(0, 48);
      files[`04_PLACAS_SEGMENTADAS/Segmentos/${record.group}/${index}_${safeId}.stl`] = exportBinaryStlBrowser(
        record.part.solid,
        `${safeTitle} · ${record.group} · ${record.part.index ?? record.part.id}`,
        { orientation: record.part.printOrientation, rotateXY: Boolean(record.part.printPlacement?.rotatedXY) },
      );
    }
    files['04_PLACAS_SEGMENTADAS/segmentacion.json'] = JSON.stringify(segmentationReport, null, 2);
    files['04_PLACAS_SEGMENTADAS/distribucion.json'] = JSON.stringify(workflow.segmentation.printLayout ?? {}, null, 2);
  }

  const regions = workflow.project.regions.map((region) => ({
    id: region.id, color: region.color, channel: region.channel,
    heightMm: region.height, profile: region.profile,
  }));
  const activeProfiles = bedProfile?.activeProfiles ?? null;
  const profileComplete = activeProfiles?.complete === true;
  const activeProfileSummary = {
    slicer: targetSlicer,
    complete: profileComplete,
    selected: activeProfiles?.selected ?? null,
    machine: activeProfiles?.machine?.name ?? null,
    process: activeProfiles?.process?.name ?? null,
    filaments: (activeProfiles?.filaments ?? []).map((record) => record?.name).filter(Boolean),
  };
  const looseHardwareManifest = looseHardwareFiles;
  const manifest = {
    schema: 'pcp-moldlab-automatic-manufacturing-kit-1.2',
    application: 'Print Cost & Profit · MoldLab Independent Core',
    engine: workflow.automaticWorkflow?.engine ?? 'MoldLab',
    engineVersion: workflow.automaticWorkflow?.engineVersion ?? workflow.version,
    title: safeTitle,
    units: 'mm',
    status: workflow.automaticWorkflow?.status ?? 'unknown',
    stages: workflow.automaticWorkflow?.stages ?? {},
    source: workflow.source,
    scaling: workflow.scaling,
    plate: workflow.project.plate,
    printMode: workflow.project.printMode,
    channels: workflow.project.channelCount,
    regions,
    formedPart: { file: files[completeProjectPath] ? completeProjectPath : laminateProjectPath, bodies: workflow.formedModel.summary, depthSource: workflow.automaticWorkflow?.depthSource },
    rearFace: workflow.rearFormedModel
      ? { enabled: true, includedInProject: true, bodies: workflow.rearFormedModel.summary }
      : { enabled: false },
    hardware: workflow.automaticWorkflow?.hardware ?? null,
    looseHardware: looseHardwareManifest,
    viewerExportParity: previewParity,
    tooling: {
      positive: { file: '02_MATRICES/Macho_delantero.stl', boundsMm: workflow.male.summary?.boundsMm ?? null, volumeMm3: workflow.male.summary?.volumeMm3 ?? null, status: workflow.male.summary?.status ?? workflow.male.solid.status?.() ?? 'unknown' },
      negative: { file: '02_MATRICES/Hembra_delantera.stl', boundsMm: workflow.female.summary?.boundsMm ?? null, volumeMm3: workflow.female.summary?.volumeMm3 ?? null, status: workflow.female.summary?.status ?? workflow.female.solid.status?.() ?? 'unknown' },
      registrationPins: loosePins,
    },
    segmentation: segmentationReport,
    printLayout: segmentationReport.enabled ? workflow.segmentation.printLayout : null,
    materialEstimate: workflow.materialEstimate ?? null,
    rasterQuality: workflow.qualityReport ?? null,
    manufacturingIntegrity: workflow.manufacturingIntegrity ?? null,
    automaticPlan: workflow.automaticPlan ?? null,
    readiness: workflow.readiness,
    releaseAnalysis: workflow.releaseAnalysis,
    smartToolingPlan: workflow.smartToolingPlan ?? null,
    pullAxisOrientation: workflow.pullAxisOrientation ?? null,
    activeSlicerProfiles: activeProfileSummary,
    exportPackage: {
      format: files[completeProjectPath] ? 'native-multiplate-3mf-with-single-plate-fallbacks' : 'portable-single-plate-3mf-set',
      completeProject3mf: files[completeProjectPath] ? completeProjectPath : null,
      plate3mfFiles: plateProjectPaths,
      plateCount: plateProjectPaths.length,
      plateNames: files[completeProjectPath] ? ['Láminas', 'Moldes adelante', 'Moldes atrás', 'Piezas sueltas'].filter((name) => hasRearFace || name !== 'Moldes atrás') : [],
      duplicate3mfAliasesOmitted: true,
      formedRegionStlCopiesOmitted: true,
      inner3mfCompression: 'DEFLATE',
      outerZipCompression: 'DEFLATE',
    },
    exportLayout: bedProfile?.provisional
      ? { mode: 'generic-provisional', bedWidthMm: bedProfile.width, bedDepthMm: bedProfile.depth, notice: 'Generic bed profile; verify the selected printer and use the individual 3MF fallback files until a complete native multi-plate profile is selected.' }
      : { mode: 'active-printer-profile', slicer: targetSlicer, bedWidthMm: bedProfile?.width ?? bedSizeMm ?? null, bedDepthMm: bedProfile?.depth ?? bedSizeMm ?? null },
    notices: [...(workflow.notices ?? []), workflow.automaticWorkflow?.notice, workflow.materialEstimate?.notice, workflow.qualityReport?.notice, ...(workflow.automaticPlan?.notes ?? [])].filter(Boolean),
  };
  files['05_DOCUMENTACION/manufacturing.json'] = JSON.stringify(manifest, null, 2);

  const profileNotice = profileComplete
    ? `Perfil activo incluido: ${activeProfileSummary.machine || 'máquina'}, ${activeProfileSummary.process || 'proceso'} y ${activeProfileSummary.filaments.length} filamento(s).`
    : 'AVISO: este proyecto no recibió un conjunto completo de perfiles activos. El 3MF conserva geometría, colores y modificadores disponibles, pero debes seleccionar/verificar máquina, proceso y filamentos en el laminador antes de laminar.';
  files['05_DOCUMENTACION/LEEME.txt'] = encoder.encode([
    safeTitle,
    '='.repeat(Math.min(72, Math.max(12, safeTitle.length))),
    '',
    `Generado por Print Cost & Profit · MoldLab Core ${MOLDLAB_CORE_PACKAGE_VERSION}.`,
    'Unidades geométricas: milímetros.',
    '',
    'CONTENIDO DEL KIT',
    ...(files[completeProjectPath] ? ['- 01_PROYECTO/00_Proyecto_multiplaca.3mf: proyecto nativo único con todas las placas como pestañas del laminador.'] : ['- No se generó el proyecto multiplaca nativo porque faltan perfiles completos del laminador.']),
    '- 01_PROYECTO/01_Laminas.3mf: respaldo de una sola placa con las dos caras de la lámina.',
    '- 01_PROYECTO/02_Moldes_delanteros.3mf: respaldo de una sola placa para los moldes delanteros.',
    ...(hasRearFace ? ['- 01_PROYECTO/03_Moldes_traseros.3mf: respaldo de una sola placa para los moldes traseros.'] : []),
    '- 01_PROYECTO/04_Piezas_sueltas.3mf: respaldo de una sola placa para herrajes y pasadores.', 
    '- 02_MATRICES/Macho_delantero.stl y Hembra_delantera.stl: matrices de la cara delantera.',
    ...(hasRearFace ? ['- 02_MATRICES/Macho_posterior.stl y Hembra_posterior.stl: matrices de la cara posterior.'] : []),
    '- 03_HERRAJES/: piezas desmontables individuales en STL.',
    ...(loosePins ? ['- 02_MATRICES/Pines_de_registro.stl: pasadores de registro desmontables.'] : []),
    ...(segmentationReport.enabled ? ['- 04_PLACAS_SEGMENTADAS/: 3MF y STL de las placas/segmentos realmente generados.'] : []),
    '- 05_DOCUMENTACION/manufacturing.json: cotas, regiones, herrajes, validaciones y perfil de laminación detectado.',
    '- 05_DOCUMENTACION/cambios-de-filamento.txt: información de cambios por altura, si procede.',
    '',
    'ORDEN DE FABRICACIÓN',
     ...(files[completeProjectPath] ? ['1. Abre 01_PROYECTO/00_Proyecto_multiplaca.3mf: el proyecto debe mostrar cuatro pestañas de placa en el mismo archivo.'] : ['1. Completa los perfiles reales del laminador y vuelve a exportar para generar el proyecto multiplaca nativo.']),
     '2. Comprueba la máquina, el proceso y los filamentos antes de laminar.',
     '3. Selecciona la pestaña de placa que quieras laminar; los 3MF individuales son respaldos de compatibilidad.',
     '4. Usa las matrices macho y hembra correspondientes para el termoformado.',
     '5. Monta los herrajes desmontables.', 
    '',
    'PERFILES DE IMPRESIÓN',
    profileNotice,
    '',
    'Los modificadores 3MF contienen los ajustes de relleno y perímetros generados por PCP. Confirma los valores finales y los límites de la impresora antes de laminar.',
    '',
  ].join('\n'));
  files['05_DOCUMENTACION/README-FABRICACION.html'] = encoder.encode(
    `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${xmlEscape(safeTitle)}</title><style>body{font:15px/1.5 system-ui,sans-serif;max-width:850px;margin:32px auto;padding:0 20px;color:#20313b}li{margin:7px 0}.note{padding:12px;background:#fff5e5;border-left:4px solid #bc8735}</style><h1>${xmlEscape(safeTitle)}</h1><p>Kit generado por MoldLab ${xmlEscape(workflow.automaticWorkflow?.engineVersion ?? '')}. Unidades: milímetros.</p><h2>Contenido</h2><ul>${files[completeProjectPath] ? '<li><code>01_PROYECTO/00_Proyecto_multiplaca.3mf</code>: un único proyecto nativo con las cuatro placas como pestañas independientes.</li>' : '<li>No se pudo generar un proyecto multiplaca nativo porque faltan perfiles completos de impresión.</li>'}<li><code>01_PROYECTO/</code>: archivos 3MF individuales de respaldo, uno por placa.</li><li><code>02_MATRICES/</code>: STL de las matrices delanteras y posteriores.</li><li><code>03_HERRAJES/</code>: herrajes desmontables en STL.</li><li><code>05_DOCUMENTACION/manufacturing.json</code>: geometría, cotas, accesorios y perfiles detectados.</li></ul><div class="note"><strong>Perfiles de impresión:</strong> ${xmlEscape(profileNotice)} ${bedProfile?.provisional ? 'La distribución 3MF usa una cama provisional; recoloca y revisa cada placa en el laminador.' : 'La colocación usa el perfil de cama recibido.'} La revisión dimensional y la prueba física siguen siendo necesarias.</div></html>`,
  );

  const selectedMachineKnown = Boolean(
    bedProfile?.activeProfiles?.machine?.name
    || bedProfile?.activeProfiles?.selected?.machine
    || bedProfile?.activeProfiles?.resolved?.machine,
  );
  const filamentHeightPlan = (!selectedMachineKnown || supportsNativeSingleNozzleLayerChanges(bedProfile, targetSlicer, workflow.project?.channelCount ?? 1))
    ? buildFilamentHeightPlan(workflow) : null;
  const changesXml = filamentHeightPlan ? buildCustomGcodePerLayer(workflow, { bedProfile, targetSlicer }) : null;
  const changeLines = filamentHeightPlan?.events?.map((event) =>
    `Cambio a filamento ${event.extruder} (${event.color}) a Z = ${Number(event.topZ.toFixed(3))} mm`,
  ) ?? [];
  files['05_DOCUMENTACION/cambios-de-filamento.txt'] = encoder.encode([
    `CAMBIOS DE FILAMENTO — ${safeTitle}`,
    '',
    `Modo de color: ${workflow.source?.heightMode ?? 'uniform'}`,
    `Modo de impresión: ${workflow.project.printMode ?? 'sin especificar'}`,
    `Espesor de lámina: ${Number(workflow.project.plate?.thickness ?? 0).toFixed(2)} mm`,
    '',
    ...(changeLines.length
      ? [
        `Empieza con: Filamento ${filamentHeightPlan.initial.channel + 1} (${filamentHeightPlan.initial.color})`,
        changesXml
          ? 'Los cambios por altura se han insertado en Metadata/custom_gcode_per_layer.xml del proyecto 3MF:'
          : 'La secuencia de cambios se ha calculado, pero no se incrusta en un 3MF sin un perfil nativo de impresora de un solo cabezal:',
        ...changeLines,
      ]
      : ['Este proyecto no tiene una secuencia inequívoca de cambios de filamento por altura.', 'Los colores se exportan como partes/canales separados. Selecciona y verifica los filamentos correctos en el laminador.']),
    '',
    'Comprueba siempre la asignación de extrusores y las alturas de cambio en la vista previa del laminador antes de imprimir.',
    '',
  ].join('\n'));

  const zip = await deflatedZip(files);
  return zip;
}
