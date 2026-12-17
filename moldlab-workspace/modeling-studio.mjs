import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { exportThreeScene3mf, inspectThreeSceneMeshes } from '../moldlab-core/src/export/three-scene-export.mjs?build=2.1.0';
import { calculateSeparatedPrintLayout } from '../moldlab-core/src/export/print-bed-layout.mjs?build=2.1.0';
import { createStoredZip } from '../moldlab-core/src/export/stored-zip.mjs?build=2.1.0';
import { setMeshTransform, readMeshTransform, measureMeshDimensions, resizeMeshToDimensions, placeMeshOnBed, duplicateMeshArray } from '../moldlab-core/src/viewer/mesh-transform.mjs?build=2.1.0';
import { createPrimitiveGeometry, createParametricTemplateGeometry, getParametricTemplateDefaults, createProfileExtrusionGeometry, booleanMeshOperation, splitMeshByPlane, collectWorldTriangleMesh, mirrorMeshGeometry, moveMeshVertices, extrudeSelectedFaces, repairMeshGeometry } from '../moldlab-core/src/modeling/modeling-operations.mjs?build=2.1.0';
import { loadManifoldRuntime } from '../moldlab-core/src/geometry/manifold-runtime.mjs?build=2.1.0';
import { leerFuente, contornosTexto } from '../moldlab-core/src/editor/design-text.mjs?build=2.1.0';

export const MODELING_STUDIO_PHRASES = [
  'Modelado 3D', 'Suite visual de modelado 3D', 'Diseña, importa y transforma piezas con medidas reales en milímetros.',
  'Abrir modelado 3D', 'Volver al espacio', 'Herramientas', 'Primitivas', 'Caja', 'Esfera', 'Cilindro', 'Cono', 'Toroide',
  'Plantillas paramétricas', 'Llavero', 'Placa', 'Placa de sobremesa para regalo', 'Engranaje', 'Arandela', 'Bandeja', 'Caja abierta', 'Escuadra',
  'Texto para la placa', 'Para ti', 'Se añadirá como texto en relieve en la cara delantera. Puedes escribir un nombre, una dedicatoria o una frase corta.', 'No se pudo cargar la fuente del texto; se ha creado la placa sin inscripción.', 'La placa se ha creado sin inscripción.',
  'Dimensiones de la primitiva (mm)', 'Dimensiones de plantilla (mm)', 'Ancho X (mm)', 'Fondo Y (mm)', 'Altura Z (mm)',
  'Diámetro del agujero (mm)', 'Grosor de pared (mm)', 'Altura de diente (mm)', 'Número de dientes', 'Divisiones X', 'Divisiones Y', 'Crear plantilla', 'Importar modelo', 'Seleccionar STL, OBJ, 3MF, GLB o SVG', 'Extrusión SVG (mm)', 'Importar archivo',
  'Transformación', 'Mover', 'Rotar', 'Escalar', 'Escalar con ratón', 'Arrastra los tiradores X, Y o Z del manipulador para escalar la pieza; usa el centro para escalar uniformemente.', 'Global', 'Local', 'Ajuste 1 mm', 'Posición (mm)', 'Rotación (°)',
  'Dimensiones reales (mm)', 'Ancho X', 'Fondo Y', 'Altura Z', 'Mantener proporción', 'Aplicar dimensiones',
  'Colocar sobre la cama', 'Centrar vista', 'Duplicar', 'Eliminar', 'Objetos del proyecto', 'Selecciona un objeto',
  'Operaciones sólidas', 'Unir sólidos', 'Restar segundo del primero', 'Intersección', 'Cortar por plano',
  'Eje de corte', 'Desplazamiento del plano (mm)', 'Dividir pieza', 'Exportar STL', 'Exportar pieza seleccionada', 'Exportar pieza o conjunto seleccionado STL',
  'Exportar todos los objetos', 'Exportar todos los objetos STL', 'Exportar pieza o conjunto seleccionado 3MF', 'Exportar todos los objetos 3MF', 'Exportando proyecto 3MF…', 'Proyecto 3MF exportado correctamente.', 'No se ha podido exportar el proyecto 3MF.', 'Guardar proyecto editable (.glb)', 'Guardando proyecto 3D…', 'Proyecto 3D guardado.', 'No se ha podido guardar el proyecto 3D.', 'Preparando motor geométrico…', 'Selecciona al menos dos objetos con Ctrl+clic.',
  'La operación ha generado una geometría válida.', 'La operación booleana no se pudo completar.',
  'El plano no divide la pieza en dos sólidos.', 'El archivo supera el límite de 100 MB.', 'Formato de archivo no compatible.',
  'No se ha podido importar el archivo.', 'No hay ningún objeto que exportar.', 'Modelo importado correctamente.',
  'Pieza añadida.', 'Plantilla creada.', 'Objeto eliminado.', 'Objeto duplicado.', 'Pieza dividida en dos sólidos.',
  'Motor geométrico listo.', 'No se ha podido inicializar el motor geométrico.', 'Selecciona un objeto para editar sus propiedades.',
  'La dimensión debe ser mayor que cero.', 'No hay ningún modelo seleccionado.', 'Se ha actualizado la transformación.', 'No hay ningún objeto que exportar.', 'Exportar proyecto', 'El plano no divide la pieza en dos sólidos.', 'El SVG no contiene trazados cerrados utilizables.', 'No se han indicado copias adicionales.', 'Selecciona un objeto para generar una matriz de copias.',
  'No se ha podido completar la operación.', 'Exportación STL preparada.', 'Exportar proyecto',
  'El proyecto no contiene objetos.', 'No se han indicado copias adicionales.', 'Selecciona un objeto para generar una matriz de copias.',
  'La extrusión se genera a partir de las formas vectoriales del SVG.', 'Selecciona dos o más objetos con Ctrl o Cmd + clic para aplicar una operación sólida.',
  'La vista usa milímetros como unidad de trabajo. Verifica las unidades de modelos OBJ antes de fabricar.', 'Selecciona un objeto para generar una matriz de copias.',
  'El modelo importado puede necesitar reparación si no es estanco o no tiene normales coherentes.',
  'Copias X', 'Copias Y', 'Copias Z', 'Crear matriz de copias', 'Diseño de sólidos y mallas en milímetros',
  'Espacio', 'Matriz 3D', 'Nombre', 'Propiedades del objeto', 'Separación X (mm)', 'Separación Y (mm)',
  'Separación Z (mm)', 'Separador', 'Tipo de plantilla', 'Vista 3D interactiva',
  'Edición de vértices y caras', 'Modo de edición', 'Objeto', 'Vértices', 'Caras',
  'Haz clic sobre vértices o caras en la vista 3D. Mantén Ctrl o Cmd para añadir o quitar selecciones.',
  'Desplazar vértices (mm)', 'Desplazamiento X', 'Desplazamiento Y', 'Desplazamiento Z',
  'Mover vértices seleccionados', 'Extrusión de caras (mm)', 'Distancia de extrusión', 'Extruir caras seleccionadas',
  'Espejo y reparación', 'Eje de espejo', 'Aplicar espejo', 'Reparar malla seleccionada',
  'El análisis indicará vértices unidos, caras eliminadas y bordes abiertos.', 'Extrusión de perfiles y acabados',
  'Perfil 2D', 'Rectángulo', 'Rectángulo redondeado', 'Círculo', 'Hexágono', 'Polígono', 'Estrella',
  'Radio de redondeo (mm)', 'Bisel (mm)', 'Lados o puntas', 'Crear y extruir perfil',
  'Tubo', 'Tuerca hexagonal', 'Placa de montaje', 'Polea', 'Clip para cable', 'Cremallera',
  'Bandeja compartimentada con pestañas a presión', 'Bandeja apilable', 'Caja con tapa deslizante', 'Holgura de cierre (mm)', 'Grosor de base (mm)', 'Bandeja · cuerpo', 'Bandeja · Tapa con pestañas', 'Bandeja · Tapa deslizante', 'Caja con tapa deslizante · cuerpo', 'Caja con tapa deslizante · tapa', 'Conjunto creado con piezas independientes.', 'IMPORTANTE: Los conjuntos compuestos se exportan con sus piezas separadas y apoyadas en la cama. Al seleccionar el cuerpo o la tapa se exporta también su pieza compañera. STL descarga un ZIP con un archivo por pieza; 3MF guarda objetos independientes. Si el laminador las agrupa, utiliza «Separar en objetos».', 'Los conjuntos se exportan como piezas independientes. El 3MF las conserva separadas; para STL se descarga un ZIP con un archivo por pieza. En Bambu Studio u OrcaSlicer, usa «Separar en objetos» si el laminador las agrupa.', 'Este conjunto contiene varias piezas de impresión independientes. El archivo 3MF las incluye como objetos separados, colocados por separado y apoyados en la cama. En Bambu Studio u OrcaSlicer, si aparecen agrupadas, pulsa con el botón derecho y elige «Separar en objetos».', 'Se ha creado un ZIP con un archivo STL independiente para cada pieza. Cada STL está colocado con su base en Z=0; descomprime el ZIP e importa las piezas por separado en el laminador.', 'Las piezas se han colocado separadas y apoyadas en la cama para imprimirlas. Si el laminador las muestra agrupadas, utiliza «Separar en objetos».', 'No caben todas las piezas en una cama de 220 × 220 mm. Exporta menos objetos a la vez o reduce sus dimensiones.',
  'IMPORTANTE: Los conjuntos compuestos se exportan con sus piezas separadas y apoyadas en la cama. Al seleccionar el cuerpo o la tapa se exporta también su pieza compañera. STL descarga un ZIP con un archivo por pieza; 3MF guarda objetos independientes. Si el laminador las agrupa, utiliza «Separar en objetos».', 'Este conjunto contiene varias piezas de impresión independientes. El archivo 3MF las incluye como objetos separados, colocados por separado y apoyados en la cama. En Bambu Studio u OrcaSlicer, si aparecen agrupadas, pulsa con el botón derecho y elige «Separar en objetos».', 'Se ha creado un ZIP con un archivo STL independiente para cada pieza. Cada STL está colocado con su base en Z=0; descomprime el ZIP e importa las piezas por separado en el laminador.', 'Las piezas se han colocado separadas y apoyadas en la cama para imprimirlas. Si el laminador las muestra agrupadas, utiliza «Separar en objetos».', 'No caben todas las piezas en una cama de 220 × 220 mm. Exporta menos objetos a la vez o reduce sus dimensiones.',
  'Escala activa: arrastra los tiradores X, Y o Z del manipulador para escalar la pieza; usa el centro para escalar uniformemente.',
  'Selecciona un objeto antes de editar la malla.', 'Selecciona vértices para desplazarlos.',
  'Selecciona caras para extruirlas.', 'No se ha podido editar la malla seleccionada.',
  'No se han encontrado caras válidas para extruir.', 'No se ha podido reparar la malla.',
  'Reparación terminada', 'vértices unidos', 'caras degeneradas eliminadas', 'caras duplicadas eliminadas',
  'bordes abiertos', 'La malla sigue teniendo bordes abiertos; no se han inventado superficies de cierre.',
  'El perfil se ha extruido correctamente.', 'Espejo aplicado correctamente.', 'Perfil extruido',
  // PCP 2.0.689 — versión y recursos sincronizados.
  'Formas básicas y dimensiones', 'Piezas listas para personalizar', 'Repetición y distribución', 'Importación de archivos 3D y SVG', 'Unión, sustracción y división de sólidos', 'Edición directa de malla', 'Simetría y reparación de geometría', 'Perfiles, extrusión y acabados', 'Objetos, selección y acciones', 'Medidas y propiedades editables',

  'HERRAMIENTAS', 'ESCENA',
];

