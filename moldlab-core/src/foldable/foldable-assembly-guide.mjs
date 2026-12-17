/**
 * Native assembly instructions for MoldLab Foldable architectures.
 * The guide is derived from the exact manufacturable parts returned by the
 * geometry builder. It never invents component IDs or changes fabrication data.
 */
export const FOLDABLE_ASSEMBLY_GUIDE_SCHEMA = 'moldlab.foldable-assembly-guide';
export const FOLDABLE_ASSEMBLY_GUIDE_VERSION = 1;

function normalisePart(part) {
  if (!part || typeof part.id !== 'string' || !part.id || typeof part.name !== 'string') return null;
  return Object.freeze({
    id: part.id,
    name: part.name,
    group: String(part.group || 'other'),
    metadata: part.metadata && typeof part.metadata === 'object' ? part.metadata : Object.freeze({}),
  });
}

/** Build ordered assembly steps from the actual parts in a generated assembly. */
export function buildFoldableAssemblyGuide(assembly) {
  if (!Array.isArray(assembly?.parts) || !assembly?.options || !assembly?.dimensions) {
    throw new TypeError('Se necesita un conjunto plegable MoldLab generado.');
  }
  const parts = assembly.parts.map(normalisePart);
  if (parts.some((part) => !part)) throw new TypeError('El conjunto contiene una pieza sin identificador o nombre.');
  const ids = parts.map((part) => part.id);
  if (new Set(ids).size !== ids.length) throw new Error('El conjunto contiene identificadores de pieza duplicados.');

  const used = new Set();
  const steps = [];
  const addStep = (id, title, description, selector, floor = null) => {
    const selected = parts.filter((part) => !used.has(part.id) && selector(part));
    if (!selected.length) return;
    for (const part of selected) used.add(part.id);
    steps.push(Object.freeze({
      id, title, description, floor,
      partIds: Object.freeze(selected.map((part) => part.id)),
      parts: Object.freeze(selected),
      quantity: selected.length,
    }));
  };
  const model = assembly.model || assembly.options.model || 'apilado';
  const floorCount = Math.max(1, Math.min(24, Number(assembly.options.floors) || Number(assembly.dimensions.floorCount) || 1));

  if (model === 'apilado') {
    addStep('base', 'Preparar la base', 'Coloca la base integral sobre una superficie plana. Los seis alojamientos inferiores, el pedestal y el tubo fijo forman una sola pieza fabricable.', (part) => part.id === 'base');
    addStep('central-rod', 'Introducir la varilla central', 'Introduce la varilla por el eje central y asienta su cabeza con cara en D en el alojamiento de la base. Comprueba que el taladro transversal queda orientado hacia el cierre superior.', (part) => part.id === 'central-rod');
    for (let floor = 1; floor <= floorCount; floor += 1) {
      addStep(`tube-stage-${floor}`, 'Montar el tubo y la corona del piso {floor}', 'Desliza el tubo telescópico {floor} sobre la etapa inferior. Presenta la corona hexagonal en su asiento y alinea los soportes de bisagra antes de continuar.', (part) => part.id === `tube-${floor}` || part.id === `crown-${floor}`, floor);
      addStep(`tube-pins-${floor}`, 'Colocar los pasadores de bayoneta {floor}', 'Introduce el par de pasadores opuestos en los alojamientos de esta unión. Comprueba que recorren las ranuras en L sin forzar y que alcanzan sus topes.', (part) => part.id.startsWith(`tube-lock-pin-${floor}-`), floor);
      addStep(`hinge-anchors-${floor}`, 'Fijar los soportes de bisagra del piso {floor}', 'Coloca los soportes sobre las posiciones previstas de la corona. Alinea sus taladros de modo que cada eje de bisagra quede libre.', (part) => part.id.startsWith(`hinge-anchor-${floor}-`), floor);
      addStep(`drawers-${floor}`, 'Montar los cajones del piso {floor}', 'Presenta cada cajón entre las hojas de su soporte con la disposición hoja–anclaje–hoja. Introduce el pasador por el eje y coloca la arandela retenedora. Comprueba el giro individual.', (part) => part.id.startsWith(`petal-${floor}-`) || part.id.startsWith(`hinge-${floor}-`) || part.id.startsWith(`hinge-retainer-${floor}-`), floor);
    }
    addStep('lid-and-handle', 'Montar la tapa y el asa', 'Asienta la tapa sobre la última etapa telescópica, alinea los orificios y coloca sus pasadores laterales. Monta el asa con sus pasadores de bisagra y, al final, encaja el cierre desmontable.', (part) => part.id === 'lid' || part.id === 'handle' || part.id === 'lid-closure-cap' || part.id.startsWith('lid-tube-pin-') || part.id.startsWith('handle-pivot-pin-'));
  } else if (model === 'compacto') {
    addStep('base', 'Preparar la base', 'Apoya la base cuadrada con su tubo fijo integrado. Comprueba que la entrada de la primera ranura de bayoneta está accesible.', (part) => part.id === 'compact-base-fixed-tube');
    const tubeCount = Math.max(1, Math.min(24, Number(assembly.dimensions.tubeStages?.length) - 1 || floorCount));
    for (let floor = 1; floor <= tubeCount; floor += 1) {
      addStep(`tube-${floor}`, 'Insertar el tubo telescópico {floor}', 'Introduce el tubo dentro de la etapa anterior manteniendo alineados los pies hexagonales y la holgura de deslizamiento.', (part) => part.id === `compact-tube-${floor}`, floor);
      addStep(`pins-${floor}`, 'Instalar los pasadores de bloqueo {floor}', 'Coloca los dos pasadores opuestos y comprueba su recorrido por las ranuras en L y el asiento final.', (part) => part.id.startsWith(`compact-lock-pin-${floor}-`), floor);
    }
    addStep('top-knob', 'Montar la perilla superior', 'Encaja la perilla sobre el último tubo y pasa el pasador transversal por los taladros alineados.', (part) => part.id === 'compact-knob' || part.id === 'compact-knob-pin');
  } else if (model === 'acordeon') {
    addStep('accordion-spine', 'Montar el bastidor abierto y la base estabilizadora', 'Apoya los dos montantes verticales sobre la base y comprueba que los travesaños quedan unidos. El bastidor es abierto: no debe llevar una placa trasera maciza. Verifica los cuatro anclajes y los soportes de las pistas.', (part) => part.id === 'accordion-spine-base');
    if (assembly.summary?.stabilizerMode === 'outriggers') {
      addStep('accordion-stabilizers', 'Instalar y bloquear los cuatro brazos estabilizadores', 'Antes de abrir las bandejas, coloca los cuatro brazos en diagonal bajo la base. Introduce el resalte ancho de cada brazo en el asiento inferior, pasa el vástago por el taladro y coloca el collar partido en el contrataladro de la cara superior. El hombro inferior impide que el brazo atraviese la base y el collar evita que el vástago se salga. Instala las cuatro patas TPU en los extremos y comprueba que los cuatro discos apoyan sobre la misma superficie.', (part) => part.group === 'accordion-stabilizer' || part.group === 'accordion-stabilizer-lock' || part.group === 'accordion-stabilizer-foot');
    } else {
      addStep('accordion-feet', 'Colocar las cuatro patas antideslizantes', 'Inserta las patas TPU desde la cara inferior de la base. El vástago debe entrar en cada anclaje y el disco debe quedar plano; no fuerces un encaje que cierre el agujero.', (part) => part.group === 'accordion-foot');
    }
    addStep('accordion-handle-supports', 'Montar los soportes del asa de transporte', 'Alinea la espiga rectangular inferior de cada soporte con su mortaja en el travesaño y asiéntala sin forzar. Comprueba que la base del soporte apoya plana y que los taladros transversales quedan alineados antes de introducir el eje.', (part) => part.id === 'accordion-handle-support-left' || part.id === 'accordion-handle-support-right');
    const trayCount = Math.max(2, Math.min(6, Number(assembly.dimensions.trayCount) || Number(assembly.options.accordionTrayCount) || 4));
    for (let tray = 1; tray <= trayCount; tray += 1) {
      addStep(`accordion-tray-${tray}`, 'Montar la bandeja articulada {floor}', 'Presenta la bandeja al nivel indicado. Alinea el barril con el montante del lado asignado, introduce el pasador vertical y coloca su retén transversal inferior. Comprueba los dos seguidores cautivos en sus pistas concéntricas. La forma puede ser redondeada o trapezoidal.', (part) => part.id === `accordion-tray-${tray}` || part.id === `accordion-hinge-pin-${tray}` || part.id === `accordion-hinge-retainer-${tray}`, tray);
      addStep(`accordion-label-${tray}`, 'Encajar la placa frontal extraíble {floor}', 'Alinea los dos tetones de la placa con los alojamientos del frente y presiónala hasta que asiente. La placa se puede retirar para identificar o cambiar la bandeja.', (part) => part.id === `accordion-label-${tray}`);
      addStep(`accordion-dividers-${tray}`, 'Instalar los separadores extraíbles de la bandeja {floor}', 'Introduce las lengüetas inferiores en las ranuras del fondo. Para la cuadrícula, encaja primero las piezas con ranura superior y después las piezas con ranura inferior hasta que queden a media altura.', (part) => part.group === 'accordion-divider' && Number(part.metadata?.floor) === tray, tray);
      addStep(`accordion-lid-${tray}`, 'Montar la tapa articulada {floor}', 'Presenta los dos nudillos fijos del cajón a ambos lados del nudillo central de la tapa. Alinea los tres taladros, introduce el pasador horizontal y coloca el anillo elástico de retención. Cierra la tapa y comprueba que el cierre frontal entra en su alojamiento; para abrir, presiona la pestaña frontal hacia fuera y levanta la tapa. La bisagra permanece unida a la bandeja durante el giro.', (part) => part.id === `accordion-lid-${tray}` || part.id === `accordion-lid-hinge-pin-${tray}` || part.id === `accordion-lid-hinge-retainer-${tray}`, tray);
    }
    addStep('accordion-open-safety', 'Comprobar la estabilidad antes de desplegar', 'Coloca el conjunto sobre una superficie plana, confirma que los cuatro apoyos están asentados y que los collares superiores están bloqueados. Despliega primero las bandejas inferiores. No levantes el conjunto por el asa con bandejas abiertas o cargadas.', (part) => false);
    addStep('accordion-carry-handle', 'Instalar el asa abatible y su eje', 'Pasa el eje transversal por ambos soportes y por el buje del asa. Comprueba que el asa gira 90 grados y puede quedar plegada sobre la parte trasera para transportar el organizador.', (part) => part.id === 'accordion-carry-handle' || part.id === 'accordion-handle-axle');
  } else if (model === 'antena') {
    addStep('base', 'Preparar la base', 'Apoya la base con el tubo fijo exterior integrado y deja libre el eje telescópico.', (part) => part.id === 'antenna-base-fixed-sleeve');
    const tubeCount = Math.max(1, Math.min(24, Number(assembly.dimensions.tubeStages?.length) - 1 || floorCount));
    for (let floor = 1; floor <= tubeCount; floor += 1) {
      addStep(`tube-${floor}`, 'Insertar el tubo interior {floor}', 'Introduce el tubo interior dentro de la camisa anterior. Comprueba que se desliza sin atascarse y que las ranuras quedan orientadas con sus pasadores.', (part) => part.id === `antenna-tube-${floor}`, floor);
      addStep(`pins-${floor}`, 'Colocar los pasadores de bloqueo {floor}', 'Instala el par de pasadores opuestos y verifica el giro y el asiento de la unión telescópica.', (part) => part.id.startsWith(`antenna-lock-pin-`) && Number(part.metadata?.floor || part.metadata?.joint) === floor, floor);
    }
    addStep('top-knob', 'Montar el cabezal superior', 'Presenta la perilla sobre el tubo más estrecho, alinea los taladros y coloca el pasador transversal.', (part) => part.id === 'antenna-knob' || part.id === 'antenna-knob-pin');
  }

  // Any future native component must still be visible in the guide. It is not
  // silently omitted just because its ID has not yet been assigned a named step.
  addStep('other-components', 'Colocar los componentes restantes', 'Consulta los nombres de las piezas de este paso y preséntalas en sus alojamientos correspondientes. Si una unión no coincide, detén el montaje y revisa la versión del proyecto.', () => true);

  const covered = steps.flatMap((step) => step.partIds);
  if (covered.length !== parts.length || new Set(covered).size !== parts.length) {
    throw new Error('La guía de montaje no cubre exactamente todas las piezas fabricables.');
  }
  return Object.freeze({
    schema: FOLDABLE_ASSEMBLY_GUIDE_SCHEMA,
    schemaVersion: FOLDABLE_ASSEMBLY_GUIDE_VERSION,
    model,
    name: String(assembly.options.name || 'Diseño plegable'),
    steps: Object.freeze(steps),
    partCount: parts.length,
  });
}

