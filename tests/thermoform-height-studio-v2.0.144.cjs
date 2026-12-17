const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const facil = read('moldlab-workspace/termoformado/facil/facil.js');
const html = read('moldlab-workspace/index.html');
const fallback = read('moldlab-workspace/editor/idioma-map.js');
const translations = read('js/traducciones.js');
const block = facil.slice(facil.indexOf('  _paso3() {'), facil.indexOf('  // Banco de fijaciones', facil.indexOf('  _paso3() {')));
const pass = (ok, msg) => { assert.ok(ok, msg); console.log(`PASS: ${msg}`); };
pass(block.includes('tf-facil-mode-chip') && block.includes('tf-facil-height-card'), 'El inspector utiliza selectores compactos y tarjetas de cotas propias');
pass(block.includes('tf-facil-height-meter') && block.includes('tf-facil-height-controls'), 'Cada zona muestra su perfil de altura y ajuste incremental');
pass(block.includes('tf.w.profile.stepped.desc') && block.includes('tf.w.profile.uniform.desc') && block.includes('tf.w.profile.rounded.desc'), 'Los tres perfiles muestran una explicación');
pass(html.includes('grid-template-columns:minmax(0,1fr) minmax(360px,420px)!important'), 'El escenario 3D y el inspector se organizan en dos áreas');
pass(facil.includes('pcp-fixings-grid') && facil.includes('pcp-fixings-placed-list') && html.includes('.pcp-fixings-grid{display:grid!important'), 'El antiguo menú se sustituye por un banco PCP de ocho herramientas y una bandeja propia');
pass(html.includes('.tf-facil-height-meter span{display:block!important'), 'Las barras de altura reflejan visualmente los valores');
for (const phrase of ['Por zonas','Cada región conserva su propia cota; las áreas pequeñas pueden sobresalir.','Altura única','Una sola cota mantiene todas las regiones al mismo nivel.','Contorno gradual','Mantiene un relieve común y suaviza la transición del perímetro.','Ajuste fino','Cota calculada','Elige cómo se reparte el volumen.','Cada barra representa la altura asignada a una región.']) {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp("'" + escaped + "'\\s*:\\s*\\[([^\\]]+)\\]");
  const match = translations.match(re);
  pass(!!match && (match[1].match(/'[^']*'/g) || []).length === 7, `Texto traducido a siete idiomas: ${phrase}`);
}
pass(read('VERSION').trim() === '2.0.317', 'La versión del estudio de alturas es 2.0.317');
console.log('OK: nuevo estudio de alturas PCP, sin tarjetas estilo referencia.');
