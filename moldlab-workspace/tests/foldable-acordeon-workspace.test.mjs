import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const workspacePath = new URL('../foldable-workspace.mjs', import.meta.url);
const htmlPath = new URL('../index.html', import.meta.url);
const translationPath = new URL('../../js/traducciones.js', import.meta.url);
const coreIndexPath = new URL('../../moldlab-core/src/foldable/index.mjs', import.meta.url);
const coreBuilderPath = new URL('../../moldlab-core/src/foldable/foldable-acordeon.mjs', import.meta.url);
const coreOptionsPath = new URL('../../moldlab-core/src/foldable/foldable-options.mjs', import.meta.url);

const [workspace, html, translations, coreIndex, coreBuilder, coreOptions] = await Promise.all([
  readFile(workspacePath, 'utf8'),
  readFile(htmlPath, 'utf8'),
  readFile(translationPath, 'utf8'),
  readFile(coreIndexPath, 'utf8'),
  readFile(coreBuilderPath, 'utf8'),
  readFile(coreOptionsPath, 'utf8'),
]);

test('Workspace selects the independent Acordeón lateral as the new default without changing legacy Apilado defaults', () => {
  assert.match(html, /<option value="acordeon" selected data-ml="Acordeón modular PRO">Acordeón modular PRO<\/option>/);
  assert.match(html, /value="apilado" data-ml="Apilado"/);
  assert.match(workspace, /const initialModel = \$\('foldable-model'\)\?\.value \|\| FOLDABLE_DEFAULTS\.model/);
  assert.match(workspace, /initialModel === 'acordeon'/);
  assert.match(workspace, /buildFoldableAccordionAssembly\(options, \{ manifoldRuntime: foldableManifoldRuntime \}\)/);
});

test('Workspace exposes independent tray fields, accordion motion actions, assembly guide and accordion metrics', () => {
  for (const text of [
    'ACCORDION_FIELDS', 'PARÁMETROS DEL ACORDEÓN MODULAR', 'Número de bandejas',
    'Ancho de bandeja', 'Fondo de bandeja', 'Altura de bandeja', 'Forma de las bandejas', 'Patrón de apertura lateral',
    'Desplegar bandejas', 'Plegar asa', 'Levantar asa', 'Plegar bandejas', 'Diámetro de seguidores dobles', 'Grosor del brazo reforzado',
    'accordionLockProgress', 'buildFoldableAccordionAssembly',
  ]) assert.ok(workspace.includes(text), `workspace must include ${text}`);
  for (const text of ['Bandejas', 'Compartimentos', 'Bastidor y base', 'Pasadores de bisagra', 'Asa abatible', 'Pistas concéntricas', 'Seguidores cautivos', 'Separadores extraíbles', 'Placas de identificación', 'Patas antideslizantes', 'Travesaños del bastidor', 'Holgura vertical', 'Tapas protectoras', 'Pasadores de tapa', 'Retenes de tapa', 'Cierres frontales', 'Brazos estabilizadores']) {
    assert.ok(workspace.includes(text), `workspace metrics must include ${text}`);
  }
  for (const field of ['Tapas individuales', 'Tapa articulada con pasador y cierre frontal', 'Sin tapas', 'Grosor de tapa', 'Diámetro del pasador de tapa', 'Holgura radial de bisagra de tapa', 'Grosor del cierre flexible de tapa', 'Estabilidad al desplegar', 'Cuatro brazos laterales desmontables', 'Alcance de los brazos estabilizadores (mínimo automático)']) {
    assert.ok(coreOptions.includes(field), `MoldLab Core options must expose ${field}`);
  }
});

