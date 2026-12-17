import { cross3, dot3, normalize3, subtract3 } from '../moldlab-core/src/geometry/vector3.mjs?build=2.1.0';
import { ThermoformWebGLViewer } from './thermoform-webgl-viewer.mjs?build=2.1.0';
export const MOLD_STUDIO_WORKSPACE_PHRASES = [
  'Estudio de moldes', 'Diseño y fabricación de moldes con MoldLab Core.', 'Abrir Estudio de moldes', 'Editor de moldes', 'PARÁMETROS', 'Forma básica', 'Volver al espacio',
  'Diseño de caja o molde', 'Elegir diseño predefinido…', 'Caja de silicona compacta', 'Caja de silicona mediana', 'Caja de silicona grande', 'Bandeja de bombones 2 × 3', 'Cubitera 3 × 4', 'Caja organizadora para resina', 'Molde para jabón', 'Molde para velas 2 × 2', 'Organizador de miniaturas 4 × 4', 'Caja para tornillería 5 × 6', 'Bandeja de joyería 3 × 3', 'Molde de caramelos 3 × 5', 'Molde de mini magdalenas 3 × 4', 'Molde de jabón doble', 'Caja electrónica con tapa', 'Caja ancha para colada de silicona', 'Crear molde desde una imagen', 'Elegir imagen para crear un molde', 'La imagen se analizará en Termoformado para generar el relieve y las matrices del molde. Podrás ajustar alturas, paredes y base antes de exportar.', 'Selecciona una imagen válida.', 'No se pudo abrir la imagen en Termoformado.', 'Imagen enviada al flujo de Termoformado.',
  'Nombre del trabajo', 'Tipo de proyecto', 'Molde rígido', 'Bandeja compartimentada', 'Caja para molde de silicona',
  'Geometría de origen', 'Bloque rectangular', 'Cilindro', 'Cono truncado', 'Importar STL', 'Seleccionar archivo STL',
  'Dimensiones de origen', 'Ancho de origen (mm)', 'Fondo de origen (mm)', 'Altura de origen (mm)', 'Escala superior',
  'Dimensiones exteriores', 'Ancho (mm)', 'Fondo (mm)', 'Altura (mm)', 'Espesor de pared (mm)', 'Espesor de base (mm)',
  'Holgura de tapa (mm)', 'Espesor de tapa (mm)', 'Divisiones longitudinales', 'Divisiones transversales', 'Incluir tapa',
  'Parámetros de matriz rígida', 'Diámetro de ventilación (mm)', 'Diámetro de canal de vacío (mm)', 'Separación de canales (mm)',
  'Diámetro del puerto de vacío (mm)', 'Ángulo mínimo de salida (°)', 'Accesorios', 'Sin accesorios', 'Soportes de tornillo',
  'Bisagra paramétrica', 'Pasadores de posicionamiento', 'Diámetro de soporte (mm)', 'Altura de soporte (mm)', 'Diámetro de tornillo (mm)',
  'Longitud de bisagra (mm)', 'Diámetro de pasador (mm)', 'Generar geometría', 'Regenerar proyecto', 'Vista 3D',
  'Selecciona la pieza', 'Todas las piezas', 'Cuerpo', 'Tapa', 'Matriz macho', 'Matriz hembra', 'Accesorios',
  'Arrastra para girar · rueda para acercar', 'Resumen geométrico', 'Piezas', 'Triángulos', 'Volumen total', 'Avisos de geometría',
  'No hay geometría generada.', 'Genera un proyecto para mostrar su geometría.', 'No se ha podido generar el proyecto.',
  'Proyecto generado correctamente.', 'Selecciona un archivo STL válido.', 'El archivo STL supera el límite de 40 MB.',
  'El STL se ha cargado. Genera para validar la malla.', 'Archivo STL cargado', 'Guardar trabajo', 'Actualizar trabajos',
  'Mis trabajos de Estudio de moldes', 'Todavía no hay trabajos de moldes guardados.', 'Cargar trabajo', 'Trabajo guardado en SQLite.',
  'No se ha podido guardar el trabajo.', 'No se han podido consultar los trabajos guardados.', 'El trabajo guardado no es compatible.',
  'No se ha podido cargar el trabajo.', 'Exportar proyecto 3MF', 'Exportar kit STL ZIP', 'Exportación preparada.',
  'No se ha podido exportar.', 'Primero genera la geometría.', 'Las piezas se generan como sólidos independientes para inspección y laminado.',
  'El análisis de desmoldeo es geométrico y no sustituye una prueba física.',
  'En caja de silicona, la tapa es una pieza independiente.', 'Los soportes y bisagras se exportan como componentes separados.',
  'La importación STL requiere una malla cerrada, orientada y con volumen positivo.', 'Cargando trabajos…', 'Procesando geometría con Manifold…',
  'No se pudo completar la operación.', 'Eliminar selección de archivo', 'Trabajo', 'Última modificación', 'Sin perfil de máquina asociado.',
  'MoldLab Core · Geometría generada en el worker independiente.', 'El formato 3MF incluye una pieza por componente y su color base.',
  'El kit STL incluye un archivo por cada componente y el resumen JSON.', 'Corte del molde por dirección vertical Z.', 'Dirección de salida recomendada', 'Sin archivo STL importado.', 'No se pudo completar la operación.', 'Sin avisos de geometría.',
  'Sin archivo STL importado.', 'Dirección de salida recomendada', 'No se pudo completar la operación.', 'Sin avisos de geometría.', 'Dirección de salida recomendada', 'El proyecto no contiene piezas válidas para exportar.',
  'La holgura se aproxima escalando la malla de origen; no es un offset superficial exacto.',
  'La posición de las ventilaciones se calcula a partir del contorno y es una aproximación geométrica.',
  'Se han generado cuatro orificios de montaje en las dos mitades del molde.',
  'Las ramificaciones de ventilación y los canales usan recorridos 2D; no se simula el equilibrio del flujo.',
  'No se simulan el caudal de vacío, el sellado, el estirado de la lámina ni la resistencia estructural.',
  'Varias direcciones de desmoldeo tienen puntuaciones similares; compara las orientaciones manualmente.',
  'La dirección mejor clasificada todavía contiene muchas caras por debajo del ángulo de salida configurado.',
  'La clasificación de desmoldeo usa normales de la malla y no sustituye el análisis de secciones ni la validación física.',
  'Las dimensiones del recipiente no dejan una cavidad interior utilizable.',
  'El STL debe ser una malla cerrada, orientada de forma coherente y manifold.',
  'El STL no es un sólido cerrado y orientado de forma coherente. Repara la malla antes de usarla en Estudio de moldes.',
  'El archivo STL está incompleto o es demasiado pequeño.',
  'El archivo STL no contiene una malla de triángulos válida.',
  'Los parámetros han cambiado. Regenera la geometría antes de guardar o exportar.',
  'El parámetro {name} debe estar entre {min} y {max}{unit}.',
  'El parámetro {name} debe ser un número entero entre {min} y {max}.',
  'La pared no permite una entrada trasera con holgura suficiente para la tapa deslizante. Aumenta el espesor de pared o reduce la holgura de tapa.',
  'El accesorio seleccionado no es compatible.',
  'El tipo de proyecto seleccionado no es compatible.',
  'El puente SQLite de MoldLab no está disponible.', 'La solicitud al almacén SQLite ha agotado el tiempo de espera.',
  'El worker geométrico de MoldLab Core ha dejado de responder.', 'El almacén SQLite ha rechazado la operación.', 'Estudio de moldes cerrado.',
  'ancho de origen', 'fondo de origen', 'altura de origen', 'escala superior', 'espesor de pared', 'espesor de base', 'holgura', 'holgura de tapa', 'espesor de tapa',
  'diámetro de ventilación', 'diámetro de canal', 'separación de canales', 'diámetro del puerto de vacío', 'ángulo mínimo de salida', 'diámetro de soporte', 'altura de soporte',
  'diámetro de tornillo', 'longitud de bisagra', 'diámetro de bisagra', 'diámetro de pasador', 'altura de pasador', 'ancho', 'fondo', 'altura', 'divisiones X', 'divisiones Y',
  'La geometría básica del bloque no es válida.', 'No se pudo fusionar la geometría de los componentes.', 'No se pudo calcular el vaciado de la geometría.', 'El proyecto contiene una o varias piezas geométricas no válidas.',
  'Ajustar vista', 'Laminador de destino', 'Snapmaker Orca', 'Bambu Studio', 'OrcaSlicer', 'Máquina de impresión', 'Proceso de impresión', 'Selecciona una máquina', 'Selecciona un proceso', 'Selecciona un filamento', 'Filamento del canal {channel}', 'Aplicar perfiles seleccionados', 'Selecciona un proceso y un perfil de filamento para cada canal.', 'Selecciona los perfiles reales guardados en el laminador. No se crearán perfiles ni colores ficticios.', 'Leer perfiles reales', 'Leyendo perfiles del laminador…', 'Perfiles reales cargados. Se asignarán los filamentos por proximidad de color.', 'No se pudieron leer los perfiles del laminador.', 'Exportar 3MF con filamentos asignados', 'Lee los perfiles del laminador para asignar cada componente al filamento de color más parecido.', 'El proyecto se colocará en la cama con las piezas separadas y cada componente asignado a un filamento real.', 'El puente de escritorio PCP no está disponible para leer los perfiles del laminador.', 'La lectura de perfiles del laminador ha superado los 48 segundos.', 'Los perfiles de máquina, proceso o filamentos están incompletos.', 'El proyecto necesita más perfiles de filamento', 'El proyecto supera los ocho canales de filamento admitidos.', 'No se pudo resolver una asignación única de colores a filamentos.', 'Genera la geometría para identificar el proyecto.', 'Genera la geometría para habilitar las descargas.', 'Proyecto listo: puedes descargar el 3MF o el kit STL.', 'Has cambiado parámetros. Pulsa Regenerar proyecto antes de descargar.', 'Generando geometría…', 'La exportación no ha devuelto un archivo válido.', 'Biblioteca de modelos', 'Vista previa del modelo guardado', 'Actualizado', 'Abrir modelo',
  'Cierre de tapa', 'Encaje perimetral', 'Pestañas a presión', 'Tornillos', 'Bisagra integrada', 'Tapa deslizante',
  'Diámetro de tornillo de tapa (mm)', 'Incluye cuatro alojamientos reforzados en el cuerpo y pasos de tornillo avellanados en la tapa.',
  'La bisagra integra los nudillos en el cuerpo y la tapa; el pasador se imprime por separado. La tapa deslizante queda guiada por dos carriles laterales con holgura de montaje.',
  'Caja de baterías con pestañas', 'Caja compacta atornillada', 'Estuche de herramientas deslizante', 'Joyero con bisagra',
  'Organizador modular con cierre', 'Carcasa electrónica atornillada', 'Pastillero semanal con tapa', 'Bandeja de boquillas con tapa',
  // PCP 2.0.689 — versión y recursos sincronizados.
  "Proyecto y plantilla", "Datos generales y diseños predefinidos", "Importa una imagen y prepara el relieve", "Define la geometría y las medidas de origen", "Ajusta tamaño, paredes, base y cierre", "Configura ventilación y parámetros de matriz", "Añade tornillos, bisagras y pasadores", "Exportar y asignar filamentos", "Prepara los archivos y perfiles de impresión",

  'Altura de pasador (mm)', 'Diámetro de bisagra (mm)', 'VISTA 3D',
];