const $ = (id, root = document) => root.getElementById(id);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const AXES = ['x', 'y', 'z'];
const FILE_LIMIT = 100 * 1024 * 1024;
const closureTemplateKind = (kind) => ['compartment-box', 'lidded-box'].includes(kind);
const format = (value) => Number(value).toFixed(2);

function polygonArea(ring) {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index], b = ring[(index + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}
function polygonContains(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    const crosses = (yi > point[1]) !== (yj > point[1])
      && point[0] < ((xj - xi) * (point[1] - yi)) / ((yj - yi) || Number.EPSILON) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}
function fontRingsToShapes(THREE, rings) {
  const nodes = (rings || []).filter((ring) => Array.isArray(ring) && ring.length >= 3)
    .map((ring) => ({ ring, area: Math.abs(polygonArea(ring)), parent: -1, depth: 0 }))
    .filter((node) => node.area > 1e-5)
    .sort((a, b) => b.area - a.area);
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    let parent = -1, parentArea = Infinity;
    for (let candidate = 0; candidate < index; candidate += 1) {
      const possible = nodes[candidate];
      if (possible.area > node.area && possible.area < parentArea && polygonContains(node.ring[0], possible.ring)) {
        parent = candidate; parentArea = possible.area;
      }
    }
    node.parent = parent;
    node.depth = parent < 0 ? 0 : nodes[parent].depth + 1;
  }
  const drawRing = (path, ring) => {
    path.moveTo(ring[0][0], ring[0][1]);
    for (let index = 1; index < ring.length; index += 1) path.lineTo(ring[index][0], ring[index][1]);
    path.closePath();
  };
  const shapes = [];
  for (let index = 0; index < nodes.length; index += 1) {
    const node = nodes[index];
    if (node.depth % 2 !== 0) continue;
    const shape = new THREE.Shape(); drawRing(shape, node.ring);
    for (let child = index + 1; child < nodes.length; child += 1) {
      if (nodes[child].parent === index && nodes[child].depth % 2 === 1) {
        const hole = new THREE.Path(); drawRing(hole, nodes[child].ring); shape.holes.push(hole);
      }
    }
    shapes.push(shape);
  }
  return shapes;
}

function makeElement(tag, attributes = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (key === 'text') node.textContent = value;
    else if (key === 'className') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

const safePrintPartFilename = (value, fallback = 'pieza') => String(value || fallback)
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 72) || fallback;

const bytesOf = (value) => {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  throw new TypeError('El exportador STL no ha devuelto datos binarios.');
};

export class ModelingStudio {
  constructor({ translate = (value) => value, showView = () => {}, onBack = () => {} } = {}) {
    this.translate = translate; this.showView = showView; this.onBack = onBack;
    this.models = []; this.selection = []; this.selected = null;
    this.editMode = 'object'; this.activeTransformMode = 'translate'; this.selectedVertices = new Set(); this.selectedFaces = new Set();
    this.vertexMarkers = null; this.faceHighlight = null;
    this.runtimePromise = null; this.renderer = null; this.frame = null; this.disposed = false;
    this.giftPlaqueFontPromise = null; this.previousTemplateKind = ''; 
    this.onResize = null; this.container = $('modeling-canvas-host');
    this.bind();
  }

  t(value) { return this.translate(value); }
  status(message, kind = 'info') {
    const node = $('modeling-status'); if (!node) return;
    node.textContent = this.t(message); node.dataset.kind = kind;
  }

