const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const utils = require('../js/monitor-u1-utils.js');
const root = path.resolve(__dirname, '..');
const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');

test('compatible spool candidates retain the inventory index used by the consumption renderer', () => {
  assert.match(monitor, /:compatible\.map\(x=>x\.i\)/, 'the renderer must use the mapped candidate index, not x.index');
  assert.doesNotMatch(monitor, /:compatible\.map\(x=>x\.index\)/, 'candidate objects expose i after mapping');
  assert.match(monitor, /Number\.isInteger\(index\)&&index>=0&&index<spools\.length&&spools\[index\]/,
    'the stock summary must guard candidate indexes before reading spool data');
  assert.match(monitor, /\.filter\(x=>x\.sp&&typeof x\.sp==='object'/,
    'manual alternatives must ignore null legacy inventory entries');
  assert.match(monitor, /if\(!sp\|\|typeof sp!==\'object\'\)return false;/,
    'consumption matching must not dereference an empty inventory slot');

  const spool = { id: 'orange-petg', material: 'PETG', hex: '#F97316', remaining: 600, initial: 1000, price: 20 };
  const inventory = [null, spool];
  const candidates = utils.findSpoolCandidates({ material: 'PETG', color: '#F97316' }, inventory);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].index, 1, 'candidate index must still point to the original inventory slot');
});

test('empty legacy spool slots do not throw while resolving or measuring stock', () => {
  assert.equal(utils.spoolRemaining(null), 0);
  assert.equal(utils.resolveSpool({ spoolIndex: 0 }, [null, { id: 'valid' }]).spool, null);
  assert.equal(utils.resolveSpool({ spoolIndex: 1 }, [null, { id: 'valid' }]).spool.id, 'valid');

  const match = monitor.match(/function u1SpoolUnitGrams\(sp\)\{[\s\S]*?\}\nfunction u1RenderConsumption/);
  assert.ok(match, 'monitor should define its spool-unit helper next to the consumption renderer');
  const helper = match[0].replace(/\nfunction u1RenderConsumption$/, '');
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${helper}; this.readUnits = u1SpoolUnitGrams;`, context, { timeout: 1000 });
  assert.deepEqual(Array.from(context.readUnits(null)), []);
  assert.deepEqual(Array.from(context.readUnits(undefined)), []);
  assert.deepEqual(Array.from(context.readUnits(false)), []);
  assert.deepEqual(Array.from(context.readUnits({ remaining: 125 })), [125]);
  assert.deepEqual(Array.from(context.readUnits({ quantity: 2, remainingBySpool: [40, 60], remaining: 50 })), [40, 60]);
});
