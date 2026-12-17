'use strict';

const fs = require('node:fs');
const path = require('node:path');

const REQUIRED_THREE_ASSETS = [
  'build/three.module.js',
  'examples/jsm/controls/OrbitControls.js',
  'examples/jsm/controls/TransformControls.js',
  'examples/jsm/loaders/STLLoader.js',
  'examples/jsm/loaders/3MFLoader.js',
  'examples/jsm/loaders/OBJLoader.js',
  'examples/jsm/loaders/SVGLoader.js',
  'examples/jsm/exporters/STLExporter.js',
  'examples/jsm/exporters/GLTFExporter.js',
  'examples/jsm/loaders/GLTFLoader.js',
  'LICENSE',
  'package.json',
];

function assertThreePackage(packageRoot, label) {
  const missing = REQUIRED_THREE_ASSETS.filter((relative) => {
    const target = path.join(packageRoot, ...relative.split('/'));
    try { return !fs.statSync(target).isFile() || fs.statSync(target).size === 0; }
    catch (_) { return true; }
  });
  if (missing.length) {
    throw new Error(`${label} incompleto. Faltan: ${missing.join(', ')}`);
  }
}

/**
 * Materializes Three.js from the shared node_modules junction into a physical
 * staging directory. electron-builder's glob walker does not reliably traverse
 * Windows junctions, so using node_modules/three directly in extraResources can
 * silently omit the WebGL runtime from resources/pcp-app.
 */
function prepareThreeRuntimeResource({ projectRoot = path.resolve(__dirname, '..') } = {}) {
  const root = path.resolve(projectRoot);
  const source = path.join(root, 'node_modules', 'three');
  let realSource;
  try { realSource = fs.realpathSync(source); }
  catch (error) {
    throw new Error(`No se puede resolver Three.js desde ${source}: ${error.message}`);
  }
  assertThreePackage(realSource, 'La dependencia Three.js de node_modules');

  const destination = path.join(root, 'build', 'three-runtime', 'three');
  const parent = path.dirname(destination);
  const temporary = `${destination}.tmp-${process.pid}`;
  fs.mkdirSync(parent, { recursive: true });
  fs.rmSync(temporary, { recursive: true, force: true });
  fs.cpSync(realSource, temporary, { recursive: true, dereference: true, force: true, preserveTimestamps: true });
  try {
    assertThreePackage(temporary, 'La copia de preparación de Three.js');
    fs.rmSync(destination, { recursive: true, force: true });
    fs.renameSync(temporary, destination);
  } catch (error) {
    fs.rmSync(temporary, { recursive: true, force: true });
    throw error;
  }

  assertThreePackage(destination, 'El recurso Three.js preparado');
  return { source: realSource, destination, requiredAssets: REQUIRED_THREE_ASSETS.length };
}

if (require.main === module) {
  try {
    const result = prepareThreeRuntimeResource();
    console.log(`PASS Three.js materializado para Electron: ${result.destination}`);
    console.log(`Origen real: ${result.source}`);
    console.log(`Recursos comprobados: ${result.requiredAssets}`);
  } catch (error) {
    console.error(`[ERROR] No se pudo preparar Three.js para Electron: ${error.message}`);
    process.exitCode = 1;
  }
}

module.exports = { prepareThreeRuntimeResource, REQUIRED_THREE_ASSETS };
