const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const source = fs.readFileSync(path.join(__dirname, '..', 'moldlab-workspace', 'thermoform-workspace.mjs'), 'utf8');
const functionStart = source.indexOf('export function createThermoformWorkspace(');
assert.notEqual(functionStart, -1, 'Thermoform workspace factory must exist');
const factory = source.slice(functionStart);
const declarations = [
  'let accessories = [];',
  'let accessoryPanel = null;',
  'let workflow = null;',
  'new AccessoryPanelController({',
];
const positions = declarations.map((token) => factory.indexOf(token));
assert.ok(positions.every((position) => position >= 0), 'Accessory state and controller initialization must exist');
assert.ok(positions[0] < positions[3], 'accessories must be initialized before the accessory controller');
assert.ok(positions[1] < positions[3], 'accessoryPanel must be declared before assignment');
assert.ok(positions[2] < positions[3], 'workflow must be initialized before controller callbacks can read it');
console.log('PASS PCP 2.0.387: accessory panel initializes after accessories, accessoryPanel and workflow state; no temporal-dead-zone ReferenceError.');
