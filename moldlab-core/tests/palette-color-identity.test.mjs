import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { identificadorColor, nombreColor } from '../src/vector/color-regions.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const controller = fs.readFileSync(path.join(root, 'moldlab-core/src/editor/color-palette-controller.mjs'), 'utf8');
const translations = fs.readFileSync(path.join(root, 'js/traducciones.js'), 'utf8');
const publicApi = fs.readFileSync(path.join(root, 'moldlab-core/src/index.mjs'), 'utf8');
const samples = [
 ['#6f9b89','sage-green','Verde salvia'], ['#9f5952','terracotta','Terracota'], ['#e0cc6e','soft-yellow','Amarillo suave'], ['#edaa58','amber-orange','Naranja ámbar'],
 ['#1c1c1c','black-charcoal','Negro carbón'], ['#4a4a4a','graphite','Grafito'], ['#8c8c8c','stone-gray','Gris piedra'], ['#c8c8c8','pearl-gray','Gris perla'], ['#fafafa','snow-white','Blanco nieve'],
 ['#eadbb8','ivory','Marfil'], ['#d9c29a','sand','Arena'], ['#7a4a2a','cocoa-brown','Marrón cacao'], ['#a8764a','caramel','Caramelo'], ['#d23a2e','bright-red','Rojo vivo'],
 ['#7c1d24','burgundy','Borgoña'], ['#e39a9a','dusty-rose','Rosa palo'], ['#d63384','fuchsia','Fucsia'], ['#ec8a2a','tangerine','Naranja mandarina'], ['#f2d33a','lemon-yellow','Amarillo limón'],
 ['#c9a33a','golden-ochre','Ocre dorado'], ['#3a9549','leaf-green','Verde hoja'], ['#9ccc65','lime-green','Verde lima'], ['#1f5a2a','forest-green','Verde bosque'], ['#2ab3a6','turquoise','Turquesa'],
 ['#7fc3ea','sky-blue','Azul cielo'], ['#2f5b9a','cobalt-blue','Azul cobalto'], ['#1b2a5a','midnight-blue','Azul noche'], ['#6b3fa0','violet','Violeta'], ['#b89ad6','lavender','Lavanda'],
];
test('all 29 colors expose unique stable language-neutral identities through the public Core API', () => {
 assert.match(publicApi,/nombreColor, identificadorColor/);
 const ids = samples.map(([hex,id,label]) => { assert.equal(identificadorColor(hex),id); assert.equal(nombreColor(hex),label); return identificadorColor(hex); });
 assert.equal(new Set(ids).size,29);
});
test('palette controller uses the central translation catalog without a duplicate name-to-key map', () => {
 assert.match(controller,/tr\(nombreColor\(hex\)\)/);
 assert.doesNotMatch(controller,/ETIQUETA_COLOR|CLAVE_NOMBRE_COLOR|tf\.color\./);
});
test('all 29 palette identities retain central seven-language translations plus Spanish source labels', () => {
 assert.match(controller,/tr\(nombreColor\(hex\)\)/);
 const names = ['Negro carbón','Grafito','Gris piedra','Gris perla','Blanco nieve','Marfil','Arena','Marrón cacao','Caramelo','Rojo vivo','Borgoña','Terracota','Rosa palo','Fucsia','Naranja mandarina','Naranja ámbar','Amarillo limón','Amarillo suave','Ocre dorado','Verde hoja','Verde lima','Verde salvia','Verde bosque','Turquesa','Azul cielo','Azul cobalto','Azul noche','Violeta','Lavanda'];
 for (const name of names) { const at=translations.indexOf(`\"${name}\": [`); assert.ok(at>=0,`Missing central translation for ${name}`); const end=translations.indexOf(']',at); assert.ok(end>at); const block=translations.slice(at,end); assert.ok((block.match(/\"[^\"\n]+\"/g)||[]).length>=8,`Incomplete translations for ${name}`); }
 for (const name of names) { const at=translations.indexOf(`"${name}": [`); assert.ok(at>=0,`Missing source label ${name}`); const end=translations.indexOf(']',at); assert.ok(end>at); const block=translations.slice(at,end); assert.ok((block.match(/"[^"\n]+"/g)||[]).length>=8,`Incomplete translations for ${name}`); }
});
