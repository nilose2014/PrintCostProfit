import test from 'node:test';
import assert from 'node:assert/strict';
import { areaAnillo, fraccionEnDireccion, siluetaLlena, giroEnBorde, enBorde } from '../src/hardware/accessory-edge-geometry.mjs';

test('edge geometry signed polygon area handles clockwise and counter-clockwise rings', () => {
  const ccw = [[0,0],[2,0],[2,2],[0,2]];
  assert.equal(areaAnillo(ccw), 4);
  assert.equal(areaAnillo([...ccw].reverse()), -4);
  assert.equal(areaAnillo([]), 0);
  assert.equal(areaAnillo([[0,0],[1,1]]), 0);
});

test('direction ray returns stable edge fractions for a square', () => {
  const square = [[-1,1],[1,1],[1,-1],[-1,-1]];
  assert.ok(Math.abs(fraccionEnDireccion(square, 0) - 3/8) < 1e-9);
  assert.ok(Math.abs(fraccionEnDireccion(square, 90) - 1/8) < 1e-9);
  assert.equal(fraccionEnDireccion([], 0), 0);
  assert.equal(fraccionEnDireccion(square, NaN), 0);
});

test('edge placement computes rotation and applies rotation then translation', () => {
  const edge = { p: [4, 5], tg: [1, 0] };
  assert.equal(giroEnBorde(edge), -180);
  const calls = [];
  const mesh = {
    rotate(value) { calls.push(['rotate', value]); return this; },
    translate(value) { calls.push(['translate', value]); return this; },
  };
  const transform = (value) => value;
  assert.equal(enBorde(transform, edge, mesh, 7), mesh);
  assert.deepEqual(calls, [['rotate', [0,0,-180]], ['translate', [4,5,7]]]);
});

test('filled silhouette ignores interior rings and returns largest outer ring', () => {
  const outerA = [[0,0],[4,0],[4,4],[0,4]];
  const outerB = [[10,0],[12,0],[12,2],[10,2]];
  const hole = [[1,1],[1,2],[2,2],[2,1]];
  class CrossSection {
    constructor(polygons, mode) { this.polygons = polygons; this.mode = mode; }
    static union(items) { return new CrossSection(items.flatMap((item) => item.polygons), 'union'); }
    toPolygons() { return this.polygons; }
  }
  const transform = (item) => item;
  const result = siluetaLlena({ CrossSection }, transform, new Map([['a',new CrossSection([outerA,hole])],['b',new CrossSection([outerB])]]));
  assert.ok(result);
  assert.equal(result.llena.mode, 'NonZero');
  assert.deepEqual(result.principal, outerA);
  assert.equal(siluetaLlena({ CrossSection }, transform, new Map()), null);
});
