import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APILADO_DRAWER_DESIGN_SCHEMA,
  APILADO_DRAWER_DESIGN_VERSION,
  resolveApiladoDrawerDesign,
} from '../../src/foldable/foldable-apilado-drawer.mjs';
import { FOLDABLE_DEFAULTS, applyFoldablePreset } from '../../src/foldable/foldable-options.mjs';
import { buildFoldableAssembly as buildFoldableAssemblyCore, inspectFoldableMesh } from '../../src/foldable/foldable-geometry.mjs';
import { buildFoldableAssemblyWithRuntime as buildFoldableAssembly } from './foldable-test-runtime.mjs';

const defaultDrawer = {
  startAngle: 0,
  angleWidth: 55.2 * Math.PI / 180,
  z0: 3,
  height: 30,
  innerRadius: 14.65,
  outerRadius: 73.4,
  wall: 1.6,
  outerWallThickness: 2,
  floorThickness: 1.6,
};

test('Apilado drawer resolver preserves the current normal profile and support datums', () => {
  const design = resolveApiladoDrawerDesign(defaultDrawer);
  assert.equal(design.schema, APILADO_DRAWER_DESIGN_SCHEMA);
  assert.equal(design.schemaVersion, APILADO_DRAWER_DESIGN_VERSION);
  assert.deepEqual(design.outerWallProfile.map((station) => station.radialOffsetMm), [-0.55, 0.05, 1.15, 2.15, 2.75]);
  assert.equal(design.innerWallHeightMm, 18);
  assert.equal(design.sideInnerOffsetMm, 1.1);
  assert.equal(design.sideOuterOffsetMm, 2.55);
  assert.equal(design.sideTopOuterOffsetMm, 2.75);
  assert.equal(design.supportLedgeElevationMm, 4);
  assert.equal(design.supportLedgeThicknessMm, 1.8);
  assert.ok(Math.abs(design.ledgeRadialLengthMm - 51.75) < 1e-8);
  assert.equal(design.supportLedgeAngleInsetRad, 2 * Math.PI / 180);
});

test('drawer wall profiles and ledges adapt to the selected Eco wall stock', () => {
  const eco = resolveApiladoDrawerDesign({
    ...defaultDrawer, wall: 0.8, outerWallThickness: 0.8, floorThickness: 0.8,
  });
  const normal = resolveApiladoDrawerDesign(defaultDrawer);
  assert.equal(eco.wallThicknessMm, 0.8);
  assert.equal(eco.outerWallThicknessMm, 0.8);
  assert.equal(eco.floorThicknessMm, 0.8);
  assert.ok(eco.outerWallProfile.at(-1).radialOffsetMm < normal.outerWallProfile.at(-1).radialOffsetMm);
  assert.ok(eco.sideInnerOffsetMm < normal.sideInnerOffsetMm);
  assert.ok(eco.sideOuterOffsetMm < normal.sideOuterOffsetMm);
  assert.ok(eco.ledgeRadialLengthMm > normal.ledgeRadialLengthMm);
  assert.ok(eco.supportLedgeHalfThicknessMm >= 0.55);
});

test('support ledges scale with drawer height and retain a clear upper rim', () => {
  const short = resolveApiladoDrawerDesign({ ...defaultDrawer, height: 10, floorThickness: 0.8 });
  const tall = resolveApiladoDrawerDesign({ ...defaultDrawer, height: 60 });
  assert.ok(short.supportLedgeElevationMm < 4);
  assert.ok(short.supportLedgeThicknessMm < 1.8);
  assert.equal(tall.supportLedgeElevationMm, 4);
  assert.equal(tall.supportLedgeThicknessMm, 1.8);
  for (const design of [short, tall]) {
    const top = design.supportLedgeElevationMm + design.supportLedgeThicknessMm;
    assert.ok(design.heightMm - top >= design.supportLedgeTopMarginMm - 1e-8);
  }
});

test('drawer resolver rejects unusable shell spans and insufficient ledge landing length', () => {
  assert.throws(() => resolveApiladoDrawerDesign({ ...defaultDrawer, outerRadius: 18 }), /espacio suficiente/i);
  assert.throws(() => resolveApiladoDrawerDesign({ ...defaultDrawer, innerRadius: 65 }), /longitud suficiente/i);
  assert.throws(() => resolveApiladoDrawerDesign({ ...defaultDrawer, height: 3 }), /espacio suficiente/i);
});

test('generated Apilado drawers expose resolved physical support dimensions and remain watertight', () => {
  const assembly = buildFoldableAssembly(FOLDABLE_DEFAULTS);
  const drawer = assembly.parts.find((part) => part.group === 'petal');
  assert.ok(drawer);
  assert.equal(drawer.metadata.drawerSupportLedgeCount, 2);
  assert.equal(drawer.metadata.drawerSupportLedgeElevationMm, 4);
  assert.equal(drawer.metadata.drawerSupportLedgeThicknessMm, 1.8);
  assert.ok(drawer.metadata.drawerSupportLedgeRadialLengthMm > 0);
  assert.ok(drawer.metadata.drawerSupportLedgeTangentialThicknessMm >= 1.1);
  assert.equal(inspectFoldableMesh(drawer.mesh).closed, true);
});

test('generated Eco drawers use the requested thin walls instead of silently thickening them', () => {
  const ecoOptions = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'medium', preset: 'eco' });
  const assembly = buildFoldableAssembly(ecoOptions);
  const drawers = assembly.parts.filter((part) => part.group === 'petal');
  assert.equal(drawers.length, 18);
  for (const drawer of drawers) {
    assert.equal(drawer.metadata.wallThicknessMm, 0.8, drawer.id);
    assert.equal(drawer.metadata.outerWallThicknessMm, 0.8, drawer.id);
    assert.equal(drawer.metadata.floorThicknessMm, 0.8, drawer.id);
    assert.ok(drawer.metadata.drawerOuterWallExpansionMm < 2.75, drawer.id);
    const audit = inspectFoldableMesh(drawer.mesh);
    assert.equal(audit.closed, true, drawer.id);
    assert.equal(audit.nonManifoldEdges, 0, drawer.id);
  }
});

test('all three Apilado size presets build normally and in Eco with closed drawer shells', () => {
  for (const size of ['small', 'medium', 'large']) {
    for (const preset of ['normal', 'eco']) {
      const options = applyFoldablePreset(FOLDABLE_DEFAULTS, { size, preset });
      const assembly = buildFoldableAssembly(options);
      const drawers = assembly.parts.filter((part) => part.group === 'petal');
      assert.equal(drawers.length, options.floors * options.petalCount, `${size}/${preset}`);
      for (const drawer of drawers) {
        const audit = inspectFoldableMesh(drawer.mesh);
        assert.equal(audit.closed, true, `${size}/${preset}/${drawer.id}`);
        assert.equal(audit.boundaryEdges, 0, `${size}/${preset}/${drawer.id}`);
        assert.equal(audit.nonManifoldEdges, 0, `${size}/${preset}/${drawer.id}`);
        assert.ok(drawer.metadata.drawerSupportLedgeRadialLengthMm >= 6, `${size}/${preset}/${drawer.id}`);
      }
    }
  }
});
