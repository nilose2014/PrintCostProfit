import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cutThermoformFrontGridHardwareSeats,
  cutThermoformRearGridHardwareSeats,
} from '../src/hardware/thermoform-grid-hardware-seat-cuts.mjs';

const mesh = {
  vert: new Float32Array([0, 0, 0, 2, 0, 2, 0, 2, 2]),
  tri: new Uint32Array([0, 1, 2]),
};
const accessory = (role = 'argolla', metadata = {}) => ({ id: 'hardware-1', role, tipo: 'argolla', malla: mesh, metadata });

function createFakeRuntime({ area = 2, overlapVolume = 3, nextStatus = 'NoError', nextEmpty = false } = {}) {
  const sections = [];
  const cutters = [];
  const overlaps = [];
  const solids = [];
  class Section {
    constructor(currentArea = area) { this.currentArea = currentArea; this.deleted = false; sections.push(this); }
    isEmpty() { return false; }
    area() { return this.currentArea; }
    toPolygons() { return [[[0, 0], [2, 0], [0, 2]]]; }
    offset(distance, join, miter, segments) {
      this.offsetArgs = { distance, join, miter, segments };
      return new Section(this.currentArea + 1);
    }
    extrude(depth) {
      const shape = { depth, translate(offset) { const cutter = { depth, offset, deleted: false, delete() { this.deleted = true; } }; cutters.push(cutter); return cutter; } };
      return shape;
    }
    delete() { this.deleted = true; }
  }
  class Solid {
    constructor({ topZ = 10, id = 'female', status = 'NoError', empty = false } = {}) {
      this.topZ = topZ; this.id = id; this._status = status; this._empty = empty; this.deleted = false; solids.push(this);
    }
    boundingBox() { return { min: [-5, -5, 0], max: [5, 5, this.topZ] }; }
    intersect(cutter) {
      const overlap = { cutter, volume: () => overlapVolume, delete() { this.deleted = true; } };
      overlaps.push(overlap);
      return overlap;
    }
    subtract(cutter) { return new Solid({ topZ: this.topZ, id: `${this.id}-cut`, status: nextStatus, empty: nextEmpty }); }
    status() { return this._status; }
    isEmpty() { return this._empty; }
    delete() { this.deleted = true; }
  }
  return {
    runtime: { CrossSection: { ofPolygons: () => new Section() } },
    sections, cutters, overlaps, solids, Solid,
  };
}

test('front seats cut attached accessories and preserve the original front depth policy', () => {
  const fake = createFakeRuntime();
  const female = new fake.Solid({ topZ: 5 });
  const kept = [];
  const result = cutThermoformFrontGridHardwareSeats(fake.runtime, {
    female, femaleSurface: new Float32Array([0, 0]), clearance: 0.25,
    accessories: [accessory()], field: null, keep: (value) => { kept.push(value); return value; },
  });
  assert.equal(result.female.id, 'female-cut');
  assert.equal(result.seats.length, 1);
  assert.equal(result.reviewed[0].status, 'cut');
  assert.equal(result.seats[0].opening, 'female-tool-contact-face');
  assert.equal(result.seats[0].clearanceMm, 0.25);
  assert.equal(result.seats[0].cutDepthMm, 2.38);
  assert.equal(fake.cutters[0].offset[2], -0.05);
  assert.equal(fake.cutters[0].depth, 2.38);
  assert.ok(kept.length >= 5, 'front temporary CrossSections and boolean results are registered in the caller arena');
});

test('front seat policy ignores removable accessory roles and does not replace the female solid', () => {
  const fake = createFakeRuntime();
  const female = new fake.Solid();
  const result = cutThermoformFrontGridHardwareSeats(fake.runtime, {
    female, femaleSurface: new Float32Array([0]), clearance: 0.2,
    accessories: [accessory('pasador-bisagra')],
  });
  assert.equal(result.female, female);
  assert.deepEqual(result.seats, []);
  assert.deepEqual(result.reviewed, []);
  assert.equal(fake.cutters.length, 0);
});

