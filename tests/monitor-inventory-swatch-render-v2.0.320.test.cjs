const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function loadColorUtils() {
  const sandbox = { window: {}, document: undefined, console };
  vm.runInNewContext(read('js/utilidades-color.js'), sandbox, { filename: 'utilidades-color.js' });
  return sandbox.window.PCPColorUtils;
}

test('los tonos descriptivos reparan HEX blanco heredado en los cinco casos mostrados', () => {
  const colors = loadColorUtils();
  const cases = [
    [{ material: 'PETG', colorName: 'verde intenso', hex: '#FFFFFF' }, '#008000'],
    [{ material: 'PETG', colorName: 'verde oscuro', hex: '#FFFFFF' }, '#006400'],
    [{ material: 'PETG', colorName: 'negro', hex: '#FFFFFF' }, '#000000'],
    [{ material: 'PETG', colorName: 'azul oscuro', hex: '#FFFFFF' }, '#00008B'],
    [{ material: 'PETG-CF', colorName: 'negro', hex: '#FFFFFF' }, '#000000']
  ];
  for (const [spool, expected] of cases) assert.equal(colors.resolveSpoolColor(spool), expected);
});

test('la descripción semántica puede venir de campos heredados alternativos', () => {
  const colors = loadColorUtils();
  assert.equal(colors.resolveSpoolColor({ material: 'PETG de verde intenso', hex: '#FFFFFF' }), '#008000');
  assert.equal(colors.resolveSpoolColor({ material: 'PETG-CF', variant: 'negro', hex: '#FFFFFF' }), '#000000');
  assert.equal(colors.resolveSpoolColor({ material: 'PETG', color_name: 'azul oscuro', hex: '#FFFFFF' }), '#00008B');
});

test('el inventario pinta la muestra directamente con el HEX resuelto y no depende del SVG', () => {
  const inventory = read('js/calculo-costes-y-presupuestos.js');
  assert.match(inventory, /resolveSpoolColor\?\.\(s\)/);
  assert.match(inventory, /data-spool-color=/);
  assert.match(inventory, /background:\'\+hex\+'\!important/);
  assert.match(inventory, /node\.style\.setProperty\('background',color,'important'\)/);
  assert.doesNotMatch(inventory, /spool-swatch-svg|spool-swatch-paint/);
});
