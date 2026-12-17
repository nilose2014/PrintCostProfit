'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT_NAME_RE = /(orca|snapmaker|bambu|creality)/i;
const MAX_PROFILE_FILES = 30000;

function readLeadingJson(source) {
  const text = String(source || '').replace(/^\uFEFF/, '').trimStart();
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let quoted = false;
  let escaped = false;
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return JSON.parse(text.slice(start, i + 1));
    }
  }
  return null;
}

function parsePresetNames(value) {
  if (Array.isArray(value)) return value.flatMap((item) => parsePresetNames(item)).filter(Boolean);
  if (value && typeof value === 'object') {
    const name = value.name ?? value.preset ?? value.selected ?? value.value;
    return typeof name === 'string' && name.trim() ? [name.trim()] : [];
  }
  if (typeof value !== 'string' || !value.trim()) return [];
  const text = value.trim();
  if (text.startsWith('[')) {
    try { return parsePresetNames(JSON.parse(text)); } catch (_) { /* continue with scalar form */ }
  }
  return text.split(/[;\n]+/).map((part) => part.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
}

function cleanPresetName(value) {
  const name = String(value ?? '').trim().replace(/^['\"]|['\"]$/g, '').trim();
  if (!name) return '';
  // Bambu Studio may persist the loaded project title wrapped in parentheses,
  // e.g. (Christmas-project-4-plates.3mf). Strip only trailing wrappers for
  // the file-extension check so that this pseudo selection is never treated
  // as a real machine preset.
  const extensionProbe = name.replace(/[\s)\]}>\"]+$/g, '');
  // A loaded 3MF/mesh/project filename is not a slicer machine preset. Never
  // write it into printer_settings_id or use it to resolve the bed geometry.
  if (/\.(?:3mf|gcode|bgcode|stl|obj|amf|step|stp|zip|svg|png|jpe?g)$/i.test(extensionProbe)) return '';
  if (/[\\/]/.test(name) || /^https?:\/\//i.test(name) || name.length > 240) return '';
  return name.replace(/\.ini$/i, '').trim();
}
function cleanPresetNames(value) {
  return parsePresetNames(value).map(cleanPresetName).filter(Boolean);
}

function selectedPresetsFromConfig(file) {
  let source;
  try { source = fs.readFileSync(file, 'utf8'); } catch (_) { return { machine: '', process: '', filaments: [] }; }
  const json = readLeadingJson(source);
  const presetRoot = json?.presets || json?.app?.presets || json?.selected_presets || {};
  const readJsonValue = (keys) => {
    const candidates = Array.isArray(keys) ? keys : [keys];
    for (const key of candidates) {
      const value = presetRoot?.[key] ?? json?.[key];
      const names = cleanPresetNames(value);
      if (names.length) return names;
    }
    return [];
  };
  const ini = {};
  let sectionName = '';
  for (const line of source.split(/\r?\n/)) {
    const section = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (section) { sectionName = section[1].trim().toLowerCase(); continue; }
    if (!['presets', 'selected_presets', 'preset', 'app'].includes(sectionName)) continue;
    const pair = line.match(/^\s*([a-z0-9_ -]+?)\s*=\s*(.*?)\s*$/i);
    if (pair) ini[`${sectionName}.${pair[1].trim().toLowerCase().replace(/[ -]+/g, '_')}`] = pair[2].trim();
  }
  const first = (values, keys) => {
    for (const key of keys) {
      const list = values(key);
      if (list.length) return list;
    }
    return [];
  };
  const machine = first(readJsonValue, ['machine', 'printer', 'printer_settings_id', 'machine_settings_id', 'machine_preset', 'printer_preset']);
  const process = first(readJsonValue, ['process', 'print', 'print_settings', 'process_settings', 'print_settings_id', 'default_print_profile', 'process_preset', 'print_preset']);
  const filaments = first(readJsonValue, ['filaments', 'filament', 'filament_settings', 'filament_preset', 'filament_settings_id', 'filament_presets', 'filament_profiles']);
  const fallback = (keys) => {
    for (const key of keys) {
      const names = cleanPresetNames(ini[`presets.${key}`]);
      if (names.length) return names;
    }
    return [];
  };
  const numberedFilaments = [];
  const numberedKeys = new Set([
    ...Object.keys(presetRoot || {}),
    ...Object.keys(json || {}),
    ...Object.keys(ini).map((key) => key.startsWith('presets.') ? key.slice(8) : key),
  ]);
  for (const key of numberedKeys) {
    const match = key.match(/^filament_(\d{1,3})$/i);
    if (!match) continue;
    const value = presetRoot?.[key] ?? json?.[key] ?? ini[`presets.${key.toLowerCase()}`];
    const names = cleanPresetNames(value);
    for (const name of names) numberedFilaments.push({ index: Number(match[1]), name });
  }
  numberedFilaments.sort((a, b) => a.index - b.index);
  const pluralFromConfig = first(readJsonValue, ['filaments', 'filament_settings', 'filament_presets', 'filament_profiles']);
  const pluralFilaments = pluralFromConfig.length
    ? pluralFromConfig
    : fallback(['filaments', 'filament_settings', 'filament_preset', 'filament_presets', 'filament_profiles']);
  const firstFromConfig = first(readJsonValue, ['filament']);
  const firstFilament = firstFromConfig.length ? firstFromConfig : fallback(['filament']);
  const allFilaments = pluralFilaments.length
    ? pluralFilaments
    : [...firstFilament, ...numberedFilaments.map((item) => item.name)];
  const presetFolder = String(json?.app?.preset_folder ?? json?.preset_folder ?? ini['app.preset_folder'] ?? '')
    .trim().replace(/^['\"]|['\"]$/g, '');
  return {
    machine: machine[0] || fallback(['machine', 'printer'])[0] || '',
    process: process[0] || fallback(['process', 'print', 'print_settings', 'process_settings'])[0] || '',
    filaments: [...new Set(allFilaments)],
    presetFolder,
  };
}

function selectedMachineFromConfig(file) {
  return selectedPresetsFromConfig(file).machine;
}

function parsePoint(value) {
  if (Array.isArray(value) && value.length >= 2) {
    const x = Number(value[0]);
    const y = Number(value[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  if (value && typeof value === 'object') {
    const x = Number(value.x ?? value.X);
    const y = Number(value.y ?? value.Y);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^\s*(-?(?:\d+\.?\d*|\.\d+))\s*[x,; ]\s*(-?(?:\d+\.?\d*|\.\d+))\s*$/i);
  if (!match) return null;
  return { x: Number(match[1]), y: Number(match[2]) };
}

function polygonFromProfileValue(raw, key) {
  if (!Array.isArray(raw)) return null;
  const points = raw.map(parsePoint).filter(Boolean);
  return points.length >= 3 ? { key, points } : null;
}

function bedPolygon(profile) {
  // Match OrcaSlicer's Plater::set_bed_shape / PartPlateList::reset_size:
  // printable_area is the active print geometry and the source for plate dimensions.
  // bed_shape is retained only as a compatibility fallback for older third-party profiles.
  return polygonFromProfileValue(profile?.printable_area, 'printable_area')
    || polygonFromProfileValue(profile?.printable_area_polygon, 'printable_area_polygon')
    || polygonFromProfileValue(profile?.bed_shape, 'bed_shape');
}

function findMachineDirectories(base) {
  if (!base || !fs.existsSync(base)) return [];
  const output = [];
  const stack = [{ dir: base, depth: 0 }];
  const visited = new Set();
  while (stack.length && output.length < 1000) {
    const current = stack.pop();
    const resolved = path.resolve(current.dir);
    if (visited.has(resolved) || current.depth > 8) continue;
    visited.add(resolved);
    let entries;
    try { entries = fs.readdirSync(resolved, { withFileTypes: true }); } catch (_) { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(resolved, entry.name);
      if (entry.name.toLowerCase() === 'machine') output.push(full);
      else if (!['node_modules', '.git', 'cache', 'logs', 'temp'].includes(entry.name.toLowerCase())) {
        stack.push({ dir: full, depth: current.depth + 1 });
      }
    }
  }
  return output;
}

function normaliseSlicerTarget(value) {
  const raw = String(value || 'auto').trim().toLowerCase().replace(/[ _]+/g, '-');
  if (['snapmaker', 'snapmaker-orca', 'snapmakerorca'].includes(raw)) return 'snapmaker';
  if (['orca', 'orcaslicer', 'orca-slicer'].includes(raw)) return 'orca';
  if (['bambu', 'bambu-studio', 'bambustudio'].includes(raw)) return 'bambu';
  if (['creality', 'creality-print', 'crealityprint'].includes(raw)) return 'creality';
  return 'auto';
}

function productHintFromExecutable(executablePath) {
  const base = path.basename(String(executablePath || '')).toLowerCase();
  if (base.includes('snapmaker')) return 'snapmaker';
  if (base.includes('creality')) return 'creality';
  if (base.includes('bambu')) return 'bambu';
  if (base.includes('orca')) return 'orca';
  return '';
}

function listProfileRoots({ appDataPath, executablePath, roamingPath, targetSlicer } = {}) {
  const candidates = new Set();
  const add = (value) => { if (value) candidates.add(path.resolve(value)); };
  const explicitTarget = normaliseSlicerTarget(targetSlicer);
  const executableHint = productHintFromExecutable(executablePath);
  const hint = explicitTarget === 'auto' ? executableHint : explicitTarget;
  const appDataBases = [roamingPath, process.env.APPDATA,
    process.env.USERPROFILE ? path.join(process.env.USERPROFILE, 'AppData', 'Roaming') : '', appDataPath]
    .filter(Boolean).map((value) => path.resolve(value));

  // PCP's own appData folder may be nested under Roaming. Search both it and
  // the four slicer-specific profile roots. Creality Print 7.x migrated to
  // %APPDATA%/Creality/Creality Print/<data-version>; older versions use
  // %APPDATA%/CrealityPrint, so both locations are supported.
  for (const base of appDataBases) {
    add(base);
    for (const name of ['Snapmaker_Orca', 'SnapmakerOrca', 'Snapmaker Orca', 'Snapmaker-Orca', 'OrcaSlicer', 'BambuStudio', 'CrealityPrint', path.join('Creality', 'Creality Print')])
      add(path.join(base, name));
    if (!fs.existsSync(base)) continue;
    try {
      for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
        if (entry.isDirectory() && ROOT_NAME_RE.test(entry.name)) add(path.join(base, entry.name));
      }
    } catch (_) {}
  }
  // The packaged profiles folder belongs to the executable's vendor. Do not
  // reuse Snapmaker's bundled profiles when the export target is Bambu or Creality.
  if (executablePath && (explicitTarget === 'auto' || executableHint === explicitTarget)) {
    const exeDir = path.dirname(path.resolve(executablePath));
    add(path.join(exeDir, 'resources', 'profiles'));
    add(path.join(exeDir, '..', 'resources', 'profiles'));
    add(path.join(exeDir, '..', '..', 'resources', 'profiles'));
    add(path.join(exeDir, 'profiles'));
  }

  const rank = (root) => {
    const base = path.basename(root).toLowerCase();
    const full = root.toLowerCase().replace(/\\/g, '/');
    const matches = {
      snapmaker: base.includes('snapmaker') || full.includes('/snapmakerorca/'),
      orca: (base === 'orcaslicer' || base.includes('orca')) && !base.includes('snapmaker'),
      bambu: base.includes('bambu'),
      creality: base.includes('creality'),
    };
    const productOrder = hint === 'snapmaker' ? ['snapmaker', 'orca', 'bambu', 'creality']
      : hint === 'orca' ? ['orca', 'snapmaker', 'bambu', 'creality']
      : hint === 'bambu' ? ['bambu', 'orca', 'snapmaker', 'creality']
      : hint === 'creality' ? ['creality', 'orca', 'bambu', 'snapmaker']
      : ['snapmaker', 'orca', 'bambu', 'creality'];
    for (let index = 0; index < productOrder.length; index += 1) if (matches[productOrder[index]]) return index;
    // A resources/profiles directory is useful only when it belongs to the
    // executable selected for this same target; never borrow another slicer's profiles.
    if (base === 'profiles' && hint && executablePath && full.startsWith(path.dirname(path.resolve(executablePath)).toLowerCase().replace(/\\/g, '/'))) return 0;
    if (base === 'profiles') return 5;
    return 6;
  };
  let roots = [...candidates].filter((root) => fs.existsSync(root));
  if (explicitTarget !== 'auto') {
    const appNames = {
      snapmaker: ['snapmaker'], orca: ['orcaslicer'], bambu: ['bambustudio'], creality: ['creality']
    }[explicitTarget];
    const matching = roots.filter((root) => {
      const base = path.basename(root).toLowerCase();
      return appNames.some((name) => base.includes(name))
        || (base === 'profiles' && hint === explicitTarget && executablePath
          && root.toLowerCase().includes(path.dirname(path.resolve(executablePath)).toLowerCase()));
    });
    roots = matching;
  }
  return roots.sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

function readProfileFiles(roots) {
  const files = [];
  const seen = new Set();
  for (const root of roots) {
    for (const machineDir of findMachineDirectories(root)) {
      const stack = [{ dir: machineDir, depth: 0 }];
      while (stack.length && files.length < MAX_PROFILE_FILES) {
        const { dir, depth } = stack.pop();
        if (depth > 5) continue;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { continue; }
        for (const entry of entries) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) stack.push({ dir: full, depth: depth + 1 });
          else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json') && !seen.has(full.toLowerCase())) {
            seen.add(full.toLowerCase());
            files.push(full);
          }
          if (files.length >= MAX_PROFILE_FILES) break;
        }
      }
    }
  }
  return files;
}

function findPresetDirectories(base, category) {
  if (!base || !fs.existsSync(base)) return [];
  const output = [];
  const stack = [{ dir: base, depth: 0 }];
  const visited = new Set();
  const target = String(category).toLowerCase();
  while (stack.length && output.length < 1000) {
    const current = stack.pop();
    const resolved = path.resolve(current.dir);
    if (visited.has(resolved) || current.depth > 8) continue;
    visited.add(resolved);
    let entries;
    try { entries = fs.readdirSync(resolved, { withFileTypes: true }); } catch (_) { continue; }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(resolved, entry.name);
      if (entry.name.toLowerCase() === target) output.push(full);
      else if (!['node_modules', '.git', 'cache', 'logs', 'temp'].includes(entry.name.toLowerCase())) {
        stack.push({ dir: full, depth: current.depth + 1 });
      }
    }
  }
  return output;
}

function readPresetRecords(roots, preferredPresetFolder = '') {
  const records = { machine: new Map(), process: new Map(), filament: new Map() };
  const files = [];
  for (const category of Object.keys(records)) {
    for (const root of roots) {
      for (const dir of findPresetDirectories(root, category)) {
        const stack = [{ dir, depth: 0 }];
        while (stack.length && files.length < MAX_PROFILE_FILES) {
          const current = stack.pop();
          if (current.depth > 5) continue;
          let entries;
          try { entries = fs.readdirSync(current.dir, { withFileTypes: true }); } catch (_) { continue; }
          for (const entry of entries) {
            const full = path.join(current.dir, entry.name);
            if (entry.isDirectory()) stack.push({ dir: full, depth: current.depth + 1 });
            else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) files.push({ category, file: full });
            if (files.length >= MAX_PROFILE_FILES) break;
          }
        }
      }
    }
  }
  const rootOrder = new Map(roots.map((root, index) => [path.resolve(root), index]));
  files.sort((a, b) => {
    const rank = (record) => {
      const root = roots.find((candidate) => record.file.toLowerCase().startsWith(path.resolve(candidate).toLowerCase() + path.sep.toLowerCase())) || roots[0];
      const normalized = record.file.toLowerCase().replace(/\\/g, '/');
      const user = normalized.includes('/user/');
      const system = normalized.includes('/system/');
      const preferredUser = preferredPresetFolder
        && normalized.includes(`/user/${String(preferredPresetFolder).toLowerCase().replace(/\\/g, '/')}/`);
      return [rootOrder.get(path.resolve(root)) ?? 999, preferredUser ? 0 : user ? 1 : system ? 2 : 3, record.file.length];
    };
    const left = rank(a), right = rank(b);
    return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || a.file.localeCompare(b.file);
  });
  for (const record of files) {
    let profile;
    try { profile = JSON.parse(fs.readFileSync(record.file, 'utf8').replace(/^\uFEFF/, '')); } catch (_) { continue; }
    if (!profile || typeof profile !== 'object') continue;
    const name = String(profile.name || path.basename(record.file, '.json')).trim();
    if (!name) continue;
    const map = records[record.category];
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, { name, profile, file: record.file });
  }
  return records;
}

function resolvePresetRecord(category, name, records, seen = new Set()) {
  const requested = String(name || '').trim();
  if (!requested) return null;
  const record = records?.[category]?.get(requested.toLowerCase());
  if (!record) return null;
  const fingerprint = `${category}:${requested.toLowerCase()}`;
  if (seen.has(fingerprint)) return null;
  seen.add(fingerprint);
  const parentName = String(record.profile.inherits || '').trim();
  const parent = parentName ? resolvePresetRecord(category, parentName, records, seen) : null;
  const settings = { ...(parent?.settings || {}), ...record.profile };
  // The profile file's own name wins over its inherited parent name.
  settings.name = record.name;
  return {
    name: record.name,
    settings,
    inheritedFrom: parent?.name || null,
    source: 'selected-slicer-preset',
  };
}


function presetFilamentColour(settings = {}) {
  const fields = [
    settings.default_filament_colour, settings.filament_colour,
    settings.default_filament_color, settings.filament_color,
    settings.filament_colour_rgba, settings.filament_color_rgba,
    settings.default_color, settings.default_colour, settings.color, settings.colour,
  ];
  for (const raw of fields) {
    const values = Array.isArray(raw) && raw.length >= 3 && raw.slice(0, 3).every((item) => Number.isFinite(Number(item))) ? [raw] : Array.isArray(raw) ? raw : [raw];
    for (const value of values) {
      if (Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every((item) => Number.isFinite(Number(item)))) {
        const channels = value.slice(0, 3).map(Number);
        const scale = channels.every((item) => item >= 0 && item <= 1) ? 255 : 1;
        return `#${channels.map((item) => Math.max(0, Math.min(255, Math.round(item * scale))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
      }
      const text = String(value ?? '').trim();
      const match = text.match(/^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
      if (match) return `#${match[1].toUpperCase()}`;
      const rgb = text.match(/^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*[\d.]+)?\s*\)$/i);
      if (rgb) return `#${rgb.slice(1, 4).map((item) => Math.max(0, Math.min(255, Number(item))).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
    }
  }
  return '';
}

function resolveActivePresetBundle(roots, selections, machineRecord, selectionOverrides = {}, presetRecords = null) {
  // The selected machine, process and filament files are shared with the
  // available-profile picker. Do not recursively crawl the complete slicer
  // profile tree a second/third time for one bed-profile request.
  const records = presetRecords || readPresetRecords(roots, selections.presetFolder);
  // Reuse the exact machine selected for bed geometry; do not silently substitute
  // a different vendor's machine preset when duplicate names exist.
  if (machineRecord?.profile && machineRecord?.name) {
    records.machine.set(machineRecord.name.toLowerCase(), machineRecord);
  }
  const effectiveSelections = {
    ...selections,
    process: String(selectionOverrides.process || selections.process || '').trim(),
    filaments: Array.isArray(selectionOverrides.filaments)
      ? selectionOverrides.filaments.map((name) => String(name || '').trim()).filter(Boolean)
      : selections.filaments,
  };
  const machine = resolvePresetRecord('machine', effectiveSelections.machine, records);
  const process = resolvePresetRecord('process', effectiveSelections.process, records);
  const filaments = effectiveSelections.filaments
    .map((name) => resolvePresetRecord('filament', name, records))
    .filter(Boolean)
    .map((record) => ({ ...record, color: presetFilamentColour(record.settings) }));
  const firstValue = (settings, key) => {
    const value = settings?.[key];
    return Array.isArray(value) ? value.find((item) => item !== undefined && item !== null && String(item).trim() !== '') : value;
  };
  const positive = (settings, key) => {
    const value = Number(firstValue(settings, key));
    return Number.isFinite(value) && value > 0;
  };
  const machineReady = positive(machine?.settings, 'nozzle_diameter')
    && positive(machine?.settings, 'printable_height')
    && String(machine?.settings?.printer_model || machine?.name || '').trim().length > 0;
  const processReady = positive(process?.settings, 'layer_height')
    && Number.isFinite(Number(firstValue(process?.settings, 'wall_loops')))
    && Number(firstValue(process?.settings, 'wall_loops')) >= 0;
  const filamentReady = (record) => {
    const settings = record?.settings;
    if (!settings || typeof settings !== 'object') return false;
    const type = firstValue(settings, 'filament_type');
    const nozzle = positive(settings, 'nozzle_temperature') || positive(settings, 'nozzle_temperature_initial_layer');
    const bed = positive(settings, 'bed_temperature') || positive(settings, 'bed_temperature_initial_layer') || positive(settings, 'textured_plate_temp');
    return Boolean(String(type || '').trim()) && nozzle && bed;
  };
  const missingRequiredSettings = [];
  if (!machineReady) missingRequiredSettings.push('machine.nozzle_diameter/printable_height/printer_model');
  if (!processReady) missingRequiredSettings.push('process.layer_height/wall_loops');
  filaments.forEach((record, index) => {
    if (!filamentReady(record)) missingRequiredSettings.push(`filament[${index + 1}].filament_type/nozzle_temperature/bed_temperature`);
  });
  const complete = Boolean(machineReady && processReady
    && effectiveSelections.machine && effectiveSelections.process
    && effectiveSelections.filaments.length > 0
    && filaments.length === effectiveSelections.filaments.length
    && filaments.every(filamentReady));
  return {
    schema: 'pcp-active-slicer-presets-1.0',
    machine,
    process,
    filaments,
    selected: { machine: effectiveSelections.machine, process: effectiveSelections.process, filaments: effectiveSelections.filaments },
    complete,
    missingRequiredSettings,
  };
}

function profileMatchesMachine(profile, machineName, nozzleDiameters = [], machineAliases = []) {
  const compatible = Array.isArray(profile?.compatible_printers)
    ? profile.compatible_printers.map((value) => String(value || '').trim()).filter(Boolean)
    : [];
  const normaliseMachine = (value) => String(value || '').toLowerCase()
    .replace(/\s+0?\.\d+\s*mm?\s*nozzle.*$/i, '')
    .replace(/\s+0?\.\d+\s*nozzle.*$/i, '')
    .replace(/\s*\(.*nozzle.*\)$/i, '')
    .trim();
  const acceptedMachines = new Set([machineName, ...machineAliases].map(normaliseMachine).filter(Boolean));
  if (compatible.length && !compatible.some((value) => acceptedMachines.has(normaliseMachine(value)))) return false;
  const name = String(profile?.name || '').toLowerCase();
  const nozzleMatch = name.match(/(?:@|\()\s*(?:u1\s*)?(0?\.\d+)\s*nozzle/i);
  if (nozzleMatch && nozzleDiameters.length) {
    const profileNozzle = Number(nozzleMatch[1]);
    if (Number.isFinite(profileNozzle) && !nozzleDiameters.some((value) => Math.abs(Number(value) - profileNozzle) < 1e-6)) return false;
  }
  return true;
}

function availablePresetSummaries(roots, selections, machineRecord, presetRecords = null) {
  const records = presetRecords || readPresetRecords(roots, selections.presetFolder);
  if (machineRecord?.profile && machineRecord?.name) records.machine.set(machineRecord.name.toLowerCase(), machineRecord);
  const machine = resolvePresetRecord('machine', selections.machine, records);
  const machineSettings = machine?.settings || machineRecord?.profile || {};
  const rawNozzles = machineSettings.nozzle_diameter ?? machineSettings.nozzle_diameters ?? [];
  const nozzleDiameters = (Array.isArray(rawNozzles) ? rawNozzles : [rawNozzles]).map(Number).filter((value) => Number.isFinite(value) && value > 0);
  const firstValue = (settings, key) => {
    const value = settings?.[key];
    return Array.isArray(value) ? value.find((item) => item !== undefined && item !== null && String(item).trim() !== '') : value;
  };
  const processReady = (settings) => Number(firstValue(settings, 'layer_height')) > 0
    && Number.isFinite(Number(firstValue(settings, 'wall_loops')))
    && Number(firstValue(settings, 'wall_loops')) >= 0;
  const filamentReady = (settings) => {
    const type = String(firstValue(settings, 'filament_type') || '').trim();
    const nozzle = Number(firstValue(settings, 'nozzle_temperature') ?? firstValue(settings, 'nozzle_temperature_initial_layer'));
    const bed = Number(firstValue(settings, 'bed_temperature') ?? firstValue(settings, 'bed_temperature_initial_layer') ?? firstValue(settings, 'textured_plate_temp'));
    return Boolean(type) && Number.isFinite(nozzle) && nozzle > 0 && Number.isFinite(bed) && bed > 0;
  };
  const processes = [];
  for (const [name, raw] of records.process) {
    if (/^(?:fdm_process_|.*\bcommon\b)/i.test(name)) continue;
    const resolved = resolvePresetRecord('process', name, records);
    if (!resolved || !processReady(resolved.settings) || !profileMatchesMachine(raw.profile, selections.machine, nozzleDiameters)) continue;
    processes.push({ name: resolved.name, layerHeight: Number(firstValue(resolved.settings, 'layer_height')), source: raw.file });
  }
  const filaments = [];
  for (const [name, raw] of records.filament) {
    if (/^(?:fdm_filament_)|@base$/i.test(name)) continue;
    const resolved = resolvePresetRecord('filament', name, records);
    if (!resolved || !filamentReady(resolved.settings) || !profileMatchesMachine(raw.profile, selections.machine, nozzleDiameters)) continue;
    filaments.push({ name: resolved.name, filamentType: String(firstValue(resolved.settings, 'filament_type') || ''), color: presetFilamentColour(resolved.settings), source: raw.file });
  }
  processes.sort((a, b) => a.name.localeCompare(b.name));
  filaments.sort((a, b) => a.name.localeCompare(b.name));
  return { processes: processes.slice(0, 160), filaments: filaments.slice(0, 240), machine: selections.machine, nozzleDiameters };
}

function configFiles(roots) {
  const files = [];
  for (const root of roots) {
    const stack = [{ dir: root, depth: 0 }];
    const visited = new Set();
    while (stack.length && files.length < 500) {
      const current = stack.pop();
      const resolved = path.resolve(current.dir);
      if (visited.has(resolved) || current.depth > 4) continue;
      visited.add(resolved);
      let entries;
      try { entries = fs.readdirSync(resolved, { withFileTypes: true }); } catch (_) { continue; }
      for (const entry of entries) {
        const full = path.join(resolved, entry.name);
        if (entry.isFile() && /\.(?:conf|ini)$/i.test(entry.name)) files.push(full);
        else if (entry.isDirectory() && !['cache', 'logs', 'log', 'temp', 'node_modules', 'system', 'user'].includes(entry.name.toLowerCase())) {
          stack.push({ dir: full, depth: current.depth + 1 });
        }
      }
    }
  }
  return files;
}

function profileTechnicalSettings(profile = {}) {
  const rawNozzle = profile?.nozzle_diameter ?? profile?.nozzle_diameters ?? profile?.nozzleDiameter;
  const nozzleDiameters = (Array.isArray(rawNozzle) ? rawNozzle : rawNozzle == null ? [] : [rawNozzle])
    .map((value) => String(value).trim()).filter((value) => /^\d+(?:\.\d+)?$/.test(value));
  const rawHeight = profile?.printable_height ?? profile?.machine_max_z ?? profile?.max_print_height;
  const printableHeight = Number(Array.isArray(rawHeight) ? rawHeight[0] : rawHeight);
  return {
    ...(nozzleDiameters.length ? { nozzleDiameters } : {}),
    ...(Number.isFinite(printableHeight) && printableHeight > 0 ? { printableHeight } : {}),
  };
}

function bedProfileResult(geometry, name, source, profile = {}) {
  if (!geometry) return null;
  const xs = geometry.points.map((point) => point.x);
  const ys = geometry.points.map((point) => point.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  if (maxX - minX < 20 || maxY - minY < 20) return null;
  return {
    ok: true,
    printer: name,
    source,
    bedKey: geometry.key,
    polygon: geometry.points,
    minX, minY, maxX, maxY,
    width: maxX - minX,
    depth: maxY - minY,
    ...profileTechnicalSettings(profile),
  };
}

function bedProfileResultFromProfile(profile, name, source) {
  // Validate each candidate instead of allowing a malformed high-priority key
  // to hide a valid compatibility polygon.
  for (const key of ['printable_area', 'printable_area_polygon', 'bed_shape']) {
    const result = bedProfileResult(polygonFromProfileValue(profile?.[key], key), name, source, profile);
    if (result) return result;
  }
  return null;
}

function inheritedBedPolygon(profile, profileByName, seen = new Set()) {
  const parent = String(profile?.inherits || '').trim();
  if (!parent || seen.has(parent) || !profileByName.has(parent)) return null;
  seen.add(parent);
  const inherited = profileByName.get(parent);
  const validPolygon = bedProfileResultFromProfile(inherited.profile, parent, inherited.file);
  if (validPolygon) return validPolygon;
  return inheritedBedPolygon(inherited.profile, profileByName, seen);
}

function deriveProfile(profile, name, source, profileByName, seen = new Set()) {
  if (!profile || typeof profile !== 'object') return null;
  const fingerprint = `${name}|${profile.inherits || ''}`;
  if (seen.has(fingerprint)) return null;
  seen.add(fingerprint);

  // The selected machine's printable_area wins over any inherited bed_shape.
  // Orca builds PartPlate using printable_area; preferring bed_shape can select
  // display/custom-bed geometry that does not match the geometry used for placement.
  const ownPrintableArea = bedProfileResultFromProfile(profile, name, source);
  if (ownPrintableArea) return ownPrintableArea;

  // Follow the selected preset's inheritance chain only when it has no valid
  // printable polygon of its own. The same printable_area-first rule applies
  // at every parent level.
  const inherited = inheritedBedPolygon(profile, profileByName, seen);
  return inherited ? { ...inherited, ...profileTechnicalSettings(profile) } : null;
}

function availableMachineSummaries(records, profileByName, selections = {}) {
  const output = [];
  const positive = (value) => {
    const values = Array.isArray(value) ? value : [value];
    return values.map(Number).find((number) => Number.isFinite(number) && number > 0) || 0;
  };
  const selectedProcess = selections.process ? resolvePresetRecord('process', selections.process, records) : null;
  const selectedFilaments = (Array.isArray(selections.filaments) ? selections.filaments : [])
    .map((name) => resolvePresetRecord('filament', name, records)).filter(Boolean);
  for (const record of records?.machine?.values?.() || []) {
    const resolved = resolvePresetRecord('machine', record.name, records);
    const bed = deriveProfile(record.profile, record.name, record.file, profileByName);
    if (!resolved || !bed || !positive(resolved.settings?.nozzle_diameter)
      || !positive(resolved.settings?.printable_height)) continue;
    const rawNozzles = resolved.settings.nozzle_diameter ?? [];
    const nozzles = (Array.isArray(rawNozzles) ? rawNozzles : [rawNozzles]).map(Number).filter((value) => Number.isFinite(value) && value > 0);
    // When the slicer config has a process/filament selection but no valid
    // machine selection, intersect their actual compatible_printers metadata
    // with installed machine presets. This safely identifies a unique printer
    // instead of leaving the machine selector blank or guessing by display name.
    const machineAliases = [resolved.settings?.printer_model, resolved.settings?.printer_name, record.profile?.printer_model].filter(Boolean);
    if (selectedProcess && !profileMatchesMachine(selectedProcess.settings, record.name, nozzles, machineAliases)) continue;
    if (selectedFilaments.some((filament) => !profileMatchesMachine(filament.settings, record.name, nozzles, machineAliases))) continue;
    output.push({
      name: record.name,
      label: `${record.name} · ${Number(bed.width).toFixed(0)} × ${Number(bed.depth).toFixed(0)} mm`,
      width: bed.width,
      depth: bed.depth,
      source: record.file,
    });
  }
  output.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  return output.slice(0, 300);
}

function resolveActiveSlicerBedProfile(options = {}) {
  const targetSlicer = normaliseSlicerTarget(options.targetSlicer);
  const roots = listProfileRoots(options);
  if (!roots.length) return { ok: false, error: `No se encontró la carpeta de perfiles del laminador ${targetSlicer === 'auto' ? 'integrado' : targetSlicer}.` };

  let configPath = '';
  let configRoot = '';
  let presetSelections = { machine: '', process: '', filaments: [], presetFolder: '' };
  // Roots are ordered for the selected slicer. Keep the primary application
  // config first so a random project/recent-file .ini cannot masquerade as the
  // active printer selection.
  const preferredConfigNames = {
    snapmaker: ['snapmaker_orca.conf', 'snapmakerorca.conf', 'snapmaker-orca.conf'],
    orca: ['orcaslicer.conf'],
    bambu: ['bambustudio.conf'],
    creality: ['crealityprint.conf'],
  };
  for (const root of roots) {
    const preferred = preferredConfigNames[targetSlicer] || [];
    const files = configFiles([root]).sort((a, b) => {
      const score = (file) => {
        const index = preferred.indexOf(path.basename(file).toLowerCase());
        return index < 0 ? preferred.length : index;
      };
      return score(a) - score(b) || a.localeCompare(b);
    });
    for (const file of files) {
      const selections = selectedPresetsFromConfig(file);
      if (selections.machine || selections.process || selections.filaments.length) {
        presetSelections = selections;
        configPath = file;
        configRoot = root;
        break;
      }
    }
    if (configPath) break;
  }

  const profileRoots = [configRoot, ...roots.filter((root) => root !== configRoot)].filter(Boolean);
  const presetRecords = readPresetRecords(profileRoots.length ? profileRoots : roots, presetSelections.presetFolder);
  const profileByName = new Map();
  for (const record of presetRecords.machine.values()) {
    if (!profileByName.has(record.name)) profileByName.set(record.name, { profile: record.profile, file: record.file });
  }
  const selectionOverrides = options.selectionOverrides && typeof options.selectionOverrides === 'object' ? options.selectionOverrides : {};
  const cleanOverrides = {
    machine: cleanPresetName(selectionOverrides.machine),
    process: cleanPresetName(selectionOverrides.process),
    filaments: Array.isArray(selectionOverrides.filaments)
      ? selectionOverrides.filaments.slice(0, 16).map(cleanPresetName).filter(Boolean)
      : null,
  };
  const configuredMachine = cleanPresetName(presetSelections.machine);
  let printerName = cleanOverrides.machine || configuredMachine;
  let selected = printerName
    ? presetRecords.machine.get(printerName.toLowerCase())
      || [...presetRecords.machine.values()].find((record) => path.basename(record.file, '.json').toLowerCase() === printerName.toLowerCase())
    : null;
  const inferenceSelections = {
    ...presetSelections,
    process: cleanOverrides.process || presetSelections.process,
    filaments: Array.isArray(cleanOverrides.filaments) ? cleanOverrides.filaments : presetSelections.filaments,
  };
  const machines = availableMachineSummaries(presetRecords, profileByName, inferenceSelections);
  if (!selected?.profile && machines.length === 1) {
    // If selected process/filament presets uniquely identify one installed
    // machine, use that real machine profile and expose its exact name.
    printerName = machines[0].name;
    selected = presetRecords.machine.get(printerName.toLowerCase())
      || [...presetRecords.machine.values()].find((record) => record.name.toLowerCase() === printerName.toLowerCase());
  }
  if (!selected?.profile) {
    const sourceName = String(presetSelections.machine || '').trim();
    const explanation = sourceName
      ? `No se encontró el perfil de máquina «${sourceName}» en las carpetas del laminador seleccionado.`
      : machines.length
        ? `El laminador no ha identificado una máquina válida. Selecciona el perfil real de la impresora entre los perfiles instalados.`
        : `No se encontraron perfiles de máquina instalados para ${targetSlicer === 'auto' ? 'el laminador integrado' : targetSlicer}. Abre el laminador, guarda un perfil de impresora y vuelve a comprobar.`;
    return {
      ok: false,
      error: explanation,
      slicer: targetSlicer,
      printer: sourceName,
      machineSelectionRequired: true,
      availablePresets: { machines, processes: [], filaments: [], machine: '' },
      configPath,
    };
  }

  const selectedProfile = selected.profile;
  const selectedFile = selected.file || '';
  const result = deriveProfile(selectedProfile, selected.name, selectedFile, profileByName);
  if (!result) {
    return {
      ok: false,
      error: `El perfil «${selected.name}» no declara un área imprimible válida (printable_area), ni hereda una que se pueda resolver.`,
      slicer: targetSlicer,
      printer: selected.name,
      machineSelectionRequired: true,
      availablePresets: { machines, processes: [], filaments: [], machine: '' },
      configPath,
    };
  }
  result.slicer = targetSlicer === 'auto' ? (productHintFromExecutable(options.executablePath) || 'snapmaker') : targetSlicer;
  result.configPath = configPath;
  result.selectedProfilePath = selectedFile;
  result.profilePath = result.source;
  result.printer = selected.name;
  presetSelections = { ...presetSelections, machine: selected.name };
  const selectedMachineRecord = { name: selected.name, profile: selected.profile, file: selectedFile };
  result.availablePresets = {
    ...availablePresetSummaries(profileRoots, presetSelections, selectedMachineRecord, presetRecords),
    machines,
  };
  result.activeProfiles = resolveActivePresetBundle(profileRoots, presetSelections, selectedMachineRecord, cleanOverrides, presetRecords);
  result.profileSelectionsApplied = {
    machine: result.activeProfiles.selected.machine,
    process: result.activeProfiles.selected.process,
    filaments: result.activeProfiles.selected.filaments,
  };
  result.profileSettingsComplete = result.activeProfiles.complete;
  return result;
}

const resolveActiveOrcaBedProfile = (options = {}) => resolveActiveSlicerBedProfile({ ...options, targetSlicer: options.targetSlicer || 'auto' });

module.exports = { resolveActiveSlicerBedProfile, resolveActiveOrcaBedProfile, normaliseSlicerTarget, parsePoint, bedPolygon };
