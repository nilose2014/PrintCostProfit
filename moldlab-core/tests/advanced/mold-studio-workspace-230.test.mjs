import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { loadManifoldRuntime, describeSolid } from '../../src/geometry/manifold-runtime.mjs';
import { buildMoldStudioWorkspaceProject, importMoldStudioStl } from '../../src/advanced/mold-studio-workspace-230.mjs';
import { exportMoldStudio3mf230, exportMoldStudioNativeSlicer3mf230, exportMoldStudioStlKit230 } from '../../src/export/mold-studio-export-230.mjs';
import { exportBinaryStlBrowser } from '../../src/export/browser-3mf.mjs';

let runtime;
before(async () => { runtime = await loadManifoldRuntime(); });
function validParts(project) {
  assert.ok(project.parts.length >= 1);
  for (const part of project.parts) {
    const report = describeSolid(part.solid);
    assert.equal(report.status, 'NoError', `${part.id} should be valid`);
    assert.ok(report.volumeMm3 > 0);
    assert.ok(report.triangles > 0);
  }
}
function zipFiles(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const names = [];
  let offset = 0;
  while (offset + 4 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameLength));
    const start = offset + 30 + nameLength + extraLength;
    names.push({ name, content: bytes.subarray(start, start + compressedSize) });
    offset = start + compressedSize;
  }
  assert.ok(offset > 0 && view.getUint32(offset, true) === 0x02014b50, 'ZIP central directory should follow local entries');
  return names;
}

test('rigid mould uses MoldLab Core to create a valid male and female tool from a primitive source', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'rigid-mould', name: 'Rigid test', sourceShape: 'box', sourceWidthMm: 24, sourceDepthMm: 18,
    sourceHeightMm: 9, wallMm: 7, baseMm: 5, clearanceMm: 0.35, accessory: 'none',
  });
  try {
    assert.equal(project.schema, 'pcp-moldlab-workspace-project-2.3.0');
    assert.equal(project.parts.length, 2);
    assert.deepEqual(project.parts.map((part) => part.id), ['male-former', 'female-vacuum-cavity']);
    assert.ok(project.analysis.pullCandidates.candidates.length >= 6);
    validParts(project);
  } finally { project.dispose(); }
});

test('tray includes a real hollow body, dividers and an independently printable lid', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Compartment tray', widthMm: 80, depthMm: 60, heightMm: 24,
    wallMm: 2.4, baseMm: 2.4, dividersX: 2, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    assert.equal(project.parts.length, 2);
    assert.equal(project.parts[0].id, 'container-body');
    assert.equal(project.parts[1].id, 'container-lid');
    assert.ok(project.parts[0].solid.volume() < 80 * 60 * 24);
    validParts(project);
  } finally { project.dispose(); }
});

test('silicone mould box creates an open shell and a separate locating-lip lid', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'silicone-box', name: 'Silicone casting box', widthMm: 70, depthMm: 55, heightMm: 32,
    wallMm: 2.5, baseMm: 3, clearanceMm: 0.3, includeLid: true,
  });
  try {
    assert.equal(project.parts.length, 2);
    assert.ok(project.parts[0].solid.volume() > 0);
    assert.ok(project.parts[1].solid.volume() > 0);
    assert.ok(project.parts[0].solid.boundingBox().max[2] > project.parts[0].solid.boundingBox().min[2]);
    validParts(project);
  } finally { project.dispose(); }
});

test('parametric screw bosses, hinge and locator pins are emitted as separate printable solids', () => {
  const common = { kind: 'tray', name: 'Accessories', widthMm: 90, depthMm: 70, heightMm: 25, wallMm: 2.5, baseMm: 2.5 };
  for (const [accessory, expected] of [['screw-bosses', 6], ['hinge', 5], ['locator-pins', 6]]) {
    const project = buildMoldStudioWorkspaceProject(runtime, { ...common, accessory, pinHeightMm: 6 });
    try {
      assert.equal(project.parts.length, expected, accessory);
      assert.ok(project.parts.some((part) => part.id.startsWith('accessory-') || part.id.startsWith('hinge-') || part.id.startsWith('locator-')));
      if (accessory === 'locator-pins') {
        for (const pin of project.parts.filter((part) => part.id.startsWith('locator-pin-'))) {
          const bounds = pin.solid.boundingBox();
          assert.ok(Math.abs(bounds.min[2] - common.heightMm) < 1e-6, 'locator pin must start on the body top face');
          assert.ok(Math.abs(bounds.max[2] - (common.heightMm + 6)) < 1e-6, 'locator pin must use the configured height');
        }
      }
      validParts(project);
    } finally { project.dispose(); }
  }
});

