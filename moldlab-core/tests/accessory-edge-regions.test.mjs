import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeThermoformEdgeRegions } from '../src/hardware/accessory-edge-regions.mjs';

const OUTER = [[0,0],[20,0],[20,20],[0,20]];
const HOLE_LARGE = [[2,2],[12,2],[12,12],[2,12]];
const HOLE_SMALL = [[15,15],[17,15],[17,17],[15,17]];

class FakeCrossSection {
  constructor(polygons = [], kind = 'plain', area = null) {
    this.polygons = polygons;
    this.kind = kind;
    this.areaValue = area ?? polygons.reduce((sum, ring) => sum + Math.abs(ring.reduce((a,p,i)=>{const q=ring[(i+1)%ring.length];return a+p[0]*q[1]-q[0]*p[1]},0))/2,0);
  }
  static union(items) { return new FakeCrossSection(items.flatMap(x=>x.polygons), 'union'); }
  subtract(other) {
    if (this.kind === 'filled' && other.kind === 'union') return new FakeCrossSection([HOLE_LARGE, HOLE_SMALL], 'holes');
    if (this.kind === 'filled' && other.kind === 'Positive') return new FakeCrossSection([OUTER], 'contour');
    if (this.kind === 'filled' && other.kind === 'inset') return new FakeCrossSection([OUTER], 'boundary');
    return new FakeCrossSection(this.polygons, `subtract:${this.kind}:${other.kind}`);
  }
  intersect(other) {
    if (this.kind === 'Positive' && other.kind === 'existing-holes') return this.areaValue > 50 ? new FakeCrossSection([HOLE_LARGE], 'intersection') : new FakeCrossSection([], 'empty');
    if (this.kind === 'Positive' && other.kind === 'boundary') return new FakeCrossSection([], 'empty');
    if (this.kind === 'red') return new FakeCrossSection([], 'red-edge', 2);
    if (this.kind === 'blue') return new FakeCrossSection([], 'blue-edge', 8);
    return new FakeCrossSection([], 'empty');
  }
  offset(distance) {
    if (this.kind === 'filled' && distance === -1) return new FakeCrossSection([OUTER], 'inset');
    if (this.kind === 'Positive') return this.areaValue > 50 ? new FakeCrossSection([HOLE_LARGE], 'offset') : new FakeCrossSection([], 'empty');
    return new FakeCrossSection([], 'empty');
  }
  toPolygons() { return this.polygons; }
  isEmpty() { return this.kind === 'empty' || this.polygons.length === 0; }
  area() { return this.areaValue; }
}
const wasm = { CrossSection: FakeCrossSection };
const track = (section) => section;

 test('classifies holes, builds the large-hole contour and chooses the dominant boundary colour', () => {
  const filled = new FakeCrossSection([OUTER], 'filled');
  const colours = new Map([
    ['red', new FakeCrossSection([], 'red')],
    ['blue', new FakeCrossSection([], 'blue')],
  ]);
  const result = analyzeThermoformEdgeRegions(wasm, track, {
    colorSections: colours,
    filledSilhouette: filled,
    existingLargeHoles: new FakeCrossSection([HOLE_LARGE], 'existing-holes'),
    minHoleMm: 10,
    requestedFrameColor: null,
  });
  assert.equal(result.holes.kind, 'holes');
  assert.equal(result.largeHoles.kind, 'Positive');
  assert.equal(result.smallHoleCount, 1);
  assert.equal(result.contour.kind, 'contour');
  assert.equal(result.frameColor, 'blue');
});

test('honours an explicitly selected valid frame colour and can skip hole analysis', () => {
  const filled = new FakeCrossSection([OUTER], 'filled');
  const result = analyzeThermoformEdgeRegions(wasm, track, {
    colorSections: new Map([['red', new FakeCrossSection([], 'red')]]),
    filledSilhouette: filled,
    requestedFrameColor: 'red',
    analyseHoles: false,
  });
  assert.equal(result.holes, null);
  assert.equal(result.largeHoles, null);
  assert.equal(result.contour, filled);
  assert.equal(result.smallHoleCount, 0);
  assert.equal(result.frameColor, 'red');
});

test('falls back to the largest boundary colour when the requested colour is missing', () => {
  const filled = new FakeCrossSection([OUTER], 'filled');
  const result = analyzeThermoformEdgeRegions(wasm, track, {
    colorSections: new Map([
      ['red', new FakeCrossSection([], 'red')],
      ['blue', new FakeCrossSection([], 'blue')],
    ]),
    filledSilhouette: filled,
    requestedFrameColor: 'missing',
    analyseHoles: false,
  });
  assert.equal(result.frameColor, 'blue');
});
