'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const html = read('moldlab-workspace/index.html');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const map = read('moldlab-workspace/editor/idioma-map.js');
const translations = read('js/traducciones.js');
const parent = read('Print_Cost_Profit.html');

// 1. The light theme must explicitly recolour every major surface, including the MoldLab toolbar and footer.
assert.match(html, /pcp-moldlab-visual-system-v140/);
assert.match(html, /pcp-moldlab-workbench-v143/);
for (const token of [
  'html[data-theme="light"] body.pcp-embed>#entorno-termoformado>.barra{background:#fff',
  'html[data-theme="light"] body.pcp-embed #entorno-termoformado>.pcp-mold-workflow-footer{background:#f7fafb',
  'html[data-theme="light"] body.pcp-embed #entorno-termoformado #tf-panel',
  'html[data-theme="dark"] body.pcp-embed>#entorno-termoformado>.barra{background:#1d2d37',
  'html[data-theme="dark"] body.pcp-embed #entorno-termoformado>.pcp-mold-workflow-footer{background:#1d2d37',
  'html[data-theme="dark"] #entorno-termoformado .tf-facil-source-card,',
  'html[data-theme="dark"] #entorno-termoformado .tf-facil-forma{background:#22343e'
]) assert.ok(html.includes(token), `Missing cohesive theme rule: ${token}`);

// 2. Step one uses a unique three-route source workflow, not the previous "Así sí / Así no" gallery.
const p1 = facil.slice(facil.indexOf('  _paso1() {'), facil.indexOf('  _paso2() {'));
assert.ok(p1.includes('tf-facil-source-options'));
assert.ok(p1.includes('tf-facil-upload-zone'));
assert.ok(p1.includes('tf-facil-source-notes'));
assert.ok(p1.includes("opcion('subir'"));
assert.ok(p1.includes("opcion('disenar'"));
assert.ok(p1.includes("opcion('ejemplos'"));
assert.doesNotMatch(p1, /Así sí|Así no|CONSEJOS|calidad de imagen/);

