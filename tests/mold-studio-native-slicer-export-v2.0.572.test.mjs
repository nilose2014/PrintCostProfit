import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadManifoldRuntime } from '../moldlab-core/src/geometry/manifold-runtime.mjs';
import { buildMoldStudioWorkspaceProject } from '../moldlab-core/src/advanced/mold-studio-workspace-230.mjs';
import { exportMoldStudioNativeSlicer3mf230 } from '../moldlab-core/src/export/mold-studio-export-230.mjs';

let runtime;
before(async () => { runtime = await loadManifoldRuntime(); });
function zipEntries(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map(); let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true), extraLength = view.getUint16(offset + 28, true);
    const size = view.getUint32(offset + 18, true), start = offset + 30 + nameLength + extraLength;
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    files.set(name, bytes.subarray(start, start + size)); offset = start + size;
  }
  assert.equal(view.getUint32(offset, true), 0x02014b50, 'ZIP central directory exists');
  return files;
}
const filament = (name, color, type = 'PETG HF') => ({ name, settings: {
  filament_colour: [color], filament_type: [type], filament_vendor: ['Bambu Lab'],
  nozzle_temperature: [250], nozzle_temperature_initial_layer: [255],
  bed_temperature: [70], bed_temperature_initial_layer: [75], filament_flow_ratio: [0.98],
} });
const profile = {
  ok: true, slicer: 'bambu', width: 256, depth: 256,
  safe: { minX: 8, minY: 8, maxX: 248, maxY: 248, width: 240, depth: 240 },
  activeProfiles: {
    complete: true,
    selected: { machine: 'Bambu Lab A1 0.4 nozzle', process: '0.20mm Standard @BBL A1', filaments: ['Black PETG', 'White PETG', 'Green PETG', 'Sand PETG'] },
    machine: { name: 'Bambu Lab A1 0.4 nozzle', settings: { printer_model: 'Bambu Lab A1', nozzle_diameter: ['0.4'], printable_height: ['256'], extruder_count: ['1'] } },
    process: { name: '0.20mm Standard @BBL A1', settings: { layer_height: ['0.2'], wall_loops: ['3'], sparse_infill_density: ['15%'] } },
    filaments: [
      filament('Black PETG', '#151515'), filament('White PETG', '#F3F3F3'),
      filament('Green PETG', '#789B8B'), filament('Sand PETG', '#C6A36B'),
    ],
  },
};

test('native Bambu export maps each Mold Studio component to the closest real filament and lays parts separately on the bed', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Color mapped tray', widthMm: 80, depthMm: 60, heightMm: 24,
    wallMm: 2.4, baseMm: 2.4, dividersX: 1, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: profile, targetSlicer: 'bambu' }));
    for (const name of ['3D/3dmodel.model', '3D/Objects/object_1.model', '3D/_rels/3dmodel.model.rels', 'Metadata/model_settings.config', 'Metadata/project_settings.config', 'Metadata/pcp_active_slicer_profiles.json']) assert.ok(files.has(name), `${name} is present`);
    const root = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const modelSettings = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const projectSettings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    const mapping = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json'))).mapping;
    assert.match(root, /BambuStudio-02\.06\.00\.51/);
    assert.match(root, /p:path="\/3D\/Objects\/object_1\.model"/);
    assert.deepEqual(projectSettings.filament_colour, ['#789B8B', '#C6A36B']);
    assert.deepEqual(projectSettings.filament_settings_id, ['Green PETG', 'Sand PETG']);
    assert.deepEqual(projectSettings.filament_map, ['1', '1'], 'A1 AMS slots map to its single physical nozzle');
    assert.match(modelSettings, /key="extruder" value="1"/);
    assert.match(modelSettings, /key="extruder" value="2"/);
    assert.deepEqual(mapping.map((entry) => entry.filamentName), ['Green PETG', 'Sand PETG']);
    const transforms = [...root.matchAll(/<item\b[^>]*transform="([^"]+)"/g)].map((match) => match[1].split(/\s+/).slice(9).map(Number));
    assert.equal(transforms.length, 2);
    assert.notEqual(transforms[0][0], transforms[1][0], 'parts receive distinct X positions instead of remaining stacked as an assembly');
    assert.ok(transforms.every((values) => values.length === 3 && values.every(Number.isFinite)));
  } finally { project.dispose(); }
});

