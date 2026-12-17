// PCP 2.0.317 — verifies that missing automatic bed-profile resolution no longer blocks 3MF export.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function unzipStored(data) {
  const bytes = Buffer.from(data);
  const files = new Map();
  let offset = 0;
  while (offset + 4 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
    const method = bytes.readUInt16LE(offset + 8);
    const size = bytes.readUInt32LE(offset + 18);
    const nameLength = bytes.readUInt16LE(offset + 26);
    const extraLength = bytes.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = bytes.subarray(nameStart, nameStart + nameLength).toString('utf8');
    const bodyStart = nameStart + nameLength + extraLength;
    const compressed = bytes.subarray(bodyStart, bodyStart + size);
    assert.equal(method, 0, `Expected stored member ${name}`);
    files.set(name, compressed);
    offset = bodyStart + size;
  }
  return files;
}

(async () => {
  const { crearPerfilCamaFallback } = await import('../moldlab-workspace/termoformado/motor/perfil-cama-fallback.mjs');
  const { escribirProyecto3MF, normalizarPerfilCama } = await import('../moldlab-workspace/termoformado/motor/exportar.js');
  const env = read('moldlab-workspace/termoformado/entorno.js');
  const exportMethod = env.slice(env.indexOf('async exportar(que)'), env.indexOf('async _proyecto(', env.indexOf('async exportar(que)')));
  const html = read('Print_Cost_Profit.html');
  const translations = read('js/traducciones.js');
  const moldlabFallback = read('moldlab-workspace/editor/idioma-map.js');

  const automatic = crearPerfilCamaFallback({ printerBedXmm: 220, printerBedYmm: 220, printerBedManual: false }, 'auto');
  assert.ok(automatic, 'Automatic target gets a generic bed when the live profile bridge is unavailable');
  assert.equal(automatic.width, 270);
  assert.equal(automatic.depth, 270);
  assert.equal(automatic.printableHeight, 270);
  assert.equal(automatic.slicer, 'auto');
  assert.equal(automatic.fallback, true);

  const explicitWithoutManual = crearPerfilCamaFallback({ printerBedXmm: 220, printerBedYmm: 220, printerBedManual: false }, 'bambu');
  assert.equal(explicitWithoutManual, null, 'Explicit slicer target must not be assigned an assumed printer bed');

  const manual = crearPerfilCamaFallback({ printerBedXmm: 256, printerBedYmm: 256, printerBedManual: true }, 'bambu');
  assert.ok(manual);
  assert.equal(manual.width, 256);
  assert.equal(manual.depth, 256);
  assert.equal(manual.slicer, 'bambu');

  const bed = { ...automatic, ...normalizarPerfilCama(automatic), slicer: automatic.slicer, fallback: true };
  const mesh = {
    vert: new Float32Array([0,0,0, 20,0,0, 20,20,0, 0,20,0, 0,0,10, 20,0,10, 20,20,10, 0,20,10]),
    tri: new Uint32Array([0,2,1, 0,3,2, 4,5,6, 4,6,7, 0,1,5, 0,5,4, 1,2,6, 1,6,5, 2,3,7, 2,7,6, 3,0,4, 3,4,7]),
  };
  const project = escribirProyecto3MF([{ nombre: 'Moldes', objetos: [
    { nombre: 'Molde macho', filamento: '#808080', partes: [{ nombre: 'macho', color: '#808080', malla: mesh }] },
    { nombre: 'Molde hembra', filamento: '#808080', partes: [{ nombre: 'hembra', color: '#808080', malla: mesh }] },
  ] }], { titulo: 'Prueba 3MF sin perfil del laminador', cama: bed, targetSlicer: 'auto' });
  assert.ok(project.datos?.byteLength > 1000, '3MF serializer returns bytes');
  assert.equal(project.cama.fallback, true, '3MF result records the generic fallback');
  const members = unzipStored(project.datos);
  for (const required of ['[Content_Types].xml', '3D/3dmodel.model', '3D/Objects/object_1.model', 'Metadata/model_settings.config', 'Metadata/project_settings.config']) {
    assert.ok(members.has(required), `3MF is missing ${required}`);
  }
  const model = members.get('3D/Objects/object_1.model').toString('utf8');
  const settings = members.get('Metadata/model_settings.config').toString('utf8');
  assert.equal((model.match(/<object id=/g) || []).length, 2, '3MF external parts model contains both mould meshes');
  assert.match(settings, /Molde macho/);
  assert.match(settings, /Molde hembra/);
  assert.ok(moldlabFallback.includes("FALLBACK['No se pudo leer el perfil activo del laminador. Se ha preparado un 3MF genérico con un área de trabajo de {width} × {depth} mm. Comprueba la impresora y la colocación antes de imprimir.']"), 'MoldLab requests the translated warning from PCP');
  assert.match(env, /const fallback = crearPerfilCamaFallback\(this\.facil\?\.ajustesImagen \|\| \{\}, targetSlicer\)/);
  assert.match(env, /cama\.fallback \? 'auto'/);
  assert.match(exportMethod, /que === 'proyecto' \|\| que === 'todo'/);
  assert.match(exportMethod, /if \(laminas\)/);
  assert.match(exportMethod, /que === 'moldes'/);
  assert.match(exportMethod, /await this\._obtenerPerfilCamaActiva/);
  assert.match(exportMethod, /this\._descargar/);
  assert.match(env, /bridgeTimedOut = true/);
  assert.match(env, /}, 4000\)/);
  assert.match(html, /traducciones\.js\?b=20261130-294/);
  const translatedEntry = translations.match(/"No se pudo leer el perfil activo del laminador[^"]*": \[([\s\S]*?)\n  \],/);
  assert.ok(translatedEntry, 'new fallback warning is present in traducciones.js');
  assert.equal((translatedEntry[1].match(/^\s*"/gm) || []).length, 7, 'warning has seven translated locale values');

  console.log('PASS 2.0.317: automatic generic-bed fallback, explicit target safety, manual-bed fallback, and actual multi-object 3MF serialization.');
})().catch((error) => { console.error(error); process.exitCode = 1; });
