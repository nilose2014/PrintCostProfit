import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const workspace = fs.readFileSync(path.join(root, 'moldlab-workspace/foldable-workspace.mjs'), 'utf8');
const html = fs.readFileSync(path.join(root, 'moldlab-workspace/index.html'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');

function bodyOf(name, nextName) {
  const start = workspace.indexOf(`function ${name}()`);
  assert.ok(start >= 0, `missing ${name}`);
  const end = workspace.indexOf(`function ${nextName}()`, start + 1);
  assert.ok(end > start, `missing boundary ${nextName}`);
  return workspace.slice(start, end);
}

test('raising the tower releases the E cap and lifts tiers without opening drawers', () => {
  const open = bodyOf('openTelescope', 'lockTelescope');
  assert.match(open, /cierre:\s*100/);
  assert.match(open, /s:\s*target/);
  assert.doesNotMatch(open, /setMotionProgress\(100\)/);
});

test('bayonet locking is a separate action and is refused until the full lift is complete', () => {
  const lock = bodyOf('lockTelescope', 'unlockTelescope');
  assert.match(lock, /mechanismState\.s\s*<\s*targetTravel/);
  assert.match(lock, /status\('La torre debe estar completamente levantada antes de trabarla\./);
  assert.match(lock, /G:\s*targetLock/);
  assert.match(lock, /asentado:\s*true/);
  assert.doesNotMatch(lock, /s:\s*targetTravel/);
});

test('unlock releases the retaining seat before reversing the bayonet rotation', () => {
  const unlock = bodyOf('unlockTelescope', 'closeTelescope');
  assert.ok(unlock.indexOf('liberarAsiento: 100') < unlock.indexOf('asentado: false'));
  assert.ok(unlock.indexOf('asentado: false') < unlock.indexOf('G: 0'));
  assert.match(unlock, /liberarAsiento: 100, dur: 280/);
});

test('close reverses lock, retracts the telescopic tiers, then restores the E cap', () => {
  const start = workspace.indexOf('function closeTelescope()');
  const end = workspace.indexOf('function setMotionProgress(progress)', start + 1);
  const close = workspace.slice(start, end);
  assert.ok(close.indexOf('liberarAsiento: 100') < close.indexOf('asentado: false'));
  assert.ok(close.indexOf('asentado: false') < close.indexOf('G: 0'));
  assert.ok(close.indexOf('G: 0') < close.indexOf('s: 0'));
  assert.ok(close.indexOf('s: 0') < close.indexOf('cierre: 0'));
});

test('mechanism guide is visible in the workspace and every new phrase has seven translations', () => {
  assert.match(html, /class="foldable-mechanism-guide"/);
  assert.match(html, /id="foldable-motion-state" aria-live="polite"/);
  const keys = [
    'Cómo funciona el mecanismo',
    '1. Abrir: se retira la tapa desmontable con pestillo lateral y se elevan los pisos telescópicos. Los cajones permanecen cerrados.',
    '2. Trabar girando: cuando la torre llegue arriba, pulsa este botón. Los pasadores recorren las ranuras en L, giran 90° y bajan 2,4 mm hasta su asiento.',
    '3. Destrabar: primero se libera el asiento y los pasadores giran en sentido contrario.',
    '4. Cerrar: los pisos bajan en orden inverso y la tapa con pestillo lateral vuelve a su posición.',
    'La torre debe estar completamente levantada antes de trabarla. Pulsa Abrir y espera a que termine la elevación.',
  ];
  for (const key of [...keys, 'Liberando el asiento de los pasadores', 'Asentando los pasadores', 'Asiento parcialmente liberado', 'Asiento liberado']) {
    const pos = translations.lastIndexOf(`'${key}':[`, translations.length);
    assert.ok(pos >= 0, `missing translation: ${key}`);
    const end = translations.indexOf(']', pos);
    const values = translations.slice(pos, end).match(/(?:'[^']*'|"[^"]*")/g) || [];
    assert.equal(values.length - 1, 7, `expected seven translations: ${key}`);
  }
});


test('locking animates the pin descent and unlocking animates the complete seat rise before reverse rotation', () => {
  const lock = bodyOf('lockTelescope', 'unlockTelescope');
  const unlock = bodyOf('unlockTelescope', 'closeTelescope');
  assert.ok(lock.indexOf('asentado: true, liberarAsiento: 100') < lock.indexOf('liberarAsiento: 0, dur: 280'));
  assert.ok(unlock.indexOf('liberarAsiento: 100, dur: 280') < unlock.indexOf('asentado: false'));
  assert.ok(unlock.indexOf('asentado: false') < unlock.indexOf('G: 0'));
  assert.match(workspace, /liberarAsiento:\s*start\.liberarAsiento \+ \(targetRelease - start\.liberarAsiento\) \* eased/);
  assert.match(workspace, /tubeSeatReleaseProgress/);
});