test('native slicer export reads the real default_filament_colour field used by Orca and Snapmaker Orca profiles', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Default colour profile tray', widthMm: 80, depthMm: 60, heightMm: 24,
    wallMm: 2.4, baseMm: 2.4, dividersX: 1, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    const compatibleProfile = structuredClone(profile);
    compatibleProfile.activeProfiles.filaments = compatibleProfile.activeProfiles.filaments.map((record) => {
      const settings = { ...record.settings };
      delete settings.filament_colour;
      settings.default_filament_colour = settings.default_filament_colour || [
        record.name === 'Green PETG' ? '#789B8B' : record.name === 'Sand PETG' ? '#C6A36B' : '#151515',
      ];
      return { ...record, settings };
    });
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: compatibleProfile, targetSlicer: 'orca' }));
    const settings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    const mapping = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json'))).mapping;
    assert.deepEqual(settings.filament_colour, ['#789B8B', '#C6A36B']);
    assert.deepEqual(settings.default_filament_colour, ['#789B8B', '#C6A36B']);
    assert.deepEqual(mapping.map((entry) => entry.filamentName), ['Green PETG', 'Sand PETG']);
    assert.deepEqual(mapping.map((entry) => entry.filamentColor), ['#789B8B', '#C6A36B']);
  } finally { project.dispose(); }
});


test('native slicer export uses the colour normalised by PCP and falls back to initial-layer temperatures', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Resolved profile colour handoff', widthMm: 80, depthMm: 60, heightMm: 24,
    wallMm: 2.4, baseMm: 2.4, dividersX: 1, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    const resolvedProfile = structuredClone(profile);
    resolvedProfile.activeProfiles.filaments = resolvedProfile.activeProfiles.filaments.map((record) => {
      const color = record.settings.filament_colour[0];
      const settings = { ...record.settings };
      delete settings.filament_colour;
      delete settings.default_filament_colour;
      // Mimic real slicer presets that only carry usable first-layer temps;
      // PCP's profile resolver has already placed the normalized colour on record.color.
      settings.nozzle_temperature = [0];
      settings.nozzle_temperature_initial_layer = [255];
      settings.bed_temperature = [0];
      settings.bed_temperature_initial_layer = [70];
      return { ...record, settings, color };
    });
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: resolvedProfile, targetSlicer: 'orca' }));
    const settings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    const mapping = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json'))).mapping;
    assert.deepEqual(settings.filament_colour, ['#789B8B', '#C6A36B']);
    assert.deepEqual(settings.filament_settings_id, ['Green PETG', 'Sand PETG']);
    assert.deepEqual(mapping.map((entry) => entry.filamentColor), ['#789B8B', '#C6A36B']);
  } finally { project.dispose(); }
});

test('native slicer export reuses one selected real filament profile for multiple model colours without inventing presets', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Profile reuse validation', widthMm: 60, depthMm: 50, heightMm: 18,
    wallMm: 2, baseMm: 2, includeLid: true, accessory: 'none',
  });
  try {
    assert.throws(() => exportMoldStudioNativeSlicer3mf230(project, { bedProfile: { ...profile, activeProfiles: { ...profile.activeProfiles, complete: false } }, targetSlicer: 'bambu' }), /perfiles completos/i);
    const selectedRealFilament = profile.activeProfiles.filaments[0];
    const oneFilament = { ...profile, activeProfiles: { ...profile.activeProfiles, selected: { ...profile.activeProfiles.selected, filaments: [selectedRealFilament.name] }, filaments: [selectedRealFilament] } };
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: oneFilament, targetSlicer: 'bambu' }));
    const settings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    const mapping = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json'))).mapping;
    assert.equal(settings.filament_settings_id.length, 2);
    assert.deepEqual(settings.filament_settings_id, [selectedRealFilament.name, selectedRealFilament.name]);
    assert.deepEqual(mapping.map((entry) => entry.filamentName), [selectedRealFilament.name, selectedRealFilament.name]);
    assert.ok(mapping.every((entry) => entry.reusesRealProfile), 'both source colours explicitly reference the same installed preset');
  } finally { project.dispose(); }
});

test('native slicer export creates multiple build plates when separate Mold Studio parts cannot share one bed', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Large box with full-size sliding lid', widthMm: 180, depthMm: 120, heightMm: 42,
    wallMm: 3, baseMm: 3, clearanceMm: 0.3, lidThicknessMm: 3, includeLid: true, accessory: 'none',
  });
  try {
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: profile, targetSlicer: 'bambu' }));
    const modelSettings = new TextDecoder().decode(files.get('Metadata/model_settings.config'));
    const root = new TextDecoder().decode(files.get('3D/3dmodel.model'));
    const manifest = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal((modelSettings.match(/<plate>/g) || []).length, 2, 'body and lid are assigned to separate build plates');
    assert.match(modelSettings, /key="plater_id" value="1"/);
    assert.match(modelSettings, /key="plater_id" value="2"/);
    assert.equal(manifest.plateCount, 2);
    const transforms = [...root.matchAll(/<item\b[^>]*transform="([^"]+)"/g)].map((match) => match[1].split(/\s+/).slice(9).map(Number));
    assert.equal(transforms.length, 2);
    assert.notEqual(transforms[0][0], transforms[1][0], 'the second build plate uses a separate virtual X origin');
    assert.ok(transforms.every((values) => values.length === 3 && values.every(Number.isFinite)));
  } finally { project.dispose(); }
});



