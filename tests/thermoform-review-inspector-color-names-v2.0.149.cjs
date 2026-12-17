'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const env=read('moldlab-workspace/termoformado/entorno.js');
const colors=read('moldlab-workspace/termoformado/colores.js');
const regions=read('moldlab-workspace/termoformado/motor/regiones.js');
const list=read('moldlab-workspace/termoformado/lista.js');
const map=read('moldlab-workspace/editor/idioma-map.js');
const dict=read('js/traducciones.js');
const html=read('moldlab-workspace/index.html');
const host=read('Print_Cost_Profit.html');
const palette=['Verde salvia','Terracota','Amarillo suave','Naranja ámbar','Negro carbón','Grafito','Gris piedra','Gris perla','Blanco nieve','Marfil','Arena','Marrón cacao','Caramelo','Rojo vivo','Borgoña','Rosa palo','Fucsia','Naranja mandarina','Amarillo limón','Ocre dorado','Verde hoja','Verde lima','Verde bosque','Turquesa','Azul cielo','Azul cobalto','Azul noche','Violeta','Lavanda'];
for(const name of palette) assert.ok(regions.includes(`['${name}',`),`Missing color sample ${name}`);
assert.match(colors,/_nombres\(\)[\s\S]*etiquetaColor\(c\.color\)/);
assert.doesNotMatch(colors,/_nombres\(\)[\s\S]*t\('tf\.c\.color-n'/);
assert.match(colors,/total\.get\(nombre\) > 1/,'Equal color labels must get a unique suffix');
assert.match(env,/info: String\(c\.color \|\| ''\)\.toUpperCase\(\)/,'Color rows must show the HEX value');
assert.match(env,/revision\.color && candidatos\.includes/,'Geometry warning must be matched to its source region');
assert.match(env,/tf-renglon-aviso/,'Affected color row must show a warning marker');
assert.match(env,/color: m\[1\], categoria: t\('tf\.w\.review\.category\.region'/,'Region identity must be returned from diagnostic parser');
assert.match(env,/_ubicarInformeGeometrico\(\)/);
assert.ok(env.includes("const destino = scrollGuiado || (pasoGuiado > 0 ? $('tf-facil') : $('tf-panel')) || raiz"),'Report must stay attached to the active guided inspector after rerenders');
assert.doesNotMatch(env,/col\.append\(uniones,\s*\$\('tf-comprobaciones-caja'\)\)/,'Report must not be floated over the viewport');
assert.match(html,/pcp-moldlab-review-inspector-v149/);
assert.match(html,/tf-comprob-inspector/);
assert.match(html,/tf-renglon-con-aviso/);
const pairs=[
 ['tf.color.sage-green','Verde salvia'],['tf.color.terracotta','Terracota'],['tf.color.soft-yellow','Amarillo suave'],['tf.color.amber-orange','Naranja ámbar'],
 ...palette.map(n=>[null,n])
];
for(const [key,name] of pairs){
 if(key) assert.ok(map.includes(`FALLBACK['${key}'] = '${name}'`),`Missing iframe fallback ${key}`);
 const keyStr=`"${name}": [`;
 assert.ok(dict.includes(keyStr),`Missing central 8-language translation for ${name}`);
 const at=dict.indexOf(keyStr), end=dict.indexOf('\n  ]',at);
 assert.ok(end>at,`Bad translation array for ${name}`);
 const block=dict.slice(at,end);
 const langs=(block.match(/"[^"]+"/g)||[]).length-1;
 assert.ok(langs>=7,`Expected seven translations for ${name}`);
}
assert.ok(map.includes("FALLBACK['tf.w.review.color-tag'] = 'Revisar zona'"));
assert.ok(dict.includes('"Revisar zona": ['));
assert.match(host,/traducciones\.js\?b=20261130-297/);
assert.equal(read('VERSION').trim(),'2.0.361');
assert.equal(JSON.parse(read('package.json')).version,'2.0.317');
assert.equal(read('BUILD_ID').trim(),'2.0.361');
console.log('PASS: inspector placement, problem-to-color links, named palette, HEX labels and eight-language translations.');