export const MOLD_STUDIO_PARAMETRIC_PROFILES = Object.freeze({
  'silicone-compact': Object.freeze({ label: 'Caja de silicona compacta', kind: 'silicone-box', widthMm: 100, depthMm: 80, heightMm: 24, wallMm: 3, baseMm: 3, clearanceMm: 0.3, lidThicknessMm: 3, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'silicone-medium': Object.freeze({ label: 'Caja de silicona mediana', kind: 'silicone-box', widthMm: 140, depthMm: 100, heightMm: 30, wallMm: 3.2, baseMm: 3.2, clearanceMm: 0.35, lidThicknessMm: 3.2, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'silicone-large': Object.freeze({ label: 'Caja de silicona grande', kind: 'silicone-box', widthMm: 180, depthMm: 140, heightMm: 40, wallMm: 4, baseMm: 4, clearanceMm: 0.4, lidThicknessMm: 4, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'chocolate-tray': Object.freeze({ label: 'Bandeja de bombones 2 × 3', kind: 'tray', widthMm: 120, depthMm: 90, heightMm: 25, wallMm: 2.4, baseMm: 2.4, clearanceMm: 0.3, lidThicknessMm: 2.4, includeLid: false, dividersX: 1, dividersY: 2, accessory: 'none' }),
  'ice-tray': Object.freeze({ label: 'Cubitera 3 × 4', kind: 'tray', widthMm: 140, depthMm: 100, heightMm: 28, wallMm: 2.4, baseMm: 2.4, clearanceMm: 0.3, lidThicknessMm: 2.4, includeLid: false, dividersX: 2, dividersY: 3, accessory: 'none' }),
  'resin-organizer': Object.freeze({ label: 'Caja organizadora para resina', kind: 'tray', widthMm: 120, depthMm: 120, heightMm: 30, wallMm: 3, baseMm: 3, clearanceMm: 0.35, lidThicknessMm: 3, includeLid: true, dividersX: 3, dividersY: 3, accessory: 'none' }),
  'soap-mould': Object.freeze({ label: 'Molde para jabón', kind: 'silicone-box', widthMm: 110, depthMm: 80, heightMm: 35, wallMm: 3, baseMm: 3, clearanceMm: 0.3, lidThicknessMm: 3, includeLid: false, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'candle-tray': Object.freeze({ label: 'Molde para velas 2 × 2', kind: 'tray', widthMm: 110, depthMm: 110, heightMm: 35, wallMm: 3, baseMm: 3, clearanceMm: 0.35, lidThicknessMm: 3, includeLid: false, dividersX: 1, dividersY: 1, accessory: 'none' }),
  'miniature-organizer': Object.freeze({ label: 'Organizador de miniaturas 4 × 4', kind: 'tray', widthMm: 140, depthMm: 140, heightMm: 24, wallMm: 2.4, baseMm: 2.4, clearanceMm: 0.25, lidThicknessMm: 2.4, includeLid: false, dividersX: 3, dividersY: 3, accessory: 'none' }),
  'hardware-sorter': Object.freeze({ label: 'Caja para tornillería 5 × 6', kind: 'tray', widthMm: 180, depthMm: 120, heightMm: 42, wallMm: 3, baseMm: 3, clearanceMm: 0.3, lidThicknessMm: 3, includeLid: true, dividersX: 4, dividersY: 5, accessory: 'none' }),
  'jewelry-tray': Object.freeze({ label: 'Bandeja de joyería 3 × 3', kind: 'tray', widthMm: 150, depthMm: 150, heightMm: 22, wallMm: 2.8, baseMm: 2.4, clearanceMm: 0.25, lidThicknessMm: 2.4, includeLid: false, dividersX: 2, dividersY: 2, accessory: 'none' }),
  'candy-tray': Object.freeze({ label: 'Molde de caramelos 3 × 5', kind: 'tray', widthMm: 160, depthMm: 90, heightMm: 22, wallMm: 2.2, baseMm: 2.4, clearanceMm: 0.25, lidThicknessMm: 2.4, includeLid: false, dividersX: 2, dividersY: 4, accessory: 'none' }),
  'muffin-tray': Object.freeze({ label: 'Molde de mini magdalenas 3 × 4', kind: 'tray', widthMm: 140, depthMm: 110, heightMm: 30, wallMm: 2.4, baseMm: 2.4, clearanceMm: 0.3, lidThicknessMm: 2.4, includeLid: false, dividersX: 2, dividersY: 3, accessory: 'none' }),
  'two-part-soap': Object.freeze({ label: 'Molde de jabón doble', kind: 'silicone-box', widthMm: 150, depthMm: 80, heightMm: 40, wallMm: 4, baseMm: 4, clearanceMm: 0.4, lidThicknessMm: 4, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'electronics-case': Object.freeze({ label: 'Caja electrónica con tapa', kind: 'silicone-box', widthMm: 160, depthMm: 110, heightMm: 45, wallMm: 3, baseMm: 2.8, clearanceMm: 0.35, lidThicknessMm: 2.8, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'silicone-casting-wide': Object.freeze({ label: 'Caja ancha para colada de silicona', kind: 'silicone-box', widthMm: 220, depthMm: 130, heightMm: 50, wallMm: 4, baseMm: 4, clearanceMm: 0.4, lidThicknessMm: 4, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none' }),
  'battery-snap-case': Object.freeze({ label: 'Caja de baterías con pestañas', kind: 'silicone-box', widthMm: 118, depthMm: 70, heightMm: 28, wallMm: 2.8, baseMm: 2.8, clearanceMm: 0.28, lidThicknessMm: 2.6, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none', closureStyle: 'snap-fit' }),
  'compact-screw-case': Object.freeze({ label: 'Caja compacta atornillada', kind: 'silicone-box', widthMm: 100, depthMm: 65, heightMm: 30, wallMm: 3.2, baseMm: 3, clearanceMm: 0.35, lidThicknessMm: 3, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none', closureStyle: 'screws', closureScrewDiameterMm: 3 }),
  'tool-sliding-case': Object.freeze({ label: 'Estuche de herramientas deslizante', kind: 'silicone-box', widthMm: 180, depthMm: 90, heightMm: 38, wallMm: 3, baseMm: 3, clearanceMm: 0.35, lidThicknessMm: 2.8, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none', closureStyle: 'sliding' }),
  'jewelry-hinged-box': Object.freeze({ label: 'Joyero con bisagra', kind: 'silicone-box', widthMm: 140, depthMm: 100, heightMm: 32, wallMm: 3, baseMm: 3, clearanceMm: 0.32, lidThicknessMm: 3, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none', closureStyle: 'hinged', hingeLengthMm: 42, hingeDiameterMm: 7, hingePinDiameterMm: 2.5 }),
  'modular-snap-organizer': Object.freeze({ label: 'Organizador modular con cierre', kind: 'tray', widthMm: 160, depthMm: 120, heightMm: 32, wallMm: 3, baseMm: 3, clearanceMm: 0.32, lidThicknessMm: 2.8, includeLid: true, dividersX: 3, dividersY: 2, accessory: 'none', closureStyle: 'snap-fit' }),
  'camera-electronics-case': Object.freeze({ label: 'Carcasa electrónica atornillada', kind: 'silicone-box', widthMm: 150, depthMm: 95, heightMm: 42, wallMm: 3.5, baseMm: 3.2, clearanceMm: 0.35, lidThicknessMm: 3, includeLid: true, dividersX: 0, dividersY: 0, accessory: 'none', closureStyle: 'screws', closureScrewDiameterMm: 3.5 }),
  'pill-organizer-weekly': Object.freeze({ label: 'Pastillero semanal con tapa', kind: 'tray', widthMm: 170, depthMm: 90, heightMm: 22, wallMm: 2.5, baseMm: 2.4, clearanceMm: 0.28, lidThicknessMm: 2.2, includeLid: true, dividersX: 6, dividersY: 0, accessory: 'none', closureStyle: 'friction' }),
  'nozzle-storage-tray': Object.freeze({ label: 'Bandeja de boquillas con tapa', kind: 'tray', widthMm: 140, depthMm: 110, heightMm: 26, wallMm: 2.6, baseMm: 2.4, clearanceMm: 0.3, lidThicknessMm: 2.4, includeLid: true, dividersX: 4, dividersY: 2, accessory: 'none', closureStyle: 'sliding' }),
});

export function getMoldStudioProfile(id) {
  const profile = MOLD_STUDIO_PARAMETRIC_PROFILES[id];
  return profile ? { ...profile } : null;
}

const $ = (id, root = document) => root.getElementById(id);
const MAX_STL_BYTES = 40 * 1024 * 1024;
let requestSequence = 0;
function makeId() { return `moldstudio-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`; }
function safeName(value) { return String(value || 'moldlab-mould').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'moldlab-mould'; }
function base64FromBytes(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) binary += String.fromCharCode(...bytes.subarray(offset, Math.min(bytes.length, offset + chunk)));
  return btoa(binary);
}
function bytesFromBase64(value) {
  const binary = atob(value || '');
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function renderSavedWorkThumbnailFromGeometry(saved, translate) {
  const worker = new Worker(new URL('../moldlab-core/src/advanced/mold-studio-workspace.worker.mjs?build=2.1.0', import.meta.url), { type: 'module' });
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;left:-10000px;top:0;width:420px;height:250px;';
  document.body.append(canvas);
  let viewer = null;
  try {
    const settings = structuredClone(saved?.settings || {});
    const payload = { settings };
    const transfer = [];
    if (saved?.sourceBytesBase64) {
      const bytes = bytesFromBase64(saved.sourceBytesBase64);
      payload.sourceBytes = bytes.buffer;
      transfer.push(bytes.buffer);
    }
    const result = await new Promise((resolve, reject) => {
      const requestId = 1;
      const timer = setTimeout(() => { worker.terminate(); reject(new Error('Thumbnail generation timed out.')); }, 90000);
      const onMessage = (event) => {
        if (event.data?.requestId !== requestId) return;
        clearTimeout(timer); worker.removeEventListener('message', onMessage);
        if (event.data.ok) resolve(event.data.result);
        else reject(new Error(event.data.error || 'Thumbnail generation failed.'));
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage({ requestId, action: 'generate', payload }, transfer);
    });
    viewer = new MoldStudioViewer(canvas, document.createElement('p'), translate);
    viewer.setParts(result.previewParts || []);
    return viewer.captureThumbnail('image/webp', 0.78);
  } finally {
    viewer?.resize?.disconnect();
    canvas.remove();
    worker.terminate();
  }
}

function makeSavedWorkThumbnail(work = {}) {
  const settings = work.settings || work;
  const kind = settings.kind || work.kind || 'rigid-mould';
  const width = Math.max(20, Number(work.widthMm ?? settings.widthMm ?? settings.sourceWidthMm ?? 64) || 64);
  const depth = Math.max(20, Number(work.depthMm ?? settings.depthMm ?? settings.sourceDepthMm ?? 64) || 64);
  const height = Math.max(5, Number(work.heightMm ?? settings.heightMm ?? settings.sourceHeightMm ?? 20) || 20);
  const title = kind === 'tray' ? 'BANDEJA' : kind === 'silicone-box' ? 'CAJA' : 'MOLDE RÍGIDO';
  const shape = kind === 'rigid-mould'
    ? `<g transform="translate(0 6)"><path d="M38 104 126 58 214 104 126 151Z" fill="#A96F66"/><path d="M38 104v48l88 48v-49Z" fill="#85534D"/><path d="M126 151v49l88-48v-48Z" fill="#9A625A"/><path d="M74 105 126 78 178 105 126 133Z" fill="#293A38"/><path d="M74 105v20l52 28v-20Z" fill="#5C8075"/><path d="M126 133v20l52-28v-20Z" fill="#71998B"/><path d="M38 104 126 58 214 104" fill="none" stroke="#E3B0A6" stroke-width="2"/><g fill="#D9E7DF"><circle cx="55" cy="110" r="4"/><circle cx="197" cy="110" r="4"/><circle cx="126" cy="65" r="4"/><circle cx="126" cy="185" r="4"/></g></g><g transform="translate(210 20) scale(.72)"><path d="M38 104 126 58 214 104 126 151Z" fill="#71998B"/><path d="M38 104v48l88 48v-49Z" fill="#52796B"/><path d="M126 151v49l88-48v-48Z" fill="#628A7B"/><path d="M74 105 126 78 178 105 126 133Z" fill="#A96F66"/><g fill="#71998B"><circle cx="55" cy="105" r="8"/><circle cx="197" cy="105" r="8"/><circle cx="126" cy="65" r="8"/><circle cx="126" cy="185" r="8"/></g></g>`
    : `<g><path d="M45 95 130 50 215 95 130 140Z" fill="#C6A36B"/><path d="M45 95v63l85 47v-65Z" fill="#668878"/><path d="M130 140v65l85-47V95Z" fill="#789B8B"/><path d="M70 100 130 68 190 100 130 132Z" fill="#D8BD8D"/><path d="M70 100v35l60 34v-37Z" fill="#8EAA9C"/><path d="M130 132v37l60-34v-35Z" fill="#9AB7A8"/>${Array.from({length:Math.min(4, Number(settings.dividersX)||1)},(_,i)=>`<path d="M${92+i*18} ${88-i*9}v43" stroke="#56796C" stroke-width="3"/>`).join('') }</g>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="420" height="250" viewBox="0 0 420 250"><rect width="420" height="250" rx="16" fill="#EEF3F8"/><text x="20" y="27" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#397D80">MOLDLAB · ${title}</text>${shape}<text x="20" y="230" font-family="Arial,sans-serif" font-size="12" fill="#526477">${width.toFixed(1)} × ${depth.toFixed(1)} × ${height.toFixed(1)} mm</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Return stable face visibility and lighting from the actual 3D surface normal. */
export function moldStudioPartPreviewOffset(part, hasRigidMouldPair, pairOffsetMm, options = {}) {
  if (hasRigidMouldPair) {
    if (part?.id === 'male-former') return [-pairOffsetMm, 0, 0];
    if (part?.id === 'female-vacuum-cavity') return [pairOffsetMm, 0, 0];
  }
  if (options.explodeContainerLid && part?.id === 'container-lid') {
    const mechanicallyConnected = options.mechanicallyConnectedLid === true
      || part?.closureStyle === 'hinged' || part?.closureStyle === 'sliding'
      || /tapa\s+(?:deslizante|abatible)/i.test(String(part?.name || ''));
    if (!mechanicallyConnected) return [Math.max(0, Number(options.containerOffsetMm) || 0), 0, 0];
  }
  return [0, 0, 0];
}

export function moldStudioFitScale(projectedWidth, projectedHeight, canvasWidth, canvasHeight, zoom = 1) {
  return Math.min(canvasWidth * 0.78 / Math.max(1, projectedWidth), canvasHeight * 0.76 / Math.max(1, projectedHeight)) * zoom;
}

export function moldStudioExportReady(project, projectDirty, previewParts) {
  return Boolean(project && !projectDirty && Array.isArray(previewParts) && previewParts.length > 0);
}

export function moldStudioCameraDirection(yaw, pitch) {
  return normalize3([Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), -Math.sin(pitch)]);
}

export function moldStudioFaceLighting(a, b, c, cameraDirection, lightDirection = [0.35, -0.45, 0.82]) {
  const ab = subtract3(b, a);
  const ac = subtract3(c, a);
  const normal = normalize3(cross3(ab, ac));
  if (normal.every((value) => Math.abs(value) < 1e-12)) return null;
  const facing = dot3(normal, cameraDirection);
  if (facing <= 1e-8) return null;
  const light = normalize3(lightDirection);
  const illumination = dot3(normal, light);
  return { normal, facing, intensity: Math.max(0.28, Math.min(1, 0.52 + Math.max(0, illumination) * 0.48)) };
}

/**
 * Mold Studio renderer backed by the shared offline WebGL2 viewer.
 * Depth testing is performed by the GPU, so intersecting/overlapping solids
 * cannot be painted in the wrong order as in the former 2D painter renderer.
 */
class MoldStudioViewer {
  constructor(canvas, caption, translate) {
    this.canvas = canvas;
    this.caption = caption;
    this.translate = translate;
    this.parts = [];
    this.objects = [];
    this.renderer = new ThermoformWebGLViewer(canvas, caption, translate, { preserveDrawingBuffer: true });
  }

  setParts(parts) {
    this.parts = Array.isArray(parts) ? parts : [];
    const hasRigidMouldPair = this.parts.some((part) => part.id === 'male-former')
      && this.parts.some((part) => part.id === 'female-vacuum-cavity');
    const hasContainerPair = this.parts.some((part) => part.id === 'container-body')
      && this.parts.some((part) => part.id === 'container-lid');
    let sourceMinX = Infinity, sourceMaxX = -Infinity;
    let bodyMinX = Infinity, bodyMaxX = -Infinity;
    for (const part of this.parts) {
      const vertices = part.mesh?.vertices || [];
      for (let index = 0; index < vertices.length; index += 3) {
        sourceMinX = Math.min(sourceMinX, vertices[index]);
        sourceMaxX = Math.max(sourceMaxX, vertices[index]);
        if (part.id === 'container-body') {
          bodyMinX = Math.min(bodyMinX, vertices[index]);
          bodyMaxX = Math.max(bodyMaxX, vertices[index]);
        }
      }
    }
    const sourceWidth = Number.isFinite(sourceMaxX - sourceMinX) ? sourceMaxX - sourceMinX : 0;
    const pairOffsetMm = hasRigidMouldPair ? sourceWidth * 0.58 : 0;
    const containerOffsetMm = hasContainerPair && Number.isFinite(bodyMaxX - bodyMinX)
      ? (bodyMaxX - bodyMinX) + Math.max(8, (bodyMaxX - bodyMinX) * 0.08)
      : 0;
    const lidPart = this.parts.find((part) => part.id === 'container-lid');
    const mechanicallyConnectedLid = /tapa\s+(?:deslizante|abatible)/i.test(String(lidPart?.name || ''));
    this.objects = this.parts.map((part) => {
      const offset = moldStudioPartPreviewOffset(part, hasRigidMouldPair, pairOffsetMm, {
        explodeContainerLid: hasContainerPair,
        mechanicallyConnectedLid,
        containerOffsetMm,
      });
      const source = part.mesh?.vertices || new Float32Array();
      const vertices = new Float32Array(source.length);
      for (let index = 0; index < source.length; index += 3) {
        vertices[index] = source[index] + offset[0];
        vertices[index + 1] = source[index + 1] + offset[1];
        vertices[index + 2] = source[index + 2] + offset[2];
      }
      const mesh = {
        vert: vertices,
        tri: part.mesh?.triangles || new Uint32Array(),
        norm: part.mesh?.normals || undefined,
      };
      return { partId: part.id, color: part.color || '#8da5ba', mesh };
    });
    this.renderer.setObjects(this.objects, this.caption?.textContent || this.translate('Arrastra para girar · rueda para acercar'));
  }

  fit() {
    this.renderer.yaw = this.renderer.targetYaw = -0.72;
    this.renderer.pitch = this.renderer.targetPitch = 0.78;
    this.renderer.setObjects(this.objects, this.caption?.textContent || this.translate('Arrastra para girar · rueda para acercar'));
  }

  draw() { this.renderer.requestDraw(false); }
  captureThumbnail(type = 'image/webp', quality = 0.78) {
    this.renderer.draw();
    return this.canvas.toDataURL(type, quality);
  }
  dispose() { this.renderer.dispose(); }
}

export function createMoldStudioWorkspace({ translate = (value) => value, showView = () => {}, onBack = () => {}, onCreateMouldFromImage = async () => false } = {}) {
  const root = document;
  const pendingDb = new Map();
  let worker = null, project = null, previewParts = [], currentWorkId = null, sourceBytes = null, sourceName = '';
  const pendingWorker = new Map();
  let busy = false, projectDirty = false, slicerProfile = null;
  const pendingProfiles = new Map();
  const status = (message, kind = 'info') => { const node = $('mold-studio-status', root); if (!node) return; node.textContent = translate(message); node.dataset.kind = kind; };
  const viewer = new MoldStudioViewer($('mold-studio-viewer', root), $('mold-studio-viewer-caption', root), translate);
  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('../moldlab-core/src/advanced/mold-studio-workspace.worker.mjs?build=2.1.0', import.meta.url), { type: 'module' });
    const failPending = () => {
      const error = new Error(translate('El worker geométrico de MoldLab Core ha dejado de responder.'));
      for (const entry of pendingWorker.values()) {
        clearTimeout(entry.timer);
        entry.worker.removeEventListener('message', entry.handler);
        entry.reject(error);
      }
      pendingWorker.clear();
      status(error.message, 'error');
      if (worker) { try { worker.terminate(); } catch { /* best effort */ } worker = null; }
    };
    worker.addEventListener('error', failPending);
    worker.addEventListener('messageerror', failPending);
    return worker;
  }
  function workerRequest(action, payload = {}, transfer = []) {
    const current = ensureWorker(), id = ++requestSequence;
    return new Promise((resolve, reject) => {
      const handler = (event) => {
        if (event.data?.requestId !== id) return;
        const entry = pendingWorker.get(id);
        if (!entry) return;
        clearTimeout(entry.timer); pendingWorker.delete(id);
        current.removeEventListener('message', handler);
        if (event.data.ok) resolve(event.data.result);
        else reject(new Error(event.data.error || translate('El worker geométrico de MoldLab Core ha dejado de responder.')));
      };
      const timer = setTimeout(() => {
        pendingWorker.delete(id); current.removeEventListener('message', handler);
        try { current.terminate(); } catch { /* best effort */ }
        if (worker === current) worker = null;
        reject(new Error(translate('El worker geométrico de MoldLab Core ha dejado de responder.')));
      }, 120000);
      pendingWorker.set(id, { worker: current, handler, reject, timer });
      current.addEventListener('message', handler);
      try { current.postMessage({ requestId: id, action, payload }, transfer); }
      catch (error) { clearTimeout(timer); pendingWorker.delete(id); current.removeEventListener('message', handler); reject(error); }
    });
  }
  function requestDb(action, payload = {}) {
    if (!window.parent || window.parent === window) return Promise.reject(new Error(translate('El puente SQLite de MoldLab no está disponible.')));
    const requestId = `mold-studio-${Date.now().toString(36)}-${++requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pendingDb.delete(requestId); reject(new Error(translate('La solicitud al almacén SQLite ha agotado el tiempo de espera.'))); }, 15000);
      pendingDb.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'pcp-moldlab-db-request', requestId, action, payload }, '*');
    });
  }
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.type !== 'pcp-moldlab-db-response') return;
    const entry = pendingDb.get(event.data.requestId); if (!entry) return;
    clearTimeout(entry.timer); pendingDb.delete(event.data.requestId);
    if (event.data.ok) entry.resolve(event.data.result); else entry.reject(new Error(event.data.error || translate('El almacén SQLite ha rechazado la operación.')));
  });
  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || event.data?.type !== 'pcp-mold-studio-bed-profile') return;
    const entry = pendingProfiles.get(event.data.requestId); if (!entry) return;
    clearTimeout(entry.timer); pendingProfiles.delete(event.data.requestId);
    entry.resolve(event.data.profile || null);
  });
  function requestSlicerProfile(targetSlicer, selectionOverrides = null) {
    if (!window.parent || window.parent === window) return Promise.reject(new Error(translate('El puente de escritorio PCP no está disponible para leer los perfiles del laminador.')));
    const requestId = `mold-studio-profile-${Date.now().toString(36)}-${++requestSequence}`;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { pendingProfiles.delete(requestId); reject(new Error(translate('La lectura de perfiles del laminador ha superado los 48 segundos.'))); }, 48000);
      pendingProfiles.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'pcp-mold-studio-request-bed-profile', requestId, targetSlicer, selectionOverrides }, '*');
    });
  }
  const readNumber = (id, fallback) => { const value = Number($(id, root)?.value); return Number.isFinite(value) ? value : fallback; };
  function applyProfile(profileId) {
    const profile = getMoldStudioProfile(profileId);
    if (!profile) return false;
    $('mold-studio-kind', root).value = profile.kind;
    const fields = {
      'mold-studio-width': profile.widthMm, 'mold-studio-depth': profile.depthMm, 'mold-studio-height': profile.heightMm,
      'mold-studio-wall': profile.wallMm, 'mold-studio-base': profile.baseMm, 'mold-studio-clearance': profile.clearanceMm,
      'mold-studio-lid-thickness': profile.lidThicknessMm, 'mold-studio-dividers-x': profile.dividersX, 'mold-studio-dividers-y': profile.dividersY,
      'mold-studio-accessory': profile.accessory, 'mold-studio-closure-style': profile.closureStyle || 'friction',
      'mold-studio-closure-screw-diameter': profile.closureScrewDiameterMm || 3.2, 'mold-studio-hinge-length': profile.hingeLengthMm || 28,
      'mold-studio-hinge-diameter': profile.hingeDiameterMm || 8, 'mold-studio-hinge-pin-diameter': profile.hingePinDiameterMm || 3,
    };
    for (const [id, value] of Object.entries(fields)) if ($(id, root)) $(id, root).value = String(value);
    $('mold-studio-include-lid', root).checked = profile.includeLid;
    $('mold-studio-name', root).value = profile.label;
    showConditionalFields();
    markDirty();
    status(`${translate(profile.label)} · ${profile.widthMm} × ${profile.depthMm} × ${profile.heightMm} mm`, 'success');
    return true;
  }
  const readSettings = () => {
    const kind = $('mold-studio-kind', root).value;
    return ({
    name: $('mold-studio-name', root).value.trim() || translate('Estudio de moldes'),
    kind,
    sourceShape: $('mold-studio-source-shape', root).value,
    sourceWidthMm: readNumber('mold-studio-source-width', 40), sourceDepthMm: readNumber('mold-studio-source-depth', 40), sourceHeightMm: readNumber('mold-studio-source-height', 20), sourceTopScale: readNumber('mold-studio-source-top-scale', 0.82),
    widthMm: readNumber('mold-studio-width', 100), depthMm: readNumber('mold-studio-depth', 80), heightMm: readNumber('mold-studio-height', 30),
    wallMm: readNumber(kind === 'rigid-mould' ? 'mold-studio-rigid-wall' : 'mold-studio-wall', kind === 'rigid-mould' ? 12 : 2.4), baseMm: readNumber(kind === 'rigid-mould' ? 'mold-studio-rigid-base' : 'mold-studio-base', kind === 'rigid-mould' ? 8 : 2.4), clearanceMm: readNumber(kind === 'rigid-mould' ? 'mold-studio-rigid-clearance' : 'mold-studio-clearance', 0.3), lidThicknessMm: readNumber('mold-studio-lid-thickness', 2.4),
    dividersX: readNumber('mold-studio-dividers-x', 0), dividersY: readNumber('mold-studio-dividers-y', 0), includeLid: $('mold-studio-include-lid', root).checked,
    closureStyle: $('mold-studio-closure-style', root)?.value || 'friction', closureScrewDiameterMm: readNumber('mold-studio-closure-screw-diameter', 3.2),
    ventDiameterMm: readNumber('mold-studio-vent-diameter', 1.2), channelDiameterMm: readNumber('mold-studio-channel-diameter', 2.5), channelSpacingMm: readNumber('mold-studio-channel-spacing', 22), portDiameterMm: readNumber('mold-studio-port-diameter', 8), minimumDraftDegrees: readNumber('mold-studio-draft', 3),
    accessory: $('mold-studio-accessory', root).value,
    bossDiameterMm: readNumber('mold-studio-boss-diameter', 10), bossHeightMm: readNumber('mold-studio-boss-height', 8), screwDiameterMm: readNumber('mold-studio-screw-diameter', 3.2),
    hingeLengthMm: readNumber('mold-studio-hinge-length', 28), hingeDiameterMm: readNumber('mold-studio-hinge-diameter', 8), hingePinDiameterMm: readNumber('mold-studio-hinge-pin-diameter', 3), pinDiameterMm: readNumber('mold-studio-pin-diameter', 5), pinHeightMm: readNumber('mold-studio-pin-height', 6),
  }); };
  function showConditionalFields() {
    const kind = $('mold-studio-kind', root).value;
    root.querySelectorAll('[data-mold-kind]').forEach((node) => { node.hidden = !node.dataset.moldKind.split(' ').includes(kind); });
    root.querySelectorAll('[data-mold-shape]').forEach((node) => { node.hidden = $('mold-studio-source-shape', root).value !== node.dataset.moldShape; });
    const accessory = $('mold-studio-accessory', root).value;
    const closure = $('mold-studio-closure-style', root)?.value || 'friction';
    root.querySelectorAll('[data-mold-closure]').forEach((node) => { node.hidden = !node.dataset.moldClosure.split(' ').includes(closure); });
    root.querySelectorAll('[data-mold-accessory]').forEach((node) => { node.hidden = !node.dataset.moldAccessory.split(' ').includes(accessory); });
    $('mold-studio-source-file', root).disabled = kind !== 'rigid-mould';
    $('mold-studio-source-file-wrap', root).hidden = kind !== 'rigid-mould';
  }
  function setBusy(value) {
    busy = value;
    const ready = moldStudioExportReady(project, projectDirty, previewParts);
    $('mold-studio-generate', root).disabled = value;
    $('mold-studio-save', root).disabled = value || !ready;
    $('mold-studio-export-3mf', root).disabled = value || !ready;
    $('mold-studio-export-stl', root).disabled = value || !ready;
    nativeExportButton.disabled = value || !ready || !slicerProfile;
    profileButton.disabled = value;
    const exportState = $('mold-studio-export-state', root);
    if (exportState) exportState.textContent = value
      ? translate('Generando geometría…')
      : ready ? translate('Proyecto listo: puedes descargar el 3MF o el kit STL.')
        : project && projectDirty ? translate('Has cambiado parámetros. Pulsa Regenerar proyecto antes de descargar.')
          : translate('Genera la geometría para habilitar las descargas.');
  }
  function displayProject(summary, parts) {
    project = summary; projectDirty = false; previewParts = parts || [];
    viewer.setParts(previewParts);
    const description = $('mold-studio-project-description', root);
    if (description) {
      const kindLabels = { tray: 'Bandeja compartimentada', 'silicone-box': 'Caja para molde de silicona', 'rigid-mould': 'Molde rígido' };
      const dimensions = summary.dimensions || {};
      const width = Number(dimensions.widthMm || summary.settings?.widthMm || 0);
      const depth = Number(dimensions.depthMm || summary.settings?.depthMm || 0);
      const height = Number(dimensions.heightMm || summary.settings?.heightMm || 0);
      const sizeLabel = [width, depth, height].every((value) => value > 0) ? ` · ${width} × ${depth} × ${height} mm` : '';
      description.textContent = `${translate(kindLabels[summary.kind] || 'Estudio de moldes')}${sizeLabel} · ${previewParts.length} ${translate('Piezas').toLowerCase()}`;
    }
    const selector = $('mold-studio-part-select', root); selector.replaceChildren();
    const all = document.createElement('option'); all.value = '__all__'; all.textContent = translate('Todas las piezas'); selector.append(all);
    for (const part of previewParts) { const option = document.createElement('option'); option.value = part.id; option.textContent = part.name; selector.append(option); }
    selector.onchange = () => viewer.setParts(selector.value === '__all__' ? previewParts : previewParts.filter((part) => part.id === selector.value));
    const summaryNode = $('mold-studio-summary', root); summaryNode.replaceChildren();
    for (const [label, value] of [
      [translate('Piezas'), summary.summary?.partCount ?? 0],
      [translate('Triángulos'), Number(summary.summary?.triangles ?? 0).toLocaleString()],
      [translate('Volumen total'), `${Number(summary.summary?.volumeMm3 ?? 0).toFixed(1)} mm³`],
    ]) { const item = document.createElement('div'); item.className = 'mold-studio-stat'; const caption = document.createElement('small'); caption.textContent = label; const strong = document.createElement('strong'); strong.textContent = String(value); item.append(caption, strong); summaryNode.append(item); }
    const warnings = $('mold-studio-warnings', root); warnings.replaceChildren();
    const messages = [...(summary.warnings || [])];
    if (summary.analysis?.pullCandidates?.recommendedPull) messages.unshift(`${translate('Dirección de salida recomendada')}: ${summary.analysis.pullCandidates.recommendedPull.label}`);
    if (!messages.length) messages.push(translate('Sin avisos de geometría.'));
    for (const message of messages) { const li = document.createElement('li'); li.textContent = translate(message); warnings.append(li); }
    setBusy(false);
  }
  function localizeCoreError(error) {
    const raw = String(error?.message || error || '');
    const range = /^(.+?) must be between ([\d.]+) and ([\d.]+)(?: (mm|°))?\.$/.exec(raw);
    if (range) {
      const names = { 'Source width': 'ancho de origen', 'Source depth': 'fondo de origen', 'Source height': 'altura de origen', 'Top scale': 'escala superior', Wall: 'espesor de pared', Base: 'espesor de base', Clearance: 'holgura', 'Lid clearance': 'holgura de tapa', 'Lid thickness': 'espesor de tapa', 'Vent diameter': 'diámetro de ventilación', 'Channel diameter': 'diámetro de canal', 'Channel spacing': 'separación de canales', 'Vacuum port': 'diámetro del puerto de vacío', 'Minimum draft': 'ángulo mínimo de salida', 'Boss diameter': 'diámetro de soporte', 'Boss height': 'altura de soporte', 'Screw diameter': 'diámetro de tornillo', 'Hinge length': 'longitud de bisagra', 'Hinge diameter': 'diámetro de bisagra', 'Pin diameter': 'diámetro de pasador', 'Pin height': 'altura de pasador', 'X dividers': 'divisiones X', 'Y dividers': 'divisiones Y', Width: 'ancho', Depth: 'fondo', Height: 'altura' };
      const template = translate('El parámetro {name} debe estar entre {min} y {max}{unit}.');
      return template.replace('{name}', translate(names[range[1]] || range[1])).replace('{min}', range[2]).replace('{max}', range[3]).replace('{unit}', range[4] ? ` ${range[4]}` : '');
    }
    if (/must be an integer between/.test(raw)) {
      const match = /^(.+?) must be an integer between ([\d.]+) and ([\d.]+)\.$/.exec(raw);
      if (match) { const labels = { 'X dividers': 'divisiones X', 'Y dividers': 'divisiones Y' }; return translate('El parámetro {name} debe ser un número entero entre {min} y {max}.').replace('{name}', translate(labels[match[1]] || match[1])).replace('{min}', match[2]).replace('{max}', match[3]); }
    }
    if (/Unknown Mold Studio accessory/.test(raw)) return translate('El accesorio seleccionado no es compatible.');
    if (/Unknown Mold Studio project kind/.test(raw)) return translate('El tipo de proyecto seleccionado no es compatible.');
    const known = new Set([
      'Container dimensions leave no usable inner cavity.',
      'Box primitive generated invalid geometry.',
      'Boolean union failed in Mold Studio.',
      'Boolean subtraction failed in Mold Studio.',
      'Mold Studio generated one or more invalid parts.',
      'El STL debe ser una malla cerrada, orientada de forma coherente y manifold.',
      'El STL no es un sólido cerrado y orientado de forma coherente. Repara la malla antes de usarla en Estudio de moldes.',
      'El archivo STL está incompleto o es demasiado pequeño.',
      'El archivo STL no contiene una malla de triángulos válida.',
    ]);
    const mapped = {
      'Container dimensions leave no usable inner cavity.': 'Las dimensiones del recipiente no dejan una cavidad interior utilizable.',
      'Box primitive generated invalid geometry.': 'La geometría básica del bloque no es válida.',
      'Boolean union failed in Mold Studio.': 'No se pudo fusionar la geometría de los componentes.',
      'Boolean subtraction failed in Mold Studio.': 'No se pudo calcular el vaciado de la geometría.',
      'Mold Studio generated one or more invalid parts.': 'El proyecto contiene una o varias piezas geométricas no válidas.',
    };
    if (known.has(raw)) return translate(mapped[raw] || raw);
    return raw;
  }
  function markDirty() {
    if (!project || busy) return;
    projectDirty = true;
    setBusy(false);
    status('Los parámetros han cambiado. Regenera la geometría antes de guardar o exportar.', 'warning');
  }
  async function generate() {
    if (busy) return;
    setBusy(true); status('Procesando geometría con Manifold…');
    try {
      const settings = readSettings();
      const payload = { settings };
      const transfer = [];
      if (settings.kind === 'rigid-mould' && sourceBytes) {
        const copy = sourceBytes.slice(); payload.sourceBytes = copy.buffer; transfer.push(copy.buffer);
      }
      const result = await workerRequest('generate', payload, transfer);
      displayProject(result.project, result.previewParts);
      nativeExportButton.disabled = !slicerProfile;
      status('Proyecto generado correctamente.', 'success');
    } catch (error) {
      setBusy(false); status(`${translate('No se ha podido generar el proyecto.')}: ${localizeCoreError(error)}`, 'error');
    }
  }
  async function downloadExport(action, mime) {
    if (!project || projectDirty) { status(projectDirty ? 'Los parámetros han cambiado. Regenera la geometría antes de guardar o exportar.' : 'Primero genera la geometría.', 'warning'); return; }
    try {
      const result = await workerRequest(action);
      if (!result?.bytes || !(result.bytes.byteLength > 0) || !result.filename) throw new Error(translate('La exportación no ha devuelto un archivo válido.'));
      const blob = new Blob([result.bytes], { type: mime });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = result.filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      status('Exportación preparada.', 'success');
    } catch (error) { status(`${translate('No se ha podido exportar.')}: ${localizeCoreError(error)}`, 'error'); }
  }
  function renderSavedWorkCard(work) {
    const card = document.createElement('article'); card.className = 'thermoform-library-card mold-studio-library-card';
    const image = document.createElement('img'); image.className = 'thermoform-library-thumb';
    image.alt = `${work.name || translate('Estudio de moldes')} · ${translate('Vista previa del modelo guardado')}`;
    image.loading = 'lazy'; image.src = work.thumbnailDataUrl || makeSavedWorkThumbnail(work);
    const body = document.createElement('div'); body.className = 'thermoform-library-body';
    const title = document.createElement('strong'); title.className = 'thermoform-library-title'; title.textContent = work.name || translate('Estudio de moldes');
    const kindLabels = { 'rigid-mould': 'Molde rígido', tray: 'Bandeja compartimentada', 'silicone-box': 'Caja para molde de silicona' };
    const kind = document.createElement('small'); kind.className = 'mold-studio-library-kind'; kind.textContent = translate(kindLabels[work.kind] || 'Estudio de moldes');
    const meta = document.createElement('p'); meta.className = 'thermoform-library-meta';
    const dimensions = [work.widthMm, work.depthMm, work.heightMm].every((value) => Number.isFinite(Number(value)) && Number(value) > 0) ? `${Number(work.widthMm).toLocaleString()} × ${Number(work.depthMm).toLocaleString()} × ${Number(work.heightMm).toLocaleString()} mm` : '';
    meta.textContent = [dimensions, `${Number(work.partCount || 0)} ${translate('Piezas')}`].filter(Boolean).join(' · ');
    const updated = document.createElement('small'); updated.className = 'thermoform-library-date';
    const date = work.updatedAt ? new Date(work.updatedAt) : null;
    updated.textContent = date && Number.isFinite(date.getTime()) ? `${translate('Actualizado')}: ${date.toLocaleDateString()}` : '';
    const open = document.createElement('button'); open.type = 'button'; open.className = 'button button-primary'; open.textContent = translate('Abrir modelo');
    open.addEventListener('click', () => loadSaved(work.id));
    body.append(title, kind, meta, updated, open); card.append(image, body); return card;
  }
  async function refreshSaved(targetListId = 'mold-studio-saved-list') {
    try {
      const rows = await requestDb('all', { store: 'lista' });
      const works = (Array.isArray(rows) ? rows : []).map((value) => { try { return JSON.parse(value); } catch { return null; } }).filter((item) => item?.tool === 'estudio-moldes');
      const list = $(targetListId, root); if (!list) return;
      list.replaceChildren();
      if (!works.length) { const empty = document.createElement('p'); empty.textContent = translate('Todavía no hay trabajos de moldes guardados.'); list.append(empty); return; }
      for (const work of works) {
        let saved = null;
        try { const raw = await requestDb('read', { store: 'datos', id: work.id }); saved = raw ? JSON.parse(raw) : null; } catch (_) {}
        const settings = saved?.settings || {};
        let thumbnailDataUrl = work.thumbnailDataUrl || saved?.thumbnailDataUrl || '';
        if (!thumbnailDataUrl && saved?.settings) {
          try { thumbnailDataUrl = await renderSavedWorkThumbnailFromGeometry(saved, translate); } catch { /* use a labelled geometry schematic if the old source cannot be rebuilt */ }
        }
        if (!thumbnailDataUrl) thumbnailDataUrl = makeSavedWorkThumbnail({ ...work, ...settings });
        const cardData = { ...work, kind: work.kind || settings.kind, widthMm: work.widthMm ?? settings.widthMm ?? settings.sourceWidthMm, depthMm: work.depthMm ?? settings.depthMm ?? settings.sourceDepthMm, heightMm: work.heightMm ?? settings.heightMm ?? settings.sourceHeightMm, thumbnailDataUrl };
        if (!work.thumbnailDataUrl || !saved?.thumbnailDataUrl) {
          const upgraded = { ...cardData, thumbnailDataUrl };
          const upgradedProject = saved ? { ...saved, thumbnailDataUrl, metadata: { ...(saved.metadata || {}), ...upgraded } } : null;
          const ops = [{ store: 'lista', id: work.id, value: JSON.stringify(upgraded) }];
          if (upgradedProject) ops.push({ store: 'datos', id: work.id, value: JSON.stringify(upgradedProject) });
          try { await requestDb('write', { ops }); } catch (_) {}
        }
        list.append(renderSavedWorkCard(cardData));
      }
    } catch (error) {
      const list = $(targetListId, root); if (list) list.textContent = translate('No se han podido consultar los trabajos guardados.');
    }
  }
  async function save() {
    if (!project || projectDirty) { status(projectDirty ? 'Los parámetros han cambiado. Regenera la geometría antes de guardar o exportar.' : 'Primero genera la geometría.', 'warning'); return; }
    const id = currentWorkId || makeId();
    const settings = structuredClone(project.settings || readSettings()), name = settings.name;
    let thumbnailDataUrl;
    try { thumbnailDataUrl = viewer.canvas.toDataURL('image/webp', 0.78); } catch { thumbnailDataUrl = makeSavedWorkThumbnail({ ...settings, kind: project.kind, dimensions: project.dimensions }); }
    const dimensions = project.dimensions || {};
    const metadata = { id, name, tool: 'estudio-moldes', kind: project.kind, updatedAt: new Date().toISOString(), partCount: project.summary.partCount, widthMm: dimensions.widthMm ?? settings.widthMm ?? settings.sourceWidthMm, depthMm: dimensions.depthMm ?? settings.depthMm ?? settings.sourceDepthMm, heightMm: dimensions.heightMm ?? settings.heightMm ?? settings.sourceHeightMm, thumbnailDataUrl };
    const data = { schema: 'moldlab-studio-workspace-1.0', metadata, settings, thumbnailDataUrl, sourceName, sourceBytesBase64: sourceBytes ? base64FromBytes(sourceBytes) : null };
    try {
      await requestDb('write', { ops: [
        { store: 'lista', id, value: JSON.stringify(metadata) },
        { store: 'datos', id, value: JSON.stringify(data) },
      ] });
      currentWorkId = id; status('Trabajo guardado en SQLite.', 'success'); await refreshSaved();
    } catch (error) { status(`${translate('No se ha podido guardar el trabajo.')}: ${error.message}`, 'error'); }
  }
  async function loadSaved(id) {
    try {
      const raw = await requestDb('read', { store: 'datos', id });
      if (!raw) throw new Error(translate('El trabajo guardado no es compatible.'));
      const data = JSON.parse(raw);
      if (data.schema !== 'moldlab-studio-workspace-1.0' || !data.settings) throw new Error(translate('El trabajo guardado no es compatible.'));
      const settings = data.settings;
      const fieldMap = {
        'mold-studio-name': 'name', 'mold-studio-kind': 'kind', 'mold-studio-source-shape': 'sourceShape',
        'mold-studio-source-width': 'sourceWidthMm', 'mold-studio-source-depth': 'sourceDepthMm', 'mold-studio-source-height': 'sourceHeightMm', 'mold-studio-source-top-scale': 'sourceTopScale',
        'mold-studio-width': 'widthMm', 'mold-studio-depth': 'depthMm', 'mold-studio-height': 'heightMm', 'mold-studio-wall': 'wallMm', 'mold-studio-base': 'baseMm', 'mold-studio-clearance': 'clearanceMm', 'mold-studio-rigid-wall': 'wallMm', 'mold-studio-rigid-base': 'baseMm', 'mold-studio-rigid-clearance': 'clearanceMm', 'mold-studio-lid-thickness': 'lidThicknessMm',
        'mold-studio-dividers-x': 'dividersX', 'mold-studio-dividers-y': 'dividersY', 'mold-studio-vent-diameter': 'ventDiameterMm', 'mold-studio-channel-diameter': 'channelDiameterMm', 'mold-studio-channel-spacing': 'channelSpacingMm', 'mold-studio-port-diameter': 'portDiameterMm', 'mold-studio-draft': 'minimumDraftDegrees',
        'mold-studio-accessory': 'accessory', 'mold-studio-closure-style': 'closureStyle', 'mold-studio-closure-screw-diameter': 'closureScrewDiameterMm', 'mold-studio-boss-diameter': 'bossDiameterMm', 'mold-studio-boss-height': 'bossHeightMm', 'mold-studio-screw-diameter': 'screwDiameterMm', 'mold-studio-hinge-length': 'hingeLengthMm', 'mold-studio-hinge-diameter': 'hingeDiameterMm', 'mold-studio-hinge-pin-diameter': 'hingePinDiameterMm', 'mold-studio-pin-diameter': 'pinDiameterMm', 'mold-studio-pin-height': 'pinHeightMm',
      };
      for (const [idField, key] of Object.entries(fieldMap)) if ($(idField, root) && settings[key] !== undefined) $(idField, root).value = String(settings[key]);
      $('mold-studio-include-lid', root).checked = settings.includeLid !== false;
      sourceBytes = data.sourceBytesBase64 ? bytesFromBase64(data.sourceBytesBase64) : null;
      sourceName = data.sourceName || '';
      $('mold-studio-source-meta', root).textContent = sourceName || translate('Sin archivo STL importado.');
      currentWorkId = id; showConditionalFields(); showView('mold-studio'); await generate();
    } catch (error) { status(`${translate('No se ha podido cargar el trabajo.')}: ${error.message}`, 'error'); }
  }
  $('mold-studio-profile', root).addEventListener('change', (event) => {
    if (event.target.value) applyProfile(event.target.value);
  });
  const mouldImageInput = $('mold-studio-image-file', root);
  $('mold-studio-image-button', root).addEventListener('click', () => mouldImageInput?.click());
  mouldImageInput?.addEventListener('change', async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const accepted = await onCreateMouldFromImage(file);
      if (accepted === false) status('No se pudo abrir la imagen en Termoformado.', 'error');
      else status('Imagen enviada al flujo de Termoformado.', 'success');
    } catch (error) {
      status(`${translate('No se pudo abrir la imagen en Termoformado.')}: ${error.message}`, 'error');
    } finally { event.target.value = ''; }
  });
  $('mold-studio-kind', root).addEventListener('change', showConditionalFields);
  $('mold-studio-accessory', root).addEventListener('change', showConditionalFields);
  $('mold-studio-closure-style', root)?.addEventListener('change', showConditionalFields);
  $('mold-studio-source-shape', root).addEventListener('change', showConditionalFields);
  root.querySelectorAll('#workspace-mold-studio input, #workspace-mold-studio select').forEach((input) => {
    const isExportProfileControl = input.closest('.mold-studio-native-export');
    if (isExportProfileControl) return;
    input.addEventListener('input', markDirty);
    input.addEventListener('change', markDirty);
  });
  $('mold-studio-source-file', root).addEventListener('change', async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (file.size > MAX_STL_BYTES) { event.target.value = ''; status('El archivo STL supera el límite de 40 MB.', 'error'); return; }
    if (!/\.stl$/i.test(file.name)) { event.target.value = ''; status('Selecciona un archivo STL válido.', 'error'); return; }
    try { sourceBytes = new Uint8Array(await file.arrayBuffer()); sourceName = file.name; markDirty(); $('mold-studio-source-meta', root).textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MiB`; status('El STL se ha cargado. Genera para validar la malla.', 'success'); }
    catch (error) { status(error.message, 'error'); }
  });
  $('mold-studio-clear-source', root).addEventListener('click', () => { sourceBytes = null; sourceName = ''; markDirty(); $('mold-studio-source-file', root).value = ''; $('mold-studio-source-meta', root).textContent = translate('Sin archivo STL importado.'); });
  $('mold-studio-generate', root).addEventListener('click', generate);
  $('mold-studio-save', root).addEventListener('click', save);
  $('mold-studio-refresh-saved', root).addEventListener('click', refreshSaved);
  $('mold-studio-fit-view', root).addEventListener('click', () => viewer.fit());
  $('mold-studio-export-3mf', root).addEventListener('click', () => downloadExport('export-3mf', 'model/3mf'));
  $('mold-studio-export-stl', root).addEventListener('click', () => downloadExport('export-stl-kit', 'application/zip'));
  const profileStatus = $('mold-studio-profile-status', root);
  const profileButton = $('mold-studio-check-profiles', root);
  const nativeExportButton = $('mold-studio-export-native-3mf', root);
  const slicerSelect = $('mold-studio-export-slicer', root);
  const profilePicker = $('mold-studio-profile-picker', root);
  const profileMachineField = $('mold-studio-profile-machine-field', root);
  const profileMachineSelect = $('mold-studio-profile-machine', root);
  const profileMachineSummary = $('mold-studio-profile-machine-summary', root);
  const profileProcessSelect = $('mold-studio-profile-process', root);
  const profileFilamentList = $('mold-studio-profile-filaments', root);
  const applyProfilesButton = $('mold-studio-apply-profiles', root);
  let pendingProfileSelection = null;
  const setProfileStatus = (message, kind = 'info') => { profileStatus.textContent = translate(message); profileStatus.dataset.kind = kind; };
  const requiredFilamentChannels = () => Math.max(1, new Set((project?.parts || []).map((part) => String(part.color || '#A0A0A0').toUpperCase())).size);
  function readSavedProfileSelections(target) {
    try { return JSON.parse(window.localStorage.getItem(`pcp.mold-studio.profile-selections.${target}`) || '{}') || {}; }
    catch (_) { return {}; }
  }
  function saveProfileSelections(target, selections) {
    try { window.localStorage.setItem(`pcp.mold-studio.profile-selections.${target}`, JSON.stringify(selections)); }
    catch (_) { /* local storage can be disabled in an embedded webview */ }
  }
  function setMoldStudioMachineSummary(profile, fallbackName = '') {
    if (!profileMachineSummary) return;
    const name = String(profile?.activeProfiles?.machine?.name || profile?.activeProfiles?.selected?.machine || profile?.printer || fallbackName || '').trim();
    profileMachineSummary.hidden = !name;
    const value = profileMachineSummary.querySelector('strong');
    if (value) value.textContent = name;
  }
  function fillMoldStudioProfileSelect(select, options, placeholder, selectedValue = '') {
    if (!select) return;
    select.replaceChildren();
    const empty = document.createElement('option'); empty.value = ''; empty.textContent = translate(placeholder); select.append(empty);
    for (const item of Array.isArray(options) ? options : []) {
      if (!item?.name) continue;
      const option = document.createElement('option'); option.value = item.name;
      const details = [item.filamentType, item.color].filter(Boolean).join(' · ');
      option.textContent = details ? `${item.name} · ${details}` : Number.isFinite(Number(item.layerHeight)) ? `${item.name} · ${Number(item.layerHeight).toLocaleString()} mm` : String(item.label || item.name);
      select.append(option);
    }
    if (selectedValue && [...select.options].some((option) => option.value === selectedValue)) select.value = selectedValue;
  }
  function hideMoldStudioProfilePicker() {
    if (profilePicker) profilePicker.hidden = true;
    pendingProfileSelection = null;
  }
  function renderMoldStudioProfilePicker(profile, target = slicerSelect.value) {
    const available = profile?.availablePresets;
    if (!profilePicker || !available) return false;
    pendingProfileSelection = { profile, target };
    const saved = readSavedProfileSelections(target);
    const selected = profile.activeProfiles?.selected || {};
    const machineNames = Array.isArray(available.machines) ? available.machines : [];
    const needsMachine = profile.machineSelectionRequired === true || !selected.machine;
    profileMachineField.hidden = !needsMachine;
    const suggestedMachine = machineNames.length === 1 ? machineNames[0].name : '';
    if (needsMachine) fillMoldStudioProfileSelect(profileMachineSelect, machineNames, 'Selecciona una máquina', saved.machine || selected.machine || suggestedMachine || '');
    else if (profileMachineSelect) profileMachineSelect.value = saved.machine || selected.machine || '';
    setMoldStudioMachineSummary(profile, profileMachineSelect?.value || selected.machine || '');

    const processNames = Array.isArray(available.processes) ? available.processes : [];
    const selectedMachineName = profileMachineSelect?.value || selected.machine || available.machine || '';
    const exactStandard = processNames.filter((item) => /(?:^|\b)0[.,]20\s+standard\b/i.test(String(item?.name || ''))
      && (!selectedMachineName || String(item.name).toLowerCase().includes(String(selectedMachineName).toLowerCase())
        || (Array.isArray(item.compatiblePrinters) && item.compatiblePrinters.some((name) => String(name).toLowerCase() === String(selectedMachineName).toLowerCase()))));
    const suggestedProcess = exactStandard.length === 1 ? exactStandard[0].name : processNames.length === 1 ? processNames[0].name : '';
    fillMoldStudioProfileSelect(profileProcessSelect, processNames, 'Selecciona un proceso', saved.process || selected.process || suggestedProcess);

    const channels = requiredFilamentChannels();
    const selectedFilaments = Array.isArray(selected.filaments) ? selected.filaments : [];
    const savedFilaments = Array.isArray(saved.filaments) ? saved.filaments : [];
    const firstUsableFilament = savedFilaments.find(Boolean) || selectedFilaments.find(Boolean)
      || (available.filaments?.length === 1 ? available.filaments[0].name : '');
    profileFilamentList.replaceChildren();
    for (let index = 0; index < channels; index += 1) {
      const label = document.createElement('label'); label.className = 'mold-studio-field';
      const caption = document.createElement('span'); caption.textContent = translate('Filamento del canal {channel}').replace('{channel}', String(index + 1));
      const select = document.createElement('select'); select.dataset.filamentChannel = String(index); select.setAttribute('aria-label', caption.textContent);
      const preferred = savedFilaments[index] || selectedFilaments[index] || firstUsableFilament;
      fillMoldStudioProfileSelect(select, available.filaments, 'Selecciona un filamento', preferred);
      label.append(caption, select); profileFilamentList.append(label);
    }
    profilePicker.hidden = false;
    profilePicker.dataset.target = target;
    // Complete the profile hand-off automatically when the slicer exposes a
    // single unambiguous machine/process/filament selection. If the machine is
    // known but dependent presets are not yet loaded, perform the machine-only
    // lookup first; the returned compatible presets will be applied next.
    const selectedMachineValue = needsMachine ? String(profileMachineSelect?.value || '').trim() : String(selected.machine || '').trim();
    const selectedProcessValue = String(profileProcessSelect?.value || '').trim();
    const channelSelects = [...(profileFilamentList?.querySelectorAll('select[data-filament-channel]') || [])];
    const allChannelsReady = channelSelects.length > 0 && channelSelects.every((select) => Boolean(select.value));
    if (selectedMachineValue && ((selectedProcessValue && allChannelsReady) || (needsMachine && !processNames.length))) {
      queueMicrotask(() => {
        if (pendingProfileSelection?.profile === profile && !applyProfilesButton.disabled) applyMoldStudioProfileSelections();
      });
    }
    return true;
  }
  function acceptMoldStudioProfile(profile, target) {
    const active = profile?.activeProfiles;
    if (!profile?.ok || !active?.complete || !active.machine?.settings || !active.process?.settings
      || !Array.isArray(active.filaments) || active.filaments.length < 1) return false;
    slicerProfile = profile;
    const selected = active.selected || {};
    const sourceFilaments = Array.isArray(selected.filaments) && selected.filaments.length
      ? selected.filaments : active.filaments.map((record) => record.name).filter(Boolean);
    const channelFilaments = Array.from({ length: requiredFilamentChannels() }, (_, index) => sourceFilaments[index] || sourceFilaments[0] || '');
    saveProfileSelections(target, { machine: selected.machine || active.machine.name || '', process: selected.process || active.process.name || '', filaments: channelFilaments });
    setMoldStudioMachineSummary(profile, selected.machine || active.machine.name || '');
    hideMoldStudioProfilePicker();
    setBusy(false);
    setProfileStatus('Perfiles reales cargados. El proyecto está listo para exportar; los perfiles disponibles se reutilizan cuando faltan colores independientes.', 'success');
    return true;
  }
  async function applyMoldStudioProfileSelections() {
    if (!pendingProfileSelection || applyProfilesButton?.disabled) return;
    const { profile: pending, target } = pendingProfileSelection;
    const saved = readSavedProfileSelections(target);
    const activeSelected = pending.activeProfiles?.selected || {};
    const machineRequired = profileMachineField && !profileMachineField.hidden;
    const machine = String(machineRequired ? profileMachineSelect?.value || '' : activeSelected.machine || saved.machine || '').trim();
    const process = String(profileProcessSelect?.value || '').trim();
    const selectedFilamentValues = [...(profileFilamentList?.querySelectorAll('select[data-filament-channel]') || [])]
      .sort((a, b) => Number(a.dataset.filamentChannel) - Number(b.dataset.filamentChannel))
      .map((select) => String(select.value || '').trim());
    const firstFilament = selectedFilamentValues.find(Boolean) || activeSelected.filaments?.find(Boolean) || '';
    const hasAnyFilament = Boolean(firstFilament);
    const machineOnlyPass = Boolean(machineRequired && machine && (!process || !hasAnyFilament));
    if (machineRequired && !machine) { setProfileStatus('Selecciona una máquina.', 'error'); return; }
    if (!machineOnlyPass && (!process || !hasAnyFilament)) {
      setProfileStatus('Selecciona un proceso y al menos un perfil de filamento real. El mismo perfil podrá asignarse a varios colores.', 'error'); return;
    }
    const filaments = Array.from({ length: requiredFilamentChannels() }, (_, index) => selectedFilamentValues[index] || firstFilament);
    const overrides = machineOnlyPass ? { machine } : { machine, process, filaments };
    applyProfilesButton.disabled = true;
    setProfileStatus('Leyendo perfiles del laminador…', 'loading');
    try {
      const resolved = await requestSlicerProfile(target, overrides);
      if (acceptMoldStudioProfile(resolved, target)) return;
      if (renderMoldStudioProfilePicker(resolved, target)) {
        setProfileStatus(resolved?.error || 'Selecciona los perfiles reales guardados en el laminador.', 'info');
        return;
      }
      throw new Error(resolved?.error || translate('Los perfiles de máquina, proceso o filamentos están incompletos.'));
    } catch (error) {
      if (error?.profile && renderMoldStudioProfilePicker(error.profile, target)) setProfileStatus(error.message, 'error');
      else setProfileStatus(`${translate('No se pudieron leer los perfiles del laminador.')}: ${error.message}`, 'error');
    } finally { applyProfilesButton.disabled = false; }
  }
  slicerSelect.addEventListener('change', () => {
    slicerProfile = null; nativeExportButton.disabled = true; hideMoldStudioProfilePicker(); setMoldStudioMachineSummary(null);
    setProfileStatus('Lee los perfiles del laminador para asignar cada componente al filamento de color más parecido.');
  });
  profileButton.addEventListener('click', async () => {
    profileButton.disabled = true; nativeExportButton.disabled = true; setProfileStatus('Leyendo perfiles del laminador…', 'loading');
    try {
      const target = slicerSelect.value;
      const profile = await requestSlicerProfile(target, readSavedProfileSelections(target));
      if (acceptMoldStudioProfile(profile, target)) return;
      if (renderMoldStudioProfilePicker(profile, target)) {
        setProfileStatus(profile?.error || 'Elige la máquina, el proceso y los perfiles de filamento reales para cada color del proyecto.', 'info');
        return;
      }
      throw new Error(profile?.error || translate('Los perfiles de máquina, proceso o filamentos están incompletos.'));
    } catch (error) {
      if (error?.profile && renderMoldStudioProfilePicker(error.profile, slicerSelect.value)) setProfileStatus(error.message, 'error');
      else setProfileStatus(`${translate('No se pudieron leer los perfiles del laminador.')}: ${error.message}`, 'error');
    } finally { profileButton.disabled = false; }
  });
  applyProfilesButton?.addEventListener('click', applyMoldStudioProfileSelections);
  nativeExportButton.addEventListener('click', async () => {
    if (!project || projectDirty) { status(projectDirty ? 'Los parámetros han cambiado. Regenera la geometría antes de guardar o exportar.' : 'Primero genera la geometría.', 'warning'); return; }
    if (!slicerProfile) { setProfileStatus('Lee los perfiles del laminador para asignar cada componente al filamento de color más parecido.', 'warning'); return; }
    nativeExportButton.disabled = true;
    try {
      const result = await workerRequest('export-native-3mf', { targetSlicer: slicerSelect.value, bedProfile: slicerProfile });
      if (!result?.bytes || !(result.bytes.byteLength > 0) || !result.filename) throw new Error(translate('La exportación no ha devuelto un archivo válido.'));
      const blob = new Blob([result.bytes], { type: 'model/3mf' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = result.filename; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      status('Exportación preparada.', 'success');
    } catch (error) {
      status(`${translate('No se ha podido exportar.')}: ${localizeCoreError(error)}`, 'error');
      if (slicerProfile?.availablePresets) renderMoldStudioProfilePicker(slicerProfile, slicerSelect.value);
      setMoldStudioMachineSummary(slicerProfile);
    } finally { nativeExportButton.disabled = !slicerProfile || !project || projectDirty; }
  });
  $('mold-studio-back', root).addEventListener('click', onBack);
  showConditionalFields(); setBusy(false);
  return {
    open() { showView('mold-studio'); refreshSaved('mold-studio-saved-list'); viewer.draw(); },
    openSaved(id) { return loadSaved(id); },
    dispose() { worker?.terminate(); worker = null; for (const entry of pendingWorker.values()) { clearTimeout(entry.timer); entry.reject(new Error(translate('El worker geométrico de MoldLab Core ha dejado de responder.'))); } pendingWorker.clear(); for (const entry of pendingDb.values()) { clearTimeout(entry.timer); entry.reject(new Error(translate('Estudio de moldes cerrado.'))); } pendingDb.clear(); for (const entry of pendingProfiles.values()) { clearTimeout(entry.timer); entry.reject(new Error(translate('Estudio de moldes cerrado.'))); } pendingProfiles.clear(); viewer.dispose(); },
    refreshSaved,
  };
}