test('binary STL export can be re-imported as a closed positive-volume Manifold solid', () => {
  const cube = runtime.Manifold.cube([12, 14, 8], true);
  let imported;
  try {
    const stl = exportBinaryStlBrowser(cube, 'Mold Studio import roundtrip');
    imported = importMoldStudioStl(runtime, stl);
    const report = describeSolid(imported);
    assert.equal(report.status, 'NoError');
    assert.ok(Math.abs(report.volumeMm3 - 12 * 14 * 8) < 0.1);
  } finally { cube.delete(); imported?.delete(); }
});

test('an imported closed STL is used as the real source geometry for a rigid mould project', () => {
  const source = runtime.Manifold.cube([18, 14, 8], true);
  let imported;
  let project;
  try {
    const stl = exportBinaryStlBrowser(source, 'Mold Studio source part');
    imported = importMoldStudioStl(runtime, stl);
    project = buildMoldStudioWorkspaceProject(runtime, {
      kind: 'rigid-mould', name: 'Imported STL mould', sourceShape: 'box',
      wallMm: 7, baseMm: 5, clearanceMm: 0.3, accessory: 'none',
    }, { importedSolid: imported });
    assert.equal(project.parts.length, 2);
    assert.equal(project.name, 'Imported STL mould');
    assert.ok(project.analysis.pullCandidates.candidates.length >= 6);
    validParts(project);
  } finally {
    project?.dispose();
    imported?.delete();
    source.delete();
  }
});

test('open or incomplete STL is rejected instead of creating unreliable geometry', () => {
  const ascii = new TextEncoder().encode('solid open\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid open\n');
  assert.throws(() => importMoldStudioStl(runtime, ascii), /closed|valid|STL/i);
});

test('3MF and STL kit exports are valid ZIP packages containing all generated components', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Export test', widthMm: 50, depthMm: 40, heightMm: 18,
    wallMm: 2, baseMm: 2, dividersX: 1, dividersY: 0, accessory: 'none',
  });
  try {
    const threeMf = zipFiles(exportMoldStudio3mf230(project));
    const names3mf = threeMf.map((entry) => entry.name);
    assert.ok(names3mf.includes('[Content_Types].xml'));
    assert.ok(names3mf.includes('_rels/.rels'));
    assert.ok(names3mf.includes('3D/3dmodel.model'));
    const model = new TextDecoder().decode(threeMf.find((entry) => entry.name === '3D/3dmodel.model').content);
    assert.match(model, /Bandeja · cuerpo/);
    assert.match(model, /Bandeja · Tapa de encaje/);
    const stlFiles = zipFiles(exportMoldStudioStlKit230(project)).map((entry) => entry.name);
    assert.ok(stlFiles.includes('STL/container-body.stl'));
    assert.ok(stlFiles.includes('STL/container-lid.stl'));
    assert.ok(stlFiles.includes('project.json'));
  } finally { project.dispose(); }
});

test('invalid project dimensions and unknown accessory settings are rejected', () => {
  assert.throws(() => buildMoldStudioWorkspaceProject(runtime, { kind: 'tray', widthMm: 10, depthMm: 10, heightMm: 10, wallMm: 5, baseMm: 5 }), /width|dimensions|cavity/i);
  assert.throws(() => buildMoldStudioWorkspaceProject(runtime, { kind: 'tray', widthMm: 60, depthMm: 60, heightMm: 20, wallMm: 2, baseMm: 2, accessory: 'unknown' }), /Unknown Mold Studio accessory/);
});


