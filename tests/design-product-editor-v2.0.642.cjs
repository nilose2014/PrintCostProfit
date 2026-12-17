const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const pkg = JSON.parse(read('package.json'));
const core = JSON.parse(read('moldlab-core/package.json'));
const lock = JSON.parse(read('package-lock.json'));
const version = pkg.version;
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(read('VERSION').trim(), version);
assert.equal(read('BUILD_ID').trim(), version);
assert.equal(core.version, version, 'MoldLab Core version must match the PCP release');
assert.equal(lock.packages?.['moldlab-core']?.version, core.version);

const shell = read('moldlab-core/src/editor/design-editor-shell.mjs');
const controller = read('moldlab-core/src/editor/design-editor-controller.mjs');
const products = read('moldlab-core/src/editor/design-product-presets.mjs');
const image = read('moldlab-core/src/editor/design-image-import.mjs');
const geometry = read('moldlab-core/src/editor/design-editor-geometry.mjs');
for (const id of ['tf-d2-product', 'tf-d2-image-file', 'tf-d2-image-colours', 'tf-d2-image-width']) {
  assert.ok(shell.includes(id), `missing product/image control: ${id}`);
}
for (const method of ['insertarProducto', 'importarImagenArchivo']) assert.ok(controller.includes(method), `missing editor method: ${method}`);
for (const product of ['marcapaginas', 'llaveroRedondo', 'llaveroRectangular', 'placaMascota', 'imanNevera', 'posavasos', 'etiquetaPlantas', 'etiquetaEquipaje', 'placaPuerta', 'marcoFoto', 'etiquetaCable', 'fichaInventario', 'tarjetaVisita', 'tarjetaFelicitacion', 'placaMensaje', 'placaBuzon', 'placaEscritorio', 'tarjetaRegalo', 'placaIdentificacion', 'llaveroCorazon', 'llaveroInicial', 'medalla']) {
  assert.ok(products.includes(`${product}:`), `missing printable preset ${product}`);
}
assert.match(image, /sugerirPaleta/);
assert.match(image, /vectorizarImagen/);
assert.match(image, /regionesDelMapa/);
assert.match(geometry, /original\.tipo === 'trazo'/, 'vector image layers must remain resizable');

const phrases = [
  'Crear producto imprimible', 'Marcapáginas', 'Llavero redondo', 'Llavero rectangular',
  'Placa para mascota', 'Imán de nevera', 'Posavasos', 'Etiqueta para plantas',
  'Etiqueta de equipaje', 'Placa para puerta', 'Marco para foto', 'Etiqueta para cables', 'Ficha de inventario',
  'Tarjeta de visita', 'Tarjeta de felicitación', 'Placa para escribir un mensaje', 'Placa para buzón',
  'Placa de escritorio', 'Tarjeta regalo', 'Placa de identificación', 'Llavero corazón',
  'Llavero con inicial', 'Medalla o premio', 'Añadir plantilla', 'La plantilla se añade al diseño; puedes mover, recolorear y modificar cada pieza.',
  'Añadir imagen', 'Colores de la imagen', 'Ancho de imagen (mm)', 'Elegir imagen del equipo',
  'La imagen se convierte en capas vectoriales por color. Cada capa se puede seleccionar y editar; no se pega una foto plana.',
  'Plantilla de producto añadida. Edita sus piezas o importa una imagen.',
  'Imagen convertida en {n} capas editables de color.', 'Selecciona un archivo de imagen válido.',
  'La imagen supera el límite de 20 MB.', 'Este entorno no permite abrir imágenes locales.',
  'La imagen debe contener píxeles RGBA válidos.', 'El ancho de la imagen debe estar entre 5 y 250 mm.',
  'La altura máxima de la imagen debe estar entre 5 y 300 mm.',
  'La imagen no contiene píxeles visibles para convertir.',
  'No se han podido obtener contornos imprimibles de la imagen.',
  'No se pudo preparar el lienzo para leer la imagen.', 'No se pudo importar la imagen.'
];
const translations = read('js/traducciones.js');
for (const phrase of phrases) {
  const key = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = translations.match(new RegExp(`^\\s*['\"]${key}['\"]\\s*:\\s*\\[([^\\]]+)\\],?$`, 'm'));
  assert.ok(match, `missing translation entry: ${phrase}`);
  const values = match[1].match(/'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"/g) || [];
  assert.equal(values.length, 7, `translation must include all 7 additional languages: ${phrase}`);
  assert.ok(values.every((value) => value.slice(1, -1).trim()), `empty translation: ${phrase}`);
}
console.log(`PASS PCP ${version}: ${phrases.length} translated strings, 22 product templates, raster-to-vector image import and editable layers.`);
