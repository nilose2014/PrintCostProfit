import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeRasterImage } from '../src/automatic/image-analysis.mjs';
import { createRasterMouldProject, buildRasterMouldSet } from '../src/automatic/raster-mould.mjs';
import { loadManifoldRuntime } from '../src/geometry/manifold-runtime.mjs';
import { inspectMesh } from '../src/export/mesh-export.mjs';
import { exportBinaryStlBrowser, exportRasterMould3mfBrowser } from '../src/export/browser-3mf.mjs';

function raster(width, height, pixelAt) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set(pixelAt(x, y), (y * width + x) * 4);
  return data;
}
const twoColourAnalysis = () => {
  const width = 20, height = 12;
  const data = raster(width, height, x => x < 10 ? [220, 40, 40, 255] : [30, 80, 220, 255]);
  return analyzeRasterImage({ data, width, height, maxColors: 4, minRegionPixels: 1 });
};

test('raster analysis returns closed vector contours, including inner holes', () => {
  const data = raster(5, 5, (x, y) => x === 2 && y === 2 ? [0, 0, 0, 0] : [220, 40, 40, 255]);
  const result = analyzeRasterImage({ data, width: 5, height: 5, maxColors: 1, minRegionPixels: 1 });
  assert.equal(result.regions.length, 1);
  assert.equal(result.regions[0].contoursPixel.length, 2);
  assert.deepEqual(result.regions[0].contoursPixel.map(ring => ring.length), [4, 4]);
});

test('raster analysis converts into an editable project with millimetre contours', () => {
  const analysis = twoColourAnalysis();
  const converted = createRasterMouldProject(analysis, { maxDimensionMm: 100, reliefHeightMm: 2.4 });
  assert.equal(converted.project.regions.length, 2);
  assert.equal(converted.project.plate.width, 108);
  assert.equal(converted.project.plate.depth, 68);
  assert.ok(converted.project.regions.every(region => region.contour.length >= 4 && region.height === 2.4));
  assert.equal(converted.source.excludedRegionCount, 0);
});

test('raster project applies a bounded draft taper and records its actual profile', () => {
  const analysis = twoColourAnalysis();
  const converted = createRasterMouldProject(analysis, { maxDimensionMm: 100, reliefHeightMm: 4, draftMode: 'release-in', draftAngleDegrees: 3 });
  assert.equal(converted.source.draftMode, 'release-in');
  assert.equal(converted.source.draftAngleDegrees, 3);
  assert.ok(converted.project.regions.every(region => region.profile === 'draft-in'));
  assert.ok(converted.project.regions.every(region => region.topScale >= 0.5 && region.topScale <= 1.5));
  assert.ok(converted.project.regions.every(region => region.draft?.mode === 'release-in'));
});

test('raster draft settings reject angles outside the supported manufacturing range', () => {
  assert.throws(() => createRasterMouldProject(twoColourAnalysis(), { draftAngleDegrees: 12 }), /between 0 and 8/);
});

test('raster automatically generates watertight positive and negative Manifold moulds with browser exports', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 100, reliefHeightMm: 2.4 });
  try {
    assert.equal(mould.schema, 'pcp-moldlab-raster-mould-2.7.0');
    assert.equal(mould.version, '2.7.0');
    assert.ok(mould.releaseAnalysis?.summary?.recommendedAxis);
    assert.equal(mould.releaseAnalysis?.version, '2.7.0');
    assert.equal(mould.male.summary.status, 'NoError');
    assert.equal(mould.female.summary.status, 'NoError');
    assert.ok(mould.male.summary.volumeMm3 > 0);
    assert.ok(mould.female.summary.volumeMm3 > 0);
    assert.equal(inspectMesh(mould.male.solid).watertight, true);
    assert.equal(inspectMesh(mould.female.solid).watertight, true);
    const maleStl = exportBinaryStlBrowser(mould.male.solid);
    const femaleStl = exportBinaryStlBrowser(mould.female.solid);
    const set3mf = exportRasterMould3mfBrowser(mould, { bedSizeMm: 256 });
    assert.equal(new DataView(maleStl.buffer).getUint32(80, true), mould.male.solid.numTri());
    assert.equal(new DataView(femaleStl.buffer).getUint32(80, true), mould.female.solid.numTri());
    assert.deepEqual([...set3mf.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
    const zipBytes = [...set3mf];
    assert.ok(zipBytes.some((_, i) => zipBytes[i] === 0x50 && zipBytes[i + 1] === 0x4b && zipBytes[i + 2] === 0x01 && zipBytes[i + 3] === 0x02));
    assert.ok(set3mf.length > 1000);
  } finally { mould.dispose(); }
});

test('release review can be deferred until after the initial positive and negative moulds are built', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), { maxDimensionMm: 48, deferReleaseAnalysis: true });
  try {
    assert.equal(mould.releaseAnalysis, null);
    assert.equal(mould.releaseAnalysisState, 'deferred');
    assert.ok(mould.male.summary.volumeMm3 > 0);
    assert.ok(mould.female.summary.volumeMm3 > 0);
    const report = mould.analyzeRelease();
    assert.ok(report?.summary?.recommendedAxis);
    assert.equal(mould.releaseAnalysisState, 'complete');
    assert.strictEqual(mould.analyzeRelease(), report, 'subsequent calls should reuse the cached report');
  } finally { mould.dispose(); }
});

test('raster-to-mould conversion rejects an analysis without usable contours', () => {
  assert.throws(() => createRasterMouldProject({ width: 4, height: 4, palette: [], regions: [] }), /does not contain/);
});