test('Translations include seven translated values for every Acordeón lateral field, status and instruction', () => {
  const required = [
    'Acordeón lateral modular PRO', 'Organizador modular Acordeón', 'PARÁMETROS DEL ACORDEÓN MODULAR',
    'Número de bandejas', 'Ancho de bandeja', 'Fondo de bandeja', 'Altura de bandeja',
    'Separación vertical de niveles', 'Ángulo de apertura lateral', 'Divisiones por bandeja',
    'Grosor de pared', 'Grosor del fondo', 'Diámetro del pasador', 'Holgura de bisagras', 'Grosor de la base',
    'Desplegar bandejas', 'Plegar asa', 'Levantar asa', 'Plegar bandejas', 'Diámetro de seguidores dobles', 'Grosor del brazo reforzado',
    'Bandejas', 'Compartimentos', 'Bastidor y base', 'Pasadores de bisagra', 'Asa abatible', 'Pistas concéntricas', 'Seguidores cautivos', 'Separadores extraíbles',
    'Acordeón: monta los dos montantes y travesaños sobre la base abierta y coloca las patas antideslizantes desde abajo.',
    'Acordeón: presenta cada bandeja en su nivel, alterna las bisagras izquierda y derecha e introduce el pasador vertical.',
    'Acordeón: comprueba que los dos seguidores de cada bandeja recorren las pistas concéntricas sin atascarse y alcanzan sus topes mecánicos.',
    'Acordeón: encaja los separadores extraíbles en las ranuras del fondo. Para la cuadrícula, une primero las medias ranuras superiores e inferiores.',
    'Instalar y bloquear los cuatro brazos estabilizadores',
    'Antes de abrir las bandejas, coloca los cuatro brazos en diagonal bajo la base. Introduce el resalte ancho de cada brazo en el asiento inferior, pasa el vástago por el taladro y coloca el collar partido en el contrataladro de la cara superior. El hombro inferior impide que el brazo atraviese la base y el collar evita que el vástago se salga. Instala las cuatro patas TPU en los extremos y comprueba que los cuatro discos apoyan sobre la misma superficie.',
    'Comprobar la estabilidad antes de desplegar',
    'Coloca el conjunto sobre una superficie plana, confirma que los cuatro apoyos están asentados y que los collares superiores están bloqueados. Despliega primero las bandejas inferiores. No levantes el conjunto por el asa con bandejas abiertas o cargadas.',
    'Bisagras laterales', 'Ancho de espina', 'Ángulo de apertura', 'Preparar la espina y la base',
    'Forma de las bandejas', 'Trapezoidal', 'Patrón de apertura lateral', 'Alternada izquierda/derecha', 'Todas a la izquierda', 'Todas a la derecha', 'Por parejas',
    'Placas de identificación', 'Patas antideslizantes', 'Travesaños del bastidor', 'Holgura vertical', 'Tapas protectoras', 'Pasadores de tapa', 'Retenes de tapa', 'Pasadores de tapa', 'Retenes de tapa', 'Cierres frontales', 'Brazos estabilizadores', 'Brazos estabilizadores', 'Bastidor abierto tipo escalera', 'Placa frontal extraíble', 'Pata antideslizante TPU',
    'Apoya los dos montantes verticales sobre la base y comprueba que los travesaños quedan unidos. El bastidor es abierto: no debe llevar una placa trasera maciza. Verifica los cuatro anclajes y los soportes de las pistas.',
    'Montar la bandeja lateral {floor}',
    'Presenta la bandeja en su nivel, coloca el cilindro articulado dentro de los apoyos de la espina e introduce el pasador vertical. Comprueba el giro sin rozamiento.',
    'Colocar la palanca superior',
    'Instala la palanca superior en su eje. Verifica que gira libremente y que no roza con las bandejas durante el despliegue.',
    'Primero devuelve la palanca superior a su posición inicial antes de plegar las bandejas.',
    'Primero devuelve la palanca superior a su posición inicial antes de desplegar o cerrar las bandejas.',
    'Holgura axial de bisagras', 'Tapas protectoras', 'Pasadores de tapa', 'Retenes de tapa', 'Pasadores de tapa', 'Retenes de tapa', 'Cierres frontales', 'Brazos estabilizadores', 'Montar la tapa articulada {floor}', 'Presenta los dos nudillos fijos del cajón a ambos lados del nudillo central de la tapa. Alinea los tres taladros, introduce el pasador horizontal y coloca el anillo elástico de retención. Cierra la tapa y comprueba que el cierre frontal entra en su alojamiento; para abrir, presiona la pestaña frontal hacia fuera y levanta la tapa. La bisagra permanece unida a la bandeja durante el giro.',
    'Ancho del asa de transporte',
    'Altura del asa de transporte',
    'Grosor del asa de transporte',
    'Diámetro del eje del asa',
    'Holgura del eje del asa',
    'Acordeón: presenta cada bandeja en el nivel indicado; alterna las bisagras izquierda y derecha, introduce el pasador vertical y coloca el retén transversal inferior.',
  ];
  for (const key of required) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = translations.match(new RegExp(`['"]${escaped}['"]\\s*:\\s*\\[([^\\]]+)\\]`));
    assert.ok(match, `missing translation key: ${key}`);
    const values = [...match[1].matchAll(/['"](?:\\.|[^'"])*['"]/g)];
    assert.equal(values.length, 7, `${key} must have 7 translated values`);
  }
});

test('Public MoldLab Core API exports the independent Acordeón builder and field definitions', () => {
  assert.match(coreIndex, /ACCORDION_FIELDS/);
  assert.match(coreIndex, /buildFoldableAccordionAssembly/);
  assert.match(coreIndex, /resolveFoldableAccordionDimensions/);
  assert.match(coreBuilder, /accordion-spine-base/);
  assert.match(coreBuilder, /accordion-carry-handle/);
  assert.match(coreBuilder, /followerCount: stop\.followers\.length/);
});
