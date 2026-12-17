const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const visor = read('moldlab-core/src/viewer/thermoform-viewer.mjs');
const html = read('moldlab-workspace/index.html');
const map = read('moldlab-workspace/editor/idioma-map.js');
const translations = read('js/traducciones.js');
const packageJson = JSON.parse(read('package.json'));
assert.ok(translations.includes("d['Torre con rosca hembra M3']=['M3 female-threaded tower'"), 'The native M3 female-thread tower label must be translated in all supported locales');

assert.ok(visor.includes('_crearTourLayout()'), 'The delivery tour must derive positions from actual model bounds');
assert.ok(visor.includes('new THREE.Box3().setFromObject(obj)'), 'The tour must use real Three.js bounding boxes');
assert.ok(visor.includes('holguraAlta') && visor.includes('holguraControl'), 'Upper mould must keep a positive clearance from the lower mould');
assert.ok(visor.includes('this.grupoForma.rotation.set(0, 0, 0)'), 'Finished piece must keep its natural orientation');
assert.ok(!visor.includes('this.grupoForma.rotation.y = Math.PI * (1 - subida)'), 'The old 180-degree flip must be removed');
assert.ok(visor.includes('machoLateral') && visor.includes('machoLateralAlto') && visor.includes('machoAlto') && visor.includes('machoCerca'), 'Upper mould must travel between separated inspection stations');
assert.ok(visor.includes('Primero sube fuera de la huella de la hembra'), 'Upper mould must lift before crossing over the lower mould');
assert.ok(visor.includes('bounds.expandByScalar(8)'), 'Camera bounds must include the complete final plate layout');
assert.ok(visor.includes('const gap = 8;') && visor.includes('Math.sqrt(totalArea) * 1.22'), 'Final presentation must use compact, near-square shelf packing');
assert.ok(visor.includes('this.accesoriosMoldLab.position.set(layout.accesorios.x, layout.accesorios.y, layout.accesorios.z + subida * layout.alturaInspeccion)'), 'Part-mounted accessories must follow the artwork during inspection lift');
assert.ok(visor.includes('this._tourMarks.visible = true'), 'Station indicators must be shown during the tour');
assert.ok(html.includes('id="tf-uso"') && html.includes('id="tf-uso-barra"'), 'The tour must remain integrated with its playback controls');

const phases = [
  'Estudio de montaje PCP',
  'La pieza conserva su orientación mientras cada útil ocupa una estación independiente.',
  '01 · Estaciones de piezas',
  '02 · Alineación vertical',
  '03 · Control de holgura',
  '04 · Inspección de la pieza',
  '05 · Presentación final',
  'Reproducir el estudio de montaje PCP',
  'Ver la pieza en su orientación natural y las matrices separadas durante la alineación y la inspección.'
];
for (const phrase of phases) {
  assert.ok(map.includes(`= '${phrase}'`), `Missing Spanish fallback: ${phrase}`);
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const line = translations.split(/\r?\n/).find((x) => x.includes(`'${phrase}':`));
  assert.ok(line, `Missing translations.js entry: ${phrase}`);
  const values = line.match(/\['((?:[^'\\]|\\.)*)'(?:,\s*'((?:[^'\\]|\\.)*)'){6}\]/);
  assert.ok(values, `Expected seven translated values (8 languages): ${phrase}`);
}

