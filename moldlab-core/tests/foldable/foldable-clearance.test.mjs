import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  FOLDABLE_DEFAULTS, applyFoldablePreset, resolveFoldableDimensions, validateFoldableOptions,
} from '../../src/foldable/foldable-options.mjs';
import { resolveSafeFoldableDrawerAngles, resolveApiladoDrawerClearanceEnvelope } from '../../src/foldable/foldable-clearance.mjs';

function stagePositions(totalLiftMm, options = FOLDABLE_DEFAULTS) {
  const moves = Array(options.floors + 1).fill(0);
  let remaining = Math.max(0, Math.min(
    totalLiftMm,
    options.firstFloorTravelMm + (options.floors - 1) * options.tubeTravelMm,
  ));
  for (let stage = options.floors; stage >= 1; stage -= 1) {
    const travel = stage === 1 ? options.firstFloorTravelMm : options.tubeTravelMm;
    moves[stage] = Math.min(remaining, travel);
    remaining -= moves[stage];
  }
  const positions = [0];
  let cumulative = 0;
  for (let floor = 1; floor <= options.floors; floor += 1) {
    cumulative += moves[floor];
    positions.push(cumulative);
  }
  return positions;
}

test('first Apilado tier remains seated against the base while upper-tier clearances are resolved', () => {
  const options = { ...FOLDABLE_DEFAULTS };
  const dimensions = resolveFoldableDimensions(options);
  const closed = resolveSafeFoldableDrawerAngles(options, dimensions, stagePositions(0, options));
  assert.equal(closed[0], null);
  assert.equal(closed[1], 0, 'the first tier remains seated against the fixed base');
  assert.ok(closed[2] >= 0 && closed[2] <= options.openingAngleDeg);
  assert.ok(closed[3] >= closed[2] && closed[3] <= options.openingAngleDeg);
  assert.equal(closed.length, options.floors + 1);
});

test('swept drawer envelopes allow opening as telescopic separation increases', () => {
  const options = { ...FOLDABLE_DEFAULTS };
  const dimensions = resolveFoldableDimensions(options);
  const noLift = resolveSafeFoldableDrawerAngles(options, dimensions, stagePositions(0, options));
  const topLifted = resolveSafeFoldableDrawerAngles(options, dimensions, stagePositions(10, options));
  const moreLifted = resolveSafeFoldableDrawerAngles(options, dimensions, stagePositions(55, options));
  assert.ok(topLifted[3] > noLift[3]);
  assert.ok(moreLifted[2] > topLifted[2]);
  assert.ok(moreLifted[3] >= topLifted[3]);
});

test('safe angles never decrease while the corresponding telescopic stages rise', () => {
  const options = { ...FOLDABLE_DEFAULTS };
  const dimensions = resolveFoldableDimensions(options);
  let previous = [0, 0, 0];
  for (let lift = 0; lift <= 146; lift += 1) {
    const current = resolveSafeFoldableDrawerAngles(options, dimensions, stagePositions(lift, options)).slice(1);
    current.forEach((angle, index) => {
      assert.ok(angle + 1e-8 >= previous[index], `floor ${index + 1} closed unexpectedly at ${lift} mm`);
      assert.ok(angle >= 0 && angle <= options.openingAngleDeg);
    });
    previous = current;
  }
});

test('larger movement clearance never increases the permitted opening angle', () => {
  const dimensions = resolveFoldableDimensions(FOLDABLE_DEFAULTS);
  for (const lift of [5, 10, 25, 45, 55, 90, 100]) {
    const positions = stagePositions(lift, FOLDABLE_DEFAULTS);
    const lowClearance = resolveSafeFoldableDrawerAngles(
      { ...FOLDABLE_DEFAULTS, drawerMotionClearanceMm: 0.1 }, dimensions, positions,
    );
    const highClearance = resolveSafeFoldableDrawerAngles(
      { ...FOLDABLE_DEFAULTS, drawerMotionClearanceMm: 1.2 }, dimensions, positions,
    );
    for (let floor = 1; floor <= FOLDABLE_DEFAULTS.floors; floor += 1) {
      assert.ok(highClearance[floor] <= lowClearance[floor] + 1e-8, `floor ${floor} at lift ${lift}`);
    }
  }
});

test('movement clearance is persisted and restricted to a manufacturable range', () => {
  const valid = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, drawerMotionClearanceMm: 0.8 });
  assert.equal(valid.valid, true);
  assert.equal(valid.options.drawerMotionClearanceMm, 0.8);
  const invalidLow = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, drawerMotionClearanceMm: -0.1 });
  const invalidHigh = validateFoldableOptions({ ...FOLDABLE_DEFAULTS, drawerMotionClearanceMm: 2.1 });
  assert.equal(invalidLow.valid, false);
  assert.equal(invalidHigh.valid, false);
  assert.ok(invalidLow.errors.some((entry) => entry.field === 'drawerMotionClearanceMm'));
  assert.ok(invalidHigh.errors.some((entry) => entry.field === 'drawerMotionClearanceMm'));
  assert.equal(invalidHigh.errors.find((entry) => entry.field === 'drawerMotionClearanceMm').message,
    'La holgura de movimiento entre cajones debe estar entre 0 y 2 mm.');
});

