import test from 'node:test';
import assert from 'node:assert/strict';
import { partitionByPriorityCuts } from '../src/fabrication/priority-zone-partitioner.mjs';

class IntervalSection {
  constructor(ranges) { this.ranges = ranges.map(([a, b]) => [a, b]); }
  isEmpty() { return this.ranges.length === 0; }
  area() { return this.ranges.reduce((total, [a, b]) => total + Math.max(0, b - a), 0); }
  subtract(other) {
    let next = this.ranges.map(([a, b]) => [a, b]);
    for (const [cutA, cutB] of other.ranges) {
      next = next.flatMap(([a, b]) => {
        if (cutB <= a || cutA >= b) return [[a, b]];
        const pieces = [];
        if (cutA > a) pieces.push([a, Math.min(cutA, b)]);
        if (cutB < b) pieces.push([Math.max(cutB, a), b]);
        return pieces.filter(([x, y]) => y > x);
      });
    }
    return new IntervalSection(next);
  }
}

const keep = (section) => section;
const asRanges = (section) => section.ranges.map(([a, b]) => [a, b]);

 test('higher layers carve overlaps from lower candidates without cumulative unions', () => {
  const layers = [
    { entry: { k: 'sheet' }, section: new IntervalSection([[0, 20]]) },
    { entry: { k: 'mid' }, section: new IntervalSection([[2, 12]]) },
    { entry: { k: 'top' }, section: new IntervalSection([[8, 17]]) },
  ];
  const result = partitionByPriorityCuts(layers, { keep, minimumArea: 0.05, minimumClaimArea: 0.001 });
  assert.deepEqual(result.map((zone) => zone.entry.k), ['sheet', 'mid', 'top']);
  assert.deepEqual(asRanges(result[0].section), [[0, 2], [17, 20]]);
  assert.deepEqual(asRanges(result[1].section), [[2, 8]]);
  assert.deepEqual(asRanges(result[2].section), [[8, 17]]);
  assert.deepEqual(result.map((zone) => zone.area), [5, 6, 9]);
  assert.ok(result.every((zone) => zone.visible && zone.claimsArea));
});

test('an empty upper candidate does not remove geometry from lower layers', () => {
  const result = partitionByPriorityCuts([
    { entry: { k: 'base' }, section: new IntervalSection([[0, 10]]) },
    { entry: { k: 'empty' }, section: new IntervalSection([]) },
  ], { keep, minimumArea: 0.05, minimumClaimArea: 0.05 });
  assert.deepEqual(asRanges(result[0].section), [[0, 10]]);
  assert.equal(result[1].visible, false);
  assert.equal(result[1].claimsArea, false);
});

test('the emission and overlap-claim thresholds can be different', () => {
  const sliverLayers = [
    { entry: { k: 'base' }, section: new IntervalSection([[0, 10]]) },
    { entry: { k: 'sliver' }, section: new IntervalSection([[9.99, 10]]) },
  ];
  const retainedSliver = partitionByPriorityCuts(sliverLayers, { keep, minimumArea: 0.05, minimumClaimArea: 0.001 });
  assert.deepEqual(asRanges(retainedSliver[0].section), [[0, 9.99]]);
  assert.equal(retainedSliver[1].visible, false);
  assert.equal(retainedSliver[1].claimsArea, true);

  const ignoredSliver = partitionByPriorityCuts(sliverLayers, { keep, minimumArea: 0.05, minimumClaimArea: 0.05 });
  assert.deepEqual(asRanges(ignoredSliver[0].section), [[0, 10]]);
  assert.equal(ignoredSliver[1].claimsArea, false);
});

test('only accepted higher regions are used as independent cuts', () => {
  const calls = [];
  const trackedKeep = (section) => { calls.push('keep'); return section; };
  partitionByPriorityCuts([
    { entry: { k: 'base' }, section: new IntervalSection([[0, 30]]) },
    { entry: { k: 'mid' }, section: new IntervalSection([[5, 25]]) },
    { entry: { k: 'top' }, section: new IntervalSection([[10, 20]]) },
  ], { keep: trackedKeep, minimumArea: 0.05, minimumClaimArea: 0.05 });
  assert.equal(calls.length, 3, 'each lower layer is cut once for every higher region that has already claimed printable area');
});

test('rejects invalid geometry and lifetime callbacks before allocating zones', () => {
  assert.throws(() => partitionByPriorityCuts([], {}), /lifetime callback/);
  assert.throws(() => partitionByPriorityCuts([{ entry: { k: 'bad' }, section: {} }], { keep }), /area\(\), isEmpty\(\) and subtract\(\)/);
});