  bind() {
    $('modeling-back')?.addEventListener('click', () => this.onBack());
    $('modeling-add-box')?.addEventListener('click', () => this.addPrimitive('box'));
    $('modeling-add-sphere')?.addEventListener('click', () => this.addPrimitive('sphere'));
    $('modeling-add-cylinder')?.addEventListener('click', () => this.addPrimitive('cylinder'));
    $('modeling-add-cone')?.addEventListener('click', () => this.addPrimitive('cone'));
    $('modeling-add-torus')?.addEventListener('click', () => this.addPrimitive('torus'));
    $('modeling-add-template')?.addEventListener('click', () => this.addTemplate($('modeling-template')?.value));
    $('modeling-template')?.addEventListener('change', () => this.syncTemplateControls());
    this.syncTemplateControls();
    $('modeling-create-array')?.addEventListener('click', () => this.createArray());
    $('modeling-import-button')?.addEventListener('click', () => $('modeling-import-file')?.click());
    $('modeling-import-file')?.addEventListener('change', (event) => this.importFile(event.target.files?.[0]).finally(() => { event.target.value = ''; }));
    $('modeling-mode-translate')?.addEventListener('click', () => this.setMode('translate'));
    $('modeling-mode-rotate')?.addEventListener('click', () => this.setMode('rotate'));
    $('modeling-mode-scale')?.addEventListener('click', () => this.setMode('scale'));
    $('modeling-scale-mouse')?.addEventListener('click', () => { this.setMode('scale'); this.status('Escala activa: arrastra los tiradores X, Y o Z del manipulador para escalar la pieza; usa el centro para escalar uniformemente.'); });
    $('modeling-space')?.addEventListener('change', (event) => { if (this.transform) this.transform.setSpace(event.target.value); });
    $('modeling-snap')?.addEventListener('change', (event) => this.setSnap(event.target.checked));
    $('modeling-apply-dimensions')?.addEventListener('click', () => this.applyDimensions());
    $('modeling-bed')?.addEventListener('click', () => this.placeOnBed());
    $('modeling-fit')?.addEventListener('click', () => this.fitView());
    $('modeling-duplicate')?.addEventListener('click', () => this.duplicateSelected());
    $('modeling-delete')?.addEventListener('click', () => this.deleteSelected());
    $('modeling-boolean-union')?.addEventListener('click', () => this.runBoolean('union'));
    $('modeling-boolean-subtract')?.addEventListener('click', () => this.runBoolean('subtract'));
    $('modeling-boolean-intersect')?.addEventListener('click', () => this.runBoolean('intersect'));
    $('modeling-split')?.addEventListener('click', () => this.splitSelected());
    $('modeling-edit-mode')?.addEventListener('change', (event) => this.setEditMode(event.target.value));
    $('modeling-move-vertices')?.addEventListener('click', () => this.moveSelectedVertices());
    $('modeling-extrude-faces')?.addEventListener('click', () => this.extrudeSelectedFaces());
    $('modeling-mirror')?.addEventListener('click', () => this.mirrorSelected());
    $('modeling-repair')?.addEventListener('click', () => this.repairSelected());
    $('modeling-create-profile')?.addEventListener('click', () => this.createProfile());
    $('modeling-export-selected')?.addEventListener('click', () => this.exportStl(true));
    $('modeling-export-all')?.addEventListener('click', () => this.exportStl(false));
    $('modeling-export-selected-3mf')?.addEventListener('click', () => this.export3mf(true));
    $('modeling-export-all-3mf')?.addEventListener('click', () => this.export3mf(false));
    $('modeling-save-project')?.addEventListener('click', () => this.exportProject());
    for (const input of document.querySelectorAll('[data-model-transform]')) input.addEventListener('change', () => this.applyTransformFields());
    $('modeling-name')?.addEventListener('change', () => { if (this.selected) { this.selected.name = $('modeling-name').value.trim().slice(0, 120) || 'Object'; this.updateObjectList(); } });
  }

  open() {
    this.showView('modeling');
    this.disposed = false;
    requestAnimationFrame(() => { this.ensureRuntime(); this.resize(); });
  }