test('small, medium and large designs resolve finite, bounded angles in Normal and Eco', () => {
  for (const size of ['small', 'medium', 'large']) {
    for (const preset of ['normal', 'eco']) {
      const options = applyFoldablePreset(FOLDABLE_DEFAULTS, { size, preset });
      const dimensions = resolveFoldableDimensions(options);
      const lifts = [0, ...Array.from({ length: options.floors }, (_, index) => (index + 1) * 20)];
      const angles = resolveSafeFoldableDrawerAngles(options, dimensions, lifts);
      assert.equal(angles.length, options.floors + 1, `${size}/${preset}`);
      for (const angle of angles.slice(1)) {
        assert.ok(Number.isFinite(angle) && angle >= 0 && angle <= options.openingAngleDeg, `${size}/${preset}`);
      }
    }
  }
});

test('non-Apilado models do not receive drawer collision angles', () => {
  assert.deepEqual(resolveSafeFoldableDrawerAngles({ model: 'compacto', floors: 3 }, {}, []), [null]);
  assert.deepEqual(resolveSafeFoldableDrawerAngles({ model: 'antena', floors: 3 }, {}, []), [null]);
});


test('movement-clearance field and validation copy are translated into seven secondary languages', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const dictionarySource = readFileSync(resolve(here, '../../../js/traducciones.js'), 'utf8');
  for (const phrase of [
    'Holgura mínima de movimiento entre cajones',
    'La holgura de movimiento entre cajones debe estar entre 0 y 2 mm.',
  ]) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = dictionarySource.match(new RegExp(`['"]${escaped}['"]\\s*:\\s*\\[([^\\]]+)\\]`));
    assert.ok(match, `missing translation entry: ${phrase}`);
    assert.equal((match[1].match(/'(?:\\.|[^'])*'|\"(?:\\.|[^\"])*\"/g) || []).length, 7);
  }
});


test('collision envelopes use the exact physical wall gauges and profiles for Normal and Eco', () => {
  for (const preset of ['normal', 'eco']) {
    const options = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'medium', preset });
    const dimensions = resolveFoldableDimensions(options);
    const envelope = resolveApiladoDrawerClearanceEnvelope(options, dimensions, 0);
    assert.equal(envelope.floorThickness, options.drawerFloorMm);
    assert.equal(envelope.wallThickness, options.wallMm);
    assert.equal(envelope.outerWallThickness, options.drawerOuterWallMm);
    assert.equal(envelope.design.floorThicknessMm, options.drawerFloorMm);
    assert.equal(envelope.design.wallThicknessMm, options.wallMm);
    assert.equal(envelope.design.outerWallThicknessMm, options.drawerOuterWallMm);
    assert.deepEqual(
      envelope.outerProfile.map((entry) => Number((entry[1] - envelope.outerRadius).toFixed(3))),
      envelope.design.outerWallProfile.map((station) => Number(station.radialOffsetMm.toFixed(3))),
    );
    assert.equal(envelope.innerWallRootRadius, envelope.design.innerWallRootRadiusMm);
    assert.equal(envelope.sideProfile[0][0], envelope.innerRadius + envelope.design.sideInnerOffsetMm);
    assert.ok(envelope.supportLedge.topZ > envelope.supportLedge.bottomZ);
    assert.ok(envelope.heel.topZ > envelope.heel.bottomZ);
  }
});

test('Eco collision model keeps 0.8 mm walls and does not inflate them to a Normal minimum', () => {
  const options = applyFoldablePreset(FOLDABLE_DEFAULTS, { size: 'medium', preset: 'eco' });
  const dimensions = resolveFoldableDimensions(options);
  const envelope = resolveApiladoDrawerClearanceEnvelope(options, dimensions, 0);
  assert.equal(envelope.wallThickness, 0.8);
  assert.equal(envelope.outerWallThickness, 0.8);
  assert.equal(envelope.floorThickness, 0.8);
  assert.ok(Math.abs((envelope.outerProfile.at(-1)[1] - envelope.outerRadius) - 1.1) < 1e-8);
  assert.ok(envelope.sideProfile[0][0] - envelope.innerRadius < 1);
});

test('collision envelope covers the tapering cheeks, both bearing ledges and the rear heel stop', () => {
  const options = { ...FOLDABLE_DEFAULTS };
  const dimensions = resolveFoldableDimensions(options);
  const envelope = resolveApiladoDrawerClearanceEnvelope(options, dimensions, 0);
  assert.equal(envelope.sideProfile.length, 4);
  assert.equal(envelope.supportLedge.startRadius, envelope.design.ledgeStartRadiusMm);
  assert.equal(envelope.supportLedge.endRadius, envelope.design.ledgeEndRadiusMm);
  assert.equal(envelope.supportLedge.halfTangentialThickness, envelope.design.supportLedgeHalfThicknessMm);
  assert.equal(envelope.heel.centreRadius, envelope.innerRadius + envelope.wallThickness * 0.65);
});
