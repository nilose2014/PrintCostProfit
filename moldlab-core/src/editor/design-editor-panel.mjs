/** Safe DOM rendering for the 2D editor's property panel. */
import { PALETA_DISENO2D, MAX_PRINCIPIANTE_DISENO2D } from './design-editor-shared.mjs?build=2.1.0';

// Input limits for the PCP design editor. Each tuple is [minimum, initial,
// hard maximum, increment]; records are kept separate from DOM construction.
const DESIGN_FIELD_LIMITS = Object.freeze([
  ['ancho', 1, 200, 1000, 0.5], ['alto', 1, 200, 1000, 0.5],
  ['giro', -180, 180, 360, 1], ['radio', 0, 30, 500, 0.5],
  ['puntas', 3, 20, 60, 1], ['interior', 0.1, 0.95, 1, 0.05],
  ['lados', 3, 12, 60, 1], ['espaciado', -5, 20, 100, 0.1],
]);
export const DESIGN_NUMERIC_RANGES = Object.freeze(Object.fromEntries(
  DESIGN_FIELD_LIMITS.map(([field, minimum, initial, maximum, increment]) => [field, [minimum, initial, maximum, increment]]),
));

const byId = (id) => document.getElementById(id);

function orderedColours(elements) {
  const colours = [];
  for (const element of elements) if (!colours.includes(element.color)) colours.push(element.color);
  return colours;
}

function renderColourPicker(editor, selected) {
  const palette = byId('tf-d2-paleta');
  palette.replaceChildren();
  if (!selected) return;
  const colours = [...new Set([...PALETA_DISENO2D, ...editor.elementos.map((item) => item.color)])];
  for (const colour of colours) {
    const button = document.createElement('button');
    button.type = 'button';
    button.style.background = colour;
    button.title = colour;
    button.setAttribute('aria-label', `Color ${colour}`);
    button.setAttribute('aria-pressed', String(colour.toLowerCase() === selected.color.toLowerCase()));
    button.addEventListener('click', () => editor.ponerColor(colour));
    palette.append(button);
  }
  const custom = document.createElement('input');
  custom.type = 'color';
  custom.value = /^#[0-9a-f]{6}$/i.test(selected.color) ? selected.color : '#808080';
  custom.title = 'Otro color';
  custom.addEventListener('change', () => editor.ponerColor(custom.value.toLowerCase()));
  palette.append(custom);
}

const TEXT_FIELD_KEYS = Object.freeze(['alto', 'espaciado', 'ancho', 'giro']);
const TEXT_FIELD_LABELS = Object.freeze([
  'Alto letras (mm)', 'Entre letras (mm)', 'Ancho (mm)', 'Giro (°)',
]);
const TEXT_FIELD_HELP = Object.freeze([
  'Alto de la mayúscula',
  'Espacio de más entre letras (puede ser negativo)',
  'Vacío = el natural; con un número, el texto se estira a lo ancho',
  'Giro en grados',
]);
const BASE_SHAPE_FIELDS = Object.freeze([
  ['ancho', 'Ancho (mm)'], ['alto', 'Alto (mm)'], ['giro', 'Giro (°)'],
]);
const CONDITIONAL_SHAPE_FIELDS = Object.freeze({
  cuadrado: [['radio', 'Esquinas (mm)', 'Radio de las esquinas redondeadas']],
  estrella: [['puntas', 'Puntas'], ['interior', 'Interior (0–1)', 'Qué tan gordas son las puntas']],
  hexagono: [['lados', 'Lados']],
  trapecio: [['interior', 'Ancho superior (0–1)']],
  engranaje: [['puntas', 'Dientes'], ['interior', 'Altura de diente (0–1)']],
});

function makeFieldDescriptors(keys, labels, help = []) {
  return keys.map((key, index) => [key, labels[index], help[index]].filter((value, part) => part < 2 || value));
}

export function getDesignNumericFields(element) {
  if (!element) return [];
  if (element.tipo === 'texto') return makeFieldDescriptors(TEXT_FIELD_KEYS, TEXT_FIELD_LABELS, TEXT_FIELD_HELP);
  return [
    ...BASE_SHAPE_FIELDS.map((field) => [...field]),
    ...(CONDITIONAL_SHAPE_FIELDS[element.forma] || []).map((field) => [...field]),
  ];
}