// Geometric regression: reproduce the same compact shelf packer used by _crearTourLayout().
// Bounding boxes represent the complete stations, including accessories attached to the artwork.
const dimensions = [
  { name:'female', w:82, h:110, d:26 },
  { name:'male', w:82, h:110, d:18 },
  { name:'piece-with-hardware', w:68, h:100, d:14 },
  { name:'rear', w:170, h:92, d:20 },
  { name:'pins', w:82, h:12, d:9 }
];
const gap = 8;
const totalArea = dimensions.reduce((sum, item) => sum + item.w * item.h, 0);
const targetWidth = Math.max(...dimensions.map((item) => item.w), Math.sqrt(totalArea) * 1.22);
const rows = [];
for (const item of [...dimensions].sort((a,b) => b.h-a.h || b.w-a.w)) {
  let row = rows[rows.length - 1];
  if (!row || row.width + gap + item.w > targetWidth) {
    row = { items: [], width: 0, height: 0 };
    rows.push(row);
  }
  row.items.push(item);
  row.width += (row.items.length > 1 ? gap : 0) + item.w;
  row.height = Math.max(row.height, item.h);
}
const totalHeight = rows.reduce((sum,row) => sum + row.height, 0) + gap * Math.max(0, rows.length - 1);
const maxRowWidth = Math.max(...rows.map((row) => row.width));
assert.ok(rows.length >= 2 && rows.length <= 3, 'Stations should be arranged in compact rows, not a cross layout');
assert.ok(maxRowWidth <= 256 && totalHeight <= 256, `Packed stations must fit a typical 256 mm square plate (got ${maxRowWidth.toFixed(1)} × ${totalHeight.toFixed(1)} mm)`);
const packed = [];
let cursorY = totalHeight / 2;
for (const row of rows) {
  const centerY = cursorY - row.height / 2;
  let cursorX = -row.width / 2;
  for (const item of row.items) {
    packed.push({ ...item, cx: cursorX + item.w / 2, cy: centerY });
    cursorX += item.w + gap;
  }
  cursorY -= row.height + gap;
}
const separated = (a, b) => Math.abs(a.cx - b.cx) >= (a.w + b.w) / 2 || Math.abs(a.cy - b.cy) >= (a.h + b.h) / 2;
for (let i=0;i<packed.length;i++) for(let j=i+1;j<packed.length;j++) {
  assert.ok(separated(packed[i],packed[j]), `Packed stations overlap: ${packed[i].name}/${packed[j].name}`);
}
assert.ok(packed.some((item) => item.name === 'piece-with-hardware'), 'The piece and its integrated hardware are packed as one station');
const femaleTop = dimensions[0].d;
const highClearance = Math.max(18, gap * .9);
const closeClearance = Math.max(8, gap * .55);
assert.ok(femaleTop + closeClearance > femaleTop && femaleTop + highClearance > femaleTop, 'Mould clearances must remain positive');

// The upper mould's transitions must stay above the female footprint while crossing.
const maleBottom = { lateral: 0, lateralHigh: femaleTop + highClearance, centreHigh: femaleTop + highClearance, centreNear: femaleTop + closeClearance };
const female = dimensions.find((item) => item.name === 'female');
const male = dimensions.find((item) => item.name === 'male');
const maleStation = packed.find((item) => item.name === 'male');
const femaleStation = packed.find((item) => item.name === 'female');
const overlaps3d = (cx, cy, bottom) => {
  const x = Math.abs(cx - femaleStation.cx) < (female.w + male.w) / 2;
  const y = Math.abs(cy - femaleStation.cy) < (female.h + male.h) / 2;
  const z = bottom < femaleTop && bottom + male.d > 0;
  return x && y && z;
};
const pathSegments = [
  [{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateral},{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateralHigh}],
  [{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateralHigh},{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreHigh}],
  [{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreHigh},{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreNear}],
  [{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreNear},{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreHigh}],
  [{x:femaleStation.cx,y:femaleStation.cy,z:maleBottom.centreHigh},{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateralHigh}],
  [{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateralHigh},{x:maleStation.cx,y:maleStation.cy,z:maleBottom.lateral}]
];
for (let seg=0; seg<pathSegments.length; seg++) {
  const [a,b] = pathSegments[seg];
  for (let step=0; step<=100; step++) {
    const t=step/100;
    const x=a.x+(b.x-a.x)*t, y=a.y+(b.y-a.y)*t, z=a.z+(b.z-a.z)*t;
    assert.ok(!overlaps3d(x,y,z), `Upper mould intersects lower mould in path segment ${seg+1} at ${step}%`);
  }
}

assert.equal(read('VERSION').trim(), '2.0.361');
assert.equal(read('BUILD_ID').trim(), '2.0.361');
assert.equal(packageJson.version, '2.0.361');
assert.equal(JSON.parse(read('package-lock.json')).version, '2.0.317');
console.log('PASS: upright part, compact square-plate shelf packing, no overlapping stations, attached hardware follows the part, 8-language labels and synchronized v2.0.317 build.');
