/**
 * PCP / MoldLab Core — declarative renderer for palette list controls.
 *
 * The DOM is assembled from small render descriptions and one materializer.
 * The controller supplies translations and event callbacks; this module owns
 * accessibility, safe text insertion, colour previews and list structure.
 */
let groupSequence = 0;

const HEX_COLOUR = /^#[\da-f]{3}(?:[\da-f]{3})?(?:[\da-f]{2})?$/i;
const HEX_INPUT = /^#[\da-f]{6}$/i;

function colourValue(value) {
  return typeof value === 'string' && HEX_COLOUR.test(value) ? value : 'transparent';
}

function descriptor(tag, options = {}) {
  return { tag, ...options };
}

function plainText(value) {
  return { textNode: true, value: String(value ?? '') };
}

function materialize(specification) {
  if (specification == null || specification === false) return null;
  if (Array.isArray(specification)) return specification.map(materialize).filter(Boolean);
  if (specification.textNode) return document.createTextNode(specification.value);
  if (typeof specification !== 'object' || !specification.tag) return specification;

  const element = document.createElement(specification.tag);
  if (specification.className) element.className = specification.className;
  if (specification.text !== undefined) element.textContent = String(specification.text);

  for (const [name, value] of Object.entries(specification.attributes ?? {})) {
    if (value !== undefined && value !== null) element.setAttribute(name, String(value));
  }
  for (const [name, value] of Object.entries(specification.properties ?? {})) {
    if (value !== undefined) element[name] = value;
  }
  Object.assign(element.style, specification.style ?? {});

  for (const [eventName, listener] of Object.entries(specification.events ?? {})) {
    if (typeof listener === 'function') element.addEventListener(eventName, listener);
  }
  for (const child of materialize(specification.children ?? [])) element.append(child);
  return element;
}

function validNodes(values) {
  return Array.isArray(values) ? values.filter(Boolean) : [];
}

function switchDescription(name, active, onChange, translate) {
  return descriptor('button', {
    className: 'tf-interruptor',
    attributes: {
      type: 'button',
      role: 'switch',
      'aria-checked': Boolean(active),
      'aria-label': translate(active ? 'tf.l.va-en-pieza' : 'tf.l.apagado', { nombre: name }),
    },
    properties: {
      title: translate(active ? 'tf.l.encendido-ayuda' : 'tf.l.apagado-ayuda'),
    },
    events: { click: () => onChange?.(!Boolean(active)) },
  });
}

function swatchDescription({ colour, name, editable, help, translate }) {
  if (typeof editable === 'function') {
    return descriptor('input', {
      className: 'tf-muestra tf-muestra-chica',
      attributes: {
        type: 'color',
        'aria-label': translate('tf.l.cambiar-color', { nombre: name }),
      },
      properties: {
        value: HEX_INPUT.test(colour ?? '') ? colour : '#000000',
        title: help || translate('tf.l.elige-color'),
      },
      events: { change: (event) => editable(event?.currentTarget?.value ?? event?.target?.value) },
    });
  }

  return descriptor('span', {
    className: 'tf-muestra tf-muestra-chica',
    attributes: { 'aria-hidden': 'true' },
    properties: { title: help || '' },
    style: { backgroundColor: colourValue(colour) },
  });
}

function nameDescription(name, info = '') {
  return descriptor('div', {
    className: 'tf-renglon-nombre',
    children: [
      descriptor('b', { text: name }),
      info ? descriptor('small', { text: info }) : null,
    ],
  });
}

function actionDescription(name, openMenu, translate) {
  if (typeof openMenu !== 'function') return null;
  return descriptor('button', {
    className: 'btn solo tf-mas-color',
    attributes: {
      type: 'button',
      'aria-label': translate('tf.l.mas-acciones', { nombre: name }),
      'aria-haspopup': 'true',
    },
    properties: { textContent: '⋯', title: translate('tf.l.mas-ayuda') },
    events: {
      click: (event) => {
        event?.stopPropagation?.();
        openMenu(event?.currentTarget ?? event?.target);
      },
    },
  });
}

