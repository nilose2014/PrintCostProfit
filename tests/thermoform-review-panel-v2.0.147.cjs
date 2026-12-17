'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const map=read('moldlab-workspace/editor/idioma-map.js');
const dict=read('js/traducciones.js');
const env=read('moldlab-workspace/termoformado/entorno.js');
const geom=read('moldlab-workspace/termoformado/motor/forma3d.js');
const html=read('moldlab-workspace/index.html');
const keys=['title','count-warn','count-ok','category.profile','category.region','category.support','category.general','state-hint','state-ok','state-error','profile-reduced-one','profile-reduced-many','region-narrow-one','region-narrow-many','base-wide','base-no-edge'];
for(const key of keys) assert.ok(map.includes(`FALLBACK['tf.w.review.${key}']`),`Missing fallback review key ${key}`);
assert.match(env,/function localizarAvisoGeometria\(texto\)/);
function extractFunction(name){
 const start=env.indexOf(`function ${name}(`);
 assert.ok(start>=0,`Missing ${name}()`);
 const end=env.indexOf('\n}',start);
 assert.ok(end>start,`Could not isolate ${name}()`);
 return env.slice(start,end+2);
}
const localize=new Function('t',`${extractFunction('localizarAvisoGeometria')}; return localizarAvisoGeometria;`)((key,data={})=>`${key}:${Object.entries(data).map(([k,v])=>`${k}=${v}`).join(',')}`);
let sample=localize('Se reajustó automáticamente el perfil en 8 escalones inferiores para mantener plana la superficie superior. Las curvas de transición deben caber dentro de la altura disponible en cada escalón.');
assert.match(sample.texto,/profile-reduced-many:count=8/);
assert.match(sample.categoria,/category.profile/);
sample=localize('La zona de «Color 3» no tiene anchura suficiente para alojar el perfil completo y termina en punta, sin una superficie superior plana. Reduce el ancho de los bordes para crear una meseta.');
assert.match(sample.texto,/region-narrow-one:color=Color 3,count=1/);
sample=localize('4 zonas de «Color 2» no tienen anchura suficiente para alojar el perfil completo y terminan en punta, sin una superficie superior plana. Reduce el ancho de los bordes para crear una meseta.');
assert.match(sample.texto,/region-narrow-many:color=Color 2,count=4/);
sample=localize('La curva de apoyo inferior (2.5 mm) supera la anchura del marco (1.5 mm); el sobrante quedará recortado en el borde.');
assert.match(sample.texto,/base-wide:curve=2.5,frame=1.5/);
sample=localize('El perfil inferior descansa directamente sobre el marco y no dispone de una franja exterior de apoyo. Amplía el borde hacia fuera para sostener esa curva.');
assert.match(sample.texto,/base-no-edge/);
assert.match(env,/tf\.w\.review\.profile-reduced-one/);
assert.match(env,/tf\.w\.review\.profile-reduced-many/);
assert.match(env,/tf\.w\.review\.region-narrow-one/);
assert.match(env,/tf\.w\.review\.region-narrow-many/);
assert.match(env,/tf\.w\.review\.base-wide/);
assert.match(env,/tf-review-card/);
assert.match(env,/revision\.color/);
assert.match(env,/tf-renglon-aviso/);
assert.match(env,/_ubicarInformeGeometrico\(\)/);
assert.doesNotMatch(env,/col\.append\(u, \$('tf-comprobaciones-caja')\)/);
assert.match(html,/data-t="tf\.w\.review\.title"/);
assert.match(html,/pcp-moldlab-review-inspector-v149/);
assert.match(read('Print_Cost_Profit.html'),/traducciones\.js\?b=20261130-297/);
assert.match(geom,/Se reajustó automáticamente el perfil/);
assert.match(geom,/no tiene.*anchura suficiente/);
assert.doesNotMatch(geom,/la curva se achicó sola|más angosta.*que la curva/);
const phraseKeys=['Informe geométrico','{n} puntos para revisar','{n} verificaciones correctas','Perfil de altura','Anchura de zona','Zona de apoyo','Detalle del modelo','Sugerencia','Validado','Requiere atención'];
for(const phrase of phraseKeys){
 const marker=`'${phrase}':`;
 assert.equal(dict.split(marker).length-1,1,`Expected one dictionary translation for ${phrase}`);
}
const requiredPhrases=[
 'El perfil se ajustó automáticamente en un nivel inferior para mantener plana la superficie superior. La curva de transición debe caber dentro de la altura disponible de ese escalón.',
 'El perfil se ajustó automáticamente en {count} niveles inferiores para mantener plana la superficie superior. Las curvas de transición deben caber dentro de la altura disponible en cada escalón.',
 'La zona «{color}» no tiene anchura suficiente para contener el perfil completo. Por eso termina en punta y no deja una superficie superior plana. Reduce el ancho de los bordes para disponer de una meseta.',
 'Las {count} zonas del grupo «{color}» no tienen anchura suficiente para contener el perfil completo. Por eso terminan en punta y no dejan una superficie superior plana. Reduce el ancho de los bordes para disponer de una meseta.',
 'La curva de apoyo inferior ({curve} mm) supera la anchura del marco ({frame} mm); el sobrante quedará recortado en el borde.',
 'El perfil inferior descansa directamente sobre el marco y no dispone de una franja exterior de apoyo. Amplía el borde hacia fuera para sostener esa curva.'
];
for(const phrase of requiredPhrases){
 const marker=`'${phrase}':[`;
 const at=dict.indexOf(marker);
 assert.ok(at>=0,`Missing central translation: ${phrase.slice(0,55)}`);
 const end=dict.indexOf('\n  ]',at);
 assert.ok(end>at,'Translation array is not closed');
 const block=dict.slice(at,end);
 const languageLines=block.split('\n').slice(1).filter(line=>/^\s*'/.test(line));
 assert.equal(languageLines.length,7,'Expected seven translated languages');
}
assert.equal(read('VERSION').trim(),'2.0.361');
assert.equal(JSON.parse(read('package.json')).version,'2.0.317');
console.log('PASS: geometry review cards, reworded diagnostics and all eight language variants.');