test('image-to-tooling pipeline applies integrated backing ribs and hexagonal bed-split joints', async () => {
  const runtime = await loadManifoldRuntime();
  const mould = buildRasterMouldSet(runtime, twoColourAnalysis(), {
    maxDimensionMm: 40,
    reliefHeightMm: 2.4,
    wallMm: 4,
    baseMm: 4,
    alignmentPins: false,
    fastenersEnabled: false,
    ventilationEnabled: false,
    vacuumChannelsEnabled: false,
    reinforcementEnabled: true,
    reinforcementPattern: 'cross',
    reinforcementRibHeightMm: 3,
    reinforcementRibThicknessMm: 1.8,
    reinforcementSpacingMm: 16,
    reinforcementEdgeInsetMm: 5,
  });
  let segmentation;
  try {
    assert.equal(mould.metadata.backingReinforcement.enabled, true);
    assert.ok(mould.metadata.backingReinforcement.ribCount > 0);
    assert.equal(inspectMesh(mould.maleFrame.solid).watertight, true);
    const { segmentRasterMouldSet } = await import('../src/fabrication/segmented-mould.mjs');
    segmentation = segmentRasterMouldSet(runtime, mould, {
      printerBedMm: [40, 40, 60], marginMm: 2,
      connectorCount: 1, connectorDiameterMm: 3.5,
      connectorPinLengthMm: 5, connectorClearanceMm: 0.25,
      connectorProfile: 'hex', connectorEdgeInsetMm: 2,
      minimumConnectorWallMm: 1, footprintResolutionMm: 0.8,
      printSpacingMm: 2, maxPrintPlates: 32,
    });
    assert.ok(segmentation.summary.totalParts > 3);
    assert.ok(segmentation.summary.connectorCount > 0);
    assert.ok(segmentation.male.parts.some((part) => (part.connectors ?? []).some((connector) => connector.profile === 'hex')));
    assert.ok(segmentation.summary.concaveFootprints > 0);
    assert.equal(segmentation.summary.printUnplacedCount, 0);
  } finally {
    segmentation?.dispose();
    mould.dispose();
  }
});

test('Plane is the default form and keeps every colour at one height', () => {
  const converted = createRasterMouldProject(twoColourAnalysis(), { maxDimensionMm: 80, reliefHeightMm: 2.6 });
  assert.equal(converted.source.formMode, 'plane');
  assert.equal(converted.source.heightMode, 'uniform');
  assert.deepEqual([...new Set(converted.project.regions.map(region => region.height))], [2.6]);
});

test('Classic form assigns the largest colour area the lowest relief and raises smaller colours', () => {
  const analysis = twoColourAnalysis();
  analysis.regions[0].areaPixels = 180;
  analysis.regions[1].areaPixels = 20;
  const converted = createRasterMouldProject(analysis, {
    maxDimensionMm: 80, formMode: 'classic', reliefMinHeightMm: 1.2, reliefMaxHeightMm: 3.2,
  });
  const byPalette = new Map(converted.project.regions.map(region => [region.source.originalPaletteIndex, region.height]));
  assert.equal(converted.source.formMode, 'classic');
  assert.equal(converted.source.heightMode, 'color-steps');
  assert.equal(byPalette.get(1), 1.2);
  assert.equal(byPalette.get(0), 3.2);
});

test('Even form gives every region the same height and enables the rounded crown profile', () => {
  const converted = createRasterMouldProject(twoColourAnalysis(), {
    maxDimensionMm: 80, formMode: 'even', reliefHeightMm: 2.8,
  });
  assert.equal(converted.source.formMode, 'even');
  assert.equal(converted.source.heightMode, 'uniform');
  assert.ok(converted.project.regions.every(region => region.height === 2.8));
  assert.ok(converted.project.regions.every(region => region.profile === 'soft-crown'));
});


test('automatic raster mould removes microscopic internal holes but preserves large intentional contours', () => {
  const analysis = {
    width: 100, height: 100,
    palette: [{ index: 0, color: '#DC2828', rgb: [220, 40, 40], pixels: 9999 }],
    regions: [{
      id: 'large-region', paletteIndex: 0, color: '#DC2828', areaPixels: 9999, areaPercent: 99.99,
      contoursPixel: [
        [[5, 5], [95, 5], [95, 95], [5, 95]],
        [[20, 20], [21, 20], [21, 21], [20, 21]], // 0.01 mm² at this scale
        [[45, 45], [65, 45], [65, 65], [45, 65]], // 4 mm² intentional opening
      ],
    }],
  };
  const converted = createRasterMouldProject(analysis, { maxDimensionMm: 10, minimumHoleAreaMm2: 0.5 });
  assert.equal(converted.project.regions[0].holes.length, 1);
  assert.ok(Math.abs(converted.project.regions[0].holes[0].length) > 0);
});

test('automatic thermoform raster tooling leaves vacuum vents off by default like the reference motor', () => {
  const converted = createRasterMouldProject(twoColourAnalysis());
  assert.equal(converted.project.tooling.ventilationEnabled, false);
});


test('automatic thermoform UI leaves ventilation unchecked unless explicitly requested', async () => {
  const html = await readFile(new URL('../../moldlab-workspace/index.html', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../../moldlab-workspace/thermoform-workspace.mjs', import.meta.url), 'utf8');
  assert.match(html, /id="thermoform-vents" type="checkbox"(?! checked)/);
  assert.match(workspace, /ventilationEnabled: booleanInput\(root, 'thermoform-vents', false\)/);
});
