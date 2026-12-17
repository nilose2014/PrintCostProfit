// Regressions for multi-printer event attribution while another printer is visible in the Monitor.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'monitor-u1-interfaz.js'), 'utf8');

function extractFunction(name) {
  const marker = `function ${name}(`;
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing ${name}`);
  const bodyStart = source.indexOf('){', start);
  const open = bodyStart >= 0 ? bodyStart + 1 : source.indexOf('{', start);
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    else if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`unterminated function ${name}`);
}

const optionName = extractFunction('u1PrinterOptionName');
const resolver = extractFunction('u1ResolvePrinterAlias');
const issueReporter = extractFunction('u1ReportPrinterIssue');
const buildResolver = new Function('document', 'localStorage', `${optionName}\n${resolver}\nreturn u1ResolvePrinterAlias;`);

test('background printer identity wins over the visible monitor title', () => {
  const ip = '192.168.1.77';
  const elements = {
    pcpU1PrinterSelect: {
      value: '192.168.1.36',
      options: [
        { value: '192.168.1.36', textContent: 'A1 — 192.168.1.36', dataset: {} },
        { value: ip, textContent: 'i7 — 192.168.1.77', dataset: {} },
      ],
    },
    'u1-monitor-title': { textContent: 'U1 · MONITOR' },
  };
  const document = { getElementById: (id) => elements[id] || null };
  const localStorage = { getItem: (key) => key === 'pcp_u1_printer_aliases'
    ? JSON.stringify({ '192.168.1.36': 'A1', [ip]: 'i7' }) : null };
  const resolve = buildResolver(document, localStorage);
  assert.equal(resolve(ip), 'i7');
  assert.equal(resolve('192.168.1.36'), 'A1');
});

test('an option label identifies a secondary printer even when no alias map is saved', () => {
  const ip = '192.168.1.77';
  const elements = {
    pcpU1PrinterSelect: { value: '192.168.1.36', options: [
      { value: '192.168.1.36', textContent: 'A1 — 192.168.1.36', dataset: {} },
      { value: ip, textContent: 'i7 — 192.168.1.77', dataset: {} },
    ] },
    'u1-monitor-title': { textContent: 'U1 · MONITOR' },
  };
  const resolve = buildResolver({ getElementById: (id) => elements[id] || null }, { getItem: () => null });
  assert.equal(resolve(ip), 'i7');
});

test('background polling passes the polled IP and alias through job creation and event notifications', () => {
  assert.match(source, /function u1MakeJob\(file,identity=\{\}\)/);
  assert.match(source, /function u1StartJob\(file,identity=\{\}\)/);
  assert.match(source, /function u1TrackJob\(state,file,identity=\{\}\)/);
  assert.match(source, /function u1ReportPrinterIssue\(payload,status,identity=\{\}\)/);
  assert.match(source, /u1ReportPrinterIssue\(d,d\.status\|\|\{\},\{printerIp:pollIp,printerName:u1ResolvePrinterAlias\(pollIp\)\}\)/);
  assert.match(source, /const printerIdentity=\{printerIp:ip,printerName:alias\}/);
  assert.match(source, /u1StartJob\(file,printerIdentity\)/);
  assert.match(source, /u1TrackJob\(state,file\|\|prevFile,printerIdentity\)/);
  const trackStart = source.indexOf('function u1TrackJob(state,file,identity={}){');
  const trackEnd = source.indexOf('\nfunction u1ShowCostDialog', trackStart);
  const track = source.slice(trackStart, trackEnd);
  assert.match(track, /printerEventAlert\?\.\('paused',printerName/);
  assert.match(track, /printerEventAlert\?\.\('cancelled',printerName/);
  assert.match(track, /printerEventAlert\?\.\('completed',printerName/);
  assert.match(track, /u1CompleteJob\(candidate,\{printerIp,printerName\}\)/);
  assert.match(source, /function u1CompleteJob\(file,identity=\{\}\)/);
  assert.match(source, /expectedPrinterIp\s*=\s*String\(identity\.printerIp\|\|''\)/);
});


test('error reports use the polled printer identity, not the visible A1/U1 selection', () => {
  const ip = '192.168.1.77';
  const events = [];
  const window = { PCPNotifications: {
    reportPrinterIssue: (payload) => events.push(['report', payload]),
    printerEventAlert: (...args) => events.push(['alert', ...args]),
  } };
  const elements = {
    pcpU1PrinterSelect: { value: '192.168.1.36', options: [
      { value: '192.168.1.36', textContent: 'A1 — 192.168.1.36', dataset: {} },
      { value: ip, textContent: 'i7 — 192.168.1.77', dataset: {} },
    ] },
    'u1-monitor-title': { textContent: 'U1 · MONITOR' },
  };
  const document = { getElementById: (id) => elements[id] || null };
  const localStorage = { getItem: (key) => key === 'pcp_u1_printer_aliases'
    ? JSON.stringify({ '192.168.1.36': 'A1', [ip]: 'i7' }) : null };
  const run = new Function('window', 'document', 'localStorage', `${optionName}\n${resolver}\nconst u1PrinterFaultStates = new Map();\n${issueReporter}\nreturn u1ReportPrinterIssue;`)(window, document, localStorage);
  run({ printerIp: ip, error: 'Thermal runaway' }, { klippy_state: 'error' }, { printerIp: ip, printerName: 'i7' });
  assert.deepEqual(events[0], ['report', { printer: 'i7', ip, message: 'Thermal runaway' }]);
  assert.equal(events[1][0], 'alert');
  assert.equal(events[1][1], 'error');
  assert.equal(events[1][2], 'i7');
  assert.equal(events[1][3], 'Thermal runaway');
});