  async ensureRuntime() {
    if (this.renderer || this.disposed) return;
    if (!this.container) { this.container = $('modeling-canvas-host'); if (!this.container) return; }
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      this.renderer.setClearColor(0x171d27, 1);
      this.container.replaceChildren(this.renderer.domElement);
      const canvas = this.renderer.domElement; canvas.className = 'modeling-canvas';
      this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x171d27);
      this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100000);
      this.camera.up.set(0, 0, 1); this.camera.position.set(180, -220, 160);
      this.orbit = new OrbitControls(this.camera, canvas); this.orbit.enableDamping = true; this.orbit.target.set(0, 0, 20);
      this.scene.add(new THREE.HemisphereLight(0xdce9ff, 0x27313e, 2.0));
      const key = new THREE.DirectionalLight(0xffffff, 2.2); key.position.set(-100, -130, 220); this.scene.add(key);
      const fill = new THREE.DirectionalLight(0x9ab8e9, 0.8); fill.position.set(100, 100, 120); this.scene.add(fill);
      const grid = new THREE.GridHelper(400, 40, 0x64748b, 0x364152); grid.rotation.x = Math.PI / 2; grid.position.z = 0; this.scene.add(grid);
      const axes = new THREE.AxesHelper(55); this.scene.add(axes);
      const bed = new THREE.Mesh(new THREE.PlaneGeometry(220, 220), new THREE.MeshStandardMaterial({ color: 0x222a35, roughness: 0.96, side: THREE.DoubleSide }));
      bed.position.z = -0.15; this.scene.add(bed);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(220, 220)), new THREE.LineBasicMaterial({ color: 0x8c9aaa })); edges.position.z = 0.02; this.scene.add(edges);
      this.transform = new TransformControls(this.camera, canvas);
      this.transform.setMode(this.activeTransformMode || 'translate');
      this.transform.setSpace($('modeling-space')?.value || 'world');
      this.scene.add(this.transform.getHelper());
      if (this.selected && this.editMode === 'object') this.transform.attach(this.selected);
      this.syncTransformModeButtons();
      this.transform.addEventListener('dragging-changed', (event) => { this.orbit.enabled = !event.value; });
      this.transform.addEventListener('objectChange', () => this.refreshInspector());
      canvas.addEventListener('pointerdown', (event) => this.pick(event));
      this.orbit.addEventListener('change', () => this.renderSoon());
      this.onResize = new ResizeObserver(() => this.resize()); this.onResize.observe(this.container);
      this.resize();
      this.status('Motor geométrico listo.', 'success');
      this.renderLoop();
    } catch (error) {
      this.status('No se ha podido inicializar el motor geométrico.', 'error');
      console.error('[MoldLab Modeling]', error);
    }
  }

  resize() {
    if (!this.renderer || !this.container || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth), height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false); this.camera.aspect = width / height; this.camera.updateProjectionMatrix(); this.renderSoon();
  }

  renderSoon() { if (this.frame === null && !this.disposed) this.frame = requestAnimationFrame(() => { this.frame = null; if (this.renderer) this.renderer.render(this.scene, this.camera); }); }
  renderLoop() {
    if (this.disposed || !this.renderer) return;
    this.orbit.update(); this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame(() => this.renderLoop());
  }

  addObject(object, name = 'Pieza') {
    object.name = name; object.userData.modelingId = `model-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    object.traverse?.((part) => {
      if (!part.isMesh) return;
      // Preserve 3MF/OBJ/GLB colours and materials; only provide a material for bare STL/parametric meshes.
      if (!part.material) part.material = new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 });
      part.castShadow = true; part.receiveShadow = true;
    });
    this.scene.add(object); this.models.push(object); this.select([object]); this.fitView(); this.updateObjectList();
    this.status('Pieza añadida.', 'success'); return object;
  }

  addPrimitive(kind) {
    if (!this.scene) return;
    const width = Number($('modeling-primitive-x')?.value) || 30;
    const depth = Number($('modeling-primitive-y')?.value) || 30;
    const height = Number($('modeling-primitive-z')?.value) || 20;
    const radius = Math.min(width, depth, height) / 2;
    try {
      const geometry = createPrimitiveGeometry(THREE, kind, { width, depth, height, radius, tube: Math.max(0.8, radius / 5) });
      const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 }));
      const names = { box: 'Caja', sphere: 'Esfera', cylinder: 'Cilindro', cone: 'Cono', torus: 'Toroide' };
      mesh.position.z = height / 2;
      this.addObject(mesh, names[kind] || 'Primitiva');
    } catch (error) { console.error('[MoldLab Modeling] primitive failed', error); this.status('No se ha podido completar la operación.', 'error'); }
  }

  syncTemplateControls() {
    const kind = $('modeling-template')?.value || '';
    const gift = kind === 'desk-gift-plaque';
    const gear = kind === 'gear';
    const gearRack = kind === 'gear-rack';
    const compartmentBox = kind === 'compartment-box';
    const slidingLidBox = kind === 'lidded-box';
    const closureBox = compartmentBox || slidingLidBox;
    const needsHole = ['keychain', 'nameplate'].includes(kind);
    const giftField = $('modeling-gift-plaque-text-wrap');
    if (giftField) giftField.hidden = !gift;
    const holeField = $('modeling-template-hole-field');
    if (holeField) holeField.hidden = !needsHole;
    const teethField = $('modeling-template-teeth-field');
    if (teethField) teethField.hidden = !(gear || gearRack);
    const dividerFields = $('modeling-template-compartments-wrap');
    if (dividerFields) dividerFields.hidden = !compartmentBox;
    const clearanceField = $('modeling-template-clearance-field');
    if (clearanceField) clearanceField.hidden = !closureBox;
    const floorField = $('modeling-template-floor-field');
    if (floorField) floorField.hidden = !slidingLidBox;

    const wallLabel = $('modeling-template-wall-label');
    if (wallLabel) {
      const wallPhrase = gearRack ? 'Altura de diente (mm)' : 'Grosor de pared (mm)';
      wallLabel.dataset.ml = wallPhrase;
      wallLabel.textContent = this.t(wallPhrase);
    }

    if (this.previousTemplateKind !== kind) {
      const defaults = getParametricTemplateDefaults(kind);
      if (defaults) {
        const fields = {
          width: 'modeling-template-width', depth: 'modeling-template-depth',
          height: 'modeling-template-height', wall: 'modeling-template-wall', floor: 'modeling-template-floor',
          teeth: 'modeling-template-teeth', dividersX: 'modeling-template-dividers-x',
          dividersY: 'modeling-template-dividers-y', clearance: 'modeling-template-clearance',
        };
        for (const [key, id] of Object.entries(fields)) {
          if (defaults[key] !== undefined && $(id)) $(id).value = String(defaults[key]);
        }
        if (gift && $('modeling-template-text')) $('modeling-template-text').value = this.t('Para ti');
      } else if (getParametricTemplateDefaults(this.previousTemplateKind)) {
        // Leaving a specialist template restores the neutral defaults instead of
        // carrying a 30–80 mm box height into unrelated flat templates.
        if ($('modeling-template-width')) $('modeling-template-width').value = '60';
        if ($('modeling-template-depth')) $('modeling-template-depth').value = '28';
        if ($('modeling-template-height')) $('modeling-template-height').value = '3';
        if ($('modeling-template-wall')) $('modeling-template-wall').value = '2';
        if ($('modeling-template-floor')) $('modeling-template-floor').value = '2.8';
        if ($('modeling-template-clearance')) $('modeling-template-clearance').value = '0.3';
        if ($('modeling-template-teeth')) $('modeling-template-teeth').value = '16';
        if ($('modeling-template-dividers-x')) $('modeling-template-dividers-x').value = '2';
        if ($('modeling-template-dividers-y')) $('modeling-template-dividers-y').value = '1';
      }
    }
    this.previousTemplateKind = kind;
  }

  async loadGiftPlaqueFont() {
    if (!this.giftPlaqueFontPromise) {
      this.giftPlaqueFontPromise = (async () => {
        const url = new URL('../assets/fonts/DejaVuSans.ttf', import.meta.url);
        const response = await globalThis.fetch(url);
        if (!response?.ok) throw new Error(`Font request failed (${response?.status ?? 'unknown'}).`);
        return leerFuente(await response.arrayBuffer());
      })().catch((error) => { this.giftPlaqueFontPromise = null; throw error; });
    }
    return this.giftPlaqueFontPromise;
  }

  async addGiftPlaqueInscription(object, { width, height, wall }, message) {
    const font = await this.loadGiftPlaqueFont();
    const lines = String(message || this.t('Para ti')).split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 2);
    if (!lines.length) return 0;
    const lean = 7 * Math.PI / 180;
    const panelAngle = Math.PI / 2 - lean;
    const baseHeight = 7;
    const panelZ = baseHeight + height * Math.cos(lean) / 2 - 0.6;
    const textGroup = new THREE.Group();
    textGroup.name = 'Inscripción en relieve';
    textGroup.userData = { ...(textGroup.userData || {}), role: 'gift-plaque-inscription', text: lines.join('\n') };
    object.userData = { ...(object.userData || {}), giftPlaqueText: lines.join('\n') };
    textGroup.rotation.x = panelAngle;
    textGroup.position.set(0, 0, panelZ);
    const nominalHeight = Math.min(12, height * (lines.length === 2 ? 0.15 : 0.19));
    const maxWidth = Math.max(25, width - 18);
    let created = 0;
    lines.forEach((line, lineIndex) => {
      let metrics = contornosTexto(font, line, { alto: nominalHeight, tol: 0.04 });
      if (metrics.ancho > maxWidth) metrics = contornosTexto(font, line, { alto: nominalHeight * (maxWidth / metrics.ancho), tol: 0.04 });
      const shapes = fontRingsToShapes(THREE, metrics.anillos);
      const yOffset = lines.length === 1 ? 0 : (0.5 - lineIndex) * nominalHeight * 1.35;
      for (const shape of shapes) {
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.85, steps: 1, bevelEnabled: false, curveSegments: 8 });
        geometry.computeVertexNormals?.(); geometry.computeBoundingBox?.();
        const letter = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xd7a64b, metalness: 0.22, roughness: 0.52 }));
        letter.name = `Texto relieve ${lineIndex + 1}`;
        letter.position.set(0, yOffset, wall + 0.15);
        textGroup.add(letter); created += 1;
      }
    });
    if (created) object.add(textGroup);
    return created;
  }

  async mergeClosureTemplateAssembly(assembly) {
    const runtime = await this.getRuntime();
    const mergedAssembly = new THREE.Group();
    mergedAssembly.name = assembly.name;
    mergedAssembly.userData = { ...(assembly.userData || {}) };
    const palette = new Map([
      ['Bandeja · cuerpo', 0x6f9184],
      ['Bandeja · Tapa con pestañas', 0xc39a55],
      ['Bandeja · Tapa deslizante', 0x4d83b6],
      ['Caja de molde · cuerpo', 0x6f9184],
      ['Caja de molde · Tapa deslizante', 0x4d83b6],
    ]);
    for (const partGroup of assembly.children || []) {
      const meshes = (partGroup.children || []).filter((part) => part?.isMesh);
      if (meshes.length < 2) throw new Error(`El conjunto ${partGroup.name || 'de cierre'} no contiene suficientes sólidos para unir.`);
      const mergedGeometry = booleanMeshOperation(runtime, THREE, meshes, 'union');
      const material = new THREE.MeshStandardMaterial({ color: palette.get(partGroup.name) ?? 0x6ba6c8, metalness: 0.06, roughness: 0.62 });
      const mesh = new THREE.Mesh(mergedGeometry, material);
      mesh.name = partGroup.name;
      mergedAssembly.add(mesh);
    }
    if (mergedAssembly.children.length !== 2) throw new Error('El cierre debe exportarse como dos piezas independientes: cuerpo y tapa.');
    mergedAssembly.userData = { ...(mergedAssembly.userData || {}), moldlabPrintableAssembly: true };
    return mergedAssembly;
  }

  addPrintableAssemblyParts(assembly, kind, displayName) {
    const parts = (assembly.children || []).filter((part) => part?.isMesh);
    if (parts.length !== 2) throw new Error('El conjunto debe contener exactamente dos piezas imprimibles independientes.');
    const assemblyId = `assembly-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const isSliding = kind === 'lidded-box';
    const names = isSliding
      ? ['Caja con tapa deslizante · cuerpo', 'Caja con tapa deslizante · tapa']
      : ['Bandeja compartimentada · cuerpo', 'Bandeja compartimentada · tapa a presión'];
    parts.forEach((part, index) => {
      part.name = this.t(names[index]);
      part.userData = {
        ...(part.userData || {}),
        modelingId: `model-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 6)}`,
        moldlabPrintablePart: true,
        moldlabAssemblyId: assemblyId,
        moldlabAssemblyName: displayName,
        moldlabPartRole: index === 0 ? 'body' : 'lid',
        ...(isSliding && index === 1 ? { slideAxis: 'y', slideDirection: 'front-to-back' } : {}),
      };
      part.castShadow = true;
      part.receiveShadow = true;
      this.scene.add(part);
      this.models.push(part);
    });
    this.select([parts[0]]);
    this.fitView();
    this.updateObjectList();
    return parts;
  }

  showPrintPartsNotice(message) {
    const text = this.t(message);
    this.status(message, 'warning');
    const node = $('modeling-export-parts-notice');
    if (node) {
      node.hidden = false;
      node.textContent = text;
      node.setAttribute('role', 'alert');
      node.dataset.kind = 'warning';
    }
  }

  resolveExportObjects(selectedOnly) {
    if (!selectedOnly) return this.models.slice();
    const selected = this.selection?.length ? this.selection : (this.selected ? [this.selected] : []);
    if (!selected.length) return [];
    const assemblyIds = new Set(selected.map((part) => part?.userData?.moldlabAssemblyId).filter(Boolean));
    return this.models.filter((part) => selected.includes(part)
      || (part?.userData?.moldlabAssemblyId && assemblyIds.has(part.userData.moldlabAssemblyId)));
  }

  createSeparatedPrintRoot(objects) {
    if (!Array.isArray(objects) || !objects.length) throw new RangeError('There are no print parts to arrange.');
    const root = new THREE.Group();
    const clones = objects.map((object) => this.cloneAtWorldTransform(object));
    root.add(...clones);
    root.updateMatrixWorld(true);
    const bounds = clones.map((clone) => new THREE.Box3().setFromObject(clone));
    const placements = calculateSeparatedPrintLayout(bounds.map((box, index) => ({
      name: clones[index].name || `Part ${index + 1}`,
      min: { x: box.min.x, y: box.min.y, z: box.min.z },
      max: { x: box.max.x, y: box.max.y, z: box.max.z },
    })));
    clones.forEach((clone, index) => {
      clone.position.x += placements[index].x;
      clone.position.y += placements[index].y;
      clone.position.z += placements[index].z;
      clone.updateMatrixWorld(true);
    });
    root.updateMatrixWorld(true);
    return root;
  }

  printableExportUnits(objects) {
    const units = [];
    for (const object of objects) {
      object.updateMatrixWorld?.(true);
      if (object?.userData?.moldlabPrintableAssembly) {
        for (const child of object.children || []) if (child?.isMesh && child.visible !== false) units.push(child);
        continue;
      }
      if (object?.isMesh) { units.push(object); continue; }
      const meshes = [];
      object?.traverse?.((part) => { if (part?.isMesh && part.visible !== false) meshes.push(part); });
      if (meshes.length > 1) units.push(...meshes);
      else units.push(object);
    }
    return units.filter(Boolean);
  }

  cloneAtWorldTransform(object) {
    object.updateMatrixWorld?.(true);
    const clone = object.clone(true);
    if (object.matrixWorld?.clone) {
      object.matrixWorld.clone().decompose(clone.position, clone.quaternion, clone.scale);
      clone.updateMatrix();
      clone.updateMatrixWorld(true);
    }
    return clone;
  }

  async addTemplate(kind) {
    if (!this.scene || !kind) return;
    const giftPlaque = kind === 'desk-gift-plaque';
    const presetDefaults = getParametricTemplateDefaults(kind) || {};
    const width = Number($('modeling-template-width')?.value) || presetDefaults.width || (giftPlaque ? 110 : 60);
    const depth = Number($('modeling-template-depth')?.value) || presetDefaults.depth || (giftPlaque ? 32 : 28);
    const height = Number($('modeling-template-height')?.value) || presetDefaults.height || (giftPlaque ? 82 : 3);
    const holeDiameter = Number($('modeling-template-hole')?.value) || 5;
    const wall = Number($('modeling-template-wall')?.value) || presetDefaults.wall || (giftPlaque ? 3 : 2);
    const floor = Number($('modeling-template-floor')?.value) || presetDefaults.floor || wall;
    const clearance = Number($('modeling-template-clearance')?.value) || presetDefaults.clearance || 0.3;
    const lidThickness = presetDefaults.lidThickness || 2.4;
    const teeth = Number($('modeling-template-teeth')?.value) || 16;
    const readDividerCount = (id, fallback) => {
      const value = Number($(id)?.value);
      return Number.isFinite(value) ? Math.min(12, Math.max(0, Math.floor(value))) : fallback;
    };
    const options = {
      width, depth, height, holeDiameter, outerDiameter: width, innerDiameter: depth,
      ...(closureTemplateKind(kind) ? { clearance, lidThickness } : {}),
      ...(['gear', 'gear-rack'].includes(kind) ? { teeth } : {}),
      ...(kind === 'compartment-box' ? {
        dividersX: readDividerCount('modeling-template-dividers-x', 2),
        dividersY: readDividerCount('modeling-template-dividers-y', 1),
      } : {}),
      moduleMm: 2, wall, floor, bevel: Math.min(0.5, height / 6), flatToFlat: width, gap: Math.max(3, holeDiameter), holeMargin: Math.max(6, holeDiameter), toothHeight: Math.max(1, wall), baseHeight: giftPlaque ? 7 : height, baseDepth: depth, leanDeg: 7,
    };
    try {
      const geometry = createParametricTemplateGeometry(THREE, kind, options);
      const material = new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 });
      let object = geometry.isBufferGeometry ? new THREE.Mesh(geometry, material) : geometry;
      if (closureTemplateKind(kind)) object = await this.mergeClosureTemplateAssembly(geometry);
      else if (!geometry.isBufferGeometry) object.traverse?.((part) => { if (part.isMesh) part.material = material.clone(); });
      if (object.position) object.position.z = 0;
      let inscriptionWarning = '';
      if (giftPlaque) {
        const message = $('modeling-template-text')?.value?.trim() || this.t('Para ti');
        try {
          const count = await this.addGiftPlaqueInscription(object, { width, height, wall }, message);
          if (!count) inscriptionWarning = 'La placa se ha creado sin inscripción.';
        } catch (fontError) {
          console.warn('[MoldLab Modeling] gift plaque font unavailable', fontError);
          inscriptionWarning = 'No se pudo cargar la fuente del texto; se ha creado la placa sin inscripción.';
        }
      }
      const names = { keychain: 'Llavero', nameplate: 'Placa', 'desk-gift-plaque': 'Placa de sobremesa para regalo', gear: 'Engranaje', washer: 'Arandela', spacer: 'Separador', tray: 'Bandeja', 'open-box': 'Caja abierta', 'l-bracket': 'Escuadra', tube: 'Tubo', 'hex-nut': 'Tuerca hexagonal', 'mounting-plate': 'Placa de montaje', pulley: 'Polea', 'cable-clip': 'Clip para cable', 'gear-rack': 'Cremallera', 'compartment-box': 'Bandeja compartimentada con pestañas a presión', 'stackable-tray': 'Bandeja apilable', 'lidded-box': 'Caja con tapa deslizante' };
      const displayName = this.t(names[kind] || 'Plantilla');
      if (closureTemplateKind(kind)) {
        this.addPrintableAssemblyParts(object, kind, displayName);
        this.status('Conjunto creado con piezas independientes.', 'success');
      } else {
        this.addObject(object, displayName);
        this.status(inscriptionWarning || 'Plantilla creada.', inscriptionWarning ? 'warning' : 'success');
      }
    } catch (error) { console.error('[MoldLab Modeling] template failed', error); this.status('No se ha podido completar la operación.', 'error'); }
  }

  async importFile(file) {
    if (!file || !this.scene) return;
    if (file.size > FILE_LIMIT) { this.status('El archivo supera el límite de 100 MB.', 'error'); return; }
    const extension = file.name.split('.').pop().toLowerCase();
    try {
      let object;
      if (extension === 'stl') {
        const geometry = new STLLoader().parse(await file.arrayBuffer()); geometry.computeVertexNormals(); geometry.computeBoundingBox();
        object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 }));
      } else if (extension === 'obj') {
        object = new OBJLoader().parse(await file.text());
      } else if (extension === '3mf') {
        object = new ThreeMFLoader().parse(await file.arrayBuffer());
      } else if (extension === 'glb') {
        const data = await file.arrayBuffer();
        object = await new Promise((resolve, reject) => new GLTFLoader().parse(data, '', (gltf) => resolve(gltf.scene), reject));
      } else if (extension === 'svg') {
        object = this.extrudeSvg(await file.text(), Number($('modeling-svg-depth')?.value) || 3);
      } else { this.status('Formato de archivo no compatible.', 'error'); return; }
      object.name = file.name.replace(/\.[^.]+$/, '');
      this.addObject(object, object.name);
      this.status('Modelo importado correctamente.', 'success');
    } catch (error) {
      console.error('[MoldLab Modeling] import failed', error);
      this.status('No se ha podido importar el archivo.', 'error');
    }
  }

  extrudeSvg(source, depth) {
    const parsed = new SVGLoader().parse(source);
    const group = new THREE.Group();
    for (const path of parsed.paths) {
      const shapes = SVGLoader.createShapes(path);
      for (const shape of shapes) {
        const geometry = new THREE.ExtrudeGeometry(shape, { depth: clamp(depth, 0.2, 1000), bevelEnabled: false, curveSegments: 20 });
        geometry.scale(1, -1, 1); geometry.computeVertexNormals();
        group.add(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 })));
      }
    }
    if (!group.children.length) throw new Error('El SVG no contiene trazados válidos.');
    const bounds = new THREE.Box3().setFromObject(group); const centre = bounds.getCenter(new THREE.Vector3());
    group.position.set(-centre.x, -centre.y, -bounds.min.z); group.updateMatrixWorld(true);
    return group;
  }

  pick(event) {
    if (!this.renderer || (this.transform?.axis !== null && this.transform?.axis !== undefined)) return;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const pointer = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
    const raycaster = new THREE.Raycaster(); raycaster.setFromCamera(pointer, this.camera);
    if (this.editMode === 'vertices' && this.selected && this.vertexMarkers) {
      raycaster.params.Points.threshold = Math.max(0.5, measureMeshDimensions(THREE, this.selected).x / 120);
      const hit = raycaster.intersectObject(this.vertexMarkers, false)[0];
      if (!hit) return;
      const index = hit.index;
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        if (this.selectedVertices.has(index)) this.selectedVertices.delete(index); else this.selectedVertices.add(index);
      } else { this.selectedVertices.clear(); this.selectedVertices.add(index); }
      this.rebuildEditOverlay(); return;
    }
    if (this.editMode === 'faces' && this.selected) {
      const hits = raycaster.intersectObject(this.selected, true);
      const hit = hits[0]; if (!hit?.object?.isMesh || !Number.isInteger(hit.faceIndex)) return;
      let faceBase = 0, globalFace = -1;
      this.selected.traverse((part) => {
        if (!part.isMesh || !part.geometry?.attributes?.position) return;
        const index = part.geometry.index;
        const triangleCount = Math.floor((index ? index.count : part.geometry.attributes.position.count) / 3);
        if (part === hit.object) globalFace = faceBase + hit.faceIndex;
        faceBase += triangleCount;
      });
      if (globalFace < 0) return;
      if (event.ctrlKey || event.metaKey || event.shiftKey) {
        if (this.selectedFaces.has(globalFace)) this.selectedFaces.delete(globalFace); else this.selectedFaces.add(globalFace);
      } else { this.selectedFaces.clear(); this.selectedFaces.add(globalFace); }
      this.rebuildEditOverlay(); return;
    }
    const hits = raycaster.intersectObjects(this.models, true);
    const root = hits[0]?.object ? this.models.find((model) => model === hits[0].object || model.getObjectById(hits[0].object.id)) : null;
    if (!root) { if (!event.ctrlKey && !event.metaKey) this.select([]); return; }
    if (event.ctrlKey || event.metaKey) {
      const next = this.selection.includes(root) ? this.selection.filter((item) => item !== root) : [...this.selection, root];
      this.select(next);
    } else this.select([root]);
  }

  select(objects) {
    const previous = this.selected;
    this.selection = [...new Set(objects)].filter((object) => this.models.includes(object));
    this.selected = this.selection.length === 1 ? this.selection[0] : null;
    if (previous !== this.selected) { this.selectedVertices.clear(); this.selectedFaces.clear(); }
    if (this.transform) { if (this.selected && this.editMode === 'object') this.transform.attach(this.selected); else this.transform.detach(); }
    this.refreshInspector(); this.updateObjectList();
  }

  syncTransformModeButtons() {
    for (const [key, id] of Object.entries({ translate: 'modeling-mode-translate', rotate: 'modeling-mode-rotate', scale: 'modeling-mode-scale' })) {
      const node = $(id); if (node) node.setAttribute('aria-pressed', String(this.activeTransformMode === key));
    }
    const scaleButton = $('modeling-scale-mouse');
    if (scaleButton) scaleButton.setAttribute('aria-pressed', String(this.activeTransformMode === 'scale'));
  }

  setMode(mode) {
    if (!['translate', 'rotate', 'scale'].includes(mode)) return false;
    // Keep the requested mode even when the canvas has not initialized yet.
    this.activeTransformMode = mode;
    if (this.transform) {
      this.transform.setMode(mode);
      if (this.editMode === 'object' && this.selected) this.transform.attach(this.selected);
      else this.transform.detach();
    }
    this.syncTransformModeButtons();
    return true;
  }

  setEditMode(mode) {
    if (!['object', 'vertices', 'faces'].includes(mode)) return;
    this.editMode = mode; this.selectedVertices.clear(); this.selectedFaces.clear();
    if (this.transform) {
      if (mode === 'object' && this.selected) this.transform.attach(this.selected);
      else this.transform.detach();
    }
    this.rebuildEditOverlay();
    this.status(mode === 'object' ? 'Selecciona un objeto para editar sus propiedades.' : 'Haz clic sobre vértices o caras en la vista 3D. Mantén Ctrl o Cmd para añadir o quitar selecciones.', 'info');
  }

  clearEditOverlay() {
    for (const key of ['vertexMarkers', 'faceHighlight']) {
      const overlay = this[key];
      if (overlay) { this.scene?.remove(overlay); overlay.geometry?.dispose?.(); overlay.material?.dispose?.(); this[key] = null; }
    }
  }

  rebuildEditOverlay() {
    this.clearEditOverlay();
    if (!this.selected || !this.scene || this.editMode === 'object') return;
    try {
      const mesh = collectWorldTriangleMesh(THREE, this.selected);
      if (this.editMode === 'vertices') {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.vert, 3));
        const colors = new Float32Array(mesh.vert.length);
        for (let index = 0; index < mesh.vert.length / 3; index++) {
          const color = this.selectedVertices.has(index) ? [1, 0.58, 0.12] : [0.25, 0.78, 1];
          colors.set(color, index * 3);
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
        this.vertexMarkers = new THREE.Points(geometry, new THREE.PointsMaterial({ size: 8, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0.95 }));
        this.vertexMarkers.renderOrder = 20; this.scene.add(this.vertexMarkers);
      } else if (this.editMode === 'faces' && this.selectedFaces.size) {
        const triangles = [];
        for (const face of this.selectedFaces) {
          const offset = face * 3;
          if (offset + 2 < mesh.tri.length) triangles.push(mesh.tri[offset], mesh.tri[offset + 1], mesh.tri[offset + 2]);
        }
        if (triangles.length) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(mesh.vert, 3));
          geometry.setIndex(triangles); geometry.computeVertexNormals();
          this.faceHighlight = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xffc857, side: THREE.DoubleSide, transparent: true, opacity: 0.48, depthWrite: false }));
          this.faceHighlight.renderOrder = 19; this.scene.add(this.faceHighlight);
        }
      }
    } catch (error) { console.warn('[MoldLab Modeling] edit overlay skipped', error); }
    this.renderSoon();
  }

  setSnap(enabled) {
    if (!this.transform) return;
    this.transform.setTranslationSnap(enabled ? 1 : null);
    this.transform.setRotationSnap(enabled ? THREE.MathUtils.degToRad(15) : null);
    this.transform.setScaleSnap(enabled ? 0.1 : null);
  }

  refreshInspector() {
    const object = this.selected;
    const inspector = $('modeling-inspector'); if (!inspector) return;
    inspector.hidden = !object;
    $('modeling-no-selection').hidden = !!object;
    if (!object) return;
    object.updateMatrixWorld(true);
    const transform = readMeshTransform(object), dimensions = measureMeshDimensions(THREE, object);
    $('modeling-name').value = object.name || '';
    for (const axis of AXES) {
      $(`modeling-pos-${axis}`).value = format(transform.position[axis]);
      $(`modeling-rot-${axis}`).value = format(transform.rotation[axis]);
      $(`modeling-dim-${axis}`).value = format(dimensions[axis]);
    }
    if (this.editMode !== 'object') this.rebuildEditOverlay();
  }

  applyTransformFields() {
    if (!this.selected) return;
    try {
      const read = (prefix) => Object.fromEntries(AXES.map((axis) => [axis, Number($(`modeling-${prefix}-${axis}`).value)]));
      setMeshTransform(this.selected, { position: read('pos'), rotation: read('rot') });
      const values = read('dim');
      if (AXES.every((axis) => Number.isFinite(values[axis]) && values[axis] > 0)) resizeMeshToDimensions(THREE, this.selected, values, { lockRatio: $('modeling-lock-ratio').checked });
      this.refreshInspector(); this.renderSoon();
    } catch (error) { console.error('[MoldLab Modeling] transform failed', error); this.status('No se ha podido completar la operación.', 'error'); }
  }

  applyDimensions() {
    if (!this.selected) { this.status('No hay ningún modelo seleccionado.', 'warning'); return; }
    try {
      const dimensions = Object.fromEntries(AXES.map((axis) => [axis, Number($(`modeling-dim-${axis}`).value)]));
      if (AXES.some((axis) => !Number.isFinite(dimensions[axis]) || dimensions[axis] <= 0)) throw new RangeError('La dimensión debe ser mayor que cero.');
      resizeMeshToDimensions(THREE, this.selected, dimensions, { lockRatio: $('modeling-lock-ratio').checked });
      this.refreshInspector(); this.status('Se ha actualizado la transformación.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] dimensions failed', error); this.status('No se ha podido completar la operación.', 'error'); }
  }

  replaceSelectedGeometry(geometry, nameSuffix) {
    if (!this.selected) throw new RangeError('Selecciona un objeto antes de editar la malla.');
    const previous = this.selected, name = `${previous.name || 'Pieza'} · ${nameSuffix}`;
    const material = new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 });
    const replacement = new THREE.Mesh(geometry, material); replacement.name = name;
    replacement.position.set(0, 0, 0); replacement.rotation.set(0, 0, 0); replacement.scale.set(1, 1, 1);
    const index = this.models.indexOf(previous); if (index >= 0) this.models[index] = replacement;
    this.scene.remove(previous); this.scene.add(replacement);
    previous.traverse?.((part) => { part.geometry?.dispose?.(); });
    this.selectedVertices.clear(); this.selectedFaces.clear(); this.select([replacement]); this.updateObjectList(); this.fitView();
    return replacement;
  }

  moveSelectedVertices() {
    if (!this.selected) { this.status('Selecciona un objeto antes de editar la malla.', 'warning'); return; }
    if (!this.selectedVertices.size) { this.status('Selecciona vértices para desplazarlos.', 'warning'); return; }
    try {
      const delta = { x: Number($('modeling-vertex-dx').value) || 0, y: Number($('modeling-vertex-dy').value) || 0, z: Number($('modeling-vertex-dz').value) || 0 };
      const geometry = moveMeshVertices(THREE, this.selected, [...this.selectedVertices], delta);
      this.replaceSelectedGeometry(geometry, 'vértices editados'); this.status('Se ha actualizado la transformación.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] vertex edit failed', error); this.status('No se ha podido editar la malla seleccionada.', 'error'); }
  }

  extrudeSelectedFaces() {
    if (!this.selected) { this.status('Selecciona un objeto antes de editar la malla.', 'warning'); return; }
    if (!this.selectedFaces.size) { this.status('Selecciona caras para extruirlas.', 'warning'); return; }
    try {
      const distance = Number($('modeling-face-extrude-distance').value);
      const geometry = extrudeSelectedFaces(THREE, this.selected, [...this.selectedFaces], distance);
      this.replaceSelectedGeometry(geometry, 'caras extruidas'); this.status('El perfil se ha extruido correctamente.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] face extrusion failed', error); this.status('No se ha podido editar la malla seleccionada.', 'error'); }
  }

  mirrorSelected() {
    if (!this.selected) { this.status('Selecciona un objeto antes de editar la malla.', 'warning'); return; }
    try {
      const geometry = mirrorMeshGeometry(THREE, this.selected, { axis: $('modeling-mirror-axis').value });
      this.replaceSelectedGeometry(geometry, 'espejo'); this.status('Espejo aplicado correctamente.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] mirror failed', error); this.status('No se ha podido editar la malla seleccionada.', 'error'); }
  }

  repairSelected() {
    if (!this.selected) { this.status('Selecciona un objeto antes de editar la malla.', 'warning'); return; }
    try {
      const { geometry, report } = repairMeshGeometry(THREE, this.selected);
      this.replaceSelectedGeometry(geometry, 'reparada');
      const summary = `${this.t('Reparación terminada')}: ${report.weldedVertices} ${this.t('vértices unidos')}, ${report.removedDegenerateFaces} ${this.t('caras degeneradas eliminadas')}, ${report.removedDuplicateFaces} ${this.t('caras duplicadas eliminadas')}, ${report.boundaryEdges} ${this.t('bordes abiertos')}.`;
      $('modeling-repair-report').textContent = summary + (report.boundaryEdges ? ` ${this.t('La malla sigue teniendo bordes abiertos; no se han inventado superficies de cierre.')}` : '');
      this.status('Reparación terminada', report.watertight ? 'success' : 'warning');
    } catch (error) { console.error('[MoldLab Modeling] repair failed', error); this.status('No se ha podido reparar la malla.', 'error'); }
  }

  createProfile() {
    if (!this.scene) return;
    try {
      const number = (id, fallback) => Number($(id)?.value ?? fallback);
      const geometry = createProfileExtrusionGeometry(THREE, $('modeling-profile-kind').value, {
        width: number('modeling-profile-width', 40), depth: number('modeling-profile-depth', 30), height: number('modeling-profile-height', 5),
        radius: number('modeling-profile-radius', 3), bevel: number('modeling-profile-bevel', 0.8), bevelSegments: 3, sides: number('modeling-profile-sides', 6),
      });
      this.addObject(new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 })), this.t('Perfil extruido'));
      this.status('El perfil se ha extruido correctamente.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] profile failed', error); this.status('No se ha podido editar la malla seleccionada.', 'error'); }
  }

  placeOnBed() {
    if (!this.selected) return;
    placeMeshOnBed(THREE, this.selected, { centerXY: true, bedX: 0, bedY: 0 });
    this.refreshInspector(); this.status('Colocar sobre la cama', 'success');
  }

  fitView() {
    if (!this.camera || !this.models.length) return;
    const bounds = new THREE.Box3(); for (const object of this.models) bounds.expandByObject(object);
    if (bounds.isEmpty()) return;
    const centre = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 20) * 1.65;
    this.orbit.target.copy(centre); this.camera.position.set(centre.x + radius, centre.y - radius * 1.45, centre.z + radius); this.camera.near = Math.max(0.1, radius / 1000); this.camera.far = Math.max(5000, radius * 20); this.camera.updateProjectionMatrix(); this.orbit.update();
  }

  duplicateSelected() {
    if (!this.selected) return;
    const copy = this.selected.clone(true); copy.position.x += 10; copy.name = `${this.selected.name || 'Pieza'} copia`;
    this.addObject(copy, copy.name); this.status('Objeto duplicado.', 'success');
  }

  createArray() {
    if (!this.selected) { this.status('Selecciona un objeto para generar una matriz de copias.', 'warning'); return; }
    try {
      const read = (id, fallback) => Number($(id)?.value ?? fallback);
      const countX = read('modeling-array-x', 2), countY = read('modeling-array-y', 1), countZ = read('modeling-array-z', 1);
      const spacingX = read('modeling-array-gap-x', 40), spacingY = read('modeling-array-gap-y', 40), spacingZ = read('modeling-array-gap-z', 20);
      if (countX * countY * countZ > 500) throw new RangeError('La matriz no puede superar 500 piezas.');
      const copies = duplicateMeshArray(this.selected, { countX, countY, countZ, spacingX, spacingY, spacingZ }).slice(1);
      if (!copies.length) { this.status('No se han indicado copias adicionales.', 'warning'); return; }
      const baseName = this.selected.name || 'Pieza';
      copies.forEach((copy, index) => {
        copy.name = `${baseName} · ${index + 1}`;
        copy.userData.modelingId = `model-${Date.now().toString(36)}-${index}`;
        copy.traverse?.((part) => { if (part.isMesh) { part.material = new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 }); } });
        this.scene.add(copy); this.models.push(copy);
      });
      this.select([copies[copies.length - 1]]); this.fitView(); this.updateObjectList();
      this.status('Se ha actualizado la transformación.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] transform failed', error); this.status('No se ha podido completar la operación.', 'error'); }
  }

  deleteSelected() {
    if (!this.selection.length) return;
    for (const object of this.selection) {
      this.scene.remove(object); this.models = this.models.filter((item) => item !== object);
      object.traverse?.((part) => { part.geometry?.dispose?.(); if (Array.isArray(part.material)) part.material.forEach((material) => material.dispose()); else part.material?.dispose?.(); });
    }
    this.select([]); this.updateObjectList(); this.status('Objeto eliminado.', 'success');
  }

  updateObjectList() {
    const list = $('modeling-object-list'); if (!list) return;
    list.replaceChildren();
    if (!this.models.length) { list.append(makeElement('p', { className: 'modeling-muted', text: this.t('No hay ningún objeto que exportar.') })); return; }
    for (const object of this.models) {
      const button = makeElement('button', { type: 'button', className: `modeling-object-row${this.selection.includes(object) ? ' is-selected' : ''}` });
      button.textContent = object.name || 'Pieza'; button.title = this.t('Selecciona un objeto');
      button.addEventListener('click', (event) => {
        const next = event.ctrlKey || event.metaKey
          ? (this.selection.includes(object) ? this.selection.filter((item) => item !== object) : [...this.selection, object])
          : [object];
        this.select(next);
      });
      list.append(button);
    }
  }

  async getRuntime() {
    if (!this.runtimePromise) this.runtimePromise = loadManifoldRuntime();
    try { return await this.runtimePromise; }
    catch (error) { this.runtimePromise = null; throw error; }
  }

  async runBoolean(operation) {
    if (this.selection.length < 2) { this.status('Selecciona al menos dos objetos con Ctrl+clic.', 'warning'); return; }
    try {
      this.status('Preparando motor geométrico…', 'loading');
      const runtime = await this.getRuntime();
      const geometry = booleanMeshOperation(runtime, THREE, this.selection, operation);
      const result = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 })); result.position.set(0, 0, 0); result.rotation.set(0, 0, 0); result.scale.set(1, 1, 1);
      const firstName = this.selection[0].name || 'Pieza';
      this.deleteModelsWithoutStatus(this.selection);
      this.scene.add(result); this.models.push(result); this.select([result]); result.name = `${firstName} · ${operation}`; this.updateObjectList();
      this.status('La operación ha generado una geometría válida.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] boolean failed', error); this.status('La operación booleana no se pudo completar.', 'error'); }
  }

  async splitSelected() {
    if (!this.selected) { this.status('No hay ningún modelo seleccionado.', 'warning'); return; }
    try {
      this.status('Preparando motor geométrico…', 'loading');
      const runtime = await this.getRuntime();
      const axis = $('modeling-cut-axis').value;
      const normal = axis === 'x' ? [1, 0, 0] : axis === 'y' ? [0, 1, 0] : [0, 0, 1];
      const geometries = splitMeshByPlane(runtime, THREE, this.selected, { normal, offset: Number($('modeling-cut-offset').value) || 0 });
      const source = this.selected; this.deleteModelsWithoutStatus([source]);
      const names = [`${source.name || 'Pieza'} A`, `${source.name || 'Pieza'} B`];
      const pieces = geometries.map((geometry, index) => { const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0x6ba6c8, metalness: 0.08, roughness: 0.58 })); mesh.name = names[index]; return mesh; });
      this.scene.add(...pieces); this.models.push(...pieces); this.select(pieces); this.updateObjectList();
      this.status('Pieza dividida en dos sólidos.', 'success');
    } catch (error) { console.error('[MoldLab Modeling] split failed', error); this.status('El plano no divide la pieza en dos sólidos.', 'error'); }
  }

  deleteModelsWithoutStatus(objects) {
    for (const object of objects) {
      this.scene.remove(object); this.models = this.models.filter((item) => item !== object);
      object.traverse?.((part) => { part.geometry?.dispose?.(); if (Array.isArray(part.material)) part.material.forEach((material) => material.dispose()); else part.material?.dispose?.(); });
    }
    this.transform?.detach(); this.selection = []; this.selected = null;
  }

  exportStl(selectedOnly) {
    const objects = this.resolveExportObjects(selectedOnly);
    if (!objects.length) { this.status('No hay ningún objeto que exportar.', 'warning'); return; }
    try {
      const units = this.printableExportUnits(objects);
      if (units.length > 1) {
        const files = {};
        units.forEach((part, index) => {
          const group = this.createSeparatedPrintRoot([part]);
          const data = new STLExporter().parse(group, { binary: true });
          const filename = `${String(index + 1).padStart(2, '0')}-${safePrintPartFilename(part.name, `pieza-${index + 1}`)}.stl`;
          files[filename] = bytesOf(data);
        });
        files['LEER-ANTES-DE-IMPRIMIR.txt'] = this.t('Se ha creado un ZIP con un archivo STL independiente para cada pieza. Cada STL está colocado con su base en Z=0; descomprime el ZIP e importa las piezas por separado en el laminador.');
        const bytes = createStoredZip(files);
        const blob = new Blob([bytes], { type: 'application/zip' });
        this.download(blob, `moldlab-piezas-separadas-${new Date().toISOString().slice(0, 10)}.zip`);
        this.showPrintPartsNotice('Las piezas se han colocado separadas y apoyadas en la cama para imprimirlas. Si el laminador las muestra agrupadas, utiliza «Separar en objetos».');
        return;
      }
      const group = this.createSeparatedPrintRoot(units);
      const data = new STLExporter().parse(group, { binary: true });
      const blob = new Blob([data], { type: 'model/stl' });
      this.download(blob, `moldlab-${selectedOnly ? 'pieza' : 'proyecto'}-${new Date().toISOString().slice(0, 10)}.stl`);
      this.status('Exportación STL preparada.', 'success');
    } catch (error) {
      console.error('[MoldLab Modeling] STL export failed', error);
      const message = /do not fit together|does not fit the/.test(String(error?.message))
        ? 'No caben todas las piezas en una cama de 220 × 220 mm. Exporta menos objetos a la vez o reduce sus dimensiones.'
        : 'No se ha podido exportar el archivo STL.';
      this.status(message, 'error');
    }
  }

  export3mf(selectedOnly) {
    const objects = this.resolveExportObjects(selectedOnly);
    if (!objects.length) { this.status('No hay ningún objeto que exportar.', 'warning'); return; }
    try {
      const units = this.printableExportUnits(objects);
      const root = this.createSeparatedPrintRoot(units);
      this.status('Exportando proyecto 3MF…', 'loading');
      const parts = inspectThreeSceneMeshes(root);
      const isMultipart = parts.length > 1;
      const description = isMultipart
        ? this.t('Este conjunto contiene varias piezas de impresión independientes. El archivo 3MF las incluye como objetos separados, colocados por separado y apoyados en la cama. En Bambu Studio u OrcaSlicer, si aparecen agrupadas, pulsa con el botón derecho y elige «Separar en objetos».')
        : '';
      const bytes = exportThreeScene3mf(root, {
        title: selectedOnly ? 'MoldLab selected part or assembly' : 'MoldLab 3D project',
        description,
        printParts: parts.map((part) => part.name),
      });
      const blob = new Blob([bytes], { type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml' });
      this.download(blob, `moldlab-${selectedOnly ? 'pieza-o-conjunto' : 'proyecto'}-${new Date().toISOString().slice(0, 10)}.3mf`);
      if (isMultipart) this.showPrintPartsNotice('Las piezas se han colocado separadas y apoyadas en la cama para imprimirlas. Si el laminador las muestra agrupadas, utiliza «Separar en objetos».');
      else this.status('Proyecto 3MF exportado correctamente.', 'success');
    } catch (error) {
      console.error('[MoldLab Modeling] 3MF export failed', error);
      const message = /do not fit together|does not fit the/.test(String(error?.message))
        ? 'No caben todas las piezas en una cama de 220 × 220 mm. Exporta menos objetos a la vez o reduce sus dimensiones.'
        : 'No se ha podido exportar el proyecto 3D.';
      this.status(message, 'error');
    }
  }

  async exportProject() {
    if (!this.models.length) { this.status('El proyecto no contiene objetos.', 'warning'); return; }
    const root = new THREE.Group();
    for (const object of this.models) root.add(object.clone(true));
    root.updateMatrixWorld(true);
    try {
      this.status('Guardando proyecto 3D…', 'loading');
        const data = await new Promise((resolve, reject) => new GLTFExporter().parse(root, resolve, reject, { binary: true, onlyVisible: true }));
      const blob = new Blob([data], { type: 'model/gltf-binary' });
      this.download(blob, `moldlab-proyecto-${new Date().toISOString().slice(0, 10)}.glb`);
      this.status('Proyecto 3D guardado.', 'success');
    } catch (error) {
      console.error('[MoldLab Modeling] project export failed', error);
      this.status('No se ha podido guardar el proyecto 3D.', 'error');
    }
  }

  download(blob, name) {
    const url = URL.createObjectURL(blob); const link = document.createElement('a');
    link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  stop() {
    this.disposed = true;
    if (this.animationFrame) cancelAnimationFrame(this.animationFrame);
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.onResize?.disconnect(); this.onResize = null;
    this.clearEditOverlay(); this.transform?.detach(); this.orbit?.dispose(); this.renderer?.dispose();
    this.renderer = null; this.scene = null; this.camera = null; this.transform = null; this.orbit = null;
  }
}

export function createModelingStudio(options) { return new ModelingStudio(options); }