// 3. Stage two uses a palette-first, region map in a right-hand inspector, opposite a wide canvas.
const p2 = facil.slice(facil.indexOf('  _paso2() {'), facil.indexOf('  // «Tamaño»'));
assert.ok(p2.includes('tf-facil-material-heading'));
assert.ok(p2.includes('this._panelAnalisisImagen()'));
const palettePanel = facil.slice(facil.indexOf('  _panelColoresInteractivosImagen() {'), facil.indexOf('  _panelAnalisisImagen() {'));
assert.ok(palettePanel.includes('tf-facil-material-palette'));
assert.ok(p2.includes('tf-facil-material-tools'));
assert.ok(html.includes('grid-template-columns:minmax(0,1fr) minmax(340px,390px)!important'), 'Step 2 must use a right-hand inspector beside a wide 2D stage');
assert.match(html, /\.tf-facil-material-palette \.tf-facil-colores\{display:grid!important;grid-template-columns:repeat\(auto-fit,minmax\(118px,1fr\)\)/);

// 4. Stage three uses a horizontal elevation console above the full-width 3D viewport.
const p3 = facil.slice(facil.indexOf('  _paso3() {'), facil.indexOf('  // Fijaciones opcionales'));
assert.ok(p3.includes('tf-facil-relief-layout'));
assert.ok(p3.includes('tf-facil-profile-strip'));
assert.ok(p3.includes('tf-facil-levels-strip'));
assert.ok(p3.includes('tf-facil-height-meter') && p3.includes('tf-facil-height-card'));
assert.ok(p3.includes('tf-facil-mode-chip') && p3.includes('tf.w.profile.stepped.desc'));
assert.ok(html.includes('#tf-izq .tf-izq-uniones{display:none!important'), 'The old floating connector panel must be removed from guided volume view');
assert.ok(p3.includes('pcp-guide-connectors'));
assert.ok(html.includes('grid-template-columns:minmax(0,1fr) minmax(350px,410px)!important'), 'Step 3 must use a right-hand inspector beside a wide 3D stage');
assert.ok(html.includes('.tf-facil-formas{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important'), 'Relief profiles must be laid out inside the inspector');
assert.ok(html.includes('grid-template-columns:minmax(0,1fr) minmax(340px,390px)!important'), 'Step 2 must place a wide 2D stage beside a right inspector');
assert.ok(html.includes('flex-direction:row!important;align-items:center!important;justify-content:flex-start!important'), '2D tools must form a horizontal dock');
assert.ok(html.includes('grid-template-columns:minmax(0,1fr) minmax(350px,410px)!important'), '3D steps must use a right-hand inspector');
assert.ok(html.includes('tf-2d-lienzo{max-width:100%!important;max-height:100%!important'), 'The 2D canvas must fit the available stage');
assert.ok(facil.includes('requestAnimationFrame(() => {') && facil.includes('t.c2d?._pintarLienzo?.();'), 'The canvas must repaint after the final layout measurement');
assert.ok(facil.includes("clase: 'pcp-guide-connectors', open: true"), 'Connector tools must be available directly in the inspector');
assert.doesNotMatch(facil, /\{\s*class\s*:/, 'The element helper expects the clase property, not class');

// 5. Connector names and all user-visible new terms have a Spanish fallback and seven language variants.
for (const [key, phrase] of Object.entries({
  'tf.p.uniones-y-colgado':'Conexiones y herrajes',
  'tf.p.argolla':'+ Ojal de suspensión',
  'tf.p.arito':'+ Anilla de enlace',
  'tf.p.rosca':'+ Torre roscada M3',
  'tf.p.gancho':'+ Gancho abierto',
  'tf.p.cuello-roscado':'+ Cuello doble cara',
  'tf.p.bisagra':'+ Articulación de eje',
  'tf.p.grapa':'+ Clip de unión',
  'tf.p.saliente':'+ Pestaña de encaje',
  'tf.f.union-argolla':'Ojal de suspensión',
  'tf.f.union-arito':'Anilla de enlace',
  'tf.f.union-cuello':'Cuello doble cara',
  'tf.f.union-grapa':'Clip de unión'
})) assert.ok(map.includes(`FALLBACK['${key}'] = '${phrase}'`), `Missing fallback ${key}`);

const marker = '/* v2.0.140 — rediseño visual PCP MoldLab y nomenclatura técnica; 8 idiomas. */';
const at = translations.lastIndexOf(marker);
assert.ok(at >= 0, 'Missing MoldLab translation block');
const oldKeys = new Set([...translations.slice(0, at).matchAll(/^\s*'((?:\\.|[^'])*)'\s*:\s*\[/gm)].map(m => m[1]));
const newKeys = [...translations.slice(at).matchAll(/^\s*'((?:\\.|[^'])*)'\s*:\s*\[/gm)].map(m => m[1]);
assert.equal(new Set(newKeys).size, newKeys.length, 'Duplicate translation key in MoldLab translation block');
for (const key of newKeys) assert.ok(!oldKeys.has(key), `Translation already exists; do not duplicate: ${key}`);
function hasSevenLanguageArray(phrase) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp("'" + escaped + "'\\s*:\\s*\\[([^\\]]*)\\]", 'g');
  return [...translations.matchAll(re)].some(m => (m[1].match(/'(?:\\.|[^'\\])*'/g) || []).length === 7);
}
const required = [
  'Origen del diseño','Relieve y anclajes','Material y lámina','Segunda cara','Matriz y desmoldeo',
  'Conexiones y herrajes','+ Ojal de suspensión','+ Anilla de enlace','+ Torre roscada M3','+ Gancho abierto',
  '+ Cuello doble cara','+ Articulación de eje','+ Clip de unión','+ Pestaña de encaje',
  'Ojal de suspensión','Para colgar la pieza','Añade un ojal integrado en el borde de la pieza.',
  'Anilla de enlace','Para unir otra pieza','Añade una anilla para conectar una pieza adicional.',
  'Cuello doble cara','Unión para las dos caras','Crea el punto roscado que enlaza la cara delantera y la posterior.',
  'Clip de unión','Cierre entre dos láminas','Prepara un clip para sujetar dos partes sin sobresalir.',
  'Añadido','Añadir','Prepara la geometría de la pieza','Mapa de regiones','Perfil de elevación',
  'Por zonas','Cada región conserva su propia cota; las áreas pequeñas pueden sobresalir.','Altura única',
  'Una sola cota mantiene todas las regiones al mismo nivel.','Contorno gradual',
  'Mantiene un relieve común y suaviza la transición del perímetro.','Ajuste fino','Cota calculada',
  'Elige cómo se reparte el volumen.','Cada barra representa la altura asignada a una región.','Simulación de conformado 3D',
  '01 · Alinear soporte','02 · Activar calor','03 · Adaptar a matriz','04 · Enfriar y fijar','05 · Extraer y revisar'
];
for (const phrase of required) assert.ok(hasSevenLanguageArray(phrase), `Missing seven-language translation: ${phrase}`);

// 6. Height-aware layout and release version must be carried through the host.
assert.match(html, /html,body,body\.pcp-embed\{width:100%!important;height:100%!important/);
assert.match(html, /@media\(max-height:780px\)/);
assert.match(parent, /id="pcpHeaderVersion">v2\.0\.323/);
assert.match(parent, /Versión<\/span> 2\.0\.323/);
assert.match(read('desktop/electron/main.cjs'), /PUBLIC_VERSION = '2\.0\.323'/);
assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(JSON.parse(read('package.json')).version, '2.0.325');
console.log('PASS: light/dark theme consistency, redesigned source/palette/relief layouts, connector names, 8-language translations and v2.0.325 versioning.');
