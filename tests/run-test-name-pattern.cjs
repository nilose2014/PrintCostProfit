'use strict';

// Cross-platform node --test launcher.
// Patterns are provided as canonical base64 so cmd.exe, PowerShell and POSIX
// shells cannot split names containing spaces or interpret the | character.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const [encodedPattern, ...testFiles] = process.argv.slice(2);
if (!encodedPattern || testFiles.length === 0) {
  console.error('Uso: node tests/run-test-name-pattern.cjs <patrón-base64> <archivo-test...>');
  process.exit(2);
}

let pattern;
try {
  pattern = Buffer.from(encodedPattern, 'base64').toString('utf8');
  if (!pattern || Buffer.from(pattern, 'utf8').toString('base64') !== encodedPattern) {
    throw new Error('El patrón base64 no es canónico o está vacío.');
  }
} catch (error) {
  console.error(`Patrón de pruebas no válido: ${error.message}`);
  process.exit(2);
}

const root = path.resolve(__dirname, '..');
const resolvedFiles = testFiles.map((file) => path.resolve(root, file));
const missing = resolvedFiles.filter((file) => !fs.existsSync(file));
if (missing.length) {
  console.error(`No existen los archivos de prueba: ${missing.map((file) => path.relative(root, file)).join(', ')}`);
  process.exit(2);
}

const childEnv = { ...process.env };
// Do not leak Node's test-runner marker into a nested child process.
// When this launcher is itself called by a node --test regression test,
// inheriting NODE_TEST_CONTEXT makes the nested test runner skip execution.
delete childEnv.NODE_TEST_CONTEXT;
const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', `--test-name-pattern=${pattern}`, ...resolvedFiles], {
  cwd: root,
  env: childEnv,
  stdio: 'inherit',
  windowsHide: true,
});
if (result.error) {
  console.error(result.error);
  process.exit(1);
}
process.exit(result.status ?? 1);