test('front external hardware outside the female contact is reviewed without cutting empty space', () => {
  const fake = createFakeRuntime({ overlapVolume: 0 });
  const female = new fake.Solid({ topZ: 5 });
  const result = cutThermoformFrontGridHardwareSeats(fake.runtime, {
    female, femaleSurface: new Float32Array([0]), clearance: 0.2,
    accessories: [accessory('argolla', { minimumMeasuredOutsideProjectionMm: 0.05 })],
  });
  assert.equal(result.female, female);
  assert.equal(result.seats.length, 0);
  assert.equal(result.reviewed[0].status, 'not-required-no-female-collision');
});

test('front invalid boolean output raises the established strict error code', () => {
  const fake = createFakeRuntime({ nextStatus: 'Error' });
  const female = new fake.Solid({ topZ: 5 });
  assert.throws(() => cutThermoformFrontGridHardwareSeats(fake.runtime, {
    female, femaleSurface: new Float32Array([0]), clearance: 0.2, accessories: [accessory()],
  }), (error) => error.code === 'GRID_HARDWARE_SEAT_BOOLEAN_FAILED');
});

test('rear seats preserve backing-depth reserve, extra overcut and caller-owned replacement solid', () => {
  const fake = createFakeRuntime();
  const female = new fake.Solid({ topZ: 10 });
  const result = cutThermoformRearGridHardwareSeats(fake.runtime, {
    female, clearance: 0.25, accessories: [accessory()],
  });
  assert.equal(result.owned, true);
  assert.equal(result.solid.id, 'female-cut');
  assert.equal(result.seats.length, 1);
  assert.equal(result.seats[0].side, 'rear');
  assert.equal(result.seats[0].opening, 'rear-female-tool-contact-face');
  assert.equal(result.seats[0].cutDepthMm, 2.33);
  assert.equal(fake.cutters[0].depth, 2.49, 'rear retains its additional 0.16 mm cutter extrusion');
  assert.ok(fake.cutters[0].offset[2] < 7.7, 'rear cutter starts with the historical 0.04 mm overcut');
  assert.equal(female.deleted, false, 'the input female solid is not owned by this helper');
  assert.ok(fake.sections.every((section) => section.deleted), 'rear transient CrossSections are always released');
});

test('rear accessory with no female intersection is reviewed and does not create an owned solid', () => {
  const fake = createFakeRuntime({ overlapVolume: 0 });
  const female = new fake.Solid({ topZ: 10 });
  const result = cutThermoformRearGridHardwareSeats(fake.runtime, {
    female, clearance: 0.2, accessories: [accessory()],
  });
  assert.equal(result.solid, female);
  assert.equal(result.owned, false);
  assert.equal(result.seats.length, 0);
  assert.equal(result.reviewed[0].status, 'not-required-no-female-collision');
  assert.ok(fake.sections.every((section) => section.deleted));
});

test('rear seat refuses a cut that would leave insufficient female backing thickness', () => {
  const fake = createFakeRuntime();
  const female = new fake.Solid({ topZ: 2 });
  assert.throws(() => cutThermoformRearGridHardwareSeats(fake.runtime, {
    female, clearance: 0.2, accessories: [accessory()],
  }), (error) => error.code === 'REAR_GRID_HARDWARE_SEAT_BASE_TOO_THIN');
  assert.equal(female.deleted, false);
});

test('rear seat rejects invalid boolean output and disposes its unreturned temporary solids', () => {
  const fake = createFakeRuntime({ nextStatus: 'Error' });
  const female = new fake.Solid({ topZ: 10 });
  assert.throws(() => cutThermoformRearGridHardwareSeats(fake.runtime, {
    female, clearance: 0.2, accessories: [accessory()],
  }), (error) => error.code === 'REAR_GRID_HARDWARE_SEAT_BOOLEAN_FAILED');
  const replacement = fake.solids.find((solid) => solid.id === 'female-cut');
  assert.equal(replacement.deleted, true);
  assert.ok(fake.sections.every((section) => section.deleted));
});

test('rear role policy skips front-only neck fittings', () => {
  const fake = createFakeRuntime();
  const female = new fake.Solid();
  const result = cutThermoformRearGridHardwareSeats(fake.runtime, {
    female, clearance: 0.2, accessories: [accessory('neck-front')],
  });
  assert.equal(result.solid, female);
  assert.equal(result.owned, false);
  assert.deepEqual(result.seats, []);
});