function groupSwatchDescription(tones, translate) {
  const validTones = tones.map(colourValue).filter((value) => value !== 'transparent');
  const background = validTones.length > 1
    ? `linear-gradient(135deg, ${validTones.map((tone, index) => {
      const start = Math.round((100 * index) / validTones.length);
      const end = Math.round((100 * (index + 1)) / validTones.length);
      return `${tone} ${start}% ${end}%`;
    }).join(', ')})`
    : colourValue(validTones[0]);

  return descriptor('span', {
    className: 'tf-muestra tf-muestra-chica',
    attributes: { 'aria-hidden': 'true' },
    properties: { title: translate('tf.l.grupo-ayuda') },
    style: { background },
  });
}

export function createPaletteListUI(translate = (key) => key) {
  const t = (key, values) => translate(key, values);

  function botonInterruptor(nombre, activo, alCambiar) {
    return materialize(switchDescription(nombre, activo, alCambiar, t));
  }

  function renglon(options = {}) {
    const color = options.color;
    const nombre = options.nombre;
    const info = options.info ?? '';
    const activo = options.activo ?? true;
    const interruptor = options.interruptor ?? null;
    const editarColor = options.editarColor ?? null;
    const campos = options.campos ?? [];
    const menu = options.menu ?? null;
    const clase = options.clase ?? '';
    const ayudaMuestra = options.ayudaMuestra ?? '';
    const className = ['tf-renglon', activo ? '' : 'apagado', clase].filter(Boolean).join(' ');
    const content = [
      interruptor ? switchDescription(nombre, activo, interruptor, t) : null,
      swatchDescription({ colour: color, name: nombre, editable: activo ? editarColor : null, help: ayudaMuestra, translate: t }),
      nameDescription(nombre, info),
      ...validNodes(campos),
      actionDescription(nombre, menu, t),
    ];
    return materialize(descriptor('li', { className, children: content }));
  }

  function renglonGrupo({
    nombre,
    tonos = [],
    zonas = [],
    campos = [],
    abierto = false,
    alAlternar,
  } = {}) {
    const groupId = `tf-palette-group-${++groupSequence}`;
    const regionList = Array.isArray(zonas) ? zonas : [];
    const samples = Array.isArray(tonos) ? tonos.filter((tone) => typeof tone === 'string') : [];
    const countLabel = regionList.length === 1
      ? t('tf.l.grupo-1')
      : t('tf.l.grupo-n', { n: regionList.length });

    const toggle = descriptor('button', {
      className: 'tf-desplegar',
      attributes: {
        type: 'button',
        'aria-expanded': Boolean(abierto),
        'aria-label': t(abierto ? 'tf.l.plegar' : 'tf.l.desplegar', { nombre }),
        'aria-controls': groupId,
      },
      properties: { textContent: abierto ? '▾' : '▸', disabled: typeof alAlternar !== 'function' },
      events: typeof alAlternar === 'function'
        ? { click: () => alAlternar(!Boolean(abierto)) }
        : {},
    });

    const zoneItems = abierto ? regionList.map((zone) => descriptor('li', {
      children: [
        descriptor('span', {
          className: 'tf-punto',
          attributes: { 'aria-hidden': 'true' },
          style: { backgroundColor: colourValue(zone?.color) },
        }),
        plainText(zone?.nombre),
      ],
    })) : [];

    const zonesList = descriptor('ul', {
      className: 'tf-renglon-zonas',
      properties: { id: groupId, hidden: !abierto },
      children: zoneItems,
    });

    return materialize(descriptor('li', {
      className: 'tf-renglon tf-renglon-grupo',
      children: [
        toggle,
        groupSwatchDescription(samples, t),
        descriptor('div', {
          className: 'tf-renglon-nombre',
          children: [descriptor('b', { text: nombre }), descriptor('small', { text: countLabel })],
        }),
        ...validNodes(campos),
        zonesList,
      ],
    }));
  }

  return Object.freeze({ renglon, botonInterruptor, renglonGrupo });
}
