'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

// This file lives in <project>/scripts. Resolve the package manifest from the
// project root explicitly; a path relative to this file would look inside
// scripts/ and fail on every clean Windows install.
const projectRoot = path.resolve(__dirname, '..');
const projectEntry = path.join(projectRoot, 'package.json');
if (!fs.existsSync(projectEntry)) {
  console.error(`[ERROR] No se encuentra package.json en la raíz: ${projectRoot}`);
  process.exit(1);
}

const projectRequire = createRequire(projectEntry);
function resolveFrom(from, request, label) {
  try {
    return createRequire(from).resolve(request);
  } catch (error) {
    console.error(`[DEPENDENCIA FALTANTE] ${label}: no se puede resolver \"${request}\".`);
    console.error(`Detalle: ${error.message}`);
    process.exitCode = 1;
    return null;
  }
}

const electronEntry = resolveFrom(projectEntry, 'electron', 'Electron');
const electronBuilderEntry = resolveFrom(projectEntry, 'electron-builder', 'electron-builder');
const appBuilderLibEntry = electronBuilderEntry
  ? resolveFrom(electronBuilderEntry, 'app-builder-lib', 'app-builder-lib')
  : null;
const builderUtilRuntimeEntry = appBuilderLibEntry
  ? resolveFrom(appBuilderLibEntry, 'builder-util-runtime', 'builder-util-runtime')
  : null;
const debugEntry = builderUtilRuntimeEntry
  ? resolveFrom(builderUtilRuntimeEntry, 'debug', 'debug usado por builder-util-runtime')
  : null;
const msEntry = resolveFrom(projectEntry, 'ms', 'ms (dependencia directa)');
const threeEntry = resolveFrom(projectEntry, 'three', 'Three.js (visor WebGL)');
const threeLicense = threeEntry ? path.resolve(path.dirname(threeEntry), '..', 'LICENSE') : null;
if (threeLicense) {
  if (!fs.existsSync(threeLicense)) {
    console.error(`[LICENCIA FALTANTE] No se encuentra la licencia MIT de Three.js: ${threeLicense}`);
    process.exitCode = 1;
  } else if (fs.statSync(threeLicense).size <= 200) {
    console.error(`[LICENCIA INVALIDA] El archivo LICENSE de Three.js está vacío o incompleto: ${threeLicense}`);
    process.exitCode = 1;
  } else {
    console.log(`[OK] Licencia Three.js: ${threeLicense}`);
  }
}
if (debugEntry) {
  resolveFrom(debugEntry, 'ms', 'ms requerido por debug');
}
const checks = [
  ['Electron', electronEntry],
  ['electron-builder', electronBuilderEntry],
  ['app-builder-lib', appBuilderLibEntry],
  ['builder-util-runtime', builderUtilRuntimeEntry],
  ['debug', debugEntry],
  ['ms', msEntry],
  ['Three.js', threeEntry],
];

if (process.exitCode) {
  console.error('La caché de dependencias está incompleta. Ejecuta el script de compilación con -RebuildDependencyCache para reconstruirla con npm ci.');
  process.exit(1);
}

for (const [name, resolved] of checks) {
  console.log(`[OK] ${name}: ${resolved}`);
}
