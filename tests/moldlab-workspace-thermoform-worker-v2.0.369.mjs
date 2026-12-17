import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';

const messages = [];
let resolvePending = new Map();
const self = {
  onmessage: null,
  postMessage(message) {
    messages.push(message);
    if (!message?.id || message.progress) return;
    const pending = resolvePending.get(message.id);
    if (!pending) return;
    resolvePending.delete(message.id);
    if (message.error) pending.reject(new Error(message.error));
    else pending.resolve(message.result);
  },
};
globalThis.self = self;
await import('../moldlab-core/src/automatic/automatic-thermoform.worker.mjs?build=2.0.414');

let sequence = 0;
function request(action, payload = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    resolvePending.set(id, { resolve, reject });
    self.onmessage({ data: { id, action, payload } });
  });
}
function rgba(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = (y * width + x) * 4;
    const inside = x > 2 && x < width - 3 && y > 2 && y < height - 3;
    const colour = x < width / 2 ? [210, 45, 50] : [45, 90, 210];
    data.set(inside ? [...colour, 255] : [0, 0, 0, 0], i);
  }
  return data;
}

function zipEntryText(bytesLike, targetName) {
  const bytes = bytesLike instanceof Uint8Array ? bytesLike : new Uint8Array(bytesLike);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let offset = 0;
  while (offset + 30 <= bytes.length && view.getUint32(offset, true) === 0x04034b50) {
    const method = view.getUint16(offset + 8, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLength = view.getUint16(offset + 26, true);
    const extraLength = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const dataStart = nameStart + nameLength + extraLength;
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength));
    if (name === targetName) {
      const compressed = bytes.subarray(dataStart, dataStart + compressedSize);
      const raw = method === 0 ? compressed : method === 8 ? new Uint8Array(inflateRawSync(compressed)) : null;
      assert.ok(raw, 'ZIP entry must use supported compression');
      assert.equal(raw.length, uncompressedSize);
      return decoder.decode(raw);
    }
    offset = dataStart + compressedSize;
  }
  return null;
}

