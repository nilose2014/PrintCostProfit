const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const monitor = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'css/app-09.css'), 'utf8');
const html = fs.readFileSync(path.join(root, 'Print_Cost_Profit.html'), 'utf8');

test('Monitor notes persist across successful polling instead of leaving an empty amber strip', () => {
  assert.match(monitor, /function u1SetNote\(msg\)[\s\S]*?dataset\.persistentNote='true'/);
  assert.match(monitor, /!\$\('u1-error'\)\.dataset\.persistentNote/);
  assert.match(css, /#u1-monitor-panel #u1-error\[role="status"\]:empty[\s\S]*?display:none!important/);
  assert.match(css, /overflow-wrap:anywhere/);
  assert.match(css, /white-space:normal/);
  assert.match(html, /id="u1-monitor-content"><div id="u1-error" role="status"/);
  assert.doesNotMatch(html, /id="u1-refresh-detail"[\s\S]{0,400}id="u1-error"/);
});
