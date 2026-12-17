'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const monitorSource = fs.readFileSync(path.join(root, 'js/monitor-u1-interfaz.js'), 'utf8');

function renderLiveFilaments(channel) {
  const start = monitorSource.indexOf('function u1RenderLiveFilaments(channels){');
  const end = monitorSource.indexOf('\n async function poll', start);
  assert.ok(start >= 0 && end > start, 'u1RenderLiveFilaments must remain available for focused regression tests');
  const renderFunction = monitorSource.slice(start, end);
  const grid = {
    dataset: {},
    innerHTML: '',
    addEventListener() {},
    contains() { return false; },
  };
  const translations = {
    language: 'es',
    t(key) { return key; },
    format(key, values = {}) {
      return String(key).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
    },
  };
  const context = {
    $: id => id === 'u1-live-filament-grid' ? grid : null,
    window: {
      PCP_I18N: translations,
      PCPMonitorU1Utils: {
        normalizeChannelLabel(value) { return String(value ?? '1'); },
        isPhysicalSlotSource() { return false; },
      },
      PCP_U1_LIVE_FILAMENTS: [channel],
      PCP_CREALITY_CFS_TOOL_SLOT_MAP: null,
      PCP_PRINTER_DIAGNOSTICS: {},
    },
    document: {
      activeElement: null,
      getElementById(id) { return id === 'u1-live-filament-grid' ? grid : null; },
    },
    localStorage: { getItem() { return null; } },
    console,
    u1Spools() { return []; },
    u1ReadActive() { return null; },
    u1SelectedPrinterIp() { return '192.168.1.36'; },
    u1CfsSelectedSpoolsBySlot() { return {}; },
    u1SpoolCandidates() { return []; },
    u1ResolveSpool() { return { spool: null, index: -1 }; },
    u1Esc(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); },
    u1SetNote() {},
    u1AssignLiveSpoolToJob() {},
    u1WriteActive() {},
    setTimeout() { return 0; },
    clearTimeout() {},
  };
  vm.createContext(context);
  new vm.Script(`${renderFunction}\nglobalThis.__renderLiveFilaments = u1RenderLiveFilaments;`, { filename: 'monitor-u1-interfaz.js' }).runInContext(context);
  context.__renderLiveFilaments([channel]);
  return grid.innerHTML;
}

test('live filament renderer formats the remaining-spool label without an undefined tr() helper', () => {
  const html = renderLiveFilaments({
    channel: 1,
    channelName: 'AMS Lite 1',
    material: 'PLA',
    color: '#ff8000',
    exists: true,
    presenceKnown: true,
    remainingPercent: 53.6,
    source: 'bambu-ams-lite',
  });
  assert.match(html, /Restante en la bobina: 54%/);
  assert.match(html, /AMS Lite 1/);
  assert.match(html, /PLA/);
});

test('live filament renderer omits the remaining label when the printer does not report a percentage', () => {
  const html = renderLiveFilaments({
    channel: 2,
    material: 'PETG',
    color: '#0080ff',
    exists: true,
    presenceKnown: true,
    remainingPercent: null,
    source: 'moonraker',
  });
  assert.doesNotMatch(html, /Restante en la bobina/);
  assert.match(html, /PETG/);
});

test('live filament renderer uses the local translation helper consistently', () => {
  const source = monitorSource.slice(
    monitorSource.indexOf('function u1RenderLiveFilaments(channels){'),
    monitorSource.indexOf('\n async function poll', monitorSource.indexOf('function u1RenderLiveFilaments(channels){')),
  );
  assert.match(source, /const translated=values&&typeof window\.PCP_I18N\?\.format==='function'[\s\S]*?window\.PCP_I18N\.format\(k,values\)/);
  assert.doesNotMatch(source, /remainLabel=.*\btr\s*\(/);
});