await test('Workspace Termoformado worker analiza, restaura, fabrica, muestra y exporta matrices sin motor heredado', async () => {
  const width = 24, height = 20, pixels = rgba(width, height);
  const analysis = await request('analyse', {
    data: pixels.buffer, width, height, maxColors: 2, minRegionPixels: 1,
  });
  assert.ok(analysis.regions.length >= 1);
  assert.equal(analysis.width, width);
  assert.equal(analysis.height, height);
  assert.ok(analysis.schema.startsWith('pcp-moldlab-image-analysis-'));
  const originalRegionIds = analysis.regions.map((region) => region.id);
  const split = await request('topology-edit', { operation: { type: 'split', regionId: originalRegionIds[0], axis: 'vertical', ratio: 0.5 } });
  assert.equal(split.analysis.regions.length, analysis.regions.length + 1, 'splitting changes the true region topology');
  assert.equal(split.operation.sourceRegionId, originalRegionIds[0]);
  assert.equal(split.operation.createdRegionIds.length, 2);
  assert.ok(split.operation.createdRegionIds.every((id) => split.sourceMap[id] === originalRegionIds[0]));
  const merged = await request('topology-edit', { operation: { type: 'merge', regionIds: split.operation.createdRegionIds } });
  assert.equal(merged.analysis.regions.length, analysis.regions.length, 'merge restores the connected region count');
  assert.equal(merged.operation.sourceRegionIds.length, 2);
  await request('restore-analysis', { analysis: merged.analysis, originalAnalysis: JSON.parse(JSON.stringify(analysis)) });
  const topologyReset = await request('reset-topology');
  assert.deepEqual(topologyReset.analysis.regions.map((region) => region.id), originalRegionIds, 'reset restores the immutable source topology');

  const restored = await request('restore-analysis', { analysis: JSON.parse(JSON.stringify(analysis)), originalAnalysis: JSON.parse(JSON.stringify(analysis)) });
  assert.equal(restored.schema, analysis.schema);
  assert.equal(restored.summary.regionCount, analysis.summary.regionCount);

  const workflow = await request('generate', { settings: {
    designName: 'MoldLab Workspace integration',
    maxDimensionMm: 60,
    minDimensionMm: 20,
    reliefHeightMm: 2.2,
    reliefMinHeightMm: 1.2,
    reliefMaxHeightMm: 2.8,
    heightMode: 'color-steps',
    sheetThicknessMm: 1.2,
    machineMode: 'multicolor',
    maxColorChannels: 2,
    draftMode: 'none',
    wallMm: 8,
    baseMm: 8,
    clearanceMm: 0.25,
    alignmentPins: false,
    fastenersEnabled: false,
    ventilationEnabled: false,
    vacuumChannelsEnabled: false,
    deferReleaseAnalysis: true,
  } });
  assert.equal(workflow.automaticWorkflow.engine, 'MoldLab');
  assert.ok(workflow.preview.forma.piezas.length > 0);
  assert.equal(workflow.physicalManufacturingPreflight?.ok, true, 'initial automatic generation applies the default +Z build axis');
  assert.ok(workflow.pullAxisOrientation?.applied);
  assert.equal(workflow.pullAxisOrientation.sourceAxis, 'z+');
  assert.equal(workflow.automaticWorkflow.readyForExport, true);
  assert.ok(workflow.automaticWorkflow.stages.positiveTool === 'complete');
  assert.ok(workflow.automaticWorkflow.stages.negativeTool === 'complete');

  // Applying an axis rebuilds the Core geometry and physically aligns that extraction vector with +Z.
  const previewBeforeAxisReview = workflow.preview.forma.piezas[0].malla.vert.slice();
  const axisReview = await request('select-axis', { axis: 'x+' });
  assert.equal(axisReview.releaseAnalysisState, 'complete');
  assert.equal(axisReview.smartToolingPlan.available, true);
  assert.equal(axisReview.smartToolingPlan.selectedAxis, 'x+');
  assert.equal(axisReview.smartToolingPlan.candidateCount, 6);
  assert.equal(axisReview.pullAxisOrientation.applied, true);
  assert.equal(axisReview.pullAxisOrientation.sourceAxis, 'x+');
  assert.equal(axisReview.pullAxisOrientation.targetAxis, 'z+');
  assert.equal(axisReview.project.metadata.pullAxisOrientation.sourceAxis, 'x+', 'SQLite project payload carries the physical orientation metadata');
  assert.deepEqual(axisReview.pullAxisOrientation.rotationDegrees, [0, -90, 0]);
  assert.notDeepEqual(axisReview.preview.forma.piezas[0].malla.vert, previewBeforeAxisReview, 'applying an axis must physically rotate the formed-part geometry');
  assert.equal(axisReview.automaticWorkflow.stages.physicalPullAxis, 'complete');
  assert.equal(axisReview.physicalManufacturingPreflight.generatedAfterPhysicalOrientation, true);
  assert.equal(axisReview.physicalManufacturingPreflight.ok, true, JSON.stringify(axisReview.physicalManufacturingPreflight.errors));
  const orientedMaleMesh = await request('tooling-preview', { part: 'male' });
  const pairPreview = await request('tooling-preview-pair');
  assert.ok(pairPreview.male.vert.length > 0 && pairPreview.male.tri.length > 0, 'combined tooling preview returns the male matrix mesh');
  assert.ok(pairPreview.female.vert.length > 0 && pairPreview.female.tri.length > 0, 'combined tooling preview returns the female matrix mesh');
  const zMinimum = Math.min(...orientedMaleMesh.vert.filter((_, index) => index % 3 === 2));
  assert.ok(Math.abs(zMinimum) < 1e-4, 'the reoriented positive tooling rests on the build plate at Z=0');
  assert.equal(axisReview.automaticWorkflow.smartToolingPlanSummary.selectedAxis, 'x+');
  const testBedProfile = { ok: true, printer: 'Test Orca printer', width: 220, depth: 220, printableHeight: 250, minX: 0, minY: 0, maxX: 220, maxY: 220, slicer: 'orcaslicer' };
  const formedPreflight = await request('manufacturing-preflight', { bedProfile: testBedProfile, exportKind: '3mf' });
  assert.deepEqual(formedPreflight.physicalManufacturingPreflight.bed.parts.map((part) => part.partId), ['formed-part']);
  const toolingPreflight = await request('manufacturing-preflight', { bedProfile: testBedProfile, exportKind: 'matrices-3mf' });
  assert.deepEqual(
    toolingPreflight.physicalManufacturingPreflight.bed.parts.map((part) => part.partId),
    [
      'positive-frame-print-part',
      'positive-region-base',
      'positive-region-region-1',
      'positive-region-region-2',
      'negative-cavity-print-part',
    ],
    'preflight must inspect the exact positive frame, native colour-former regions and negative cavity which the matrices 3MF writer exports',
  );
  assert.equal(toolingPreflight.physicalManufacturingPreflight.bed.plates.length, 2, 'native male and female tooling are packed as separate build plates');
  assert.deepEqual(
    toolingPreflight.physicalManufacturingPreflight.bed.plates.map((plate) => plate.group),
    ['matriz-macho', 'matriz-hembra'],
  );
  assert.ok(toolingPreflight.physicalManufacturingPreflight.bed.plates.every((plate) => plate.fitsXY && plate.fitsZ), 'each complete plate union must fit the active printer envelope');
  const heightBlocked = await request('manufacturing-preflight', { bedProfile: { ...testBedProfile, printableHeight: 10 }, exportKind: 'matrices-3mf' });
  assert.equal(heightBlocked.physicalManufacturingPreflight.ok, false, 'the active printer Z limit blocks oversized tooling');
  assert.ok(heightBlocked.physicalManufacturingPreflight.errors.some((issue) => issue.code === 'PRINT_PART_EXCEEDS_BED_HEIGHT'));
  const restoredPreflight = await request('manufacturing-preflight', { bedProfile: testBedProfile, exportKind: 'kit' });
  assert.equal(restoredPreflight.physicalManufacturingPreflight.ok, true);
  const axisKit = await request('export', { kind: 'kit', title: 'Pull-axis metadata integration', bedProfile: testBedProfile, targetSlicer: 'orcaslicer' });
  const manufacturingText = zipEntryText(axisKit, '05_DOCUMENTACION/manufacturing.json');
  assert.ok(manufacturingText, 'manufacturing kit includes manufacturing.json');
  const manufacturing = JSON.parse(manufacturingText);
  assert.equal(manufacturing.smartToolingPlan.selectedAxis, 'x+', 'kit preserves the selected analysis axis');
  assert.equal(manufacturing.pullAxisOrientation.sourceAxis, 'x+', 'kit records the applied physical orientation');
  assert.deepEqual(manufacturing.pullAxisOrientation.rotationDegrees, [0, -90, 0]);
  const autoApplied = await request('select-axis', { axis: 'auto' });
  assert.equal(autoApplied.pullAxisOrientation.applied, true, 'automatic selection must physically orient the tooling');
  assert.equal(autoApplied.pullAxisOrientation.sourceAxis, autoApplied.smartToolingPlan.recommendedAxis, 'automatic orientation follows the Core recommended axis');
  await assert.rejects(() => request('select-axis', { axis: 'diagonal' }), /Unsupported pull axis/);

  // A threaded neck must transfer a complete two-sided assembly through the worker snapshot and exports.
  const twoSided = await request('generate', { settings: {
    designName: 'Worker two-sided neck integration', maxDimensionMm: 60, minDimensionMm: 20,
    reliefHeightMm: 2.2, reliefMinHeightMm: 1.2, reliefMaxHeightMm: 2.8, heightMode: 'color-steps',
    sheetThicknessMm: 1.2, machineMode: 'multicolor', maxColorChannels: 2, draftMode: 'none',
    wallMm: 8, baseMm: 8, clearanceMm: 0.25, alignmentPins: false, fastenersEnabled: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, deferReleaseAnalysis: true,
    accessories: [{ tipo: 'cuello', dir: 90 }],
  } });
  assert.ok(twoSided.preview.posterior?.piezas?.length > 0, 'worker snapshot must carry the rear-face preview meshes');
  assert.ok(twoSided.preview.posterior.piezas.every((piece) => piece.malla.vert instanceof Float32Array && piece.malla.tri instanceof Uint32Array));
  assert.equal(twoSided.automaticWorkflow.rearFace.enabled, true);
  const twoSidedPreflight = await request('manufacturing-preflight', { bedProfile: testBedProfile, exportKind: '3mf' });
  assert.deepEqual(twoSidedPreflight.physicalManufacturingPreflight.bed.parts.map((part) => part.partId), ['formed-part', 'formed-part-rear']);
  const twoSided3mf = await request('export', { kind: '3mf', title: 'Two-sided worker export', bedProfile: testBedProfile, targetSlicer: 'orcaslicer' });
  const twoSidedModel = zipEntryText(twoSided3mf, '3D/3dmodel.model');
  assert.ok(twoSidedModel, 'worker direct 3MF includes the standard 3MF Core model');
  assert.match(twoSidedModel, /<basematerials\b/, 'portable direct 3MF uses standard Base Materials for filament colours');
  assert.match(twoSidedModel, /PCP:assembly\">formed-part-front/);
  assert.match(twoSidedModel, /PCP:assembly\">formed-part-rear/);
  const twoSidedBuildIds = [...twoSidedModel.matchAll(/<item\b[^>]*objectid=\"(\d+)\"/g)].map((match) => match[1]);
  const twoSidedResourceIds = new Set([...twoSidedModel.matchAll(/<object id=\"(\d+)\"/g)].map((match) => match[1]));
  assert.ok(twoSidedBuildIds.length >= 2, 'worker direct 3MF places both formed faces on one standard build plate');
  assert.ok(twoSidedBuildIds.every((id) => twoSidedResourceIds.has(id)), 'every standard build item references an object in the same model');
  assert.equal(zipEntryText(twoSided3mf, 'Metadata/model_settings.config'), null, 'portable export must not carry incomplete slicer-private plate settings');
  const twoSidedKit = await request('export', { kind: 'kit', title: 'Two-sided worker kit', bedProfile: testBedProfile, targetSlicer: 'orcaslicer' });
  const twoSidedManifestText = zipEntryText(twoSidedKit, '05_DOCUMENTACION/manufacturing.json');
  assert.ok(twoSidedManifestText);
  assert.equal(JSON.parse(twoSidedManifestText).rearFace.enabled, true);

  // Manual region editing must change physical relief heights, names and colour assignment in Core's project.
  assert.ok(analysis.regions.length >= 2, 'the integration raster has at least two connected colour regions');
  const manualEdits = Object.fromEntries(analysis.regions.map((region, index) => [region.id, {
    enabled: true,
    name: `Manual region ${index + 1}`,
    paletteIndex: (Number(region.paletteIndex) + 1) % analysis.palette.length,
    heightMm: index === 0 ? 1.1 : 4.7,
    ...(index === 0 ? { customColor: '#12AB34' } : {}),
  }]));
  const manuallyEdited = await request('generate', { settings: {
    designName: 'Manual region heights integration', maxDimensionMm: 60, minDimensionMm: 20,
    reliefHeightMm: 2.2, heightMode: 'individual', reliefMinHeightMm: 1.2, reliefMaxHeightMm: 2.8,
    sheetThicknessMm: 1.2, machineMode: 'multicolor', maxColorChannels: 2, draftMode: 'none',
    wallMm: 8, baseMm: 8, clearanceMm: 0.25, alignmentPins: false, fastenersEnabled: false,
    ventilationEnabled: false, vacuumChannelsEnabled: false, deferReleaseAnalysis: true,
  }, regionEdits: manualEdits });
  assert.equal(manuallyEdited.project.regions.length, analysis.regions.length);
  assert.equal(manuallyEdited.project.regions[0].name, 'Manual region 1');
  assert.equal(manuallyEdited.project.regions[0].height, 1.1);
  assert.equal(manuallyEdited.project.regions[0].color, '#12ab34', 'a custom picker colour reaches the Core manufacturing project');
  assert.equal(manuallyEdited.project.regions[1].name, 'Manual region 2');
  assert.equal(manuallyEdited.project.regions[1].height, 4.7);
  assert.ok(manuallyEdited.project.regions.every((region) => region.channel >= 0 && region.channel < 2));

  const firstRegionId = analysis.regions[0].id;
  const excludedSecond = Object.fromEntries(analysis.regions.map((region, index) => [region.id, { enabled: index === 0, name: `Kept ${index + 1}`, heightMm: 2.5 }]));
  const oneRegionWorkflow = await request('generate', { settings: {
    designName: 'Excluded region integration', maxDimensionMm: 60, minDimensionMm: 20,
    reliefHeightMm: 2.2, heightMode: 'individual', sheetThicknessMm: 1.2, machineMode: 'multicolor',
    maxColorChannels: 2, draftMode: 'none', wallMm: 8, baseMm: 8, clearanceMm: 0.25,
    alignmentPins: false, fastenersEnabled: false, ventilationEnabled: false, vacuumChannelsEnabled: false,
    deferReleaseAnalysis: true,
  }, regionEdits: excludedSecond });
  assert.equal(oneRegionWorkflow.automaticWorkflow.regionCount, 1);
  assert.equal(oneRegionWorkflow.project.regions.length, 1);
  assert.equal(oneRegionWorkflow.project.regions[0].id, firstRegionId);
  await request('restore-analysis', { analysis: JSON.parse(JSON.stringify(analysis)), originalAnalysis: JSON.parse(JSON.stringify(analysis)) });
  const cropSplit = await request('topology-edit', { operation: { type: 'split', regionId: firstRegionId, axis: 'vertical', ratio: 0.5 } });
  const cropRegionEdits = Object.fromEntries(cropSplit.analysis.regions.map((region) => [region.id, { enabled: true, heightMm: 2.5 }]));
  cropRegionEdits[cropSplit.operation.createdRegionIds[1]].enabled = false;
  const cropped = await request('generate', { settings: {
    designName: 'Topology crop integration', maxDimensionMm: 60, minDimensionMm: 20,
    reliefHeightMm: 2.2, heightMode: 'individual', sheetThicknessMm: 1.2, machineMode: 'multicolor',
    maxColorChannels: 2, draftMode: 'none', wallMm: 8, baseMm: 8, clearanceMm: 0.25,
    alignmentPins: false, fastenersEnabled: false, ventilationEnabled: false, vacuumChannelsEnabled: false,
    deferReleaseAnalysis: true,
  }, regionEdits: cropRegionEdits });
  assert.equal(cropped.project.regions.some((region) => region.id === cropSplit.operation.createdRegionIds[1]), false, 'excluded split child is absent from the manufactured model');
  await request('restore-analysis', { analysis: JSON.parse(JSON.stringify(analysis)), originalAnalysis: JSON.parse(JSON.stringify(analysis)) });
  await request('generate', { settings: {
    designName: 'Restore before final axis', maxDimensionMm: 60, minDimensionMm: 20,
    reliefHeightMm: 2.2, heightMode: 'individual', sheetThicknessMm: 1.2, machineMode: 'multicolor',
    maxColorChannels: 2, draftMode: 'none', wallMm: 8, baseMm: 8, clearanceMm: 0.25,
    alignmentPins: false, fastenersEnabled: false, ventilationEnabled: false, vacuumChannelsEnabled: false,
    deferReleaseAnalysis: true,
  }, regionEdits: excludedSecond });
  assert.equal(oneRegionWorkflow.physicalManufacturingPreflight.ok, true, 'a regenerated automatic project receives the default +Z build axis');
  assert.equal(oneRegionWorkflow.pullAxisOrientation.sourceAxis, 'z+');
  const finalAxisWorkflow = await request('select-axis', { axis: 'auto' });
  assert.equal(finalAxisWorkflow.pullAxisOrientation.applied, true);
  await assert.rejects(() => request('generate', { settings: { heightMode: 'individual', reliefHeightMm: 2.2 }, regionEdits: Object.fromEntries(analysis.regions.map((region) => [region.id, { enabled: false }])) }), /At least one printable region/);

  for (const part of ['male', 'female']) {
    const mesh = await request('tooling-preview', { part });
    assert.ok(mesh.vert?.length > 0, `${part} mesh has vertices`);
    assert.ok(mesh.tri?.length > 0, `${part} mesh has triangles`);
    assert.ok(mesh.norm?.length > 0, `${part} mesh has normals`);
  }

  for (const kind of ['3mf', 'matrices-3mf', 'kit']) {
    const bytes = await request('export', { kind, title: 'Workspace integration test', bedProfile: testBedProfile, targetSlicer: 'orcaslicer' });
    assert.ok(bytes instanceof Uint8Array || bytes instanceof ArrayBuffer);
    const header = new Uint8Array(bytes instanceof ArrayBuffer ? bytes : bytes.buffer, bytes.byteOffset ?? 0, Math.min(4, bytes.byteLength));
    assert.deepEqual([...header.slice(0, 2)], [0x50, 0x4b], `${kind} is a ZIP-based 3MF/kit package`);
    if (kind === 'matrices-3mf') {
      const model = zipEntryText(bytes, '3D/3dmodel.model');
      assert.ok(model, 'matrix 3MF includes the standard 3MF Core model');
      assert.match(model, /<basematerials\b/, 'matrix colours use standard Base Materials');
      assert.equal(zipEntryText(bytes, 'Metadata/model_settings.config'), null, 'portable matrices 3MF omits incomplete slicer-private metadata');
      const itemIds = [...model.matchAll(/<item\b[^>]*objectid="(\d+)"/g)].map((match) => match[1]);
      const resourceIds = new Set([...model.matchAll(/<object id="(\d+)"/g)].map((match) => match[1]));
      assert.ok(itemIds.length >= 2, 'both matrices are printable objects on one conventional plate');
      assert.ok(itemIds.every((id) => resourceIds.has(id)), 'all matrix build items resolve inside the 3MF Core model');
      assert.ok(!/<components\b/.test(model), 'portable matrix objects do not use virtual component assemblies');
    }
  }
  for (const kind of ['macho', 'hembra']) {
    const bytes = await request('export', { kind, title: 'Workspace integration test', targetSlicer: 'orcaslicer' });
    assert.ok(bytes.byteLength > 84, `${kind} STL has content`);
  }
  assert.equal(await request('reset'), true);
});