test('tray lid is a full separate solid and the open body contains the requested perpendicular compartment walls', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', widthMm: 100, depthMm: 80, heightMm: 30, wallMm: 2.4, baseMm: 2.4,
    dividersX: 1, dividersY: 1, includeLid: true, accessory: 'none',
  });
  try {
    const body = project.parts.find((part) => part.id === 'container-body').solid;
    const lid = project.parts.find((part) => part.id === 'container-lid').solid;
    const bodyBox = body.boundingBox(), lidBox = lid.boundingBox();
    assert.ok(bodyBox.max[2] < lidBox.max[2]);
    assert.ok(body.volume() > 0);
    assert.ok(lid.volume() > 0);
    const withoutDividers = buildMoldStudioWorkspaceProject(runtime, {
      kind: 'tray', widthMm: 100, depthMm: 80, heightMm: 30, wallMm: 2.4, baseMm: 2.4,
      dividersX: 0, dividersY: 0, includeLid: false, accessory: 'none',
    });
    try {
      const innerX = 100 - 2 * 2.4, innerY = 80 - 2 * 2.4, wallHeight = 30 - 2.4;
      const expectedAddedVolume = 2.4 * innerY * wallHeight + 2.4 * innerX * wallHeight - 2.4 * 2.4 * wallHeight;
      const addedVolume = body.volume() - withoutDividers.parts[0].solid.volume();
      assert.ok(Math.abs(addedVolume - expectedAddedVolume) < 0.5, 'both perpendicular divider walls must be present and unioned without double-counting their intersection');
    } finally { withoutDividers.dispose(); }
  } finally { project.dispose(); }
});

test('integrated hinge exports the assembled body, lid and a separate clearance-fit pin', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'silicone-box', name: 'Integrated hinge export', widthMm: 140, depthMm: 100, heightMm: 32,
    wallMm: 3, baseMm: 3, lidThicknessMm: 3, includeLid: true, closureStyle: 'hinged',
    hingeLengthMm: 42, hingeDiameterMm: 7, hingePinDiameterMm: 2.5,
  });
  try {
    const threeMf = zipFiles(exportMoldStudio3mf230(project));
    const model = new TextDecoder().decode(threeMf.find((entry) => entry.name === '3D/3dmodel.model').content);
    assert.match(model, /name="Caja de molde · cuerpo"/);
    assert.match(model, /name="Bisagra integrada · pasador"/);
    assert.match(model, /name="Caja de molde · Tapa abatible"/);
    assert.doesNotMatch(model, /Bisagra integrada · (?:lado A|lado B)/, 'hinge knuckles are integrated, not loose parts');
    const stl = zipFiles(exportMoldStudioStlKit230(project)).map((entry) => entry.name);
    assert.ok(stl.includes('STL/container-body.stl'));
    assert.ok(stl.includes('STL/closure-hinge-pin.stl'));
    assert.ok(stl.includes('STL/container-lid.stl'));
    assert.equal(stl.filter((name) => /closure-hinge-side/.test(name)).length, 0);
  } finally { project.dispose(); }
});

test('native 3MF accepts four real selected filament profiles without colour metadata and uses only the two project channels', () => {
  const project = buildMoldStudioWorkspaceProject(runtime, {
    kind: 'tray', name: 'Colourless profile test', widthMm: 60, depthMm: 45, heightMm: 20,
    wallMm: 2, baseMm: 2, includeLid: true, accessory: 'none',
  });
  try {
    project.parts[0].color = '#C52C18';
    project.parts[1].color = '#202020';
    const activeProfiles = {
      machine: { name: 'U1', settings: { extruder_count: '4', printer_extruder_id: ['1', '2', '3', '4'] } },
      process: { name: '0.20 Standard', settings: {} },
      filaments: Array.from({ length: 4 }, (_, index) => ({
        name: `PETG real ${index + 1}`,
        settings: { filament_type: 'PETG', nozzle_temperature: '230', bed_temperature: '75' },
      })),
      selected: { machine: 'U1', process: '0.20 Standard', filaments: ['PETG real 1', 'PETG real 2', 'PETG real 3', 'PETG real 4'] },
      complete: true,
    };
    const bytes = exportMoldStudioNativeSlicer3mf230(project, { targetSlicer: 'snapmaker', bedProfile: { ok: true, activeProfiles, width: 256, depth: 256 } });
    const files = zipFiles(bytes);
    const settings = JSON.parse(new TextDecoder().decode(files.find((entry) => entry.name === 'Metadata/project_settings.config').content));
    const mapping = JSON.parse(new TextDecoder().decode(files.find((entry) => entry.name === 'Metadata/pcp_active_slicer_profiles.json').content));
    assert.equal(settings.filament_settings_id.length, 2);
    assert.deepEqual(settings.filament_settings_id, ['PETG real 1', 'PETG real 2']);
    assert.equal(mapping.mapping.length, 2);
    assert.deepEqual(mapping.mapping.map((entry) => entry.profileColorAvailable), [false, false]);
  } finally { project.dispose(); }
});