test('native Snapmaker Orca export accepts the real U1 profile and keeps the selected toolhead mapping', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Snapmaker U1 Mold Studio tray', widthMm: 76, depthMm: 58, heightMm: 22,
    wallMm: 2.4, baseMm: 2.4, dividersX: 1, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    const snapmakerProfile = structuredClone(profile);
    snapmakerProfile.slicer = 'snapmaker';
    snapmakerProfile.activeProfiles.machine = { name: 'Snapmaker U1 (0.4 nozzle)', settings: {
      printer_model: 'Snapmaker U1', nozzle_diameter: ['0.4'], printable_height: ['270'],
      extruder_count: ['4'], printer_extruder_id: ['1', '2', '3', '4'],
    } };
    snapmakerProfile.activeProfiles.selected.machine = 'Snapmaker U1 (0.4 nozzle)';
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: snapmakerProfile, targetSlicer: 'snapmaker' }));
    const settings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    const manifest = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal(manifest.slicer, 'snapmaker');
    assert.deepEqual(settings.filament_map, ['1', '2'], 'the two selected colors keep their distinct physical U1 toolhead slots');
    assert.equal(Object.hasOwn(settings, 'filament_nozzle_map'), false);
    assert.deepEqual(manifest.mapping.map((entry) => entry.filamentName), ['Green PETG', 'Sand PETG']);
  } finally { project.dispose(); }
});

test('native Orca export respects a four-head machine map instead of collapsing channels to one nozzle', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Orca mapped tray', widthMm: 70, depthMm: 55, heightMm: 20,
    wallMm: 2, baseMm: 2, includeLid: true, accessory: 'none',
  });
  try {
    const u1Profile = structuredClone(profile);
    u1Profile.slicer = 'orca';
    u1Profile.activeProfiles.machine = { name: 'Snapmaker U1', settings: {
      printer_model: 'Snapmaker U1', nozzle_diameter: ['0.4','0.4','0.4','0.4'], printable_height: ['270'],
      extruder_count: ['4'], printer_extruder_id: ['1','2','3','4'],
    } };
    u1Profile.activeProfiles.selected.machine = 'Snapmaker U1';
    const files = zipEntries(exportMoldStudioNativeSlicer3mf230(project, { bedProfile: u1Profile, targetSlicer: 'orca' }));
    const settings = JSON.parse(new TextDecoder().decode(files.get('Metadata/project_settings.config')));
    assert.deepEqual(settings.filament_map, ['1','2'], 'independent U1 heads keep distinct physical tool assignments');
    assert.equal(Object.hasOwn(settings, 'filament_nozzle_map'), false, 'multi-head Orca target does not get the single-nozzle map');
    const manifest = JSON.parse(new TextDecoder().decode(files.get('Metadata/pcp_active_slicer_profiles.json')));
    assert.equal(manifest.slicer, 'orca');
  } finally { project.dispose(); }
});


test('Mold Studio native export reads slicer profiles through the PCP desktop bridge and keeps universal 3MF available', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/mold-studio-workspace.mjs'), 'utf8');
  const host = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(root, 'moldlab-core/src/advanced/mold-studio-workspace.worker.mjs'), 'utf8');
  assert.match(workspace, /pcp-mold-studio-request-bed-profile/);
  assert.match(workspace, /pcp-mold-studio-bed-profile/);
  assert.match(host, /pcp-mold-studio-request-bed-profile/);
  assert.match(host, /PCP_ORCA\.bedProfile\(data\.targetSlicer/);
  assert.match(worker, /export-native-3mf/);
  assert.match(html, /id="mold-studio-export-native-3mf"/);
  assert.match(html, /<option(?=[^>]*value="snapmaker")(?=[^>]*data-ml="Snapmaker Orca")[^>]*>/);
  assert.match(html, /id="mold-studio-profile-picker"/);
  assert.match(workspace, /requestSlicerProfile\(targetSlicer, selectionOverrides = null\)/);
  assert.match(workspace, /renderMoldStudioProfilePicker/);
  assert.match(workspace, /input\.closest\('\.mold-studio-native-export'\)/, 'profile controls must not mark generated geometry dirty');
  assert.match(workspace, /active\.filaments\.length < 1/, 'one real selected filament profile is enough for reusable colour mapping');
  assert.match(workspace, /setMoldStudioMachineSummary/, 'the resolved printer name is surfaced in the export panel');
  assert.match(workspace, /queueMicrotask\(\(\) =>/, 'complete real-profile selections can be applied automatically');
  assert.match(host, /PCP_ORCA\.bedProfile\(data\.targetSlicer\|\|'snapmaker',data\.selectionOverrides\|\|null\)/);
  assert.match(html, /id="mold-studio-profile-machine-summary"/);
  assert.match(html, /id="mold-studio-export-3mf"/, 'the universal Core 3MF export remains available');
});