function meshBounds(part) {
  if (part.bounds?.min?.length === 3 && part.bounds?.max?.length === 3) return part.bounds;
  const vertices = part.mesh?.vert;
  if (!vertices?.length) return null;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let index = 0; index < vertices.length; index += 3) {
    for (let axis = 0; axis < 3; axis += 1) {
      const value = Number(vertices[index + axis]);
      if (!Number.isFinite(value)) continue;
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  if (![...min, ...max].every(Number.isFinite)) return null;
  return { min, max };
}

/**
 * Return display-only translations for a fully exploded assembly. These are
 * viewer transforms only and must never be passed to STL/3MF fabrication.
 */
export function createFoldableExplodedTransforms(assembly, { gapFactor = 0.18 } = {}) {
  if (!Array.isArray(assembly?.parts) || !assembly?.options) {
    throw new TypeError('Se necesita un conjunto plegable MoldLab generado.');
  }
  const boxes = assembly.parts.map((part) => ({ part, bounds: meshBounds(part) })).filter((item) => item.bounds);
  if (!boxes.length) throw new Error('El conjunto no contiene límites geométricos para crear el despiece.');
  const min = [0, 1, 2].map((axis) => Math.min(...boxes.map((item) => item.bounds.min[axis])));
  const max = [0, 1, 2].map((axis) => Math.max(...boxes.map((item) => item.bounds.max[axis])));
  const centre = min.map((value, axis) => (value + max[axis]) / 2);
  const diagonal = Math.hypot(...max.map((value, axis) => value - min[axis]));
  const gap = Math.max(8, diagonal * Math.max(0.06, Math.min(0.35, Number(gapFactor) || 0.18)));
  const transforms = Object.create(null);
  const radialFrom = (point, fallbackAngle = 0) => {
    let x = point[0] - centre[0], y = point[1] - centre[1];
    let length = Math.hypot(x, y);
    if (length < 1e-5) { x = Math.cos(fallbackAngle); y = Math.sin(fallbackAngle); length = 1; }
    return [x / length, y / length];
  };
  for (const { part, bounds } of boxes) {
    const meta = part.metadata || {};
    const group = String(part.group || 'other');
    const floor = Math.max(1, Number(meta.floor) || Number(meta.upperStage) || Number(meta.joint) || 1);
    const point = [0, 1, 2].map((axis) => (bounds.min[axis] + bounds.max[axis]) / 2);
    let translation = [0, 0, 0];
    if (group === 'base' && !part.id.startsWith('accordion-handle-support-')) continue;
    if (group === 'accordion-tray') {
      const side = meta.hingeSide === 'left' ? -1 : 1;
      const level = Math.max(1, Number(meta.floor) || 1);
      translation = [side * gap * 1.05, gap * 0.18, gap * (0.25 + level * 0.18)];
    } else if (group === 'accordion-divider') {
      const axis = part.metadata?.axis === 'x' ? -1 : 1;
      translation = [axis * gap * 0.22, gap * 0.12, gap * 0.58];
    } else if (group === 'accordion-label') {
      translation = [0, gap * 0.24, gap * 0.3];
    } else if (group === 'accordion-lid') {
      translation = [0, gap * 0.18, gap * 0.62];
    } else if (group === 'accordion-foot') {
      const position = meta.positionMm || [point[0], point[1], 0];
      translation = [Math.sign(position[0]) * gap * 0.18, Math.sign(position[1]) * gap * 0.18, -gap * 0.35];
    } else if (group === 'hinge' && String(part.id).startsWith('accordion-hinge-pin-')) {
      translation = [gap * 0.16, -gap * 0.16, gap * 0.12];
    } else if (part.id.startsWith('accordion-handle-support-')) {
      translation = [part.id.endsWith('left') ? -gap * 0.5 : gap * 0.5, -gap * 0.18, gap * 0.25];
    } else if (part.id === 'accordion-carry-handle') {
      translation = [0, -gap * 0.2, gap * 1.0];
    } else if (part.id === 'accordion-handle-axle') {
      translation = [0, -gap * 0.15, gap * 0.72];
    } else if (group === 'central-rod' || part.id === 'central-rod') {
      translation = [0, 0, gap * 1.45];
    } else if (group === 'tube') {
      translation = [0, 0, gap * (0.55 + floor * 0.65)];
    } else if (group === 'crown') {
      translation = [0, 0, gap * (1.05 + floor * 0.65)];
    } else if (group === 'petal' || group === 'hinge-anchor' || group === 'hinge' || group === 'hinge-retainer') {
      const angle = Number.isFinite(Number(meta.drawerCentreAngleDeg))
        ? Number(meta.drawerCentreAngleDeg) * Math.PI / 180
        : Math.atan2(point[1] - centre[1], point[0] - centre[0]);
      const [rx, ry] = radialFrom(point, angle);
      const multiplier = group === 'petal' ? 1.35 : group === 'hinge-anchor' ? 0.72 : group === 'hinge' ? 1.75 : 2.05;
      translation = [rx * gap * multiplier, ry * gap * multiplier, group === 'hinge-retainer' ? gap * 0.22 : 0];
    } else if (group === 'tube-lock-pin' || group === 'knob-pin') {
      const [rx, ry] = radialFrom(point, Math.atan2(point[1], point[0]));
      translation = [rx * gap * 1.35, ry * gap * 1.35, gap * 0.12];
    } else if (group === 'lid' || part.id === 'lid') {
      translation = [0, 0, gap * 2.2];
    } else if (group === 'lid-retainer') {
      const [rx, ry] = radialFrom(point, Math.atan2(point[1], point[0]));
      translation = [rx * gap * 1.55, ry * gap * 1.55, gap * 2.4];
    } else if (group === 'knob') {
      translation = [0, 0, gap * 2.2];
    } else {
      const [rx, ry] = radialFrom(point, 0);
      translation = [rx * gap, ry * gap, gap * 0.35];
    }
    transforms[part.id] = { pivot: [0, 0, 0], translation };
  }
  return Object.freeze(transforms);
}


/**
 * Return a progressive assembly pose: components from completed/current steps
 * are placed at their real assembled coordinates, while future components
 * remain exploded for the next operation. This is a viewer-only transform.
 */
export function createFoldableAssemblyStepTransforms(assembly, guide, stepIndex, options = {}) {
  if (!Array.isArray(guide?.steps) || !Array.isArray(assembly?.parts)) {
    throw new TypeError('Se necesita la guía de montaje y el conjunto plegable.');
  }
  const expectedIds = new Set(assembly.parts.map((part) => part.id));
  const guideIds = guide.steps.flatMap((step) => step.partIds || []);
  if (guideIds.length !== expectedIds.size || new Set(guideIds).size !== expectedIds.size
    || guideIds.some((id) => !expectedIds.has(id))) {
    throw new Error('La guía no corresponde exactamente a las piezas del conjunto.');
  }
  const index = Math.max(0, Math.min(guide.steps.length - 1, Math.trunc(Number(stepIndex) || 0)));
  const assembledIds = new Set(guide.steps.slice(0, index + 1).flatMap((step) => step.partIds));
  const exploded = createFoldableExplodedTransforms(assembly, options);
  const transforms = Object.create(null);
  for (const [partId, transform] of Object.entries(exploded)) {
    if (!assembledIds.has(partId)) transforms[partId] = transform;
  }
  return Object.freeze(transforms);
}