function makeNumericField(editor, field) {
  const [key, label, help] = field;
  const wrapper = document.createElement('label');
  wrapper.className = 'tf-num';
  wrapper.dataset.k = key;
  if (help) wrapper.title = help;
  const match = /^(.*?)\s*\(([^)]*)\)$/.exec(label);
  const name = match ? match[1] : label;
  const unit = match && /mm|°/.test(match[2]) ? match[2] : '';
  const caption = document.createElement('span');
  caption.textContent = match && !unit ? label : name;
  const unitNode = document.createElement('small');
  unitNode.textContent = unit;
  const input = document.createElement('input');
  input.type = 'text';
  input.inputMode = 'decimal';
  input.dataset.k = key;
  input.setAttribute('aria-label', name);
  const [min, bubbleMax, max, step] = DESIGN_NUMERIC_RANGES[key] || [0, 100, 1000, 0.5];
  Object.assign(input.dataset, { min: String(min), tope: String(bubbleMax), max: String(max), paso: String(step) });
  input.addEventListener('focus', () => editor._foto());
  input.addEventListener('input', () => {
    const selected = editor.elegido();
    if (!selected) return;
    const value = Number.parseFloat(input.value.replace(',', '.'));
    if (key === 'ancho' && selected.tipo === 'texto' && !(value > 0)) delete selected.ancho;
    else if (Number.isFinite(value)) {
      const lower = key === 'interior' ? 0.1 : key === 'puntas' || key === 'lados' ? 3 : key === 'giro' || key === 'espaciado' ? -Infinity : 0;
      selected[key] = key === 'giro' || key === 'espaciado' ? value : Math.max(lower, value);
    }
    editor.cambiado = true;
    editor.pintar();
  });
  input.addEventListener('change', () => editor._cambio());
  wrapper.append(caption, input, unitNode);
  editor.ponerDeslizador(input);
  return wrapper;
}

export function renderDesignNumericFields(editor, rebuild = false) {
  const selected = editor.elegido();
  const container = byId('tf-d2-nums');
  if (!selected) { container.replaceChildren(); return; }
  const fields = getDesignNumericFields(selected);
  const needsRebuild = rebuild || container.childElementCount !== fields.length
    || [...container.children].some((node, index) => node.dataset.k !== fields[index][0]);
  if (needsRebuild) {
    container.replaceChildren(...fields.map((field) => makeNumericField(editor, field)));
  }
  for (const input of container.querySelectorAll('input[data-k]')) {
    if (document.activeElement !== input) input.value = String(selected[input.dataset.k] ?? '').replace('.', ',');
  }
}

export function renderDesignPanel(editor) {
  if (!editor.lienzo) return;
  const selected = editor.selectedIndices.length === 1 ? editor.elegido() : null;
  byId('tf-d2-vacio').hidden = editor.elementos.length > 0;
  byId('tf-d2-elegido').hidden = !selected;
  const textInput = byId('tf-d2-texto');
  textInput.hidden = selected?.tipo !== 'texto';
  if (selected?.tipo === 'texto' && document.activeElement !== textInput) textInput.value = selected.texto;

  renderColourPicker(editor, selected);
  renderDesignNumericFields(editor, true);

  const colours = orderedColours(editor.elementos);
  const list = byId('tf-d2-colores');
  list.replaceChildren();
  if (!colours.length) {
    const empty = document.createElement('span');
    empty.textContent = '—';
    list.append(empty);
  } else {
    colours.forEach((colour, index) => {
      const row = document.createElement('span');
      const swatch = document.createElement('i');
      swatch.style.background = colour;
      row.append(swatch, document.createTextNode(`Color ${index + 1}`));
      list.append(row);
    });
  }
  const warning = byId('tf-d2-aviso');
  const simpleMode = !!editor.t.facil?.activo;
  warning.hidden = colours.length <= MAX_PRINCIPIANTE_DISENO2D;
  warning.textContent = simpleMode
    ? editor.translate('tf.d2.colours.limit', { max: MAX_PRINCIPIANTE_DISENO2D, n: colours.length })
    : editor.translate('tf.d2.colours.complete', { n: colours.length });
  byId('tf-d2-siguiente').disabled = !editor.elementos.length
    || (simpleMode && colours.length > MAX_PRINCIPIANTE_DISENO2D);
  editor._botones();
}
